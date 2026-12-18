import { eq } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { assistantDoctors } from "../db/schema.js";
import type { StaffToken } from "../lib/auth.js";
import { forbidden } from "../lib/errors.js";

/** What a doctor can switch on or off for each assistant (Team page). */
export const PERMISSIONS = ["serial", "vitals", "fees", "print", "history", "reports", "sms", "vaccines"] as const;
export type Permission = (typeof PERMISSIONS)[number];
export type Permissions = Partial<Record<Permission, boolean>>;

/** For an assistant added before permissions existed: everything except printing and reading past prescriptions. */
export const DEFAULT_PERMISSIONS: Required<Permissions> = { serial: true, vitals: true, fees: true, print: false, history: false, reports: true, sms: true, vaccines: true };
export const ALL_PERMISSIONS: Required<Permissions> = Object.fromEntries(PERMISSIONS.map((p) => [p, true])) as Required<Permissions>;

/** A doctor can do everything; an assistant gets what any of their doctors allowed. */
export async function permissionsOf(db: Db, user: StaffToken): Promise<Required<Permissions>> {
  if (user.role === "doctor") return ALL_PERMISSIONS;
  const links = await db.select().from(assistantDoctors).where(eq(assistantDoctors.assistantId, user.sub));
  const out = Object.fromEntries(PERMISSIONS.map((p) => [p, false])) as Required<Permissions>;
  for (const l of links) {
    const p = { ...DEFAULT_PERMISSIONS, ...(l.permissions ?? {}) };
    for (const k of PERMISSIONS) out[k] ||= !!p[k];
  }
  return out;
}

export async function requirePermission(db: Db, user: StaffToken, ...anyOf: Permission[]) {
  if (user.role === "doctor") return;
  const p = await permissionsOf(db, user);
  if (!anyOf.some((k) => p[k])) throw forbidden("Your doctor has not allowed this for your login");
}

/** Which permission lets an assistant save each kind of practice record. */
export const KIND_PERMISSION: Record<string, Permission[]> = {
  visit: ["serial", "vitals", "fees"], patientInfo: ["serial"], referral: ["serial"], labReport: ["reports"], sms: ["sms"], vaccine: ["vaccines"],
};
