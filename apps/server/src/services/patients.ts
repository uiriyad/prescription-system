import { eq, sql } from "drizzle-orm";
import type { AllergyInput, PatientInput } from "@rx/shared";
import type { Db } from "../db/client.js";
import { allergies, phoneAccounts, patients } from "../db/schema.js";
import { ApiError } from "../lib/errors.js";
import { takeSyncLock } from "../lib/syncLock.js";
import { getPatient } from "./access.js";

/** The core rule: the number the doctor types becomes the patient's account. Creates it on first use. */
export async function ensureAccount(db: Db, phone: string) {
  await db.insert(phoneAccounts).values({ phone }).onConflictDoNothing();
  const [acct] = await db.select().from(phoneAccounts).where(eq(phoneAccounts.phone, phone));
  return acct!;
}

/** Creates or updates a profile (last write wins). Idempotent by the client's UUID. */
export async function upsertPatient(db: Db, input: PatientInput, staffId: string) {
  const acct = await ensureAccount(db, input.phone);
  await db.transaction(async (tx) => {
    await takeSyncLock(tx);
    await tx.insert(patients).values({
      id: input.id, accountId: acct.id, name: input.name, gender: input.gender,
      dateOfBirth: input.dateOfBirth ?? null, ageYears: input.ageYears ?? null, createdByStaffId: staffId,
    }).onConflictDoUpdate({
      target: patients.id,
      set: { name: input.name, gender: input.gender, dateOfBirth: input.dateOfBirth ?? null, ageYears: input.ageYears ?? null, serverSeq: sql`nextval('sync_seq')` },
    });
  });
  return { id: input.id, accountId: acct.id };
}

export async function addAllergy(db: Db, input: AllergyInput, staffId: string) {
  await getPatient(db, input.patientId);
  await db.transaction(async (tx) => {
    await takeSyncLock(tx);
    await tx.insert(allergies).values({ ...input, recordedBy: staffId }).onConflictDoNothing();
  });
  return { id: input.id };
}

export function ageOf(p: { dateOfBirth: string | null; ageYears: number | null; createdAt: Date }) {
  if (p.dateOfBirth) return Math.floor((Date.now() - new Date(p.dateOfBirth).getTime()) / 31_557_600_000);
  if (p.ageYears != null) return p.ageYears + Math.floor((Date.now() - p.createdAt.getTime()) / 31_557_600_000);
  return null;
}

/** Recycled-SIM check: the name and birth year (±1) must match one profile on the number. */
export function identityMatches(profiles: { name: string; dateOfBirth: string | null; ageYears: number | null; createdAt: Date }[], name: string, birthYear: number) {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  return profiles.some((p) => {
    const nameOk = norm(p.name).split(" ")[0] === norm(name).split(" ")[0];
    const age = ageOf(p);
    const year = p.dateOfBirth ? new Date(p.dateOfBirth).getFullYear() : age != null ? new Date().getFullYear() - age : null;
    return nameOk && year != null && Math.abs(year - birthYear) <= 1;
  });
}
export { ApiError };
