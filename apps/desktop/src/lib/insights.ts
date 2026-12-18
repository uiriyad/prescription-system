import type { Store } from "./store";
import { dateOf, doctorShareOf, today } from "./actions";
import type { Chamber, Prescription, Visit } from "./types";

/** Follow-ups the doctor asked for: overdue (date passed, patient not back) and coming up in the next week. */
export function followUps(store: Store) {
  const me = store.ownerId();
  const latest = new Map<string, Prescription>();
  for (const r of store.list("prescriptions")) {
    if (r.doctorId && r.doctorId !== me) continue;
    const cur = latest.get(r.patientId);
    if (!cur || cur.clientCreatedAt < r.clientCreatedAt) latest.set(r.patientId, r);
  }
  const t = today(), week = today(7);
  // Back already: a visit after that prescription, or in today's queue.
  const backAfter = new Map<string, string>();
  for (const v of store.practice("visit")) if (v.status !== "cancelled" && v.status !== "booked" && (backAfter.get(v.patientId) ?? "") < v.date) backAfter.set(v.patientId, v.date);
  const out: { rx: Prescription; due: string; days: number; state: "overdue" | "today" | "soon" }[] = [];
  for (const rx of latest.values()) {
    if (!rx.followUpDate) continue;
    const back = backAfter.get(rx.patientId);
    if (back && (back > dateOf(rx.clientCreatedAt) || back === t)) continue;
    const due = rx.followUpDate;
    const days = Math.round((Date.parse(t) - Date.parse(due)) / 86_400_000);
    if (due < t) out.push({ rx, due, days, state: "overdue" });
    else if (due === t) out.push({ rx, due, days: 0, state: "today" });
    else if (due <= week) out.push({ rx, due, days, state: "soon" });
  }
  return out.sort((a, b) => a.due.localeCompare(b.due));
}

export type Period = { chamber: Chamber; period: string; visits: Visit[]; gross: number; doctorShare: number; settled?: { settledAt: string; gross: number } };

/** Money collected per chamber and period (a day for daily chambers, a month for monthly ones). */
export function periods(store: Store): Period[] {
  const chambers = new Map(store.practice("chamber").map((c) => [c.id, c]));
  const settled = new Map(store.practice("settlement").map((s) => [`${s.chamberId}|${s.period}`, s]));
  const map = new Map<string, Period>();
  for (const v of store.practice("visit")) {
    if (v.status === "cancelled" || v.status === "booked" || !v.paid) continue;
    const c = chambers.get(v.chamberId); if (!c) continue;
    const period = c.settle === "monthly" ? v.date.slice(0, 7) : v.date;
    const k = `${c.id}|${period}`;
    const p = map.get(k) ?? { chamber: c, period, visits: [], gross: 0, doctorShare: 0 };
    p.visits.push(v); p.gross += v.paid; p.doctorShare += doctorShareOf(c, v.paid);
    map.set(k, p);
  }
  for (const [k, p] of map) { const s = settled.get(k); if (s) p.settled = { settledAt: s.settledAt, gross: s.gross }; }
  return [...map.values()].sort((a, b) => b.period.localeCompare(a.period));
}
/** A period is open if it has money not yet settled (or more came in after it was settled). */
export const isOpen = (p: Period) => !p.settled || p.settled.gross !== p.gross;
export const isPast = (p: Period) => (p.period.length === 7 ? p.period < today().slice(0, 7) : p.period < today());

export const todaysVisits = (store: Store, chamberId?: string) =>
  store.practice("visit").filter((v) => v.date === today() && v.status !== "booked" && (!chamberId || v.chamberId === chamberId))
    .sort((a, b) => a.serial - b.serial);

/** Last value of a vital across the patient's prescriptions and queue vitals, with its date. */
export function vitalSeries(store: Store, patientId: string, key: string) {
  const pts: { date: string; v: number }[] = [];
  for (const r of store.prescriptionsOf(patientId)) if (r.vitals[key] != null) pts.push({ date: dateOf(r.clientCreatedAt), v: r.vitals[key]! });
  for (const v of store.practice("visit")) if (v.patientId === patientId && v.vitals?.[key] != null) pts.push({ date: v.date, v: v.vitals[key]! });
  return pts.sort((a, b) => a.date.localeCompare(b.date));
}
