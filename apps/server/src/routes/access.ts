import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { accessGrants, phoneAccounts, staffUsers } from "../db/schema.js";
import { audit } from "../lib/audit.js";
import { staff, staffOnly, type AnyToken } from "../lib/auth.js";
import { env } from "../lib/env.js";
import { ApiError } from "../lib/errors.js";
import { createOtp, verifyOtp } from "../lib/otp.js";
import { sms } from "../lib/sms.js";
import { getPatient } from "../services/access.js";

const HOUR = 3600_000;

export default async function accessRoutes(app: FastifyInstance) {
  const { db } = app;
  const doctorOnly = { preHandler: staffOnly("doctor") };

  async function phoneOf(patientId: string) {
    const p = await getPatient(db, patientId);
    const [acct] = await db.select().from(phoneAccounts).where(eq(phoneAccounts.id, p.accountId));
    return { patient: p, phone: acct!.phone };
  }
  async function grant(doctorId: string, accountId: string, via: "otp" | "qr" | "emergency", hours: number, reason?: string) {
    const expiresAt = new Date(Date.now() + hours * HOUR);
    await db.insert(accessGrants).values({ accountId, doctorId, via, reason, expiresAt });
    return { granted: true, expiresAt };
  }

  app.post("/access/request-otp", doctorOnly, async (req) => {
    const { patientId } = z.object({ patientId: z.string().uuid() }).parse(req.body);
    const user = staff(req);
    const { phone } = await phoneOf(patientId);
    const [doc] = await db.select({ name: staffUsers.name }).from(staffUsers).where(eq(staffUsers.id, user.sub));
    const code = await createOtp(db, phone, "record_access", user.sub);
    await sms.send(phone, `${doc?.name ?? "A doctor"} wants to see your full prescription history. Code: ${code}. Share it only if you are with this doctor.`);
    return env.otpEcho ? { sent: true, devCode: code } : { sent: true };
  });

  app.post("/access/verify", doctorOnly, async (req) => {
    const body = z.object({ patientId: z.string().uuid(), code: z.string().min(4).max(8) }).parse(req.body);
    const user = staff(req);
    const { patient, phone } = await phoneOf(body.patientId);
    await verifyOtp(db, phone, "record_access", body.code, user.sub);
    await audit(db, { actorType: "staff", actorId: user.sub, action: "grant.otp", accountId: patient.accountId, patientId: patient.id, ip: req.ip });
    return grant(user.sub, patient.accountId, "otp", 24);
  });

  /** The patient shows a QR from the portal; the doctor's app scans it. */
  app.post("/access/qr", doctorOnly, async (req) => {
    const { qrToken } = z.object({ qrToken: z.string() }).parse(req.body);
    let t: AnyToken;
    try { t = app.jwt.verify<AnyToken>(qrToken); } catch { throw new ApiError(400, "QR_INVALID", "This QR code has expired. Ask the patient to refresh it."); }
    if (t.kind !== "qr") throw new ApiError(400, "QR_INVALID", "Not a patient QR code");
    const user = staff(req);
    await audit(db, { actorType: "staff", actorId: user.sub, action: "grant.qr", accountId: t.accountId, ip: req.ip });
    return { ...(await grant(user.sub, t.accountId, "qr", 24)), accountId: t.accountId };
  });

  /** Emergency: no OTP, but a reason is required, the patient gets an SMS and it is audited. */
  app.post("/access/emergency", doctorOnly, async (req) => {
    const body = z.object({ patientId: z.string().uuid(), reason: z.string().min(10).max(500) }).parse(req.body);
    const user = staff(req);
    const { patient, phone } = await phoneOf(body.patientId);
    const [doc] = await db.select({ name: staffUsers.name }).from(staffUsers).where(eq(staffUsers.id, user.sub));
    await audit(db, { actorType: "staff", actorId: user.sub, action: "grant.emergency", accountId: patient.accountId, patientId: patient.id, meta: { reason: body.reason }, ip: req.ip });
    await sms.send(phone, `Emergency access: ${doc?.name ?? "A doctor"} opened ${patient.name}'s prescription history. Reason: ${body.reason}`);
    return grant(user.sub, patient.accountId, "emergency", 2, body.reason);
  });
}
