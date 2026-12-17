import { and, eq, gt, or } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { accessGrants, assistantDoctors, patients } from "../db/schema.js";
import type { StaffToken } from "../lib/auth.js";
import { notFound } from "../lib/errors.js";

/** The doctor plus everyone they work with (their assistants, or an assistant's doctors). */
export async function teamIds(db: Db, user: StaffToken): Promise<string[]> {
  const links = await db.select().from(assistantDoctors)
    .where(or(eq(assistantDoctors.assistantId, user.sub), eq(assistantDoctors.doctorId, user.sub)));
  const ids = new Set([user.sub]);
  for (const l of links) { ids.add(l.assistantId); ids.add(l.doctorId); }
  return [...ids];
}

/** The doctors whose prescriptions this user may always see (own, or own doctors' for an assistant). */
export async function ownDoctorIds(db: Db, user: StaffToken): Promise<string[]> {
  if (user.role === "doctor") return [user.sub];
  const links = await db.select().from(assistantDoctors).where(eq(assistantDoctors.assistantId, user.sub));
  return links.map((l) => l.doctorId);
}

export async function getPatient(db: Db, patientId: string) {
  const [p] = await db.select().from(patients).where(eq(patients.id, patientId));
  if (!p) throw notFound("Patient");
  return p;
}

/** True while a doctor has an OTP, QR or emergency grant to see this phone account's full history. */
export async function hasGrant(db: Db, doctorIds: string[], accountId: string): Promise<boolean> {
  for (const doctorId of doctorIds) {
    const [g] = await db.select({ id: accessGrants.id }).from(accessGrants).where(and(
      eq(accessGrants.accountId, accountId), eq(accessGrants.doctorId, doctorId), gt(accessGrants.expiresAt, new Date()),
    )).limit(1);
    if (g) return true;
  }
  return false;
}
