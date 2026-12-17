import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { checkAllergies, doseInstructionBn, parseDose, type PrescriptionInput } from "@rx/shared";
import type { Db } from "../db/client.js";
import { allergies, generics, phoneAccounts, prescriptionItems, prescriptions, staffUsers } from "../db/schema.js";
import { audit } from "../lib/audit.js";
import { ApiError } from "../lib/errors.js";
import { sms } from "../lib/sms.js";
import { takeSyncLock } from "../lib/syncLock.js";
import { getPatient } from "./access.js";

export async function patientAllergies(db: Db, patientId: string) {
  return db.select({
    id: allergies.id, genericId: allergies.genericId, genericName: generics.name,
    reaction: allergies.reaction, severity: allergies.severity, recordedAt: allergies.createdAt,
  }).from(allergies).innerJoin(generics, eq(generics.id, allergies.genericId))
    .where(eq(allergies.patientId, patientId)).orderBy(desc(allergies.createdAt));
}

/** Allergy alerts for a draft. Items that carry an override reason are reported but do not block. */
export async function allergyAlerts(db: Db, patientId: string, items: { genericId: string; brandText?: string; allergyOverrideReason?: string }[]) {
  const list = await patientAllergies(db, patientId);
  if (!list.length) return [];
  const ids = [...new Set(items.map((i) => i.genericId))];
  const rows = await db.select().from(generics).where(inArray(generics.id, ids));
  const byId = new Map(rows.map((g) => [g.id, g]));
  // A combination product is checked against each of its ingredients too.
  const expanded = items.flatMap((i) => [i.genericId, ...(byId.get(i.genericId)?.components ?? [])]
    .map((gid) => ({ genericId: gid, genericName: byId.get(i.genericId)?.name ?? "", brandName: i.brandText, itemGeneric: i.genericId })));
  return checkAllergies(
    expanded,
    list.map((a) => ({ ...a, recordedAt: a.recordedAt.toISOString() })),
  ).map((a) => {
    const itemGeneric = (a.item as { itemGeneric?: string }).itemGeneric ?? a.item.genericId;
    return { ...a, item: { ...a.item, genericId: itemGeneric }, overridden: !!items.find((i) => i.genericId === itemGeneric)?.allergyOverrideReason };
  });
}

/**
 * Saves a prescription. Idempotent: the same id sent twice (sync retry) is saved once.
 * Append-only: an existing prescription is never changed.
 */
export async function savePrescription(db: Db, input: PrescriptionInput, doctorId: string, opts: { deviceId?: string; clinicId?: string | null; ip?: string } = {}) {
  const patient = await getPatient(db, input.patientId);
  const [existing] = await db.select({ id: prescriptions.id }).from(prescriptions).where(eq(prescriptions.id, input.id));
  if (existing) return { id: input.id, duplicate: true as const };

  const alerts = await allergyAlerts(db, input.patientId, input.items);
  const blocking = alerts.filter((a) => !a.overridden);
  if (blocking.length) {
    throw new ApiError(409, "ALLERGY_CONFLICT", "This patient is allergic to a prescribed medicine", blocking);
  }

  await db.transaction(async (tx) => {
    await takeSyncLock(tx);
    await tx.insert(prescriptions).values({
      id: input.id, patientId: input.patientId, doctorId, clinicId: opts.clinicId ?? null,
      complaints: input.complaints, diagnosis: input.diagnosis, advice: input.advice, tests: input.tests,
      vitals: input.vitals as Record<string, number>, followUpDate: input.followUpDate,
      clientCreatedAt: new Date(input.clientCreatedAt), deviceId: opts.deviceId ?? null,
    }).onConflictDoNothing();
    await tx.insert(prescriptionItems).values(input.items.map((it, position) => ({
      id: it.id, prescriptionId: input.id, medicineId: it.medicineId, genericId: it.genericId, brandText: it.brandText,
      dose: it.dose, timing: it.timing, durationDays: it.durationDays, note: it.note ?? null,
      allergyOverrideReason: it.allergyOverrideReason ?? null, position,
    }))).onConflictDoNothing();
    await audit(tx, {
      actorType: "staff", actorId: doctorId, action: "rx.create", accountId: patient.accountId, patientId: patient.id,
      meta: { prescriptionId: input.id, overrides: alerts.filter((a) => a.overridden).map((a) => a.item.genericId) }, ip: opts.ip,
    });
  });

  // Tell the patient. Failure to send never fails the save.
  const [acct] = await db.select().from(phoneAccounts).where(eq(phoneAccounts.id, patient.accountId));
  const [doc] = await db.select({ name: staffUsers.name }).from(staffUsers).where(eq(staffUsers.id, doctorId));
  if (acct) sms.send(acct.phone, `${doc?.name ?? "Your doctor"} has added a prescription for ${patient.name}. Log in with this number to see it.`).catch(() => {});

  return { id: input.id, duplicate: false as const, alerts };
}

/** Prescriptions with items, newest first. */
export async function loadPrescriptions(db: Db, where: { patientId: string; doctorIds?: string[] }) {
  const rows = await db.select({
    p: prescriptions, doctorName: staffUsers.name,
  }).from(prescriptions).innerJoin(staffUsers, eq(staffUsers.id, prescriptions.doctorId))
    .where(where.doctorIds
      ? and(eq(prescriptions.patientId, where.patientId), inArray(prescriptions.doctorId, where.doctorIds))
      : eq(prescriptions.patientId, where.patientId))
    .orderBy(desc(prescriptions.clientCreatedAt));
  return attachItems(db, rows.map((r) => ({ ...r.p, doctorName: r.doctorName })));
}

export async function attachItems<T extends { id: string }>(db: Db, list: T[]) {
  if (!list.length) return [];
  const items = await db.select({ i: prescriptionItems, genericName: generics.name })
    .from(prescriptionItems).innerJoin(generics, eq(generics.id, prescriptionItems.genericId))
    .where(inArray(prescriptionItems.prescriptionId, list.map((p) => p.id)))
    .orderBy(asc(prescriptionItems.position));
  return list.map((p) => ({
    ...p,
    items: items.filter((x) => x.i.prescriptionId === p.id).map((x) => {
      const parsed = parseDose(x.i.dose);
      return { ...x.i, genericName: x.genericName, instructionBn: parsed ? doseInstructionBn(parsed, x.i.timing, x.i.durationDays) : x.i.dose };
    }),
  }));
}
