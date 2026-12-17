import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { PrescriptionInput } from "@rx/shared";
import { prescriptions } from "../db/schema.js";
import { staff, staffOnly } from "../lib/auth.js";
import { forbidden, notFound } from "../lib/errors.js";
import { getPatient, hasGrant, ownDoctorIds } from "../services/access.js";
import { allergyAlerts, attachItems, savePrescription } from "../services/prescriptions.js";

export default async function prescriptionRoutes(app: FastifyInstance) {
  const { db } = app;

  app.post("/prescriptions", { preHandler: staffOnly("doctor") }, async (req, reply) => {
    const user = staff(req);
    const result = await savePrescription(db, PrescriptionInput.parse(req.body), user.sub, { clinicId: user.clinicId, ip: req.ip });
    reply.code(result.duplicate ? 200 : 201);
    return result;
  });

  /** Live allergy check while the doctor types. */
  app.post("/prescriptions/check", { preHandler: staffOnly("doctor", "assistant") }, async (req) => {
    const body = z.object({
      patientId: z.string().uuid(),
      items: z.array(z.object({ genericId: z.string().uuid(), brandText: z.string().optional(), allergyOverrideReason: z.string().optional() })),
    }).parse(req.body);
    return { alerts: await allergyAlerts(db, body.patientId, body.items) };
  });

  app.get("/prescriptions/:id", { preHandler: staffOnly("doctor", "assistant") }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const [rx] = await db.select().from(prescriptions).where(eq(prescriptions.id, id));
    if (!rx) throw notFound("Prescription");
    const mine = await ownDoctorIds(db, staff(req));
    if (!mine.includes(rx.doctorId)) {
      const p = await getPatient(db, rx.patientId);
      if (!(await hasGrant(db, mine, p.accountId))) throw forbidden("Ask the patient for an OTP or QR to see other doctors' prescriptions");
    }
    return (await attachItems(db, [rx]))[0];
  });
}
