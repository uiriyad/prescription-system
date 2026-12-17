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
export type ChangeType = "patient" | "prescription" | "allergy";
export interface OutboxEntry { id: string; type: ChangeType; data: unknown; createdAt: string; lastError?: { code: string; message: string } }
export interface Session { serverUrl: string; token: string; user: { id: string; name: string; role: string }; deviceId: string }
