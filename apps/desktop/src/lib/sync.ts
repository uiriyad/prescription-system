import { api, ApiFailure, Offline } from "./api";
import type { Store } from "./store";
import type { Allergy, Generic, Medicine, OutboxEntry, Patient, PracticeRow, Prescription } from "./types";

type PullResponse = {
  patients: Patient[]; prescriptions: Prescription[]; allergies: Allergy[]; generics: Generic[]; medicines: Medicine[]; practice?: PracticeRow[];
  nextAfter: number; hasMore: boolean; epoch?: string; permissions?: import("./perm").Permissions;
};
type PushResponse = { results: { id: string; status: "ok" | "error"; code?: string; message?: string }[] };

/** Errors that will not fix themselves by retrying: kept in the outbox and shown to the doctor. */
const PERMANENT = new Set(["VALIDATION", "ALLERGY_CONFLICT", "FORBIDDEN", "NOT_FOUND"]);

export type SyncState = { online: boolean; syncing: boolean; error?: string };

export class SyncEngine {
  state: SyncState = { online: navigator.onLine, syncing: false };
  private timer?: ReturnType<typeof setInterval>;
  private running?: Promise<void>;
  private listeners = new Set<() => void>();

  constructor(private store: Store) {}

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  getState = () => this.state;
  private set(patch: Partial<SyncState>) { this.state = { ...this.state, ...patch }; this.listeners.forEach((l) => l()); }

  start(intervalMs = 20_000) {
    this.stop();
    this.timer = setInterval(() => void this.run(), intervalMs);
    window.addEventListener("online", this.onOnline);
    void this.run();
  }
  stop() { if (this.timer) clearInterval(this.timer); window.removeEventListener("online", this.onOnline); }
  private onOnline = () => void this.run();

  /** Push the outbox, then pull changes. Safe to call any time; overlapping calls share one run. */
  run(): Promise<void> {
    if (!this.running) this.running = this.doRun().finally(() => { this.running = undefined; });
    return this.running;
  }

  private async doRun() {
    const s = this.store.meta.session;
    if (!s) return;
    this.set({ syncing: true });
    try {
      await this.push();
      await this.pull();
      await this.store.setMeta({ lastSyncAt: new Date().toISOString() });
      this.set({ online: true, error: undefined });
    } catch (e) {
      if (e instanceof Offline) this.set({ online: false });
      else if (e instanceof ApiFailure && e.status === 401) { this.set({ error: undefined }); await this.store.setMeta({ session: null }); }
      else this.set({ error: (e as Error).message });
    } finally {
      this.set({ syncing: false });
    }
  }

  private async push() {
    const s = this.store.meta.session!;
    // Retry everything not permanently failed, oldest first (patients before their prescriptions).
    const queue = this.store.list("outbox").filter((o) => !o.lastError || !PERMANENT.has(o.lastError.code))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    for (let i = 0; i < queue.length; i += 100) {
      const batch = queue.slice(i, i + 100);
      const res = await api<PushResponse>(s.serverUrl, "/sync/push", {
        token: s.token, body: { deviceId: s.deviceId, changes: batch.map((o) => ({ type: o.type, data: o.data })) },
      });
      for (const r of res.results) {
        if (r.status === "ok") await this.store.remove("outbox", r.id);
        else {
          const entry = this.store.get("outbox", r.id);
          if (entry) await this.store.put("outbox", [{ ...entry, lastError: { code: r.code ?? "ERROR", message: r.message ?? "" } } satisfies OutboxEntry]);
        }
      }
    }
  }

  private async pull() {
    const s = this.store.meta.session!;
    let after = this.store.meta.cursor ?? 0;
    for (let i = 0; i < 200; i++) {
      const r = await api<PullResponse>(s.serverUrl, `/sync/pull?after=${after}&limit=2000&deviceId=${s.deviceId}`, { token: s.token, timeoutMs: 60_000 });
      if (r.epoch && this.store.meta.epoch !== r.epoch) {
        if (this.store.meta.epoch) { await this.store.resetData(); after = 0; await this.store.setMeta({ epoch: r.epoch }); continue; }
        await this.store.setMeta({ epoch: r.epoch });
      }
      await this.store.put("generics", r.generics.map((g) => ({ id: g.id, name: g.name, components: g.components ?? null })), { silent: true });
      await this.store.put("medicines", r.medicines, { silent: true });
      await this.store.put("patients", r.patients, { silent: true });
      await this.store.put("allergies", r.allergies, { silent: true });
      await this.store.put("prescriptions", r.prescriptions, { silent: true });
      // A local edit still waiting to upload is newer than what the server sent: keep it.
      const waiting = new Set(this.store.list("outbox").filter((o) => o.type === "practice").map((o) => o.id));
      await this.store.put("practice", (r.practice ?? []).filter((x) => !waiting.has(x.id)).map((x) => ({ ...x, clientUpdatedAt: String(x.clientUpdatedAt) })), { silent: true });
      if (r.permissions && JSON.stringify(r.permissions) !== JSON.stringify(this.store.meta.permissions)) await this.store.setMeta({ permissions: r.permissions });
      after = r.nextAfter;
      await this.store.setMeta({ cursor: after });
      if (!r.hasMore) break;
    }
  }
}
