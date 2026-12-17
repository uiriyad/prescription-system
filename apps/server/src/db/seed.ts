import { db, sql } from "./client.js";
import { seedBase } from "./seedData.js";

await seedBase(db);
console.log("seeded");
await sql.end();
