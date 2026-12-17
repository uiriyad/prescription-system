import type { Db } from "../db/client.js";
import { auditLog } from "../db/schema.js";

export interface AuditEntry {
  actorType: "staff" | "patient" | "system";
  actorId?: string | null;
  action: string;
  accountId?: string | null;
  patientId?: string | null;
  meta?: Record<string, unknown>;
  ip?: string;
}
export async function audit(db: Pick<Db, "insert">, e: AuditEntry) {
  await db.insert(auditLog).values({ ...e, meta: e.meta ?? {} });
}
