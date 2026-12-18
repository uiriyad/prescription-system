import type { FastifyInstance } from "fastify";
import { and, asc, eq, getTableColumns, gt, inArray, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { SyncPush } from "@rx/shared";
import { allergies, conditions, devices, generics, medicines, patients, phoneAccounts, practiceRecords, prescriptions } from "../db/schema.js";
import { staff, staffOnly } from "../lib/auth.js";
import { ApiError } from "../lib/errors.js";
import { teamIds } from "../services/access.js";
import { addAllergy, upsertPatient } from "../services/patients.js";
import { attachItems, savePrescription } from "../services/prescriptions.js";
import { savePractice } from "../services/practice.js";
import { permissionsOf, requirePermission } from "../services/permissions.js";

export default async function syncRoutes(app: FastifyInstance) {
  const { db } = app;
  const pre = { preHandler: staffOnly("doctor", "assistant") };

  async function registerDevice(id: string, userId: string, patch: Partial<typeof devices.$inferInsert>) {
    await db.insert(devices).values({ id, userId, ...patch }).onConflictDoUpdate({ target: devices.id, set: patch });
  }

  /** Uploads the device's outbox in order. Each change is saved on its own; a retry of a saved change is acknowledged. */
  app.post("/sync/push", pre, async (req) => {
    const body = SyncPush.parse(req.body);
    const user = staff(req);
    await registerDevice(body.deviceId, user.sub, { lastPushAt: new Date() });
    const results = [];
    for (const change of body.changes) {
      const id = change.data.id;
      try {
        if (change.type === "patient") { await requirePermission(db, user, "serial"); await upsertPatient(db, change.data, user.sub); }
        else if (change.type === "allergy") await addAllergy(db, change.data, user.sub);
        else if (change.type === "practice") await savePractice(db, change.data, user);
        else {
          if (user.role !== "doctor") throw new ApiError(403, "FORBIDDEN", "Only a doctor can save a prescription");
          await savePrescription(db, change.data, user.sub, { deviceId: body.deviceId, clinicId: user.clinicId, ip: req.ip });
        }
        results.push({ type: change.type, id, status: "ok" as const });
      } catch (e) {
        const err = e instanceof ApiError ? e : new ApiError(500, "INTERNAL", "Could not save");
        if (!(e instanceof ApiError)) req.log.error(e);
        results.push({ type: change.type, id, status: "error" as const, code: err.code, message: err.message, details: err.details });
      }
    }
    return { results };
  });

  /**
   * Everything this user may hold offline that changed after the cursor.
   * Each table is read up to `limit` rows; if any table is cut off, all tables are cut at the same
   * server_seq so the next pull continues without gaps.
   */
  app.get("/sync/pull", pre, async (req) => {
    const q = z.object({ after: z.coerce.number().int().min(0).default(0), limit: z.coerce.number().int().min(1).max(5000).default(500), deviceId: z.string().uuid().optional() }).parse(req.query);
    const user = staff(req);
    const team = await teamIds(db, user);
    const seen = sql`select patient_id from ${prescriptions} where ${inArray(prescriptions.doctorId, team)}`;
    const inScope: SQL = or(inArray(patients.createdByStaffId, team), sql`${patients.id} in (${seen})`)!;
    const scopedPatientIds = sql`select ${patients.id} from ${patients} where ${inScope}`;

    const [pts, rxs, alg, cnd, gen, med, prc] = await Promise.all([
      db.select({ ...getTableColumns(patients), phone: phoneAccounts.phone }).from(patients)
        .innerJoin(phoneAccounts, eq(phoneAccounts.id, patients.accountId))
        .where(and(gt(patients.serverSeq, q.after), inScope)).orderBy(asc(patients.serverSeq)).limit(q.limit),
      db.select().from(prescriptions).where(and(gt(prescriptions.serverSeq, q.after), inArray(prescriptions.doctorId, team)))
        .orderBy(asc(prescriptions.serverSeq)).limit(q.limit),
      db.select().from(allergies).where(and(gt(allergies.serverSeq, q.after), sql`${allergies.patientId} in (${scopedPatientIds})`))
        .orderBy(asc(allergies.serverSeq)).limit(q.limit),
      db.select().from(conditions).where(and(gt(conditions.serverSeq, q.after), sql`${conditions.patientId} in (${scopedPatientIds})`))
        .orderBy(asc(conditions.serverSeq)).limit(q.limit),
      db.select().from(generics).where(gt(generics.serverSeq, q.after)).orderBy(asc(generics.serverSeq)).limit(q.limit),
      db.select().from(medicines).where(gt(medicines.serverSeq, q.after)).orderBy(asc(medicines.serverSeq)).limit(q.limit),
      db.select().from(practiceRecords).where(and(gt(practiceRecords.serverSeq, q.after), inArray(practiceRecords.ownerId, team)))
        .orderBy(asc(practiceRecords.serverSeq)).limit(q.limit),
    ]);

    const tables = [pts, rxs, alg, cnd, gen, med, prc] as { serverSeq: number }[][];
    const full = tables.filter((t) => t.length === q.limit);
    const cap = full.length ? Math.min(...full.map((t) => t[t.length - 1]!.serverSeq)) : Infinity;
    const cut = <T extends { serverSeq: number }>(rows: T[]) => rows.filter((r) => r.serverSeq <= cap);
    const all = tables.flat().filter((r) => r.serverSeq <= cap);
    const nextAfter = full.length ? cap : Math.max(q.after, ...all.map((r) => r.serverSeq));
    if (q.deviceId) await registerDevice(q.deviceId, user.sub, { lastPullSeq: nextAfter });

    return {
      patients: cut(pts), prescriptions: await attachItems(db, cut(rxs)), allergies: cut(alg), conditions: cut(cnd),
      generics: cut(gen), medicines: cut(med), practice: cut(prc), nextAfter, hasMore: full.length > 0,
      // Changes only if the server's data was rebuilt from scratch (the online demo on each deploy): devices then start over.
      permissions: await permissionsOf(db, user),
      epoch: process.env.SYNC_EPOCH ?? process.env.VERCEL_DEPLOYMENT_ID ?? "1",
    };
  });
}
