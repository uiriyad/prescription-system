import type { FastifyReply, FastifyRequest } from "fastify";
import { ApiError, forbidden } from "./errors.js";

export type StaffRole = "doctor" | "assistant" | "clinic_admin" | "super_admin";
export interface StaffToken { kind: "staff"; sub: string; role: StaffRole; clinicId: string | null }
export interface PatientToken { kind: "patient"; accountId: string }
export interface QrToken { kind: "qr"; accountId: string }
export type AnyToken = StaffToken | PatientToken | QrToken;

declare module "@fastify/jwt" {
  interface FastifyJWT { payload: AnyToken; user: AnyToken }
}

async function verify(req: FastifyRequest) {
  try { await req.jwtVerify(); } catch { throw new ApiError(401, "UNAUTHORIZED", "Please log in"); }
}

export function staffOnly(...roles: StaffRole[]) {
  return async (req: FastifyRequest, _reply: FastifyReply) => {
    await verify(req);
    const u = req.user;
    if (u.kind !== "staff") throw forbidden();
    if (roles.length && !roles.includes(u.role)) throw forbidden();
  };
}
export async function patientOnly(req: FastifyRequest) {
  await verify(req);
  if (req.user.kind !== "patient") throw forbidden();
}
export const staff = (req: FastifyRequest) => req.user as StaffToken;
export const patient = (req: FastifyRequest) => req.user as PatientToken;
