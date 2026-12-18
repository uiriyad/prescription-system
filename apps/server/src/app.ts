import Fastify from "fastify";
import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import { ZodError } from "zod";
import { db as defaultDb, type Db } from "./db/client.js";
import { env } from "./lib/env.js";
import { ApiError } from "./lib/errors.js";
import accessRoutes from "./routes/access.js";
import authRoutes from "./routes/auth.js";
import extraRoutes from "./routes/extras.js";
import medicineRoutes from "./routes/medicines.js";
import meRoutes from "./routes/me.js";
import patientRoutes from "./routes/patients.js";
import prescriptionRoutes from "./routes/prescriptions.js";
import syncRoutes from "./routes/sync.js";

declare module "fastify" { interface FastifyInstance { db: Db } }

export async function buildApp(opts: { db?: Db; logger?: boolean } = {}) {
  const app = Fastify({ logger: opts.logger ?? process.env.LOG === "1", bodyLimit: 2 * 1024 * 1024 });
  app.decorate("db", opts.db ?? defaultDb);
  await app.register(cors, { origin: env.corsOrigin });
  await app.register(jwt, { secret: env.jwtSecret });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ZodError) {
      return reply.code(400).send({ error: { code: "VALIDATION", message: "Invalid input", details: err.issues } });
    }
    if (err instanceof ApiError) {
      return reply.code(err.status).send({ error: { code: err.code, message: err.message, details: err.details } });
    }
    req.log.error(err);
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    return reply.code(status).send({ error: { code: status === 500 ? "INTERNAL" : "BAD_REQUEST", message: status === 500 ? "Something went wrong" : (err as Error).message } });
  });

  app.get("/health", async () => ({ ok: true }));
  await app.register(async (api) => {
    for (const r of [authRoutes, patientRoutes, prescriptionRoutes, accessRoutes, syncRoutes, meRoutes, medicineRoutes, extraRoutes]) await api.register(r);
  }, { prefix: "/api/v1" });
  return app;
}
