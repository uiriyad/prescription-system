// Sample data for development and the demo only. Brand names are placeholders, not real products.
import { db, sql } from "./client.js";
import { clinics, generics, medicines } from "./schema.js";

const sample: Array<[generic: string, brands: Array<[string, string, string]>]> = [
  ["Paracetamol", [["Demo-Para", "500 mg", "tablet"], ["Demo-Para Syrup", "120 mg/5 ml", "syrup"]]],
  ["Amoxicillin", [["Demo-Amox", "500 mg", "capsule"]]],
  ["Omeprazole", [["Demo-Ome", "20 mg", "capsule"]]],
  ["Metformin", [["Demo-Met", "500 mg", "tablet"]]],
  ["Amlodipine", [["Demo-Amlo", "5 mg", "tablet"]]],
  ["Cetirizine", [["Demo-Cet", "10 mg", "tablet"]]],
  ["Azithromycin", [["Demo-Azi", "500 mg", "tablet"]]],
  ["Ibuprofen", [["Demo-Ibu", "400 mg", "tablet"]]],
];

await db.insert(clinics).values({ name: "Demo Diagnostic Centre", address: "Dhaka" }).onConflictDoNothing();
for (const [genericName, brands] of sample) {
  const [g] = await db.insert(generics).values({ name: genericName })
    .onConflictDoUpdate({ target: generics.name, set: { name: genericName } }).returning();
  for (const [brandName, strength, form] of brands) {
    await db.insert(medicines).values({ brandName, strength, form, genericId: g!.id });
  }
}
console.log("seeded");
await sql.end();
