/**
 * Database schema. Names follow FHIR resources where one fits:
 * Patient, Practitioner, MedicationRequest (prescription items), AllergyIntolerance, DiagnosticReport (documents).
 *
 * Rules:
 * - A phone account is the patient's user ID. One phone can hold several family profiles (patients).
 * - Prescriptions are append-only: never updated or deleted, only added.
 * - Every row that desktops sync carries server_seq (a global, increasing number) so a device pulls "everything after N".
 * - Ids are UUIDs created on the device, so offline records keep their id after sync.
 */
import { sql } from "drizzle-orm";
import { pgTable, pgEnum, pgSequence, bigint, uuid, text, timestamp, date, integer, boolean, jsonb, bigserial, index, uniqueIndex, primaryKey, customType } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

export const staffRole = pgEnum("staff_role", ["doctor", "assistant", "clinic_admin", "super_admin"]);
export const gender = pgEnum("gender", ["male", "female", "other"]);
export const timing = pgEnum("timing", ["before_food", "after_food", "any"]);
export const severity = pgEnum("severity", ["mild", "moderate", "severe"]);
export const docKind = pgEnum("doc_kind", ["lab_report", "old_prescription", "other"]);
export const otpPurpose = pgEnum("otp_purpose", ["patient_login", "record_access"]);
export const grantVia = pgEnum("grant_via", ["otp", "qr", "emergency"]);

const created = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
/** One global sequence for every synced table. Writers take a lock (see lib/syncLock.ts), so seq order = commit order and a cursor never skips a row. */
export const syncSeq = pgSequence("sync_seq");
const seq = () => bigint("server_seq", { mode: "number" }).notNull().default(sql`nextval('sync_seq')`);

// ---------- Organisation & staff ----------
export const clinics = pgTable("clinics", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  address: text("address"),
  phone: text("phone"),
  subscriptionStatus: text("subscription_status").notNull().default("trial"),
  createdAt: created(),
});

export const staffUsers = pgTable("staff_users", {
  id: uuid("id").primaryKey().defaultRandom(),
  role: staffRole("role").notNull(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  email: text("email"),
  passwordHash: text("password_hash").notNull(),
  totpSecret: text("totp_secret"),
  clinicId: uuid("clinic_id").references(() => clinics.id),
  active: boolean("active").notNull().default(true),
  createdAt: created(),
}, (t) => [uniqueIndex("staff_phone_uq").on(t.phone)]);

/** FHIR Practitioner */
export const doctorProfiles = pgTable("doctor_profiles", {
  userId: uuid("user_id").primaryKey().references(() => staffUsers.id),
  bmdcNo: text("bmdc_no").notNull(),
  degrees: text("degrees"),
  specialty: text("specialty"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  padLayout: jsonb("pad_layout").$type<Record<string, unknown>>().default({}),
}, (t) => [uniqueIndex("doctor_bmdc_uq").on(t.bmdcNo)]);

/** Assistant belongs to one or more doctors */
export const assistantDoctors = pgTable("assistant_doctors", {
  assistantId: uuid("assistant_id").notNull().references(() => staffUsers.id),
  doctorId: uuid("doctor_id").notNull().references(() => staffUsers.id),
  /** What this doctor allows the assistant to do; null = the defaults. */
  permissions: jsonb("permissions").$type<Partial<Record<string, boolean>>>(),
}, (t) => [primaryKey({ columns: [t.assistantId, t.doctorId] })]);

export const devices = pgTable("devices", {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => staffUsers.id),
  name: text("name"),
  lastPushAt: timestamp("last_push_at", { withTimezone: true }),
  lastPullSeq: integer("last_pull_seq").notNull().default(0),
  createdAt: created(),
});

// ---------- Patients ----------
/** The user ID: one row per mobile number */
export const phoneAccounts = pgTable("phone_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  phone: text("phone").notNull(),            // E.164, +8801XXXXXXXXX
  verifiedAt: timestamp("verified_at", { withTimezone: true }), // first successful patient OTP login
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [uniqueIndex("phone_uq").on(t.phone)]);

/** FHIR Patient: a family profile under a phone account */
export const patients = pgTable("patients", {
  id: uuid("id").primaryKey(),
  accountId: uuid("account_id").notNull().references(() => phoneAccounts.id),
  name: text("name").notNull(),
  gender: gender("gender").notNull(),
  dateOfBirth: date("date_of_birth"),
  ageYears: integer("age_years"),
  createdByStaffId: uuid("created_by_staff_id").references(() => staffUsers.id),
  serverSeq: seq(),
  createdAt: created(),
}, (t) => [index("patients_account_idx").on(t.accountId)]);

export const conditions = pgTable("conditions", {
  id: uuid("id").primaryKey(),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  name: text("name").notNull(),
  since: date("since"),
  recordedBy: uuid("recorded_by").references(() => staffUsers.id),
  serverSeq: seq(),
  createdAt: created(),
}, (t) => [index("conditions_patient_idx").on(t.patientId)]);

// ---------- Medicines ----------
export const generics = pgTable("generics", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  atcCode: text("atc_code"),
  /** For a combination product: the ids of its single generics (so an allergy to one ingredient is caught). */
  components: jsonb("components").$type<string[]>(),
  serverSeq: seq(),
}, (t) => [uniqueIndex("generic_name_uq").on(t.name)]);

export const medicines = pgTable("medicines", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** DGDA registry code from the national terminology server, e.g. "321-0036-067--seclo" (FHIR BDMedication.code) */
  code: text("code"),
  darNumber: text("dar_number"),
  brandName: text("brand_name").notNull(),
  genericText: text("generic_text"),
  genericId: uuid("generic_id").notNull().references(() => generics.id),
  strength: text("strength"),
  form: text("form"),               // tablet, capsule, syrup...
  manufacturer: text("manufacturer"),
  active: boolean("active").notNull().default(true),
  serverSeq: seq(),
}, (t) => [index("medicines_brand_idx").on(t.brandName), index("medicines_generic_idx").on(t.genericId), uniqueIndex("medicines_code_uq").on(t.code)]);

/** FHIR AllergyIntolerance: the do-not-give list, matched by generic */
export const allergies = pgTable("allergies", {
  id: uuid("id").primaryKey(),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  genericId: uuid("generic_id").notNull().references(() => generics.id),
  reaction: text("reaction").notNull(),
  severity: severity("severity").notNull(),
  recordedBy: uuid("recorded_by").references(() => staffUsers.id),
  serverSeq: seq(),
  createdAt: created(),
}, (t) => [index("allergies_patient_idx").on(t.patientId)]);

// ---------- Prescriptions (append-only) ----------
export const prescriptions = pgTable("prescriptions", {
  id: uuid("id").primaryKey(),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  doctorId: uuid("doctor_id").notNull().references(() => staffUsers.id),
  clinicId: uuid("clinic_id").references(() => clinics.id),
  complaints: text("complaints").notNull().default(""),
  diagnosis: text("diagnosis").notNull().default(""),
  advice: text("advice").notNull().default(""),
  tests: jsonb("tests").$type<string[]>().notNull().default([]),
  vitals: jsonb("vitals").$type<Record<string, number>>().notNull().default({}),
  followUpDate: date("follow_up_date"),
  clientCreatedAt: timestamp("client_created_at", { withTimezone: true }).notNull(),
  deviceId: uuid("device_id").references(() => devices.id),
  serverSeq: seq(),
  createdAt: created(),
}, (t) => [index("rx_patient_idx").on(t.patientId, t.clientCreatedAt), index("rx_doctor_idx").on(t.doctorId)]);

/** FHIR MedicationRequest */
export const prescriptionItems = pgTable("prescription_items", {
  id: uuid("id").primaryKey(),
  prescriptionId: uuid("prescription_id").notNull().references(() => prescriptions.id),
  medicineId: uuid("medicine_id").references(() => medicines.id),
  genericId: uuid("generic_id").notNull().references(() => generics.id),
  brandText: text("brand_text").notNull(),
  dose: text("dose").notNull(),                 // "1+0+1"
  timing: timing("timing").notNull(),
  durationDays: integer("duration_days"),       // null = continue
  note: text("note"),
  allergyOverrideReason: text("allergy_override_reason"),
  position: integer("position").notNull().default(0),
}, (t) => [index("rx_items_rx_idx").on(t.prescriptionId)]);

export const templates = pgTable("templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  doctorId: uuid("doctor_id").notNull().references(() => staffUsers.id),
  name: text("name").notNull(),
  diagnosis: text("diagnosis"),
  advice: text("advice"),
  items: jsonb("items").$type<unknown[]>().notNull().default([]),
  serverSeq: seq(),
});

/** Practice data a doctor keeps for themselves and their assistants: chambers, queue visits, ready sets, profile... */
export const practiceRecords = pgTable("practice_records", {
  id: uuid("id").primaryKey(),
  ownerId: uuid("owner_id").notNull().references(() => staffUsers.id),
  kind: text("kind").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
  deleted: boolean("deleted").notNull().default(false),
  clientUpdatedAt: timestamp("client_updated_at", { withTimezone: true }).notNull(),
  updatedBy: uuid("updated_by").references(() => staffUsers.id),
  serverSeq: seq(),
}, (t) => [index("practice_owner_seq_idx").on(t.ownerId, t.serverSeq)]);

export const favoriteMedicines = pgTable("favorite_medicines", {
  doctorId: uuid("doctor_id").notNull().references(() => staffUsers.id),
  medicineId: uuid("medicine_id").notNull().references(() => medicines.id),
}, (t) => [primaryKey({ columns: [t.doctorId, t.medicineId] })]);

// ---------- Documents (FHIR DiagnosticReport / scanned paper) ----------
export const documents = pgTable("documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  kind: docKind("kind").notNull(),
  title: text("title").notNull(),
  fileKey: text("file_key").notNull(),        // object key in MinIO; files never in DB
  mime: text("mime").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  reportDate: date("report_date"),
  uploadedByStaffId: uuid("uploaded_by_staff_id").references(() => staffUsers.id),
  uploadedByPatient: boolean("uploaded_by_patient").notNull().default(false),
  serverSeq: seq(),
  createdAt: created(),
}, (t) => [index("documents_patient_idx").on(t.patientId)]);

// ---------- Consent, OTP, audit ----------
export const otpCodes = pgTable("otp_codes", {
  id: uuid("id").primaryKey().defaultRandom(),
  phone: text("phone").notNull(),
  purpose: otpPurpose("purpose").notNull(),
  codeHash: text("code_hash").notNull(),
  requestedByStaffId: uuid("requested_by_staff_id").references(() => staffUsers.id),
  attempts: integer("attempts").notNull().default(0),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [index("otp_phone_idx").on(t.phone, t.createdAt)]);

/** A doctor may read a patient's full history from other doctors only while a grant is valid */
export const accessGrants = pgTable("access_grants", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull().references(() => phoneAccounts.id),
  doctorId: uuid("doctor_id").notNull().references(() => staffUsers.id),
  via: grantVia("via").notNull(),
  reason: text("reason"),                     // required for emergency
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: created(),
}, (t) => [index("grants_lookup_idx").on(t.accountId, t.doctorId)]);

export const auditLog = pgTable("audit_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  actorType: text("actor_type").notNull(),     // staff | patient | system
  actorId: uuid("actor_id"),
  action: text("action").notNull(),            // e.g. patient.history.view, rx.create, grant.emergency
  accountId: uuid("account_id"),
  patientId: uuid("patient_id"),
  meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
  ip: text("ip"),
  createdAt: created(),
}, (t) => [index("audit_account_idx").on(t.accountId, t.createdAt)]);

/** Files a doctor's team uploads (lab reports, scans, letterhead logos). Small files only (up to 5 MB). */
export const files = pgTable("files", {
  id: uuid("id").primaryKey(),
  ownerId: uuid("owner_id").notNull().references(() => staffUsers.id),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  data: bytea("data").notNull(),
  uploadedBy: text("uploaded_by").notNull(),   // a staff id, or "centre:<name>"
  createdAt: created(),
}, (t) => [index("files_owner_idx").on(t.ownerId)]);
