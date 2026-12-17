import type { FastifyInstance } from "fastify";
import { and, eq, notInArray } from "drizzle-orm";
import { z } from "zod";
import { AllergyInput, PatientInput, Phone } from "@rx/shared";
import { conditions, phoneAccounts, patients, prescriptions } from "../db/schema.js";
import { audit } from "../lib/audit.js";
import { staff, staffOnly } from "../lib/auth.js";
import { getPatient, hasGrant, ownDoctorIds } from "../services/access.js";
import { addAllergy, ageOf, upsertPatient } from "../services/patients.js";
import { loadPrescriptions, patientAllergies } from "../services/prescriptions.js";

export default async function patientRoutes(app: FastifyInstance) {
  const { db } = app;
  const anyStaff = { preHandler: staffOnly("doctor", "assistant") };

  /** Who is on this number? Name, age and gender only. Creates nothing. */
  app.get("/patients/lookup", anyStaff, async (req) => {
    const { phone } = z.object({ phone: Phone }).parse(req.query);
    const [acct] = await db.select().from(phoneAccounts).where(eq(phoneAccounts.phone, phone));
    if (!acct) return { phone, profiles: [] };
    const list = await db.select().from(patients).where(eq(patients.accountId, acct.id));
    return { phone, profiles: list.map((p) => ({ id: p.id, name: p.name, gender: p.gender, age: ageOf(p) })) };
  });

  app.post("/patients", anyStaff, async (req) => upsertPatient(db, PatientInput.parse(req.body), staff(req).sub));

  app.post("/patients/:id/allergies", anyStaff, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    return addAllergy(db, AllergyInput.parse({ ...(req.body as object), patientId: id }), staff(req).sub);
  });

  app.post("/patients/:id/conditions", anyStaff, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ id: z.string().uuid(), name: z.string().min(1), since: z.string().date().optional() }).parse(req.body);
    await getPatient(db, id);
    await db.insert(conditions).values({ ...body, patientId: id, recordedBy: staff(req).sub }).onConflictDoNothing();
    return { id: body.id };
  });

  /**
   * One-page summary. Allergies and chronic conditions are always shown (safety).
   * Prescriptions: this doctor's own always; other doctors' only with a valid access grant.
   */
  app.get("/patients/:id/summary", anyStaff, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const user = staff(req);
    const p = await getPatient(db, id);
    const mine = await ownDoctorIds(db, user);
    const full = await hasGrant(db, mine, p.accountId);
    const rx = await loadPrescriptions(db, { patientId: id, doctorIds: full ? undefined : mine });
    const hidden = full ? 0 : (await db.select({ id: prescriptions.id }).from(prescriptions)
      .where(and(eq(prescriptions.patientId, id), mine.length ? notInArray(prescriptions.doctorId, mine) : undefined))).length;
    await audit(db, { actorType: "staff", actorId: user.sub, action: full ? "patient.history.view" : "patient.summary.view", accountId: p.accountId, patientId: id, ip: req.ip });

    const active = rx.flatMap((r) => r.items
      .filter((i) => i.durationDays == null || new Date(r.clientCreatedAt).getTime() + i.durationDays * 86_400_000 > Date.now())
      .map((i) => ({ ...i, prescribedAt: r.clientCreatedAt, doctorName: r.doctorName })));
    return {
      patient: { id: p.id, name: p.name, gender: p.gender, age: ageOf(p) },
      allergies: await patientAllergies(db, id),
      conditions: await db.select().from(conditions).where(eq(conditions.patientId, id)),
      fullHistory: full,
      hiddenPrescriptions: hidden,
      activeMedicines: active,
      lastVisit: rx[0] ?? null,
      prescriptions: rx,
    };
  });
}
