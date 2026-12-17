export const env = {
  port: Number(process.env.PORT ?? 4000),
  jwtSecret: process.env.JWT_SECRET ?? "dev-only-secret-change-me",
  otpSecret: process.env.OTP_SECRET ?? "dev-only-otp-secret",
  /** Demo/dev only: return the OTP in the API response instead of needing a real SMS. Never set in production. */
  otpEcho: process.env.OTP_ECHO === "true",
  corsOrigin: process.env.CORS_ORIGIN ?? true,
};
if (process.env.NODE_ENV === "production" && env.jwtSecret.startsWith("dev-only")) {
  throw new Error("JWT_SECRET must be set in production");
}
