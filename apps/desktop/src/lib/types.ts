export type Gender = "male" | "female" | "other";
export type Timing = "before_food" | "after_food" | "any";
export interface Patient { id: string; phone: string; name: string; gender: Gender; dateOfBirth?: string | null; ageYears?: number | null; createdAt?: string }
export interface Item {
  id: string; medicineId: string | null; genericId: string; genericName: string; brandText: string;
  dose: string; timing: Timing; durationDays: number | null; note?: string | null; allergyOverrideReason?: string | null;
}
export interface Prescription {
  id: string; patientId: string; doctorId?: string; doctorName?: string; complaints: string; diagnosis: string; advice: string;
  tests: string[]; vitals: Record<string, number>; followUpDate: string | null; clientCreatedAt: string; items: Item[];
}
export interface Allergy { id: string; patientId: string; genericId: string; genericName?: string; reaction: string; severity: "mild" | "moderate" | "severe"; createdAt?: string }
export interface Generic { id: string; name: string; components?: string[] | null }
export interface Medicine { id: string; brandName: string; genericId: string; strength: string | null; form: string | null; manufacturer?: string | null; darNumber?: string | null; active?: boolean }
export type ChangeType = "patient" | "prescription" | "allergy" | "practice";
export interface OutboxEntry { id: string; type: ChangeType; data: unknown; createdAt: string; lastError?: { code: string; message: string } }
export interface Session { serverUrl: string; token: string; user: { id: string; name: string; role: string }; deviceId: string }

// ---- Practice data: the doctor's own records, shared with their assistants ----
export type PracticeKind = "chamber" | "visit" | "set" | "profile" | "referral" | "expense" | "patientInfo" | "advice" | "settlement";
export interface PracticeRow { id: string; ownerId: string; kind: PracticeKind; data: Record<string, unknown>; deleted: boolean; clientUpdatedAt: string }

export interface Chamber {
  id: string; name: string; area?: string; address?: string; phone?: string; schedule?: string;
  fees: { new: number; followUp: number; report: number };
  /** full: doctor keeps all; split: doctor gets doctorPct %; rent: doctor keeps all and pays a monthly rent */
  model: "full" | "split" | "rent"; doctorPct: number; rent: number; settle: "daily" | "monthly";
  freeFollowUpDays: number; active: boolean; color?: string;
}
export type VisitType = "new" | "followUp" | "report";
export type VisitStatus = "booked" | "waiting" | "consult" | "done" | "cancelled";
export interface Visit {
  id: string; date: string; time?: string; chamberId: string; patientId: string; serial: number; type: VisitType; status: VisitStatus;
  fee: number; paid: number; payMethod?: "cash" | "bkash" | "nagad" | "card"; prescriptionId?: string;
  checkedInAt?: string; calledAt?: string; doneAt?: string; note?: string; vitals?: Record<string, number>;
}
export interface SetItem { medicineId: string | null; genericId: string; brandText: string; dose: string; timing: Timing; durationDays: number | null }
export interface ReadySet { id: string; name: string; nameBn?: string; diagnosis: string; complaints: string[]; items: SetItem[]; tests: string[]; advice: string[] }
export interface Profile { id: string; nameEn: string; nameBn?: string; degrees?: string; designation?: string; bmdcNo?: string; specialty?: string; phone?: string; headerColor?: string; padTopMm?: number; padMode?: "plain" | "pad" }
export interface Referral { id: string; patientId: string; to: string; reason: string; urgency: "routine" | "soon" | "urgent"; status: "pending" | "completed" | "cancelled"; createdAt: string }
export interface Expense { id: string; chamberId: string; month: string; amount: number; note?: string }
export interface PatientInfo { id: string; patientId: string; address?: string; bloodGroup?: string; chronic?: ("dm" | "htn")[]; note?: string }
export interface Settlement { id: string; chamberId: string; period: string; gross: number; doctorShare: number; patients: number; settledAt: string }
export type PracticeMap = { chamber: Chamber; visit: Visit; set: ReadySet; profile: Profile; referral: Referral; expense: Expense; patientInfo: PatientInfo; advice: { id: string; text: string }; settlement: Settlement };
