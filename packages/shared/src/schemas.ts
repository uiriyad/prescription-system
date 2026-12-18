import { z } from "zod";
import { normalizeBdPhone } from "./phone";

export const Phone = z.string().transform((v, ctx) => {
  const n = normalizeBdPhone(v);
  if (!n) { ctx.addIssue({ code: "custom", message: "Invalid Bangladeshi mobile number" }); return z.NEVER; }
  return n;
});

export const Gender = z.enum(["male", "female", "other"]);
export const Timing = z.enum(["before_food", "after_food", "any"]);

export const PatientInput = z.object({
  id: z.string().uuid(),
  phone: Phone,
  name: z.string().min(1).max(120),
  gender: Gender,
  dateOfBirth: z.string().date().optional(),
  ageYears: z.number().int().min(0).max(130).optional(),
});

export const PrescriptionItemInput = z.object({
  id: z.string().uuid(),
  medicineId: z.string().uuid().nullable(),
  genericId: z.string().uuid(),
  brandText: z.string().min(1),
  dose: z.string().regex(/^\s*[\d½¼০-৯.]+\s*\+\s*[\d½¼০-৯.]+\s*\+\s*[\d½¼০-৯.]+\s*$/),
  timing: Timing,
  durationDays: z.number().int().positive().nullable(),
  note: z.string().max(300).optional(),
  allergyOverrideReason: z.string().max(300).optional(),
});

export const Vitals = z.object({
  bpSystolic: z.number().int().optional(),
  bpDiastolic: z.number().int().optional(),
  pulse: z.number().int().optional(),
  weightKg: z.number().optional(),
  tempF: z.number().optional(),
  spo2: z.number().optional(),
  /** Blood sugar, mmol/L */
  rbs: z.number().optional(),
}).partial();

export const PrescriptionInput = z.object({
  id: z.string().uuid(),
  patientId: z.string().uuid(),
  clientCreatedAt: z.string().datetime(),
  complaints: z.string().max(2000).default(""),
  diagnosis: z.string().max(1000).default(""),
  advice: z.string().max(2000).default(""),
  tests: z.array(z.string()).default([]),
  followUpDate: z.string().date().nullable().default(null),
  vitals: Vitals.default({}),
  items: z.array(PrescriptionItemInput).min(1),
});

export const AllergyInput = z.object({
  id: z.string().uuid(),
  patientId: z.string().uuid(),
  genericId: z.string().uuid(),
  reaction: z.string().min(1).max(300),
  severity: z.enum(["mild", "moderate", "severe"]),
});

/**
 * A doctor's practice data (chambers, queue visits, ready sets, profile, referrals, expenses...).
 * Stored as a document per id; the newest clientUpdatedAt wins. Owned by one doctor and shared with their assistants.
 */
export const PRACTICE_KINDS = ["chamber", "visit", "set", "profile", "referral", "expense", "patientInfo", "advice", "settlement", "labReport", "sms", "draft", "vaccine"] as const;
export const PracticeInput = z.object({
  id: z.string().uuid(),
  ownerId: z.string().uuid(),
  kind: z.enum(PRACTICE_KINDS),
  data: z.record(z.unknown()),
  deleted: z.boolean().default(false),
  clientUpdatedAt: z.string().datetime({ offset: true }),
});

/** One change sent by a desktop app in a sync push. */
export const SyncChange = z.discriminatedUnion("type", [
  z.object({ type: z.literal("patient"), data: PatientInput }),
  z.object({ type: z.literal("prescription"), data: PrescriptionInput }),
  z.object({ type: z.literal("allergy"), data: AllergyInput }),
  z.object({ type: z.literal("practice"), data: PracticeInput }),
]);
export const SyncPush = z.object({ deviceId: z.string().uuid(), changes: z.array(SyncChange).max(500) });

export type PatientInput = z.infer<typeof PatientInput>;
export type PrescriptionInput = z.infer<typeof PrescriptionInput>;
export type AllergyInput = z.infer<typeof AllergyInput>;
export type SyncChange = z.infer<typeof SyncChange>;
export type PracticeInput = z.infer<typeof PracticeInput>;
