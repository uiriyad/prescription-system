import { db, sql } from "./client.js";
import { seedBase, seedDemoPatients, seedDemoPractice } from "./seedData.js";

const ids = await seedBase(db);
// `pnpm db:seed --demo` adds the sample patients, queue and chambers used by the online demo.
if (process.argv.includes("--demo")) { await seedDemoPatients(db, ids); await seedDemoPractice(db, ids); }
console.log("seeded");
await sql.end();
