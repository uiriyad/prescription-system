// Sample data for development and the demo only. Brand names are placeholders, not real products.
import { db, sql } from "./client.js";
import { eq } from "drizzle-orm";
import { hashPassword } from "../lib/password.js";
import { assistantDoctors, clinics, doctorProfiles, generics, medicines, staffUsers } from "./schema.js";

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

const [clinic] = (await db.select().from(clinics).limit(1)).length
  ? await db.select().from(clinics).limit(1)
  : await db.insert(clinics).values({ name: "Demo Diagnostic Centre", address: "Dhaka" }).returning();

// Demo logins (password "demo1234"). Sample people only.
const pw = await hashPassword("demo1234");
const staff = [
  { phone: "+8801700000001", name: "Dr. Demo Rahman", role: "doctor" as const, bmdc: "A-00001", specialty: "Medicine" },
  { phone: "+8801700000002", name: "Dr. Demo Akter", role: "doctor" as const, bmdc: "A-00002", specialty: "Paediatrics" },
  { phone: "+8801700000003", name: "Demo Assistant", role: "assistant" as const },
];
const ids: Record<string, string> = {};
for (const s of staff) {
  await db.insert(staffUsers).values({ phone: s.phone, name: s.name, role: s.role, passwordHash: pw, clinicId: clinic!.id }).onConflictDoNothing();
  const [u] = await db.select().from(staffUsers).where(eq(staffUsers.phone, s.phone));
  ids[s.phone] = u!.id;
  if (s.role === "doctor") await db.insert(doctorProfiles).values({ userId: u!.id, bmdcNo: s.bmdc!, specialty: s.specialty, degrees: "MBBS" }).onConflictDoNothing();
}
await db.insert(assistantDoctors).values({ assistantId: ids["+8801700000003"]!, doctorId: ids["+8801700000001"]! }).onConflictDoNothing();
const already = await db.select().from(medicines).limit(1);
for (const [genericName, brands] of already.length ? [] : sample) {
  const [g] = await db.insert(generics).values({ name: genericName })
    .onConflictDoUpdate({ target: generics.name, set: { name: genericName } }).returning();
  for (const [brandName, strength, form] of brands) {
    await db.insert(medicines).values({ brandName, strength, form, genericId: g!.id });
  }
}
console.log("seeded");
await sql.end();
