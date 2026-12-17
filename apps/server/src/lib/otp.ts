import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { otpCodes } from "../db/schema.js";
import { env } from "./env.js";
import { ApiError } from "./errors.js";

const TTL_MS = 5 * 60_000;
const MAX_ATTEMPTS = 5;
const MAX_PER_10_MIN = 3;
type Purpose = "patient_login" | "record_access";

const hash = (phone: string, purpose: Purpose, code: string) =>
  createHmac("sha256", env.otpSecret).update(`${phone}:${purpose}:${code}`).digest("hex");

/** Creates an OTP and returns the plain code (to send by SMS). Rate-limited per phone. */
export async function createOtp(db: Db, phone: string, purpose: Purpose, staffId?: string): Promise<string> {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(otpCodes)
    .where(and(eq(otpCodes.phone, phone), eq(otpCodes.purpose, purpose), gt(otpCodes.createdAt, new Date(Date.now() - 10 * 60_000))));
  if ((row?.n ?? 0) >= MAX_PER_10_MIN) throw new ApiError(429, "RATE_LIMITED", "Too many codes requested. Try again in 10 minutes.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.insert(otpCodes).values({
    phone, purpose, codeHash: hash(phone, purpose, code), requestedByStaffId: staffId,
    expiresAt: new Date(Date.now() + TTL_MS),
  });
  return code;
}

/**
 * Checks the latest open OTP for this phone and purpose. Consumes it on success unless `consume` is false,
 * in which case the caller must call consumeOtp with the returned id.
 */
export async function verifyOtp(db: Db, phone: string, purpose: Purpose, code: string, staffId?: string, consume = true): Promise<string> {
  const [otp] = await db.select().from(otpCodes)
    .where(and(eq(otpCodes.phone, phone), eq(otpCodes.purpose, purpose), isNull(otpCodes.consumedAt), gt(otpCodes.expiresAt, new Date())))
    .orderBy(desc(otpCodes.createdAt)).limit(1);
  const invalid = new ApiError(400, "OTP_INVALID", "The code is wrong or has expired");
  if (!otp || otp.attempts >= MAX_ATTEMPTS) throw invalid;
  if (staffId && otp.requestedByStaffId !== staffId) throw invalid;
  const ok = timingSafeEqual(Buffer.from(otp.codeHash), Buffer.from(hash(phone, purpose, code.trim())));
  if (!ok) {
    await db.update(otpCodes).set({ attempts: otp.attempts + 1 }).where(eq(otpCodes.id, otp.id));
    throw invalid;
  }
  if (consume) await consumeOtp(db, otp.id);
  return otp.id;
}
export async function consumeOtp(db: Db, id: string) {
  await db.update(otpCodes).set({ consumedAt: new Date() }).where(eq(otpCodes.id, id));
}
