import { AllergyInput, checkAllergies, normalizeBdPhone, PatientInput, PrescriptionInput } from "@rx/shared";
import type { Store } from "./store";
import type { Allergy, Chamber, Gender, Item, Patient, PracticeKind, PracticeMap, Prescription, Visit, VisitType } from "./types";

const uuid = () => crypto.randomUUID();

async function enqueue(store: Store, type: "patient" | "prescription" | "allergy" | "practice", id: string, data: unknown) {
  await store.put("outbox", [{ id, type, data, createdAt: new Date().toISOString() }]);
}

/** New profile on a mobile number. Works offline; the number becomes the patient's account on sync. */
export async function createPatient(store: Store, input: { phone: string; name: string; gender: Gender; ageYears?: number }) {
  const phone = normalizeBdPhone(input.phone);
  if (!phone) throw new Error("Enter a valid Bangladeshi mobile number (01XXXXXXXXX)");
  const data = PatientInput.parse({ id: uuid(), phone, name: input.name.trim(), gender: input.gender, ageYears: input.ageYears });
  const p: Patient = { id: data.id, phone: data.phone, name: data.name, gender: data.gender, ageYears: data.ageYears ?? null, createdAt: new Date().toISOString() };
  await store.put("patients", [p]);
  await enqueue(store, "patient", p.id, data);
  return p;
}

export async function addAllergy(store: Store, input: { patientId: string; genericId: string; reaction: string; severity: Allergy["severity"] }) {
  const data = AllergyInput.parse({ id: uuid(), ...input });
  await store.put("allergies", [{ ...data, genericName: store.genericName(data.genericId), createdAt: new Date().toISOString() }]);
  await enqueue(store, "allergy", data.id, data);
}

export function allergyAlertsFor(store: Store, patientId: string, items: Pick<Item, "genericId" | "genericName" | "brandText">[]) {
  const allergies = store.allergiesOf(patientId).map((a) => ({
    genericId: a.genericId, genericName: a.genericName ?? "", reaction: a.reaction, severity: a.severity, recordedAt: a.createdAt ?? "",
  }));
  // A combination medicine is flagged if any of its ingredients is on the list.
  const expanded = items.flatMap((i) => store.genericParts(i.genericId).map((g) => ({ genericId: g, genericName: i.genericName, brandName: i.brandText, itemGeneric: i.genericId })));
  return checkAllergies(expanded, allergies).map((a) => ({ ...a, item: { ...a.item, genericId: (a.item as { itemGeneric?: string }).itemGeneric ?? a.item.genericId } }));
}

export interface Draft {
  complaints: string; diagnosis: string; advice: string; tests: string[]; followUpDate: string | null;
  vitals: Record<string, number>; items: Item[];
}
export const emptyDraft = (): Draft => ({ complaints: "", diagnosis: "", advice: "", tests: [], followUpDate: null, vitals: {}, items: [] });

/** Saves locally first (works offline), then the sync engine uploads it. Returns the saved prescription. */
export async function savePrescription(store: Store, patientId: string, draft: Draft): Promise<Prescription> {
  if (!draft.items.length) throw new Error("Add at least one medicine");
  const blocking = allergyAlertsFor(store, patientId, draft.items)
    .filter((a) => !draft.items.find((i) => i.genericId === a.item.genericId)?.allergyOverrideReason?.trim());
  if (blocking.length) throw new Error(`Allergy: ${blocking.map((b) => b.item.genericName).join(", ")}. Remove it or write a reason to override.`);

  const id = uuid();
  const clientCreatedAt = new Date().toISOString();
  const data = PrescriptionInput.parse({
    id, patientId, clientCreatedAt, complaints: draft.complaints, diagnosis: draft.diagnosis, advice: draft.advice,
    tests: draft.tests, followUpDate: draft.followUpDate, vitals: draft.vitals,
    items: draft.items.map((i) => ({
      id: i.id, medicineId: i.medicineId, genericId: i.genericId, brandText: i.brandText, dose: i.dose, timing: i.timing,
      durationDays: i.durationDays, note: i.note || undefined, allergyOverrideReason: i.allergyOverrideReason?.trim() || undefined,
    })),
  });
  const session = store.meta.session;
  const rx: Prescription = { ...data, doctorId: session?.user.id, doctorName: session?.user.name, items: draft.items };
  await store.put("prescriptions", [rx]);
  await enqueue(store, "prescription", id, data);
  return rx;
}

/** Start a new draft from an earlier prescription (fresh ids). */
export function repeatOf(rx: Prescription): Draft {
  return {
    complaints: "", diagnosis: rx.diagnosis, advice: rx.advice, tests: [...rx.tests], followUpDate: null, vitals: {},
    items: rx.items.map((i) => ({ ...i, id: uuid(), allergyOverrideReason: null })),
  };
}
export { uuid };

// ---- Practice data (chambers, queue, ready sets...) ----

/** Saves one practice record locally (works offline) and queues it for upload. Pass an id to update. */
export async function savePractice<K extends PracticeKind>(store: Store, kind: K, value: Omit<PracticeMap[K], "id"> & { id?: string }, opts: { deleted?: boolean } = {}) {
  const { id: given, ...data } = value as { id?: string } & Record<string, unknown>;
  const id = given ?? uuid();
  const row = { id, ownerId: store.ownerId(), kind, data, deleted: !!opts.deleted, clientUpdatedAt: new Date().toISOString() };
  await store.put("practice", [row]);
  await enqueue(store, "practice", id, row);
  return { ...data, id } as PracticeMap[K];
}
export const removePractice = <K extends PracticeKind>(store: Store, kind: K, rec: PracticeMap[K]) => savePractice(store, kind, rec as never, { deleted: true });

/** Local calendar date, YYYY-MM-DD. */
export const today = (offsetDays = 0) => { const d = new Date(Date.now() + offsetDays * 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const dateOf = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/** Fee for a visit, with the chamber's free follow-up window: a follow-up within N days of the last paid visit is free. */
export function feeFor(store: Store, chamber: Chamber | undefined, patientId: string, type: VisitType) {
  if (!chamber) return { fee: 0, free: false };
  const base = type === "new" ? chamber.fees.new : type === "report" ? chamber.fees.report : chamber.fees.followUp;
  if (type !== "followUp" || !chamber.freeFollowUpDays) return { fee: base, free: false };
  const last = store.practice("visit").filter((v) => v.patientId === patientId && v.chamberId === chamber.id && v.status === "done" && v.fee > 0)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const free = !!last && (Date.parse(today()) - Date.parse(last.date)) / 86_400_000 <= chamber.freeFollowUpDays;
  return { fee: free ? 0 : base, free };
}

export function nextSerial(store: Store, chamberId: string, date: string) {
  const used = store.practice("visit").filter((v) => v.chamberId === chamberId && v.date === date && v.serial > 0).map((v) => v.serial);
  return used.length ? Math.max(...used) + 1 : 101;
}

/** Puts a patient in today's queue (or books a later date). */
export async function addVisit(store: Store, input: { chamberId: string; patientId: string; type: VisitType; date?: string; time?: string; booked?: boolean; fee?: number; paid?: number }) {
  const chamber = store.practiceOne("chamber", input.chamberId);
  const date = input.date ?? today();
  const fee = input.fee ?? feeFor(store, chamber, input.patientId, input.type).fee;
  const v: Omit<Visit, "id"> = {
    date, time: input.time, chamberId: input.chamberId, patientId: input.patientId, type: input.type,
    status: input.booked ? "booked" : "waiting", serial: input.booked ? 0 : nextSerial(store, input.chamberId, date),
    fee, paid: input.paid ?? 0, checkedInAt: input.booked ? undefined : new Date().toISOString(),
  };
  return savePractice(store, "visit", v);
}
export const updateVisit = (store: Store, v: Visit, patch: Partial<Visit>) => savePractice(store, "visit", { ...v, ...patch });

/** Doctor's share of a fee in a chamber. Rent is subtracted per month elsewhere. */
export const doctorShareOf = (c: Chamber | undefined, amount: number) => (c?.model === "split" ? Math.round((amount * c.doctorPct) / 100) : amount);

/** Corrects a patient's name, age or gender. The mobile number (their account) does not change. */
export async function updatePatient(store: Store, p: Patient, patch: { name: string; gender: Gender; ageYears?: number | null; dateOfBirth?: string | null }) {
  const dob = patch.dateOfBirth === undefined ? p.dateOfBirth : patch.dateOfBirth;
  const data = PatientInput.parse({ id: p.id, phone: p.phone, name: patch.name.trim(), gender: patch.gender, ageYears: patch.ageYears ?? undefined, dateOfBirth: dob ?? undefined });
  await store.put("patients", [{ ...p, name: data.name, gender: data.gender, ageYears: data.ageYears ?? null, dateOfBirth: data.dateOfBirth ?? null }]);
  await enqueue(store, "patient", p.id, data);
}
