import { eq, sql } from "drizzle-orm";
import type { PracticeInput } from "@rx/shared";
import type { Db } from "../db/client.js";
import { practiceRecords, staffUsers } from "../db/schema.js";
import type { StaffToken } from "../lib/auth.js";
import { ApiError, forbidden } from "../lib/errors.js";
import { takeSyncLock } from "../lib/syncLock.js";
import { teamIds } from "./access.js";
import { KIND_PERMISSION, requirePermission } from "./permissions.js";

/** What an assistant may change. Everything else (chambers, fees, ready sets, profile) stays with the doctor. */
const ASSISTANT_KINDS = new Set(["visit", "patientInfo", "referral", "labReport", "sms", "vaccine"]);

/** Saves one practice record. The newer edit wins; an older one arriving late is ignored, not an error. */
export async function savePractice(db: Db, input: PracticeInput, user: StaffToken) {
  const team = await teamIds(db, user);
  if (!team.includes(input.ownerId)) throw forbidden();
  const [owner] = await db.select({ role: staffUsers.role }).from(staffUsers).where(eq(staffUsers.id, input.ownerId));
  if (owner?.role !== "doctor") throw new ApiError(400, "VALIDATION", "Practice data belongs to a doctor");
  if (user.role !== "doctor" && !ASSISTANT_KINDS.has(input.kind)) throw forbidden();
  if (user.role !== "doctor") await requirePermission(db, user, ...(KIND_PERMISSION[input.kind] ?? []));

  await db.transaction(async (tx) => {
    await takeSyncLock(tx);
    const [cur] = await tx.select().from(practiceRecords).where(eq(practiceRecords.id, input.id));
    if (cur && cur.ownerId !== input.ownerId) throw forbidden();
    const at = new Date(input.clientUpdatedAt);
    if (cur && cur.clientUpdatedAt > at) return;
    const row = { kind: input.kind, data: input.data, deleted: input.deleted, clientUpdatedAt: at, updatedBy: user.sub };
    if (cur) await tx.update(practiceRecords).set({ ...row, serverSeq: sql`nextval('sync_seq')` }).where(eq(practiceRecords.id, input.id));
    else await tx.insert(practiceRecords).values({ id: input.id, ownerId: input.ownerId, ...row });
  });
}
