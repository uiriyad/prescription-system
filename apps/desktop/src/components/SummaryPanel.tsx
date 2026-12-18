import { useEffect, useState } from "react";
import { addAllergy } from "../lib/actions";
import { api } from "../lib/api";
import { useApp, useSyncState } from "../lib/context";
import { t } from "../lib/ui";
import type { Prescription } from "../lib/types";

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function SummaryPanel({ patientId, onRepeat }: { patientId: string; onRepeat: (rx: Prescription) => void }) {
  const { store } = useApp();
  const allergies = store.allergiesOf(patientId);
  const visits = store.prescriptionsOf(patientId);
  const active = visits.flatMap((r) => r.items
    .filter((i) => i.durationDays == null || new Date(r.clientCreatedAt).getTime() + i.durationDays * 86_400_000 > Date.now())
    .map((i) => ({ ...i, rxId: r.id })))
    .filter((i, n, all) => all.findIndex((x) => x.brandText === i.brandText) === n);

  return (
    <div className="stack">
      <section>
        <div className="section-title">Allergies · do not give</div>
        {allergies.length === 0 && <div className="small muted">None recorded</div>}
        {allergies.map((a) => <div key={a.id} className="row" style={{ marginBottom: 4 }}><span className="tag red">{a.genericName}</span><span className="small">{a.reaction} · {a.severity}</span></div>)}
        <AddAllergy patientId={patientId} />
      </section>
      <section>
        <div className="section-title">Current medicines</div>
        {active.length === 0 ? <div className="small muted">None</div> : active.map((i) => <div key={i.id} className="small">{i.brandText} · {i.dose}</div>)}
      </section>
      <section>
        <div className="section-title">Your visits ({visits.length})</div>
        {visits.map((r) => <Visit key={r.id} rx={r} action={<button className="btn small" onClick={() => onRepeat(r)}>Repeat</button>} />)}
        {visits.length === 0 && <div className="small muted">First visit</div>}
      </section>
      <FullHistory patientId={patientId} />
    </div>
  );
}

function Visit({ rx, action }: { rx: Prescription; action?: React.ReactNode }) {
  return (
    <div className="visit">
      <div className="row"><b className="grow">{fmt(rx.clientCreatedAt)}</b>{action}</div>
      {rx.doctorName && <div className="small muted">{rx.doctorName}</div>}
      {rx.diagnosis && <div className="small">{rx.diagnosis}</div>}
      <div className="small muted">{rx.items.map((i) => i.brandText).join(", ")}</div>
    </div>
  );
}

function AddAllergy({ patientId }: { patientId: string }) {
  const { store } = useApp();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [genericId, setGenericId] = useState("");
  const [reaction, setReaction] = useState("");
  const [severity, setSeverity] = useState<"mild" | "moderate" | "severe">("moderate");
  if (!open) return <button className="btn small" style={{ marginTop: 6 }} onClick={() => setOpen(true)}>+ Add allergy</button>;
  const options = q ? store.list("generics").filter((g) => g.name.toLowerCase().startsWith(q.toLowerCase())).slice(0, 6) : [];
  return (
    <div className="card stack" style={{ marginTop: 6, padding: 12 }}>
      <div className="search"><label>Medicine (generic)
        <input value={q} onChange={(e) => { setQ(e.target.value); setGenericId(""); }} placeholder="e.g. Amoxicillin" /></label>
        {q && !genericId && options.length > 0 && <div className="dropdown">{options.map((g) => <button key={g.id} onMouseDown={() => { setGenericId(g.id); setQ(g.name); }}>{g.name}</button>)}</div>}
      </div>
      <label>Reaction<input value={reaction} onChange={(e) => setReaction(e.target.value)} placeholder="Rash, breathing trouble…" /></label>
      <div className="seg">{(["mild", "moderate", "severe"] as const).map((s) => <button key={s} className={severity === s ? "on" : ""} onClick={() => setSeverity(s)}>{s}</button>)}</div>
      <div className="row"><button className="btn small" onClick={() => setOpen(false)}>Cancel</button>
        <button className="btn small primary" disabled={!genericId || !reaction} onClick={async () => { await addAllergy(store, { patientId, genericId, reaction, severity }); setOpen(false); setQ(""); setReaction(""); }}>Save allergy</button></div>
      <div className="small muted">Any brand of this generic will be flagged.</div>
    </div>
  );
}

type Summary = { fullHistory: boolean; hiddenPrescriptions: number; prescriptions: Prescription[] };

/** Other doctors' prescriptions: needs the internet and the patient's OTP or QR (or an emergency reason). */
export function FullHistory({ patientId }: { patientId: string }) {
  const { store } = useApp();
  const st = useSyncState();
  const s = store.meta.session!;
  const [sum, setSum] = useState<Summary | null>(null);
  const [step, setStep] = useState<"idle" | "otp" | "emergency">("idle");
  const [code, setCode] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState("");
  const local = store.get("patients", patientId);
  const pendingUpload = store.list("outbox").some((o) => o.id === patientId);

  const load = async () => {
    try { setSum(await api<Summary>(s.serverUrl, `/patients/${patientId}/summary`, { token: s.token })); }
    catch { setSum(null); }
  };
  useEffect(() => { setSum(null); setStep("idle"); setMsg(""); if (st.online && !pendingUpload) void load(); }, [patientId, st.online, pendingUpload]);

  if (s.user.role !== "doctor" || !local) return null;
  if (!st.online) return <section className="netbox"><div className="section-title">{t("Other doctors · Pharmus network", "অন্য ডাক্তারদের প্রেসক্রিপশন")}</div><div className="small muted">{t("Needs internet.", "ইন্টারনেট লাগবে।")}</div></section>;
  if (!sum) return null;
  const others = sum.prescriptions.filter((r) => r.doctorId !== s.user.id);

  const run = async (fn: () => Promise<unknown>) => { setMsg(""); try { await fn(); } catch (e) { setMsg((e as Error).message); } };
  return (
    <section className="netbox">
      <div className="section-title">{t("Other doctors · Pharmus network", "অন্য ডাক্তারদের প্রেসক্রিপশন")}</div>
      {sum.fullHistory ? (
        others.length ? others.map((r) => <Visit key={r.id} rx={r} />) : <div className="small muted">No prescriptions from other doctors.</div>
      ) : sum.hiddenPrescriptions === 0 ? <div className="small muted">No prescriptions from other doctors.</div> : (
        <div className="stack">
          <div className="small"><b>{sum.hiddenPrescriptions}</b> prescription(s) from other doctors. The patient must agree before you see them.</div>
          {step === "idle" && <div className="row">
            <button className="btn small primary" onClick={() => run(async () => { await api(s.serverUrl, "/access/request-otp", { token: s.token, body: { patientId } }); setStep("otp"); })}>Send OTP to patient</button>
            <button className="btn small danger" onClick={() => setStep("emergency")}>Emergency</button>
          </div>}
          {step === "otp" && <div className="row">
            <input placeholder="Code from patient's SMS" value={code} onChange={(e) => setCode(e.target.value)} />
            <button className="btn small primary" onClick={() => run(async () => { await api(s.serverUrl, "/access/verify", { token: s.token, body: { patientId, code } }); await load(); })}>Open</button>
          </div>}
          {step === "emergency" && <div className="stack">
            <textarea placeholder="Why is this an emergency? (the patient gets an SMS and this is logged)" value={reason} onChange={(e) => setReason(e.target.value)} />
            <button className="btn small danger" disabled={reason.trim().length < 10} onClick={() => run(async () => { await api(s.serverUrl, "/access/emergency", { token: s.token, body: { patientId, reason } }); await load(); })}>Open with emergency access</button>
          </div>}
          {msg && <div className="alert small">{msg}</div>}
        </div>
      )}
    </section>
  );
}
