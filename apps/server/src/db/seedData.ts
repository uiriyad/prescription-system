// Sample data for development and the demo only. Brand names and people are placeholders, not real.
import { eq } from "drizzle-orm";
import type { Db } from "./client.js";
import { hashPassword } from "../lib/password.js";
import { assistantDoctors, clinics, doctorProfiles, generics, medicines, staffUsers } from "./schema.js";
import { addAllergy, upsertPatient } from "../services/patients.js";
import { savePrescription } from "../services/prescriptions.js";
import { importMedicines } from "./importMedicines.js";
import { stableId } from "../lib/stableId.js";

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

/** Clinic, demo logins (password "demo1234") and the medicine list. Safe to run twice. */
export async function seedBase(db: Db) {
  const [clinic] = (await db.select().from(clinics).limit(1)).length
    ? await db.select().from(clinics).limit(1)
    : await db.insert(clinics).values({ id: stableId("clinic", "demo"), name: "Demo Diagnostic Centre", address: "Dhaka" }).returning();

  // Demo logins (password "demo1234"). Sample people only.
  const pw = await hashPassword("demo1234");
  const staff = [
    { phone: "+8801700000001", name: "Dr. Demo Rahman", role: "doctor" as const, bmdc: "A-00001", specialty: "Medicine" },
    { phone: "+8801700000002", name: "Dr. Demo Akter", role: "doctor" as const, bmdc: "A-00002", specialty: "Paediatrics" },
    { phone: "+8801700000003", name: "Demo Assistant", role: "assistant" as const },
  ];
  const ids: Record<string, string> = {};
  for (const s of staff) {
    await db.insert(staffUsers).values({ id: stableId("staff", s.phone), phone: s.phone, name: s.name, role: s.role, passwordHash: pw, clinicId: clinic!.id }).onConflictDoNothing();
    const [u] = await db.select().from(staffUsers).where(eq(staffUsers.phone, s.phone));
    ids[s.phone] = u!.id;
    if (s.role === "doctor") await db.insert(doctorProfiles).values({ userId: u!.id, bmdcNo: s.bmdc!, specialty: s.specialty, degrees: "MBBS" }).onConflictDoNothing();
  }
  await db.insert(assistantDoctors).values({ assistantId: ids["+8801700000003"]!, doctorId: ids["+8801700000001"]! }).onConflictDoNothing();
  // The full DGDA list when the data file is there; otherwise a few placeholder medicines.
  const imported = await importMedicines(db);
  const already = await db.select().from(medicines).limit(1);
  for (const [genericName, brands] of imported.medicines || already.length ? [] : sample) {
    const [g] = await db.insert(generics).values({ name: genericName })
      .onConflictDoUpdate({ target: generics.name, set: { name: genericName } }).returning();
    for (const [brandName, strength, form] of brands) {
      await db.insert(medicines).values({ brandName, strength, form, genericId: g!.id });
    }
  }
  return ids;
}

/** Extra sample patients with history, for the online demo. */
export async function seedDemoPatients(db: Db, ids: Record<string, string>) {
  const g = new Map((await db.select().from(generics)).map((x) => [x.name, x.id]));
  // A typical tablet brand for each generic (first alphabetically) so the demo shows real names.
  const m = new Map<string, { id: string; brand: string }>();
  for (const x of await db.select().from(medicines).orderBy(medicines.brandName)) {
    if (!m.has(x.genericId) && (x.form ?? "").toLowerCase().includes("tablet") || (!m.has(x.genericId) && (x.form ?? "").toLowerCase().includes("capsule")))
      m.set(x.genericId, { id: x.id, brand: [x.brandName, x.strength].filter(Boolean).join(" ") });
  }
  const drA = ids["+8801700000001"]!, drB = ids["+8801700000002"]!;
  let n = 0;
  const sid = () => stableId("demo", String(n++));
  const item = (generic: string, fallbackBrand: string, dose: string, days: number | null) => {
    const med = m.get(g.get(generic)!);
    return { id: sid(), medicineId: med?.id ?? null, genericId: g.get(generic)!, brandText: med?.brand ?? fallbackBrand, dose, timing: "after_food" as const, durationDays: days };
  };
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  const karim = "11111111-1111-4111-8111-111111111111", nasrin = "22222222-2222-4222-8222-222222222222";
  await upsertPatient(db, { id: karim, phone: "+8801811000001", name: "Karim Uddin", gender: "male", ageYears: 52 }, drA);
  await upsertPatient(db, { id: nasrin, phone: "+8801811000001", name: "Nasrin Akter", gender: "female", ageYears: 46 }, drB);
  await addAllergy(db, { id: sid(), patientId: karim, genericId: g.get("Amoxicillin")!, reaction: "Skin rash and itching", severity: "severe" }, drB);
  await savePrescription(db, { id: sid(), patientId: karim, clientCreatedAt: daysAgo(60), complaints: "Thirst, frequent urination", diagnosis: "Type 2 diabetes", advice: "নিয়মিত হাঁটবেন। মিষ্টি খাবার এড়িয়ে চলুন।", tests: ["HbA1c", "Lipid profile"], followUpDate: null, vitals: { bpSystolic: 140, bpDiastolic: 90 }, items: [item("Metformin", "Demo-Met 500 mg", "1+0+1", null), item("Amlodipine", "Demo-Amlo 5 mg", "0+0+1", null)] }, drB);
  await savePrescription(db, { id: sid(), patientId: karim, clientCreatedAt: daysAgo(12), complaints: "Fever, cough 4 days", diagnosis: "Upper respiratory tract infection", advice: "প্রচুর পানি পান করবেন।", tests: ["CBC"], followUpDate: null, vitals: { tempF: 101 }, items: [item("Paracetamol", "Demo-Para 500 mg", "1+1+1", 5), item("Azithromycin", "Demo-Azi 500 mg", "1+0+0", 3)] }, drA);
  await savePrescription(db, { id: sid(), patientId: nasrin, clientCreatedAt: daysAgo(20), complaints: "Burning in stomach", diagnosis: "Gastritis", advice: "সময়মতো খাবার খাবেন।", tests: [], followUpDate: null, vitals: {}, items: [item("Omeprazole", "Demo-Ome 20 mg", "1+0+1", 14)] }, drB);
}
