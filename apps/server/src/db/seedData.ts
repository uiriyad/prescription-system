// Sample data for development and the demo only. Brand names and people are placeholders, not real.
import { eq } from "drizzle-orm";
import type { Db } from "./client.js";
import { hashPassword } from "../lib/password.js";
import { assistantDoctors, clinics, doctorProfiles, generics, medicines, practiceRecords, prescriptionItems, prescriptions, staffUsers } from "./schema.js";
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
    if (s.role === "doctor") await db.insert(doctorProfiles).values({ userId: u!.id, bmdcNo: s.bmdc!, specialty: s.specialty, degrees: "MBBS, FCPS", verifiedAt: new Date("2026-01-01") }).onConflictDoNothing();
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

/** Well-known brands make the demo read like a real chamber; any tablet or capsule is the fallback. */
const KNOWN = ["Napa", "Seclo", "Comet", "Amdocal", "Alatrol", "Zimax", "Losectil", "Osartil", "Motigut", "Comprid", "Moxacil", "Fexo", "Monas", "Atova", "Maxpro", "Ace"];
async function typicalBrands(db: Db) {
  const out = new Map<string, { id: string; brand: string; score: number }>();
  for (const x of await db.select().from(medicines).orderBy(medicines.brandName)) {
    const f = (x.form ?? "").toLowerCase();
    if (!f.includes("tablet") && !f.includes("capsule")) continue;
    const k = KNOWN.findIndex((b) => x.brandName.toLowerCase() === b.toLowerCase() || x.brandName.toLowerCase().startsWith(b.toLowerCase() + " "));
    const score = k >= 0 ? k : 999;
    const cur = out.get(x.genericId);
    if (cur && cur.score <= score) continue;
    const brand = x.strength && !x.brandName.includes(x.strength) ? `${x.brandName} ${x.strength}` : x.brandName;
    out.set(x.genericId, { id: x.id, brand, score });
  }
  return out;
}

/** Extra sample patients with history, for the online demo. */
export async function seedDemoPatients(db: Db, ids: Record<string, string>) {
  const g = new Map((await db.select().from(generics)).map((x) => [x.name, x.id]));
  // A typical tablet brand for each generic (first alphabetically) so the demo shows real names.
  const m = await typicalBrands(db);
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

/** A busy day for the demo doctor: chambers with fees, a queue, bookings, ready sets, chronic patients and a year of visits. */
export async function seedDemoPractice(db: Db, ids: Record<string, string>) {
  const { savePractice } = await import("../services/practice.js");
  const drA = ids["+8801700000001"]!;
  const user = { kind: "staff" as const, sub: drA, role: "doctor" as const, clinicId: null };
  const g = new Map((await db.select().from(generics)).map((x) => [x.name, x.id]));
  const brandOf = await typicalBrands(db);
  let n = 0;
  const sid = (ns = "dp") => stableId(ns, String(n++));
  const now = Date.now();
  // Dates in Bangladesh time, so "today" matches the doctor's wall clock.
  const bdDate = (offsetDays = 0) => new Date(now + 6 * 3600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
  const at = (offsetDays: number, hour = 18) => new Date(Date.parse(bdDate(offsetDays) + "T00:00:00+06:00") + hour * 3600_000).toISOString();
  const save = (kind: string, id: string, data: Record<string, unknown>, when = new Date(now).toISOString()) =>
    savePractice(db, { id, ownerId: drA, kind: kind as never, data, deleted: false, clientUpdatedAt: when }, user);
  const item = (generic: string, dose: string, days: number | null, timing: "before_food" | "after_food" | "any" = "after_food") => {
    const gid = g.get(generic); if (!gid) return null;
    const med = brandOf.get(gid);
    return { id: sid("dpi"), medicineId: med?.id ?? null, genericId: gid, brandText: med?.brand ?? generic, dose, timing, durationDays: days };
  };
  const items = (...xs: (ReturnType<typeof item>)[]) => xs.filter((x): x is NonNullable<typeof x> => !!x);

  // Profile and chambers
  await save("profile", stableId("profile", drA), {
    nameEn: "Dr. Demo Rahman", nameBn: "ডা. ডেমো রহমান", degrees: "MBBS, FCPS (Medicine)", designation: "Consultant, Internal Medicine",
    bmdcNo: "A-00001", specialty: "Internal Medicine", phone: "01700000001", headerColor: "#2F5410",
  });
  const ch = {
    centre: stableId("chamber", "centre"), own: stableId("chamber", "own"), hosp: stableId("chamber", "hosp"),
  };
  await save("chamber", ch.centre, { name: "Demo Diagnostic Centre", area: "Dhanmondi", address: "House 16, Road 2, Dhanmondi, Dhaka", phone: "01700000102", schedule: "Sat–Thu, 6–9 PM", fees: { new: 800, followUp: 500, report: 0 }, model: "split", doctorPct: 70, rent: 0, settle: "daily", freeFollowUpDays: 14, active: true, color: "#8CC63F" });
  await save("chamber", ch.own, { name: "Own Chamber", area: "Mohammadpur", address: "House 9, Road 4, Mohammadpur, Dhaka", phone: "01700000101", schedule: "Mon & Wed, 7–9 PM", fees: { new: 600, followUp: 400, report: 0 }, model: "full", doctorPct: 100, rent: 0, settle: "daily", freeFollowUpDays: 30, active: true, color: "#0C506B" });
  await save("chamber", ch.hosp, { name: "City Hospital", area: "Mirpur", address: "Mirpur 1, Dhaka", phone: "01700000103", schedule: "Fri, 10 AM–1 PM", fees: { new: 1000, followUp: 600, report: 300 }, model: "rent", doctorPct: 100, rent: 8000, settle: "monthly", freeFollowUpDays: 10, active: true, color: "#F37021" });

  // Ready sets
  const sets: [string, string, string[], ReturnType<typeof items>, string[], string[]][] = [
    ["Viral fever", "ভাইরাল জ্বর", ["Fever", "Body ache"], items(item("Paracetamol", "1+1+1", 5), item("Cetirizine", "0+0+1", 5)), ["CBC"], ["প্রচুর পানি ও তরল খাবার খাবেন", "পূর্ণ বিশ্রাম নেবেন"]],
    ["Type 2 diabetes", "ডায়াবেটিস", ["Thirst", "Frequent urination"], items(item("Metformin", "1+0+1", null), item("Gliclazide", "1+0+0", null, "before_food")), ["HbA1c", "FBS", "Lipid profile"], ["মিষ্টি খাবার এড়িয়ে চলুন", "প্রতিদিন ৩০ মিনিট হাঁটবেন"]],
    ["Hypertension", "উচ্চ রক্তচাপ", ["Headache"], items(item("Amlodipine", "0+0+1", null), item("Losartan", "1+0+0", null)), ["Serum creatinine", "ECG"], ["লবণ কম খাবেন", "নিয়মিত প্রেসার মাপবেন"]],
    ["Gastritis", "গ্যাস্ট্রিক", ["Epigastric pain", "Heartburn"], items(item("Omeprazole", "1+0+1", 14, "before_food"), item("Domperidone", "1+1+1", 7, "before_food")), [], ["সময়মতো খাবার খাবেন", "ভাজাপোড়া এড়িয়ে চলুন"]],
  ];
  for (const [name, nameBn, complaints, its, tests, advice] of sets) await save("set", stableId("set", name), { name, nameBn, diagnosis: name, complaints, items: its, tests, advice });

  // Patients, a year of visits, and today's queue
  const people: [string, "male" | "female", number, string, string | null][] = [
    ["Abdul Karim", "male", 58, "Type 2 diabetes", "dm"], ["Rahima Khatun", "female", 47, "Hypertension", "htn"], ["Rafiqul Islam", "male", 32, "Viral fever", null],
    ["Nasima Begum", "female", 39, "Gastritis", null], ["Jahangir Alam", "male", 64, "Hypertension", "htn"], ["Shirin Sultana", "female", 28, "Viral fever", null],
    ["Mizanur Rahman", "male", 51, "Type 2 diabetes", "dm"], ["Fatema Akter", "female", 55, "Hypertension", "htn"], ["Habibur Rahman", "male", 44, "Gastritis", null],
    ["Rokeya Begum", "female", 67, "Type 2 diabetes", "dm"], ["Sohel Rana", "male", 26, "Viral fever", null], ["Momtaz Begum", "female", 61, "Hypertension", "htn"],
  ];
  const chamberIds = [ch.centre, ch.own, ch.hosp];
  const fees: Record<string, { new: number; followUp: number }> = { [ch.centre]: { new: 800, followUp: 500 }, [ch.own]: { new: 600, followUp: 400 }, [ch.hosp]: { new: 1000, followUp: 600 } };
  const setBy = new Map(sets.map((s) => [s[0], s]));
  const serials: Record<string, number> = {};
  for (let i = 0; i < people.length; i++) {
    const [name, gender, age, dx, chronic] = people[i]!;
    const pid = stableId("dp-patient", name);
    const phone = `+88017${String(11000000 + i * 137).padStart(8, "0")}`;
    await upsertPatient(db, { id: pid, phone, name, gender, ageYears: age }, drA);
    await save("patientInfo", stableId("pinfo", pid), { patientId: pid, address: ["Dhanmondi", "Mohammadpur", "Mirpur", "Lalmatia"][i % 4] + ", Dhaka", bloodGroup: ["A+", "B+", "O+", "AB+"][i % 4], chronic: chronic ? [chronic] : [] });
    if (name === "Rafiqul Islam") await addAllergy(db, { id: stableId("dp-allergy", pid), patientId: pid, genericId: g.get("Amoxicillin")!, reaction: "Rash", severity: "severe" }, drA);
    const s = setBy.get(dx)!;
    // Today's queue at the diagnostic centre (first 6), bookings tomorrow (next 2)
    if (i < 6) {
      serials[ch.centre] = (serials[ch.centre] ?? 100) + 1;
      const status = i < 2 ? "done" : i === 2 ? "consult" : "waiting";
      const rxId = i < 2 ? stableId("dp-rx-today", pid) : undefined;
      const minsAgo = (6 - i) * 14;
      if (rxId) await savePrescription(db, { id: rxId, patientId: pid, clientCreatedAt: new Date(now - minsAgo * 60_000 + 10 * 60_000).toISOString(), complaints: s[2].join(", "), diagnosis: dx, advice: s[5].join("\n"), tests: s[4], followUpDate: bdDate(14), vitals: { bpSystolic: 130, bpDiastolic: 85 }, items: s[3].map((x) => ({ ...x, id: stableId("dp-rxi-t", `${rxId}-${x.genericId}`) })) }, drA);
      await save("visit", stableId("dp-visit-today", pid), { date: bdDate(0), chamberId: ch.centre, patientId: pid, serial: serials[ch.centre], type: i % 2 ? "followUp" : "new", status, fee: i % 2 ? 500 : 800, paid: i < 4 ? (i % 2 ? 500 : 800) : 0, payMethod: "cash", prescriptionId: rxId, checkedInAt: new Date(now - minsAgo * 60_000).toISOString(), vitals: i === 3 ? { bpSystolic: 150, bpDiastolic: 95, pulse: 88 } : undefined });
    } else if (i < 8) {
      await save("visit", stableId("dp-visit-booked", pid), { date: bdDate(1), chamberId: ch.own, patientId: pid, serial: 0, type: "followUp", status: "booked", time: i === 6 ? "19:00" : "19:15", fee: 400, paid: 0 });
    }
  }
  // A bigger patient pool for the history, so each person visits a few times, not every week.
  const first = ["Aminul", "Babul", "Delwar", "Faruk", "Golam", "Hasan", "Iqbal", "Jamal", "Kamal", "Liton", "Masud", "Nurul", "Rashed", "Selim", "Tariq", "Ayesha", "Beauty", "Dilruba", "Farzana", "Hasina", "Jesmin", "Kulsum", "Laila", "Mahmuda", "Nasrin", "Parvin", "Rehana", "Salma", "Taslima", "Yasmin"];
  const last = ["Hossain", "Ahmed", "Islam", "Uddin", "Chowdhury", "Mia", "Sarkar", "Begum", "Akter", "Khatun"];
  const pool = [...people];
  for (let i = 0; i < 150; i++) {
    const fn = first[i % first.length]!, female = i % first.length >= 15, round = Math.floor(i / first.length);
    const ln = female ? ["Begum", "Akter", "Khatun", "Sultana", "Islam"][round]! : ["Hossain", "Ahmed", "Uddin", "Chowdhury", "Sarkar"][round]!;
    const name = `${fn} ${ln}`;
    if (pool.some((x) => x[0] === name)) continue;
    const dx = sets[i % sets.length]![0];
    await upsertPatient(db, { id: stableId("dp-patient", name), phone: `+88018${String(22000000 + i * 211).padStart(8, "0")}`, name, gender: female ? "female" : "male", ageYears: 18 + ((i * 13) % 60) }, drA);
    pool.push([name, female ? "female" : "male", 0, dx, null]);
  }
  await seedHistory(db, drA, { chamberIds, fees, people: pool, setBy, bdDate, at });

  await save("referral", stableId("dp-ref", "1"), { patientId: stableId("dp-patient", "Jahangir Alam"), to: "Cardiologist", reason: "Chest discomfort on exertion, ECG changes", urgency: "soon", status: "pending", createdAt: at(-3) });
  await save("expense", stableId("dp-exp", "1"), { chamberId: ch.own, month: bdDate(0).slice(0, 7), amount: 4500, note: "Assistant salary + electricity" });
}

/**
 * Four months of chamber days, written in bulk so the demo starts fast: visits with fees, a prescription
 * for each, and settlements for every period except the last few days (so "Settlement" has some work to show).
 */
async function seedHistory(db: Db, drA: string, o: {
  chamberIds: string[]; fees: Record<string, { new: number; followUp: number }>;
  people: [string, "male" | "female", number, string, string | null][];
  setBy: Map<string, [string, string, string[], { id: string; medicineId: string | null; genericId: string; brandText: string; dose: string; timing: "before_food" | "after_food" | "any"; durationDays: number | null }[], string[], string[]]>;
  bdDate: (d?: number) => string; at: (d: number, h?: number) => string;
}) {
  const [centre, own, hosp] = o.chamberIds as [string, string, string];
  // Which chamber sits on which weekday (0 = Sunday): Friday the hospital, Monday/Wednesday also own chamber.
  const sessions = (dow: number) => dow === 5 ? [hosp] : dow === 1 || dow === 3 ? [centre, own] : [centre];
  const seen = new Set<string>();
  const rxRows: (typeof prescriptions.$inferInsert)[] = [], itemRows: (typeof prescriptionItems.$inferInsert)[] = [], prRows: (typeof practiceRecords.$inferInsert)[] = [];
  const periods = new Map<string, { chamberId: string; period: string; gross: number; share: number; n: number }>();
  const pct: Record<string, number> = { [centre]: 70, [own]: 100, [hosp]: 100 };
  const nowIso = new Date();
  for (let d = 120; d >= 1; d--) {
    const date = o.bdDate(-d);
    const dow = new Date(date + "T12:00:00+06:00").getUTCDay();
    for (const ch of sessions(dow)) {
      const k = 3 + ((d * 7 + ch.charCodeAt(0)) % 5);
      for (let j = 0; j < k; j++) {
        const [name, , , dx] = o.people[(d * 3 + j * 5 + ch.charCodeAt(1)) % o.people.length]!;
        const pid = stableId("dp-patient", name);
        const type = seen.has(pid + ch) ? "followUp" : "new";
        seen.add(pid + ch);
        const fee = o.fees[ch]![type];
        const s = o.setBy.get(dx)!;
        const rxId = stableId("dp-hrx", `${date}-${ch}-${j}`);
        const when = new Date(Date.parse(o.at(-d, ch === hosp ? 10 : 18)) + j * 12 * 60_000);
        rxRows.push({ id: rxId, patientId: pid, doctorId: drA, complaints: s[2].join(", "), diagnosis: dx, advice: s[5].join("\n"), tests: s[4],
          vitals: { bpSystolic: 118 + ((d + j) * 7) % 34, bpDiastolic: 76 + ((d + j) * 3) % 16, pulse: 70 + (d % 14), weightKg: 52 + (j * 3) % 30 },
          followUpDate: j % 3 ? null : o.bdDate(-d + 14), clientCreatedAt: when });
        s[3].forEach((it, n) => itemRows.push({ id: stableId("dp-hrxi", `${rxId}-${n}`), prescriptionId: rxId, medicineId: it.medicineId, genericId: it.genericId, brandText: it.brandText, dose: it.dose, timing: it.timing, durationDays: it.durationDays, position: n }));
        prRows.push({ id: stableId("dp-hvisit", rxId), ownerId: drA, kind: "visit", deleted: false, clientUpdatedAt: nowIso, updatedBy: drA,
          data: { date, chamberId: ch, patientId: pid, serial: 101 + j, type, status: "done", fee, paid: fee, payMethod: j % 3 ? "cash" : "bkash", prescriptionId: rxId, checkedInAt: when.toISOString(), doneAt: when.toISOString() } });
        const period = ch === hosp ? date.slice(0, 7) : date;
        const key = ch + period;
        const p = periods.get(key) ?? { chamberId: ch, period, gross: 0, share: 0, n: 0 };
        p.gross += fee; p.share += Math.round((fee * pct[ch]!) / 100); p.n++;
        periods.set(key, p);
      }
    }
  }
  const openFrom = o.bdDate(-3), thisMonth = o.bdDate().slice(0, 7);
  for (const p of periods.values()) {
    if (p.period.length === 10 ? p.period >= openFrom : p.period >= thisMonth) continue;
    prRows.push({ id: stableId("dp-settle", p.chamberId + p.period), ownerId: drA, kind: "settlement", deleted: false, clientUpdatedAt: nowIso, updatedBy: drA,
      data: { chamberId: p.chamberId, period: p.period, gross: p.gross, doctorShare: p.share, patients: p.n, settledAt: nowIso.toISOString() } });
  }
  for (let i = 0; i < rxRows.length; i += 500) await db.insert(prescriptions).values(rxRows.slice(i, i + 500)).onConflictDoNothing();
  for (let i = 0; i < itemRows.length; i += 500) await db.insert(prescriptionItems).values(itemRows.slice(i, i + 500)).onConflictDoNothing();
  for (let i = 0; i < prRows.length; i += 500) await db.insert(practiceRecords).values(prRows.slice(i, i + 500)).onConflictDoNothing();
}
