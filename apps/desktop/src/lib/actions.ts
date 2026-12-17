import { AllergyInput, checkAllergies, normalizeBdPhone, PatientInput, PrescriptionInput } from "@rx/shared";
import type { Store } from "./store";
import type { Allergy, Gender, Item, Patient, Prescription } from "./types";

const uuid = () => crypto.randomUUID();

async function enqueue(store: Store, type: "patient" | "prescription" | "allergy", id: string, data: unknown) {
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
