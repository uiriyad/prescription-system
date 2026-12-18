/**
 * Features around the prescription itself:
 * - files (lab reports, scans, letterhead logos)
 * - the diagnostic centre link: a centre posts a finished report straight into the doctor's inbox
 * - the doctor's team (assistant accounts)
 * - SMS to patients (serial, reminders, prescription link)
 * - the public doctor page with online booking (no login)
 * - AI help for medicine suggestions (only when an Anthropic API key is set on the server)
 */
import type { FastifyInstance } from "fastify";
import { and, eq, sql } from "drizzle-orm";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import Anthropic from "@anthropic-ai/sdk";
import { normalizeBdPhone, Phone } from "@rx/shared";
import type { Db } from "../db/client.js";
import { assistantDoctors, doctorProfiles, files, patients, practiceRecords, staffUsers } from "../db/schema.js";
import { audit } from "../lib/audit.js";
import { staff, staffOnly } from "../lib/auth.js";
import { ApiError, forbidden, notFound } from "../lib/errors.js";
import { hashPassword } from "../lib/password.js";
import { sms } from "../lib/sms.js";
import { takeSyncLock } from "../lib/syncLock.js";
import { teamIds } from "../services/access.js";
import { ensureAccount } from "../services/patients.js";
import { DEFAULT_PERMISSIONS, PERMISSIONS, requirePermission } from "../services/permissions.js";

const MAX_FILE = 5 * 1024 * 1024;
const FileInput = z.object({ name: z.string().min(1).max(200), mime: z.string().min(3).max(100), dataBase64: z.string().min(4) });

/** Writes one practice record from the server side (centre reports, online bookings, SMS log). */
async function putPractice(db: Db, ownerId: string, kind: string, data: Record<string, unknown>, updatedBy: string | null, id = randomUUID()) {
  await db.transaction(async (tx) => {
    await takeSyncLock(tx);
    await tx.insert(practiceRecords).values({ id, ownerId, kind, data, clientUpdatedAt: new Date(), updatedBy });
  });
  return id;
}

async function saveFile(db: Db, ownerId: string, f: z.infer<typeof FileInput>, uploadedBy: string) {
  const data = Buffer.from(f.dataBase64, "base64");
  if (data.length > MAX_FILE) throw new ApiError(413, "TOO_LARGE", "The file is larger than 5 MB");
  if (!/^(image\/(png|jpe?g|webp|gif)|application\/pdf)$/.test(f.mime)) throw new ApiError(400, "VALIDATION", "Only PDF and image files are accepted");
  const id = randomUUID();
  await db.insert(files).values({ id, ownerId, name: f.name, mime: f.mime, sizeBytes: data.length, data, uploadedBy });
  return { id, sizeBytes: data.length };
}

/** A patient profile under this phone with this name, or a new one created for the doctor (so it syncs to their app). */
async function findOrCreatePatient(db: Db, phone: string, name: string, doctorId: string, extra: { gender?: "male" | "female" | "other"; ageYears?: number } = {}) {
  const acct = await ensureAccount(db, phone);
  const list = await db.select().from(patients).where(eq(patients.accountId, acct.id));
  const want = name.trim().toLowerCase();
  const match = list.find((p) => p.name.trim().toLowerCase() === want) ?? (list.length === 1 && !want ? list[0] : undefined);
  if (match) return match.id;
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await takeSyncLock(tx);
    await tx.insert(patients).values({ id, accountId: acct.id, name: name.trim() || "Patient", gender: extra.gender ?? "other", ageYears: extra.ageYears ?? null, createdByStaffId: doctorId });
  });
  return id;
}

const practiceOf = (db: Db, ownerId: string, kind: string) =>
  db.select().from(practiceRecords).where(and(eq(practiceRecords.ownerId, ownerId), eq(practiceRecords.kind, kind), eq(practiceRecords.deleted, false)));

export default async function extraRoutes(app: FastifyInstance) {
  const { db } = app;
  const anyStaff = { preHandler: staffOnly("doctor", "assistant") };
  const doctorOnly = { preHandler: staffOnly("doctor") };
  const ownerFor = async (req: Parameters<typeof staff>[0], ownerId?: string) => {
    const user = staff(req);
    const team = await teamIds(db, user);
    const owner = ownerId ?? (user.role === "doctor" ? user.sub : team.find((id) => id !== user.sub));
    if (!owner || !team.includes(owner)) throw forbidden();
    return owner;
  };

  // ---------- Files ----------
  app.post("/files", { ...anyStaff, bodyLimit: 8 * 1024 * 1024 }, async (req) => {
    const body = FileInput.extend({ ownerId: z.string().uuid().optional() }).parse(req.body);
    const owner = await ownerFor(req, body.ownerId);
    return saveFile(db, owner, body, staff(req).sub);
  });

  app.get("/files/:id", anyStaff, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const [f] = await db.select().from(files).where(eq(files.id, id));
    if (!f) throw notFound("File");
    if (!(await teamIds(db, staff(req))).includes(f.ownerId)) throw forbidden();
    reply.header("content-type", f.mime).header("content-disposition", `inline; filename="${encodeURIComponent(f.name)}"`).header("cache-control", "private, max-age=86400");
    return reply.send(f.data);
  });

  // ---------- Diagnostic centre link ----------
  /**
   * The centre's lab system posts a finished report here. It lands in the doctor's report inbox
   * and in the patient's file, matched by the patient's mobile number.
   * Auth: header x-centre-key must equal CENTRE_API_KEY (one key per partner centre in production).
   */
  app.post("/centre/reports", { bodyLimit: 8 * 1024 * 1024 }, async (req) => {
    const key = String(req.headers["x-centre-key"] ?? "");
    const want = process.env.CENTRE_API_KEY ?? (process.env.DEMO === "1" ? "demo-centre-key" : "");
    if (!want || key.length !== want.length || !timingSafeEqual(Buffer.from(key), Buffer.from(want))) throw new ApiError(401, "UNAUTHORIZED", "Wrong centre key");
    const body = z.object({
      centre: z.string().min(1).max(120),
      doctorPhone: Phone, patientPhone: Phone, patientName: z.string().min(1).max(120),
      testName: z.string().min(1).max(200), reportDate: z.string().date(),
      results: z.array(z.object({ name: z.string(), value: z.string(), unit: z.string().optional(), range: z.string().optional(), flag: z.enum(["high", "low", "normal"]).optional() })).default([]),
      file: FileInput.optional(),
    }).parse(req.body);
    const [doc] = await db.select().from(staffUsers).where(and(eq(staffUsers.phone, body.doctorPhone), eq(staffUsers.role, "doctor")));
    if (!doc) throw notFound("Doctor");
    const patientId = await findOrCreatePatient(db, body.patientPhone, body.patientName, doc.id);
    const file = body.file ? await saveFile(db, doc.id, body.file, `centre:${body.centre}`) : undefined;
    const id = await putPractice(db, doc.id, "labReport", {
      patientId, title: body.testName, reportDate: body.reportDate, source: "centre", centre: body.centre,
      results: body.results, fileId: file?.id ?? null, fileName: body.file?.name ?? null, mime: body.file?.mime ?? null, seen: false,
      receivedAt: new Date().toISOString(),
    }, null);
    await audit(db, { actorType: "system", action: "centre.report", patientId, meta: { centre: body.centre, test: body.testName } });
    return { id, patientId };
  });

  // ---------- Team (assistant accounts) ----------
  app.get("/team", doctorOnly, async (req) => {
    const me = staff(req).sub;
    const rows = await db.select({ id: staffUsers.id, name: staffUsers.name, phone: staffUsers.phone, active: staffUsers.active, createdAt: staffUsers.createdAt, permissions: assistantDoctors.permissions })
      .from(assistantDoctors).innerJoin(staffUsers, eq(staffUsers.id, assistantDoctors.assistantId)).where(eq(assistantDoctors.doctorId, me));
    return { members: rows.map((r) => ({ ...r, permissions: { ...DEFAULT_PERMISSIONS, ...(r.permissions ?? {}) } })) };
  });

  app.post("/team", doctorOnly, async (req) => {
    const PermInput = z.object(Object.fromEntries(PERMISSIONS.map((p) => [p, z.boolean().optional()])) as Record<(typeof PERMISSIONS)[number], z.ZodOptional<z.ZodBoolean>>);
    const body = z.object({ name: z.string().min(1).max(120), phone: Phone, password: z.string().min(6).max(100), permissions: PermInput.optional() }).parse(req.body);
    const me = staff(req);
    const [exists] = await db.select().from(staffUsers).where(eq(staffUsers.phone, body.phone));
    if (exists) {
      if (exists.role !== "assistant") throw new ApiError(409, "CONFLICT", "This number already belongs to a doctor account");
      await db.insert(assistantDoctors).values({ assistantId: exists.id, doctorId: me.sub, permissions: body.permissions ?? null }).onConflictDoNothing();
      return { id: exists.id, linked: true };
    }
    const id = randomUUID();
    await db.insert(staffUsers).values({ id, role: "assistant", name: body.name, phone: body.phone, passwordHash: await hashPassword(body.password), clinicId: me.clinicId });
    await db.insert(assistantDoctors).values({ assistantId: id, doctorId: me.sub, permissions: body.permissions ?? null });
    await audit(db, { actorType: "staff", actorId: me.sub, action: "team.add", meta: { assistantId: id } });
    return { id, linked: false };
  });

  app.post("/team/:id", doctorOnly, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ active: z.boolean().optional(), password: z.string().min(6).max(100).optional(), name: z.string().min(1).max(120).optional(),
      permissions: z.record(z.enum(PERMISSIONS), z.boolean()).optional() }).parse(req.body);
    const [link] = await db.select().from(assistantDoctors).where(and(eq(assistantDoctors.assistantId, id), eq(assistantDoctors.doctorId, staff(req).sub)));
    if (!link) throw notFound("Team member");
    if (body.permissions) await db.update(assistantDoctors).set({ permissions: { ...DEFAULT_PERMISSIONS, ...(link.permissions ?? {}), ...body.permissions } })
      .where(and(eq(assistantDoctors.assistantId, id), eq(assistantDoctors.doctorId, staff(req).sub)));
    await db.update(staffUsers).set({
      ...(body.active !== undefined ? { active: body.active } : {}),
      ...(body.name ? { name: body.name } : {}),
      ...(body.password ? { passwordHash: await hashPassword(body.password) } : {}),
    }).where(eq(staffUsers.id, id));
    return { ok: true };
  });

  // ---------- SMS ----------
  app.post("/sms", anyStaff, async (req) => {
    const body = z.object({
      to: z.string(), text: z.string().min(1).max(640),
      kind: z.enum(["serial", "reminder", "prescription", "booking", "video", "other"]), patientId: z.string().uuid().optional(),
    }).parse(req.body);
    const phone = normalizeBdPhone(body.to);
    if (!phone) throw new ApiError(400, "VALIDATION", "Not a valid Bangladeshi mobile number");
    await requirePermission(db, staff(req), "sms");
    const owner = await ownerFor(req);
    const r = await sms.send(phone, body.text);
    const id = await putPractice(db, owner, "sms", { to: phone, text: body.text, kind: body.kind, patientId: body.patientId ?? null, status: r.sent ? "sent" : "logged", detail: r.detail ?? null, sentAt: new Date().toISOString() }, staff(req).sub);
    return { id, status: r.sent ? "sent" : "logged", detail: r.detail };
  });

  // ---------- Public doctor page and online booking (no login) ----------
  async function publicDoctor(slug: string) {
    const [prof] = await db.select().from(practiceRecords).where(and(eq(practiceRecords.kind, "profile"), eq(practiceRecords.deleted, false),
      sql`lower(${practiceRecords.data}->>'bookingSlug') = ${slug.toLowerCase()}`, sql`(${practiceRecords.data}->>'bookingOn')::boolean is true`));
    if (!prof) throw notFound("Doctor page");
    return prof;
  }

  app.get("/public/doctors/:slug", async (req) => {
    const { slug } = z.object({ slug: z.string().min(2).max(60) }).parse(req.params);
    const prof = await publicDoctor(slug);
    const d = prof.data as Record<string, string | undefined>;
    const [[user], [dp], chambers] = await Promise.all([
      db.select({ name: staffUsers.name }).from(staffUsers).where(eq(staffUsers.id, prof.ownerId)),
      db.select().from(doctorProfiles).where(eq(doctorProfiles.userId, prof.ownerId)),
      practiceOf(db, prof.ownerId, "chamber"),
    ]);
    return {
      name: d.nameEn || user?.name, nameBn: d.nameBn ?? null, degrees: d.degrees ?? dp?.degrees ?? null, designation: d.designation ?? null,
      specialty: d.specialty ?? dp?.specialty ?? null, about: d.about ?? null, bmdcNo: d.bmdcNo ?? dp?.bmdcNo ?? null, bmdcVerified: !!dp?.verifiedAt,
      chambers: chambers.filter((c) => c.data.active !== false).map((c) => {
        const x = c.data as { name: string; area?: string; address?: string; schedule?: string; phone?: string; fees?: { new: number; followUp: number }; days?: number[] };
        return { id: c.id, name: x.name, area: x.area ?? null, address: x.address ?? null, schedule: x.schedule ?? null, phone: x.phone ?? null, feeNew: x.fees?.new ?? null, feeFollowUp: x.fees?.followUp ?? null, days: x.days ?? null };
      }),
    };
  });

  app.post("/public/doctors/:slug/book", async (req) => {
    const { slug } = z.object({ slug: z.string().min(2).max(60) }).parse(req.params);
    const body = z.object({
      chamberId: z.string().uuid(), date: z.string().date(), name: z.string().min(2).max(120), phone: z.string(),
      gender: z.enum(["male", "female", "other"]).default("other"), ageYears: z.number().int().min(0).max(120).optional(), note: z.string().max(300).optional(),
    }).parse(req.body);
    const phone = normalizeBdPhone(body.phone);
    if (!phone) throw new ApiError(400, "VALIDATION", "Enter a valid mobile number (01XXXXXXXXX)");
    const todayStr = new Date().toISOString().slice(0, 10);
    const max = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
    if (body.date < todayStr || body.date > max) throw new ApiError(400, "VALIDATION", "Pick a date within the next 60 days");
    const prof = await publicDoctor(slug);
    const doctorId = prof.ownerId;
    const [chamber] = await db.select().from(practiceRecords).where(and(eq(practiceRecords.id, body.chamberId), eq(practiceRecords.ownerId, doctorId), eq(practiceRecords.kind, "chamber")));
    if (!chamber || chamber.deleted || chamber.data.active === false) throw notFound("Chamber");

    // At most 3 online bookings per number per day, so the page cannot be used to flood a chamber.
    const [cnt] = await db.select({ n: sql<number>`count(*)::int` }).from(practiceRecords).where(and(eq(practiceRecords.ownerId, doctorId), eq(practiceRecords.kind, "visit"),
      sql`${practiceRecords.data}->>'bookedPhone' = ${phone}`, sql`${practiceRecords.clientUpdatedAt} > now() - interval '1 day'`));
    if ((cnt?.n ?? 0) >= 3) throw new ApiError(429, "RATE_LIMITED", "Too many bookings from this number today. Please call the chamber.");

    const patientId = await findOrCreatePatient(db, phone, body.name, doctorId, { gender: body.gender, ageYears: body.ageYears });
    const visits = await db.select({ data: practiceRecords.data }).from(practiceRecords).where(and(eq(practiceRecords.ownerId, doctorId), eq(practiceRecords.kind, "visit"), eq(practiceRecords.deleted, false),
      sql`${practiceRecords.data}->>'chamberId' = ${body.chamberId}`));
    const sameDay = visits.map((v) => v.data as { date: string; serial: number; patientId: string; status: string });
    if (sameDay.some((v) => v.date === body.date && v.patientId === patientId && v.status !== "cancelled")) throw new ApiError(409, "CONFLICT", "You already have a serial on this day");
    const serial = Math.max(100, ...sameDay.filter((v) => v.date === body.date).map((v) => v.serial)) + 1;
    const seenBefore = sameDay.some((v) => v.patientId === patientId && v.status === "done");
    const fees = (chamber.data as { fees?: { new: number; followUp: number } }).fees;
    const type = seenBefore ? "followUp" : "new";
    const id = await putPractice(db, doctorId, "visit", {
      date: body.date, chamberId: body.chamberId, patientId, serial, type, status: "booked", fee: (type === "new" ? fees?.new : fees?.followUp) ?? 0, paid: 0,
      source: "online", bookedPhone: phone, note: body.note ?? "",
    }, null);
    const chName = (chamber.data as { name: string }).name;
    const docName = (prof.data as { nameEn?: string }).nameEn ?? "the doctor";
    await sms.send(phone, `Serial ${serial} booked with ${docName} at ${chName} on ${body.date}. Please arrive on time.`).catch(() => undefined);
    return { id, serial, date: body.date, chamber: chName };
  });

  // ---------- AI help ----------
  app.get("/ai/status", anyStaff, async () => ({ enabled: !!process.env.ANTHROPIC_API_KEY }));

  /**
   * Medicine suggestions for a diagnosis, plus interaction and dose warnings for the current list.
   * Sends no name or phone number: only age, sex, weight, diagnosis, complaints, allergies and medicines.
   */
  app.post("/ai/suggest", { preHandler: staffOnly("doctor") }, async (req) => {
    if (!process.env.ANTHROPIC_API_KEY) throw new ApiError(501, "AI_OFF", "AI help is not switched on for this server");
    const body = z.object({
      diagnosis: z.string().max(300), complaints: z.string().max(500).default(""), ageYears: z.number().nullable().optional(),
      gender: z.string().optional(), weightKg: z.number().nullable().optional(), allergies: z.array(z.string()).default([]),
      current: z.array(z.object({ brand: z.string(), generic: z.string(), dose: z.string(), days: z.number().nullable().optional() })).default([]),
    }).parse(req.body);
    const client = new Anthropic();
    const schema = {
      type: "object", additionalProperties: false, required: ["suggestions", "warnings"],
      properties: {
        suggestions: { type: "array", items: { type: "object", additionalProperties: false, required: ["generic", "dose", "timing", "days", "why"],
          properties: { generic: { type: "string" }, dose: { type: "string", description: "Bangladeshi notation such as 1+0+1" }, timing: { type: "string", enum: ["before_food", "after_food", "any"] }, days: { type: "integer" }, why: { type: "string" } } } },
        warnings: { type: "array", items: { type: "object", additionalProperties: false, required: ["level", "text"],
          properties: { level: { type: "string", enum: ["high", "moderate", "info"] }, text: { type: "string" } } } },
      },
    };
    const res = await client.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      output_config: { effort: "low", format: { type: "json_schema", schema } },
      system: "You support a qualified doctor in Bangladesh who writes the prescription. Suggest first-line generic medicines available in Bangladesh for the diagnosis, with adult or weight-based doses in 1+0+1 notation, and list drug interactions, allergy clashes, duplicate drugs and dose problems in the current list. Be brief. The doctor decides; never refuse to answer because a doctor should decide.",
      messages: [{ role: "user", content: JSON.stringify(body) }],
    } as Anthropic.MessageCreateParamsNonStreaming);
    if (res.stop_reason === "refusal") throw new ApiError(422, "AI_REFUSED", "AI could not answer this one");
    const text = res.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "{}";
    try { return JSON.parse(text); } catch { throw new ApiError(502, "AI_BAD_ANSWER", "AI gave an answer we could not read"); }
  });

  /** Lets the app check a slug before saving it. */
  app.get("/public/slug/:slug", doctorOnly, async (req) => {
    const { slug } = z.object({ slug: z.string() }).parse(req.params);
    const taken = await db.select({ ownerId: practiceRecords.ownerId }).from(practiceRecords)
      .where(and(eq(practiceRecords.kind, "profile"), sql`lower(${practiceRecords.data}->>'bookingSlug') = ${slug.toLowerCase()}`));
    return { free: taken.every((t) => t.ownerId === staff(req).sub) };
  });

}
