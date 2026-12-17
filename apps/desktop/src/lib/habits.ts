import type { Store } from "./store";
import type { Timing } from "./types";

export interface Habit { count: number; dose: string; timing: Timing; days: number | null }

/**
 * What this doctor usually does, learned from their own saved prescriptions on this computer:
 * the medicines they use most and the dose/days they last used for each, plus their usual
 * complaints, diagnoses and advice lines. Nothing leaves the device.
 */
export function habits(store: Store) {
  const me = store.meta.session?.user.id;
  const meds = new Map<string, Habit>();
  const text = { complaints: new Map<string, number>(), diagnosis: new Map<string, number>(), advice: new Map<string, number>(), tests: new Map<string, number>() };
  const bump = (m: Map<string, number>, v: string) => { const k = v.trim(); if (k) m.set(k, (m.get(k) ?? 0) + 1); };
  const mine = store.list("prescriptions").filter((r) => !r.doctorId || r.doctorId === me)
    .sort((a, b) => a.clientCreatedAt.localeCompare(b.clientCreatedAt));
  for (const r of mine) {
    for (const i of r.items) {
      if (!i.medicineId) continue;
      const h = meds.get(i.medicineId);
      meds.set(i.medicineId, { count: (h?.count ?? 0) + 1, dose: i.dose, timing: i.timing, days: i.durationDays });
    }
    r.complaints.split(/[,\n]/).forEach((v) => bump(text.complaints, v));
    r.diagnosis.split(/[,\n]/).forEach((v) => bump(text.diagnosis, v));
    r.advice.split(/\n/).forEach((v) => bump(text.advice, v));
    r.tests.forEach((v) => bump(text.tests, v));
  }
  const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  return { meds, complaints: top(text.complaints), diagnosis: top(text.diagnosis), advice: top(text.advice), tests: top(text.tests) };
}
export type Habits = ReturnType<typeof habits>;
