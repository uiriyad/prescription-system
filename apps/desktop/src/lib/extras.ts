/**
 * Helpers for the features around the prescription: SMS, files, EPI vaccines, AI help, video consult.
 */
import { normalizeBdPhone } from "@rx/shared";
import { api, ApiFailure, Offline } from "./api";
import { savePractice, today } from "./actions";
import { openBlob } from "./native";
import type { Store } from "./store";
import type { Item, Patient, Prescription, Visit } from "./types";
import { t } from "./ui";

const session = (store: Store) => {
  const s = store.meta.session;
  if (!s) throw new Error("Not logged in");
  return s;
};
export const online = () => typeof navigator === "undefined" || navigator.onLine;

// ---------- SMS ----------
export type SmsKind = "serial" | "reminder" | "prescription" | "booking" | "video" | "other";

/** Sends one SMS through the server's gateway. The server keeps the log, which syncs back to every device. */
export async function sendSms(store: Store, to: string, text: string, kind: SmsKind, patientId?: string) {
  const phone = normalizeBdPhone(to);
  if (!phone) throw new Error(t("Not a valid mobile number", "মোবাইল নম্বর ঠিক নেই"));
  const s = session(store);
  try {
    const r = await api<{ id: string; status: "sent" | "logged" }>(s.serverUrl, "/sms", { token: s.token, body: { to: phone, text, kind, patientId } });
    // Show it in the log at once; the server's copy replaces it on the next sync.
    await store.put("practice", [{ id: r.id, ownerId: store.ownerId(), kind: "sms", deleted: false, clientUpdatedAt: new Date().toISOString(), data: { to: phone, text, kind, patientId: patientId ?? null, status: r.status, sentAt: new Date().toISOString() } }], { silent: false });
    return r.status;
  } catch (e) {
    if (e instanceof Offline) throw new Error(t("No internet. The SMS was not sent; try again when online.", "ইন্টারনেট নেই। SMS যায়নি, অনলাইনে এসে আবার চেষ্টা করুন।"));
    throw e;
  }
}

export interface Doc { name: string; chamber: string; chamberPhone?: string }
export const smsText = {
  serial: (d: Doc, serial: number, date: string, time?: string) =>
    `আপনার সিরিয়াল ${serial}। ${d.name}, ${d.chamber}, ${date}${time ? ` ${time}` : ""}। সময়মতো আসবেন।${d.chamberPhone ? ` ফোন ${d.chamberPhone}` : ""}`,
  reminder: (d: Doc, date: string) => `ফলো-আপের তারিখ ${date}। ${d.name}, ${d.chamber}। সিরিয়ালের জন্য কল করুন${d.chamberPhone ? ` ${d.chamberPhone}` : ""}।`,
  prescription: (d: Doc, link: string) => `${d.name} এর প্রেসক্রিপশন: ${link} — আপনার মোবাইল নম্বর দিয়ে লগইন করে সব প্রেসক্রিপশন দেখুন।`,
  video: (d: Doc, link: string, time?: string) => `${d.name} ভিডিও কলে দেখবেন${time ? ` ${time} এ` : ""}। এই লিংকে ঢুকুন: ${link}`,
  report: (d: Doc) => `আপনার রিপোর্ট ${d.name} এর কাছে পৌঁছেছে। রিপোর্ট নিয়ে দেখা করবেন।`,
  vaccine: (name: string, vaccines: string, date: string) => `${name} এর টিকা (${vaccines}) দেওয়ার তারিখ ${date}। টিকা কার্ড সাথে আনবেন।`,
};

export function docFor(store: Store, chamberId?: string): Doc {
  const prof = store.practice("profile")[0];
  const ch = chamberId ? store.practiceOne("chamber", chamberId) : store.practice("chamber")[0];
  return { name: prof?.nameBn || prof?.nameEn || store.meta.session?.user.name || "", chamber: ch?.name ?? "", chamberPhone: ch?.phone };
}

/** The public booking page for this doctor. */
export function bookingLink(store: Store, slug: string) {
  return `${(store.meta.session?.serverUrl ?? "").replace(/\/$/, "") || location.origin}/d/${slug}`;
}
/** The patient portal link where they log in with their number and see the prescription. */
export function portalLink(store: Store) {
  const base = (store.meta.session?.serverUrl ?? "").replace(/\/$/, "") || location.origin;
  return `${base}/`;
}

// ---------- Files ----------
export async function uploadFile(store: Store, file: File): Promise<{ id: string }> {
  if (file.size > 5 * 1024 * 1024) throw new Error(t("The file is larger than 5 MB", "ফাইল ৫ MB এর বেশি"));
  const dataBase64 = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] ?? "");
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
  const s = session(store);
  try {
    return await api<{ id: string }>(s.serverUrl, "/files", { token: s.token, body: { name: file.name, mime: file.type || "application/pdf", dataBase64, ownerId: store.ownerId() }, timeoutMs: 60_000 });
  } catch (e) {
    if (e instanceof Offline) throw new Error(t("Uploading a file needs internet.", "ফাইল আপলোডে ইন্টারনেট লাগবে।"));
    throw e;
  }
}

/** Opens a stored file (needs the login token, so it is fetched and opened as a local blob). */
export async function openFile(store: Store, fileId: string, fileName?: string | null) {
  const s = session(store);
  const res = await fetch(`${s.serverUrl.replace(/\/$/, "")}/api/v1/files/${fileId}`, { headers: { authorization: `Bearer ${s.token}` } }).catch(() => null);
  if (!res) throw new Error(t("Opening the file needs internet.", "ফাইল খুলতে ইন্টারনেট লাগবে।"));
  if (!res.ok) throw new ApiFailure(res.status, "HTTP_" + res.status, t("Could not open the file", "ফাইল খোলা যায়নি"));
  const name = fileName || decodeURIComponent(/filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "report.pdf");
  await openBlob(await res.blob(), name);
}

export const readAsDataUrl = (file: File) => new Promise<string>((res, rej) => {
  const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(file);
});

// ---------- Video consult ----------
/** A private Jitsi Meet room: free, works in any browser and phone, no account needed. */
export function videoRoom() {
  const rnd = crypto.getRandomValues(new Uint8Array(9));
  const code = Array.from(rnd, (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
  return `https://meet.jit.si/pharmus-${code}`;
}
export async function startVideo(store: Store, v: Visit) {
  const url = v.videoUrl ?? videoRoom();
  if (!v.videoUrl) await savePractice(store, "visit", { ...v, videoUrl: url });
  return url;
}

// ---------- EPI vaccines (Bangladesh national schedule) ----------
export interface Vaccine { code: string; name: string; nameBn: string; dueDays: number; group: string; disease: string }
/** Bangladesh EPI schedule for children, by age in days. Source: DGHS EPI schedule (BCG at birth; 6, 10, 14 weeks; 9 and 15 months). */
export const EPI: Vaccine[] = [
  { code: "BCG", name: "BCG", nameBn: "বিসিজি", dueDays: 0, group: "Birth", disease: "TB" },
  { code: "OPV0", name: "OPV 0", nameBn: "ওপিভি ০", dueDays: 0, group: "Birth", disease: "Polio" },
  { code: "PENTA1", name: "Pentavalent 1", nameBn: "পেন্টা ১", dueDays: 42, group: "6 weeks", disease: "DPT, Hep B, Hib" },
  { code: "OPV1", name: "OPV 1", nameBn: "ওপিভি ১", dueDays: 42, group: "6 weeks", disease: "Polio" },
  { code: "PCV1", name: "PCV 1", nameBn: "পিসিভি ১", dueDays: 42, group: "6 weeks", disease: "Pneumonia" },
  { code: "IPV1", name: "fIPV 1", nameBn: "আইপিভি ১", dueDays: 42, group: "6 weeks", disease: "Polio" },
  { code: "PENTA2", name: "Pentavalent 2", nameBn: "পেন্টা ২", dueDays: 70, group: "10 weeks", disease: "DPT, Hep B, Hib" },
  { code: "OPV2", name: "OPV 2", nameBn: "ওপিভি ২", dueDays: 70, group: "10 weeks", disease: "Polio" },
  { code: "PCV2", name: "PCV 2", nameBn: "পিসিভি ২", dueDays: 70, group: "10 weeks", disease: "Pneumonia" },
  { code: "PENTA3", name: "Pentavalent 3", nameBn: "পেন্টা ৩", dueDays: 98, group: "14 weeks", disease: "DPT, Hep B, Hib" },
  { code: "OPV3", name: "OPV 3", nameBn: "ওপিভি ৩", dueDays: 98, group: "14 weeks", disease: "Polio" },
  { code: "IPV2", name: "fIPV 2", nameBn: "আইপিভি ২", dueDays: 98, group: "14 weeks", disease: "Polio" },
  { code: "PCV3", name: "PCV 3", nameBn: "পিসিভি ৩", dueDays: 126, group: "18 weeks", disease: "Pneumonia" },
  { code: "MR1", name: "MR 1", nameBn: "এমআর ১", dueDays: 274, group: "9 months", disease: "Measles, Rubella" },
  { code: "MR2", name: "MR 2", nameBn: "এমআর ২", dueDays: 456, group: "15 months", disease: "Measles, Rubella" },
];
/** TT/Td for girls and women of 15–49 years: 5 doses. */
export const TD: Vaccine[] = [
  { code: "TD1", name: "Td 1", nameBn: "টিডি ১", dueDays: 0, group: "Td (women)", disease: "Tetanus, Diphtheria" },
  { code: "TD2", name: "Td 2", nameBn: "টিডি ২", dueDays: 28, group: "Td (women)", disease: "4 weeks after Td 1" },
  { code: "TD3", name: "Td 3", nameBn: "টিডি ৩", dueDays: 28 + 183, group: "Td (women)", disease: "6 months after Td 2" },
  { code: "TD4", name: "Td 4", nameBn: "টিডি ৪", dueDays: 28 + 183 + 365, group: "Td (women)", disease: "1 year after Td 3" },
  { code: "TD5", name: "Td 5", nameBn: "টিডি ৫", dueDays: 28 + 183 + 365 * 2, group: "Td (women)", disease: "1 year after Td 4" },
];

export function birthDate(p: Patient) {
  if (p.dateOfBirth) return p.dateOfBirth;
  return null;
}
export const addDays = (date: string, days: number) => {
  const d = new Date(date + "T00:00:00"); d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export type DoseState = "given" | "overdue" | "due" | "upcoming";
export interface DoseRow { v: Vaccine; due: string; given?: string; state: DoseState }

/** Due dates and state for each child vaccine, from the birth date and what was given. Due = within 7 days. */
export function epiPlan(dob: string, given: Record<string, string>): DoseRow[] {
  const now = today();
  return EPI.map((v) => {
    const due = addDays(dob, v.dueDays);
    if (given[v.code]) return { v, due, given: given[v.code], state: "given" as const };
    const state: DoseState = due < now ? "overdue" : due <= addDays(now, 7) ? "due" : "upcoming";
    return { v, due, state };
  });
}
/** Td doses: each due date counts from the dose before it; a dose waits until the one before it is given. */
export function tdPlan(given: Record<string, string>): DoseRow[] {
  const now = today();
  let prevGiven: string | null = null;
  let blocked = false;
  return TD.map((v, i) => {
    const gap = i === 0 ? 0 : v.dueDays - TD[i - 1]!.dueDays;
    const due = i === 0 ? (given[v.code] ?? now) : prevGiven ? addDays(prevGiven, gap) : "";
    const g = given[v.code];
    let row: DoseRow;
    if (g) row = { v, due: due || g, given: g, state: "given" };
    else if (blocked || !due) row = { v, due: "", state: "upcoming" };
    else row = { v, due, state: due < now ? "overdue" : due <= addDays(now, 7) ? "due" : "upcoming" };
    if (!g) blocked = true;
    prevGiven = g ?? null;
    return row;
  });
}

// ---------- AI help ----------
export interface Warning { level: "high" | "moderate" | "info"; text: string }
type Rule = { a: RegExp; b: RegExp; level: Warning["level"]; text: string };
/** A small offline table of interactions doctors in Bangladesh meet every day. Not a full drug database. */
const RULES: Rule[] = [
  { a: /warfarin|acenocoumarol/i, b: /ibuprofen|diclofenac|naproxen|aceclofenac|ketorolac|aspirin|etoricoxib|mefenamic/i, level: "high", text: "Anticoagulant + NSAID: high bleeding risk" },
  { a: /clarithromycin|erythromycin/i, b: /simvastatin|atorvastatin|lovastatin/i, level: "high", text: "Macrolide + statin: risk of muscle breakdown (rhabdomyolysis)" },
  { a: /nitroglycerin|glyceryl trinitrate|isosorbide/i, b: /sildenafil|tadalafil/i, level: "high", text: "Nitrate + sildenafil/tadalafil: dangerous drop in blood pressure" },
  { a: /sertraline|fluoxetine|escitalopram|citalopram|paroxetine/i, b: /tramadol/i, level: "high", text: "SSRI + tramadol: serotonin syndrome and seizure risk" },
  { a: /methotrexate/i, b: /ibuprofen|diclofenac|naproxen|aceclofenac|aspirin|cotrimoxazole|trimethoprim/i, level: "high", text: "Methotrexate + NSAID/cotrimoxazole: methotrexate toxicity" },
  { a: /domperidone/i, b: /clarithromycin|erythromycin|azithromycin|ketoconazole|fluconazole/i, level: "moderate", text: "Domperidone + macrolide/azole: QT prolongation" },
  { a: /losartan|telmisartan|olmesartan|valsartan|ramipril|enalapril|lisinopril|captopril/i, b: /spironolactone|amiloride|eplerenone|potassium chloride/i, level: "moderate", text: "ACE inhibitor/ARB + potassium-sparing drug: high potassium" },
  { a: /ciprofloxacin|levofloxacin|moxifloxacin/i, b: /antacid|aluminium|magnesium hydroxide|calcium carbonate|iron|zinc/i, level: "moderate", text: "Quinolone + antacid/iron/calcium: absorption falls; give 2 hours apart" },
  { a: /clopidogrel/i, b: /omeprazole|esomeprazole/i, level: "moderate", text: "Clopidogrel + omeprazole/esomeprazole: weaker clopidogrel; prefer pantoprazole" },
  { a: /metformin/i, b: /contrast/i, level: "moderate", text: "Metformin + iodinated contrast: hold metformin for 48 hours" },
  { a: /levothyroxine/i, b: /calcium|iron|omeprazole|esomeprazole/i, level: "info", text: "Levothyroxine: take on an empty stomach, 4 hours apart from calcium/iron" },
  { a: /amlodipine|nifedipine/i, b: /simvastatin/i, level: "info", text: "Amlodipine + simvastatin: keep simvastatin at 20 mg or less" },
  { a: /ondansetron/i, b: /domperidone|azithromycin|clarithromycin|levofloxacin|moxifloxacin/i, level: "moderate", text: "Two QT-prolonging drugs together: check ECG in heart patients" },
  { a: /prednisolone|dexamethasone|methylprednisolone/i, b: /ibuprofen|diclofenac|naproxen|aceclofenac|aspirin|etoricoxib/i, level: "moderate", text: "Steroid + NSAID: stomach ulcer risk; add a PPI" },
];
const CLASSES: [string, RegExp][] = [
  ["PPI", /omeprazole|esomeprazole|pantoprazole|rabeprazole|lansoprazole|dexlansoprazole/i],
  ["NSAID", /ibuprofen|diclofenac|naproxen|aceclofenac|ketorolac|etoricoxib|mefenamic|indomethacin/i],
  ["antihistamine", /cetirizine|levocetirizine|fexofenadine|loratadine|desloratadine|rupatadine|chlorpheniramine/i],
  ["statin", /atorvastatin|rosuvastatin|simvastatin|pitavastatin/i],
  ["sulfonylurea", /gliclazide|glimepiride|glibenclamide/i],
  ["ARB/ACE inhibitor", /losartan|telmisartan|olmesartan|valsartan|ramipril|enalapril|lisinopril|captopril/i],
];

/** Interaction, duplicate and dose checks that work offline. */
export function checkItems(items: Pick<Item, "genericName" | "brandText" | "dose">[], ageYears?: number | null): Warning[] {
  const names = items.map((i) => `${i.genericName} ${i.brandText}`);
  const out: Warning[] = [];
  for (const r of RULES) {
    const x = names.find((n) => r.a.test(n)), y = names.find((n) => r.b.test(n) && n !== x);
    if (x && y) out.push({ level: r.level, text: r.text });
  }
  for (const [cls, re] of CLASSES) {
    const hits = items.filter((i) => re.test(i.genericName));
    if (hits.length > 1) out.push({ level: "moderate", text: `Two ${cls}s: ${hits.map((h) => h.genericName).join(" + ")}` });
  }
  const para = items.find((i) => /paracetamol|acetaminophen/i.test(i.genericName));
  if (para) {
    const perDay = para.dose.split("+").reduce((s, n) => s + (parseFloat(n) || 0), 0);
    if (perDay > 4) out.push({ level: "high", text: "Paracetamol more than 4 times a day" });
  }
  if (ageYears != null && ageYears < 12 && items.some((i) => /aspirin/i.test(i.genericName))) out.push({ level: "high", text: "Aspirin in a child under 12: Reye's syndrome risk" });
  if (ageYears != null && ageYears < 8 && items.some((i) => /doxycycline|tetracycline/i.test(i.genericName))) out.push({ level: "high", text: "Tetracycline in a child under 8: tooth staining" });
  if (ageYears != null && ageYears < 18 && items.some((i) => /ciprofloxacin|levofloxacin|moxifloxacin/i.test(i.genericName))) out.push({ level: "info", text: "Quinolone under 18: use only when needed" });
  if (ageYears != null && ageYears >= 65 && items.some((i) => /diazepam|clonazepam|alprazolam|chlordiazepoxide/i.test(i.genericName))) out.push({ level: "moderate", text: "Benzodiazepine over 65: falls and confusion" });
  return out;
}

export interface Suggestion { genericId: string; genericName: string; brandText: string; medicineId: string | null; dose: string; timing: Item["timing"]; durationDays: number | null; count: number; why: string }

/** What this doctor usually writes for this diagnosis, from their own past prescriptions. */
export function suggestFromHistory(store: Store, diagnosis: string, already: string[]): Suggestion[] {
  const key = diagnosis.trim().toLowerCase();
  if (key.length < 3) return [];
  const words = key.split(/[,;]+/).map((w) => w.trim()).filter(Boolean);
  const past = store.list("prescriptions").filter((rx: Prescription) => {
    const d = rx.diagnosis.toLowerCase();
    return words.some((w) => d.includes(w));
  });
  const tally = new Map<string, Suggestion>();
  for (const rx of past) for (const i of rx.items) {
    if (already.includes(i.genericId)) continue;
    const s = tally.get(i.genericId);
    if (s) s.count++;
    else tally.set(i.genericId, { genericId: i.genericId, genericName: i.genericName || store.genericName(i.genericId), brandText: i.brandText, medicineId: i.medicineId, dose: i.dose, timing: i.timing, durationDays: i.durationDays, count: 1, why: "" });
  }
  return [...tally.values()].sort((a, b) => b.count - a.count).slice(0, 6)
    .map((s) => ({ ...s, why: t(`You wrote this ${s.count}× for ${diagnosis}`, `${diagnosis} এ আপনি ${s.count} বার লিখেছেন`) }));
}

export interface AiAnswer { suggestions: { generic: string; dose: string; timing: Item["timing"]; days: number; why: string }[]; warnings: Warning[] }
/** Online AI check (Claude) when the server has it switched on. */
export async function askAi(store: Store, body: { diagnosis: string; complaints: string; ageYears?: number | null; gender?: string; weightKg?: number | null; allergies: string[]; current: { brand: string; generic: string; dose: string; days?: number | null }[] }) {
  const s = session(store);
  return api<AiAnswer>(s.serverUrl, "/ai/suggest", { token: s.token, body, timeoutMs: 90_000 });
}
