import { sql } from "drizzle-orm";

/**
 * Every transaction that writes a synced row takes this lock first.
 * Then server_seq values are handed out in commit order, so a device that pulls
 * "everything after N" can never miss a row that commits later with a smaller number.
 * Write volume (prescriptions) is low, so one lock is fine for the MVP.
 */
export async function takeSyncLock(tx: { execute: (q: ReturnType<typeof sql>) => Promise<unknown> }) {
  await tx.execute(sql`select pg_advisory_xact_lock(7340001)`);
}
