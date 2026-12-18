/**
 * Online demo (Vercel): the real API on an in-memory PostgreSQL (PGlite), filled with sample data at start.
 * Nothing is stored permanently, so no real patient data can end up outside Bangladesh.
 * Data resets whenever the function restarts.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "../db/schema.js";
import type { Db } from "../db/client.js";

process.env.DEMO ??= "1";
process.env.OTP_ECHO ??= "true"; // demo shows the OTP on screen instead of sending SMS
process.env.MEDICINES_FILE ??= new URL("./dgda-medicines.json.gz", import.meta.url).pathname;

let ready: Promise<(req: IncomingMessage, res: ServerResponse) => void> | undefined;

async function boot() {
  const pg = new PGlite();
  const pdb = drizzle(pg, { schema });
  await migrate(pdb, { migrationsFolder: process.env.MIGRATIONS_DIR ?? new URL("./drizzle", import.meta.url).pathname });
  const db = pdb as unknown as Db;
  const { seedBase, seedDemoPatients, seedDemoPractice } = await import("../db/seedData.js");
  const ids = await seedBase(db);
  await seedDemoPatients(db, ids);
  await seedDemoPractice(db, ids);
  const { buildApp } = await import("../app.js");
  const app = await buildApp({ db, logger: false });
  await app.ready();
  return (req: IncomingMessage, res: ServerResponse) => { app.server.emit("request", req, res); };
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  ready ??= boot();
  (await ready)(req, res);
}
