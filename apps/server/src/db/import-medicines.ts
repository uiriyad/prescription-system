import { db, sql } from "./client.js";
import { importMedicines } from "./importMedicines.js";

console.log(await importMedicines(db, process.argv[2]));
await sql.end();
