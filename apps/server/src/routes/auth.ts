import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { Phone } from "@rx/shared";
import { phoneAccounts, patients, staffUsers } from "../db/schema.js";
import { audit } from "../lib/audit.js";
import { env } from "../lib/env.js";
import { ApiError } from "../lib/errors.js";
import { consumeOtp, createOtp, verifyOtp } from "../lib/otp.js";
import { verifyPassword } from "../lib/password.js";
import { sms } from "../lib/sms.js";
import { ensureAccount, identityMatches } from "../services/patients.js";

const YEAR_MS = 365 * 24 * 3600_000;
import { permissionsOf } from "../services/permissions.js";

export default async function authRoutes(app: FastifyInstance) {
  const { db } = app;

  app.post("/auth/staff/login", async (req) => {
    const body = z.object({ phone: Phone, password: z.string().min(1) }).parse(req.body);
    const [user] = await db.select().from(staffUsers).where(eq(staffUsers.phone, body.phone));
    if (!user || !user.active || !(await verifyPassword(body.password, user.passwordHash))) {
      throw new ApiError(401, "UNAUTHORIZED", "Wrong phone number or password");
    }
    // TODO before launch: require a TOTP code for doctors and admins (column totp_secret is ready).
    await audit(db, { actorType: "staff", actorId: user.id, action: "staff.login", ip: req.ip });
    const token = app.jwt.sign({ kind: "staff", sub: user.id, role: user.role, clinicId: user.clinicId }, { expiresIn: "12h" });
    return { token, user: { id: user.id, name: user.name, role: user.role }, permissions: await permissionsOf(db, { kind: "staff", sub: user.id, role: user.role, clinicId: user.clinicId }) };
  });

  app.post("/auth/patient/otp", async (req) => {
    const { phone } = z.object({ phone: Phone }).parse(req.body);
    const code = await createOtp(db, phone, "patient_login");
    await sms.send(phone, `Your login code is ${code}. It expires in 5 minutes. Do not share it.`);
    return env.otpEcho ? { sent: true, devCode: code } : { sent: true };
  });

  app.post("/auth/patient/verify", async (req) => {
    const body = z.object({
      phone: Phone, code: z.string().min(4).max(8),
      name: z.string().optional(), birthYear: z.number().int().min(1900).max(2100).optional(),
    }).parse(req.body);
    // The code stays valid while we ask for name and birth year, so the patient does not need a new SMS.
    const otpId = await verifyOtp(db, body.phone, "patient_login", body.code, undefined, false);
    const acct = await ensureAccount(db, body.phone);
    const profiles = await db.select().from(patients).where(eq(patients.accountId, acct.id));

    // A number unused for a year may be a recycled SIM: ask who they are before showing records.
    const stale = !acct.verifiedAt || (acct.lastLoginAt && Date.now() - acct.lastLoginAt.getTime() > YEAR_MS);
    if (stale && profiles.length) {
      if (!body.name || !body.birthYear) {
        throw new ApiError(428, "IDENTITY_REQUIRED", "Enter the patient's name and birth year to continue");
      }
      if (!identityMatches(profiles, body.name, body.birthYear)) {
        await consumeOtp(db, otpId); // a wrong answer burns the code, so guessing needs a new SMS each time
        await audit(db, { actorType: "patient", action: "patient.identity_failed", accountId: acct.id, ip: req.ip });
        throw new ApiError(403, "IDENTITY_MISMATCH", "The name or birth year does not match our records. Please contact the clinic.");
      }
    }
    await consumeOtp(db, otpId);
    const now = new Date();
    await db.update(phoneAccounts).set({ verifiedAt: acct.verifiedAt ?? now, lastLoginAt: now }).where(eq(phoneAccounts.id, acct.id));
    await audit(db, { actorType: "patient", action: "patient.login", accountId: acct.id, ip: req.ip });
    return { token: app.jwt.sign({ kind: "patient", accountId: acct.id }, { expiresIn: "30d" }) };
  });
}
