/**
 * End-to-end API tests against a real PostgreSQL (TEST_DATABASE_URL, default rx_test).
 * Covers the core product rules: phone becomes the account, allergy block, idempotent sync,
 * history needs patient consent, patient OTP login sees all doctors' prescriptions.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql as dsql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { db, sql } from "../src/db/client.js";
import { generics, medicines, staffUsers } from "../src/db/schema.js";
import { hashPassword } from "../src/lib/password.js";

let app: FastifyInstance;
let docA = "", docB = "", idA = "", idB = "";
let para = { genericId: "", medicineId: "" }, amox = { genericId: "", medicineId: "" }, amoclav = { genericId: "", medicineId: "" };
const PHONE = "01811" + String(Math.floor(Math.random() * 1e6)).padStart(6, "0");

async function call(method: "GET" | "POST", url: string, token?: string, body?: unknown) {
  const r = await app.inject({ method, url: `/api/v1${url}`, headers: token ? { authorization: `Bearer ${token}` } : {}, payload: body as object });
  return { status: r.statusCode, body: r.json() };
}
const item = (m: { genericId: string; medicineId: string }, extra: object = {}) =>
  ({ id: randomUUID(), medicineId: m.medicineId, genericId: m.genericId, brandText: "Demo", dose: "1+0+1", timing: "after_food", durationDays: 5, ...extra });
const rx = (patientId: string, items: object[]) =>
  ({ id: randomUUID(), patientId, clientCreatedAt: new Date().toISOString(), diagnosis: "Fever", items });

beforeAll(async () => {
  await db.execute(dsql`drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;`);
  await migrate(db, { migrationsFolder: "./drizzle" });
  app = await buildApp();
  const pw = await hashPassword("pw");
  const [a] = await db.insert(staffUsers).values({ phone: "+8801700000101", name: "Dr A", role: "doctor", passwordHash: pw }).returning();
  const [b] = await db.insert(staffUsers).values({ phone: "+8801700000102", name: "Dr B", role: "doctor", passwordHash: pw }).returning();
  for (const [name, set] of [["Paracetamol", (v: typeof para) => (para = v)], ["Amoxicillin", (v: typeof para) => (amox = v)]] as const) {
    const [g] = await db.insert(generics).values({ name }).returning();
    const [m] = await db.insert(medicines).values({ brandName: `Demo-${name}`, genericId: g!.id }).returning();
    set({ genericId: g!.id, medicineId: m!.id });
  }
  const [clav] = await db.insert(generics).values({ name: "Clavulanic Acid" }).returning();
  const [combo] = await db.insert(generics).values({ name: "Amoxicillin + Clavulanic Acid", components: [amox.genericId, clav!.id] }).returning();
  const [comboMed] = await db.insert(medicines).values({ brandName: "Demo-Amoclav", genericId: combo!.id }).returning();
  amoclav = { genericId: combo!.id, medicineId: comboMed!.id };
  docA = (await call("POST", "/auth/staff/login", undefined, { phone: "01700000101", password: "pw" })).body.token;
  docB = (await call("POST", "/auth/staff/login", undefined, { phone: "01700000102", password: "pw" })).body.token;
  idA = a!.id; idB = b!.id;
  expect(a && b && docA && docB).toBeTruthy();
});
afterAll(async () => { await app.close(); await sql.end(); });

describe("prescription flow", () => {
  const patientId = randomUUID();

  it("the number the doctor types becomes the patient's account", async () => {
    const r = await call("POST", "/patients", docA, { id: patientId, phone: PHONE, name: "Karim Uddin", gender: "male", ageYears: 40 });
    expect(r.status).toBe(200);
    const look = await call("GET", `/patients/lookup?phone=${PHONE}`, docB);
    expect(look.body.profiles).toHaveLength(1);
    expect(look.body.profiles[0].name).toBe("Karim Uddin");
  });

  it("blocks a medicine the patient is allergic to, any brand of the same generic", async () => {
    await call("POST", `/patients/${patientId}/allergies`, docA, { id: randomUUID(), genericId: amox.genericId, reaction: "Rash", severity: "severe" });
    const bad = await call("POST", "/prescriptions", docA, rx(patientId, [item(para), item(amox)]));
    expect(bad.status).toBe(409);
    expect(bad.body.error.code).toBe("ALLERGY_CONFLICT");
    const combo = await call("POST", "/prescriptions", docA, rx(patientId, [item(amoclav)]));
    expect(combo.status).toBe(409);   // combination containing the allergen is caught too
    const ok = await call("POST", "/prescriptions", docA, rx(patientId, [item(para), item(amox, { allergyOverrideReason: "Tested, no reaction now" })]));
    expect(ok.status).toBe(201);
  });

  it("sync push is idempotent", async () => {
    const p = rx(patientId, [item(para)]);
    const push = { deviceId: randomUUID(), changes: [{ type: "prescription", data: p }] };
    expect((await call("POST", "/sync/push", docB, push)).body.results[0].status).toBe("ok");
    expect((await call("POST", "/sync/push", docB, push)).body.results[0].status).toBe("ok");
    const count = await db.execute(dsql`select count(*)::int as n from prescriptions where id = ${p.id}`);
    expect((count as unknown as { n: number }[])[0]!.n).toBe(1);
  });

  it("another doctor sees allergies, but other doctors' prescriptions only after the patient's OTP", async () => {
    const before = await call("GET", `/patients/${patientId}/summary`, docB);
    expect(before.body.allergies).toHaveLength(1);
    expect(before.body.fullHistory).toBe(false);
    expect(before.body.prescriptions).toHaveLength(1);        // only Dr B's own
    expect(before.body.hiddenPrescriptions).toBe(1);          // Dr A's is hidden

    const otp = await call("POST", "/access/request-otp", docB, { patientId });
    expect((await call("POST", "/access/verify", docB, { patientId, code: "000000" === otp.body.devCode ? "111111" : "000000" })).status).toBe(400);
    expect((await call("POST", "/access/verify", docB, { patientId, code: otp.body.devCode })).status).toBe(200);

    const after = await call("GET", `/patients/${patientId}/summary`, docB);
    expect(after.body.fullHistory).toBe(true);
    expect(after.body.prescriptions).toHaveLength(2);
  });

  it("patient logs in with OTP and sees every doctor's prescriptions", async () => {
    const otp = await call("POST", "/auth/patient/otp", undefined, { phone: PHONE });
    const noId = await call("POST", "/auth/patient/verify", undefined, { phone: PHONE, code: otp.body.devCode });
    expect(noId.body.error.code).toBe("IDENTITY_REQUIRED");      // first login asks who they are

    // same code still works once the name and birth year are given
    const wrong = await call("POST", "/auth/patient/verify", undefined, { phone: PHONE, code: otp.body.devCode, name: "Someone", birthYear: 1990 });
    expect(wrong.body.error.code).toBe("IDENTITY_MISMATCH");

    expect((await call("POST", "/auth/patient/verify", undefined, { phone: PHONE, code: otp.body.devCode, name: "karim", birthYear: 1986 })).status).toBe(400); // burned
    const otp3 = await call("POST", "/auth/patient/otp", undefined, { phone: PHONE });
    const login = await call("POST", "/auth/patient/verify", undefined, { phone: PHONE, code: otp3.body.devCode, name: "karim", birthYear: new Date().getFullYear() - 40 });
    expect(login.body).toHaveProperty("token");

    const profiles = await call("GET", "/me/profiles", login.body.token);
    const list = await call("GET", `/me/profiles/${profiles.body.profiles[0].id}/prescriptions`, login.body.token);
    expect(list.body.prescriptions).toHaveLength(2);
    expect(list.body.prescriptions[0].items[0].instructionBn).toContain("সকালে");
    const log = await call("GET", "/me/access-log", login.body.token);
    expect(log.body.entries.some((e: { action: string }) => e.action === "grant.otp")).toBe(true);

    await call("POST", "/auth/patient/otp", undefined, { phone: PHONE });
    expect((await call("POST", "/auth/patient/otp", undefined, { phone: PHONE })).status).toBe(429);  // 3 per 10 min
  });

  it("a patient token cannot read another account's profile", async () => {
    const other = "01911" + String(Math.floor(Math.random() * 1e6)).padStart(6, "0");
    const otp = await call("POST", "/auth/patient/otp", undefined, { phone: other });
    const t = (await call("POST", "/auth/patient/verify", undefined, { phone: other, code: otp.body.devCode })).body.token;
    expect((await call("GET", `/me/profiles/${patientId}/prescriptions`, t)).status).toBe(404);
    expect((await call("GET", `/patients/${patientId}/summary`, t)).status).toBe(403);
  });

  it("pull returns the doctor's data with a cursor and pages without gaps", async () => {
    const p1 = await call("GET", "/sync/pull?after=0&limit=1", docA);
    expect(p1.body).toHaveProperty("hasMore", true);
    let after = p1.body.nextAfter, rounds = 0, rxCount = p1.body.prescriptions.length, gen = p1.body.generics.length;
    for (let more = p1.body.hasMore; more && rounds < 50; rounds++) {
      const p = await call("GET", `/sync/pull?after=${after}&limit=1`, docA);
      rxCount += p.body.prescriptions.length; gen += p.body.generics.length;
      after = p.body.nextAfter; more = p.body.hasMore;
    }
    expect(rxCount).toBe(1);   // Dr A's one prescription
    expect(gen).toBe(4);
    const empty = await call("GET", `/sync/pull?after=${after}`, docA);
    expect(empty.body.prescriptions).toHaveLength(0);
  });

  it("practice data syncs to its doctor only, newest edit wins, and another doctor cannot write it", async () => {
    const id = randomUUID();
    const rec = (name: string, at: string) => ({ type: "practice", data: { id, ownerId: idA, kind: "chamber", data: { name }, deleted: false, clientUpdatedAt: at } });
    const dev = randomUUID();
    const push = (token: string, changes: object[]) => call("POST", "/sync/push", token, { deviceId: dev, changes });
    expect((await push(docA, [rec("New name", "2026-01-02T00:00:00Z")])).body.results[0].status).toBe("ok");
    // An older edit arriving late is ignored, not an error.
    expect((await push(docA, [rec("Old name", "2026-01-01T00:00:00Z")])).body.results[0].status).toBe("ok");
    const pullA = await call("GET", "/sync/pull?after=0&limit=5000", docA);
    expect(pullA.body.practice.find((r: { id: string }) => r.id === id).data.name).toBe("New name");
    const pullB = await call("GET", "/sync/pull?after=0&limit=5000", docB);
    expect(pullB.body.practice.some((r: { id: string }) => r.id === id)).toBe(false);
    expect((await push(docB, [{ ...rec("Hijack", "2026-02-01T00:00:00Z"), data: { ...rec("x", "2026-02-01T00:00:00Z").data, ownerId: idA } }])).body.results[0].code).toBe("FORBIDDEN");
    expect(idB).toBeTruthy();
  });

  it("the public verify page confirms a real prescription and shows only initials", async () => {
    const pid = randomUUID();
    await call("POST", "/patients", docA, { id: pid, phone: "01911" + String(Math.floor(Math.random() * 1e6)).padStart(6, "0"), name: "Verify Person", gender: "female", ageYears: 30 });
    const r = rx(pid, [item(para)]);
    await call("POST", "/prescriptions", docA, r);
    const ok = await call("GET", `/verify/${r.id}`);
    expect(ok.body.valid).toBe(true);
    expect(ok.body.patient.initials).toBe("V. P.");
    expect(JSON.stringify(ok.body)).not.toContain("Verify Person");
    expect((await call("GET", `/verify/${randomUUID()}`)).body.valid).toBe(false);
  });
});

describe("practice extras", () => {
  it("doctor adds an assistant who can log in and sees the doctor's team", async () => {
    const add = await call("POST", "/team", docA, { name: "Rina", phone: "01700000199", password: "secret1" });
    expect(add.status).toBe(200);
    const list = await call("GET", "/team", docA);
    expect(list.body.members.map((m: { name: string }) => m.name)).toContain("Rina");
    const login = await call("POST", "/auth/staff/login", undefined, { phone: "01700000199", password: "secret1" });
    expect(login.status).toBe(200);
    expect((await call("GET", "/team", login.body.token)).status).toBe(403); // only the doctor manages the team
    await call("POST", `/team/${add.body.id}`, docA, { active: false });
    expect((await call("POST", "/auth/staff/login", undefined, { phone: "01700000199", password: "secret1" })).status).not.toBe(200);
  });

  it("the doctor decides what each assistant may do", async () => {
    const add = await call("POST", "/team", docA, { name: "Mina", phone: "01700000198", password: "secret1", permissions: { serial: true, vitals: true, sms: false, print: false } });
    const login = await call("POST", "/auth/staff/login", undefined, { phone: "01700000198", password: "secret1" });
    expect(login.body.permissions).toMatchObject({ serial: true, vitals: true, sms: false, print: false });
    const tok = login.body.token;
    expect((await call("POST", "/sms", tok, { to: "01811222333", text: "x", kind: "other" })).status).toBe(403);
    const push = (data: object) => call("POST", "/sync/push", tok, { deviceId: randomUUID(), changes: [{ type: "patient", data }] });
    expect((await push({ id: randomUUID(), phone: "01811444555", name: "Walk In", gender: "male", ageYears: 30 })).body.results[0].status).toBe("ok");
    await call("POST", `/team/${add.body.id}`, docA, { permissions: { serial: false } });
    expect((await push({ id: randomUUID(), phone: "01811444556", name: "Walk In 2", gender: "male" })).body.results[0].code).toBe("FORBIDDEN");
    const pull = await call("GET", "/sync/pull?after=0&limit=1", tok);
    expect(pull.body.permissions.serial).toBe(false);
  });

  it("files are stored and readable by the team only", async () => {
    const up = await call("POST", "/files", docA, { name: "x.pdf", mime: "application/pdf", dataBase64: Buffer.from("%PDF-1.4 demo").toString("base64") });
    expect(up.status).toBe(200);
    const own = await app.inject({ method: "GET", url: `/api/v1/files/${up.body.id}`, headers: { authorization: `Bearer ${docA}` } });
    expect(own.statusCode).toBe(200);
    expect(own.body).toContain("%PDF");
    const other = await app.inject({ method: "GET", url: `/api/v1/files/${up.body.id}`, headers: { authorization: `Bearer ${docB}` } });
    expect(other.statusCode).toBe(403);
  });

  it("the diagnostic centre posts a report into the doctor's inbox with the right key", async () => {
    process.env.CENTRE_API_KEY = "test-centre-key";
    const body = { centre: "Test Lab", doctorPhone: "01700000101", patientPhone: "01811999888", patientName: "Lab Patient", testName: "CBC", reportDate: "2026-12-01", results: [{ name: "Hb", value: "10.2", unit: "g/dL", flag: "low" }] };
    const bad = await app.inject({ method: "POST", url: "/api/v1/centre/reports", headers: { "x-centre-key": "wrong-key-xxxxx" }, payload: body });
    expect(bad.statusCode).toBe(401);
    const ok = await app.inject({ method: "POST", url: "/api/v1/centre/reports", headers: { "x-centre-key": "test-centre-key" }, payload: body });
    expect(ok.statusCode).toBe(200);
    const pull = await call("GET", "/sync/pull?since=0", docA);
    const rows = [...(pull.body.practice ?? []), ...(pull.body.changes?.practice ?? [])];
    expect(JSON.stringify(pull.body)).toContain("Lab Patient");
    void rows;
  });

  it("public booking page books a serial without login, and limits repeats", async () => {
    const chamberId = randomUUID();
    const now = new Date().toISOString();
    await call("POST", "/sync/push", docA, { deviceId: randomUUID(), changes: [
      { type: "practice", data: { id: randomUUID(), ownerId: idA, kind: "profile", data: { nameEn: "Dr A", bookingOn: true, bookingSlug: "dr-a-test" }, deleted: false, clientUpdatedAt: now } },
      { type: "practice", data: { id: chamberId, ownerId: idA, kind: "chamber", data: { name: "Test Chamber", fees: { new: 500, followUp: 300 }, active: true }, deleted: false, clientUpdatedAt: now } },
    ] });
    const page = await app.inject({ method: "GET", url: "/api/v1/public/doctors/dr-a-test" });
    expect(page.statusCode).toBe(200);
    expect(page.json().chambers.map((c: { name: string }) => c.name)).toContain("Test Chamber");
    const date = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const book = (name: string) => app.inject({ method: "POST", url: "/api/v1/public/doctors/dr-a-test/book", payload: { chamberId, date, name, phone: "01811222333" } });
    const r1 = await book("Online One");
    expect(r1.statusCode).toBe(200);
    expect(r1.json().serial).toBe(101);
    expect((await book("Online One")).statusCode).toBe(409); // same person, same day
    await book("Online Two"); await book("Online Three");
    expect((await book("Online Four")).statusCode).toBe(429);
    expect((await app.inject({ method: "GET", url: "/api/v1/public/doctors/nobody" })).statusCode).toBe(404);
  });

  it("SMS is logged, and AI help says when it is off", async () => {
    const r = await call("POST", "/sms", docA, { to: "01811222333", text: "Test", kind: "other" });
    expect(r.status).toBe(200);
    delete process.env.ANTHROPIC_API_KEY;
    const ai = await call("POST", "/ai/suggest", docA, { diagnosis: "Fever" });
    expect(ai.status).toBe(501);
  });
});
