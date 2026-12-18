import type { Kv } from "./kv";
import type { Allergy, Generic, Medicine, OutboxEntry, Patient, PracticeKind, PracticeMap, PracticeRow, Prescription, Session } from "./types";
export type { Medicine };
import { normalizeBdPhone } from "@rx/shared";

type Cols = {
  patients: Patient; prescriptions: Prescription; allergies: Allergy; generics: Generic; medicines: Medicine; outbox: OutboxEntry; practice: PracticeRow;
};
const COLS: (keyof Cols)[] = ["patients", "prescriptions", "allergies", "generics", "medicines", "outbox", "practice"];
export type Prefs = { lang?: "bn" | "en"; textSize?: "normal" | "large" | "xl"; chamberId?: string; sidebar?: "open" | "closed" };
type Meta = { session?: Session | null; cursor?: number; lastSyncAt?: string | null; epoch?: string; prefs?: Prefs; permissions?: import("./perm").Permissions };

/**
 * Everything the doctor needs offline, kept in memory and written through to local storage.
 * A doctor's working set (their patients and the medicine list) is small enough to hold in memory.
 */
export class Store {
  private maps = Object.fromEntries(COLS.map((c) => [c, new Map()])) as { [K in keyof Cols]: Map<string, Cols[K]> };
  meta: Meta = {};
  private listeners = new Set<() => void>();
  version = 0;

  constructor(private kv: Kv) {}

  async load() {
    for (const c of COLS) {
      const rows = await this.kv.all<Cols[typeof c] & { id: string }>(c);
      const m = this.maps[c] as Map<string, unknown>;
      for (const r of rows) m.set(r.id, r);
    }
    const [meta] = await this.kv.all<Meta>("meta");
    this.meta = meta ?? {};
    this.emit();
  }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  getVersion = () => this.version;
  private emit() { this.version++; this.listeners.forEach((l) => l()); }

  async setMeta(patch: Partial<Meta>) {
    this.meta = { ...this.meta, ...patch };
    await this.kv.put("meta", "meta", { ...this.meta, id: "meta" });
    this.emit();
  }

  /** Logging in as a different user on this computer starts from an empty local copy. */
  async resetIfOtherUser(userId: string) {
    if (this.meta.session && this.meta.session.user.id !== userId) {
      await this.kv.clear();
      for (const c of COLS) this.maps[c].clear();
      this.meta = {};
    }
  }

  /** Server data was rebuilt: drop the local copy (keep the login and screen settings) and download again. */
  async resetData() {
    const { session, prefs } = this.meta;
    await this.kv.clear();
    for (const c of COLS) this.maps[c].clear();
    this.meta = {};
    await this.setMeta({ session, prefs });
  }

  /** Live practice records of one kind, as plain objects with their id. */
  practice<K extends PracticeKind>(kind: K): PracticeMap[K][] {
    const out: PracticeMap[K][] = [];
    for (const r of this.maps.practice.values()) if (r.kind === kind && !r.deleted) out.push({ ...(r.data as object), id: r.id } as PracticeMap[K]);
    return out;
  }
  practiceOne<K extends PracticeKind>(kind: K, id: string): PracticeMap[K] | undefined {
    const r = this.maps.practice.get(id);
    return r && r.kind === kind && !r.deleted ? ({ ...(r.data as object), id: r.id } as PracticeMap[K]) : undefined;
  }
  /** The doctor who owns the practice data: the logged-in doctor, or an assistant's doctor. */
  ownerId() {
    const u = this.meta.session?.user;
    if (u?.role === "doctor") return u.id;
    for (const r of this.maps.practice.values()) return r.ownerId;
    return u?.id ?? "";
  }

  get<K extends keyof Cols>(col: K, id: string) { return this.maps[col].get(id); }
  list<K extends keyof Cols>(col: K) { return [...this.maps[col].values()]; }

  async put<K extends keyof Cols>(col: K, rows: Cols[K][], opts: { silent?: boolean } = {}) {
    if (!rows.length) return;
    const m = this.maps[col] as Map<string, Cols[K]>;
    for (const r of rows) m.set((r as { id: string }).id, r);
    await this.kv.putMany(col, rows.map((r) => ({ id: (r as { id: string }).id, value: r })));
    if (!opts.silent) this.emit();
  }
  async remove<K extends keyof Cols>(col: K, id: string) {
    this.maps[col].delete(id);
    await this.kv.del(col, id);
    this.emit();
  }

  // ---- queries ----
  patientsByPhone(input: string) {
    const phone = normalizeBdPhone(input);
    if (!phone) return [];
    return this.list("patients").filter((p) => p.phone === phone);
  }
  searchPatients(q: string) {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    const digits = s.replace(/\D/g, "");
    return this.list("patients").filter((p) => p.name.toLowerCase().includes(s) || (digits.length >= 4 && p.phone.includes(digits))).slice(0, 20);
  }
  prescriptionsOf(patientId: string) {
    return this.list("prescriptions").filter((r) => r.patientId === patientId)
      .sort((a, b) => b.clientCreatedAt.localeCompare(a.clientCreatedAt));
  }
  allergiesOf(patientId: string) {
    const g = this.maps.generics;
    return this.list("allergies").filter((a) => a.patientId === patientId)
      .map((a) => ({ ...a, genericName: a.genericName ?? g.get(a.genericId)?.name ?? "Unknown" }));
  }
  genericName(id: string) { return this.maps.generics.get(id)?.name ?? ""; }
  /**
   * Brand or generic search. Words narrow the match ("napa 500" or "para syr").
   * Medicines this doctor uses most come first.
   */
  searchMedicines(q: string, usage: Map<string, { count: number }> = new Map(), limit = 12) {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const g = this.maps.generics;
    const [first, ...more] = words;
    const out: (Medicine & { genericName: string; rank: number })[] = [];
    for (const m of this.maps.medicines.values()) {
      if (m.active === false) continue;
      const brand = m.brandName.toLowerCase();
      const gen = (g.get(m.genericId)?.name ?? "").toLowerCase();
      let rank: number;
      if (brand.startsWith(first!)) rank = 0;
      else if (gen.startsWith(first!)) rank = 2;
      else if (first!.length >= 3 && (brand.includes(first!) || gen.includes(first!))) rank = 3;
      else continue;
      const hay = `${brand} ${gen} ${m.strength ?? ""} ${m.form ?? ""} ${m.manufacturer ?? ""}`.toLowerCase();
      if (!more.every((w) => hay.includes(w))) continue;
      const used = usage.get(m.id)?.count ?? 0;
      if (used) rank -= 1 + Math.min(used, 20) / 20;
      // Tablets and capsules are what doctors write most; other forms follow.
      if (!/tablet|capsule/i.test(m.form ?? "")) rank += 0.3;
      if (/suspended/i.test(m.manufacturer ?? "")) rank += 1;
      out.push({ ...m, genericName: g.get(m.genericId)?.name ?? "", rank });
    }
    // The registry lists some products more than once (several DAR numbers): show each once.
    const seen = new Set<string>();
    const unique = out.filter((m) => { const k = `${m.brandName}|${m.strength}|${m.form}|${m.manufacturer}`.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
    return unique.sort((a, b) => a.rank - b.rank || a.brandName.length - b.brandName.length || a.brandName.localeCompare(b.brandName)).slice(0, limit);
  }
  /** Generic ids an item stands for: itself plus, for a combination, each ingredient. */
  genericParts(id: string) { return [id, ...(this.maps.generics.get(id)?.components ?? [])]; }
  pendingCount() { return this.list("outbox").length; }
  failed() { return this.list("outbox").filter((o) => o.lastError); }
}
