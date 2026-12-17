import type { FastifyInstance } from "fastify";
import { and, desc, eq, inArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Gender } from "@rx/shared";
import { auditLog, patients, phoneAccounts, staffUsers } from "../db/schema.js";
import { patient, patientOnly } from "../lib/auth.js";
import { notFound } from "../lib/errors.js";
import { takeSyncLock } from "../lib/syncLock.js";
import { ageOf } from "../services/patients.js";
import { loadPrescriptions, patientAllergies } from "../services/prescriptions.js";

/** Patient portal: everything is scoped to the logged-in phone account. */
export default async function meRoutes(app: FastifyInstance) {
  const { db } = app;
  const pre = { preHandler: patientOnly };

  async function ownProfile(accountId: string, id: string) {
    const [p] = await db.select().from(patients).where(and(eq(patients.id, id), eq(patients.accountId, accountId)));
    if (!p) throw notFound("Profile");
    return p;
  }

  app.get("/me/profiles", pre, async (req) => {
    const { accountId } = patient(req);
    const [acct] = await db.select().from(phoneAccounts).where(eq(phoneAccounts.id, accountId));
    const list = await db.select().from(patients).where(eq(patients.accountId, accountId));
    return { phone: acct?.phone, profiles: list.map((p) => ({ id: p.id, name: p.name, gender: p.gender, age: ageOf(p) })) };
  });

  app.post("/me/profiles", pre, async (req) => {
    const body = z.object({ name: z.string().min(1).max(120), gender: Gender, dateOfBirth: z.string().date().optional() }).parse(req.body);
    const id = randomUUID();
    await db.transaction(async (tx) => {
      await takeSyncLock(tx);
      await tx.insert(patients).values({ id, accountId: patient(req).accountId, ...body });
    });
    return { id };
  });

  app.get("/me/profiles/:id/prescriptions", pre, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    await ownProfile(patient(req).accountId, id);
    return { prescriptions: await loadPrescriptions(db, { patientId: id }), allergies: await patientAllergies(db, id) };
  });

  /** Which doctor opened the record, and when. */
  app.get("/me/access-log", pre, async (req) => {
    const rows = await db.select({ action: auditLog.action, at: auditLog.createdAt, doctorName: staffUsers.name, meta: auditLog.meta })
      .from(auditLog).leftJoin(staffUsers, eq(staffUsers.id, auditLog.actorId))
      .where(and(eq(auditLog.accountId, patient(req).accountId), inArray(auditLog.action,
        ["patient.history.view", "patient.summary.view", "grant.otp", "grant.qr", "grant.emergency", "rx.create"])))
      .orderBy(desc(auditLog.createdAt)).limit(100);
    return { entries: rows };
  });

  /** Short-lived QR the patient shows a new doctor to share their full history. */
  app.get("/me/qr", pre, async (req) => ({
    qrToken: app.jwt.sign({ kind: "qr", accountId: patient(req).accountId }, { expiresIn: "5m" }),
    expiresInSeconds: 300,
  }));
}
