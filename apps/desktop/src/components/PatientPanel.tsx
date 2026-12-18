import { useMemo, useState } from "react";
import { normalizeBdPhone } from "@rx/shared";
import { createPatient } from "../lib/actions";
import { api } from "../lib/api";
import { useApp, useSyncState } from "../lib/context";
import type { Gender, Patient } from "../lib/types";

export const ageText = (p: Pick<Patient, "ageYears" | "dateOfBirth">) => {
  if (!p.dateOfBirth) return p.ageYears != null ? `${p.ageYears}y` : "";
  const days = Math.floor((Date.now() - new Date(p.dateOfBirth).getTime()) / 86_400_000);
  if (days < 60) return `${Math.floor(days / 7)}w`;
  if (days < 730) return `${Math.floor(days / 30.44)}m`;
  return `${Math.floor(days / 365.25)}y`;
};
const genderText = (g: Gender) => (g === "male" ? "M" : g === "female" ? "F" : "O");

export function PatientPanel({ selected, onSelect }: { selected: string | null; onSelect: (id: string) => void }) {
  const { store } = useApp();
  const st = useSyncState();
  const [q, setQ] = useState("");
  const [remote, setRemote] = useState<{ phone: string; names: string[] } | null>(null);
  const phone = normalizeBdPhone(q);
  const onNumber = phone ? store.patientsByPhone(phone) : [];
  const matches = phone ? onNumber : store.searchPatients(q);
  const today = useMemo(() => {
    const d = new Date().toISOString().slice(0, 10);
    const ids = new Set(store.list("prescriptions").filter((r) => r.clientCreatedAt.startsWith(d)).map((r) => r.patientId));
    return store.list("patients").filter((p) => ids.has(p.id));
  }, [store.version]);

  // If online, also ask the server who is on this number (profiles created by other doctors).
  async function lookupRemote() {
    const s = store.meta.session;
    if (!s || !phone || !st.online) return;
    try {
      const r = await api<{ profiles: { id: string; name: string }[] }>(s.serverUrl, `/patients/lookup?phone=${encodeURIComponent(phone)}`, { token: s.token });
      setRemote({ phone, names: r.profiles.filter((p) => !store.get("patients", p.id)).map((p) => p.name) });
    } catch { /* offline: local data only */ }
  }

  return (
    <div className="stack">
      <label>Patient mobile number or name
        <input autoFocus value={q} placeholder="01XXXXXXXXX" onChange={(e) => { setQ(e.target.value); setRemote(null); }} onBlur={lookupRemote}
          onKeyDown={(e) => { if (e.key === "Enter") { if (matches.length === 1) onSelect(matches[0]!.id); else void lookupRemote(); } }} />
      </label>
      {matches.length > 0 && (
        <div className="plist">
          {phone && <div className="section-title">On this number</div>}
          {matches.map((p) => (
            <button key={p.id} className={"pitem" + (p.id === selected ? " active" : "")} onClick={() => onSelect(p.id)}>
              <div style={{ fontWeight: 600 }}>{p.name}</div>
              <div className="small muted">{genderText(p.gender)} · {ageText(p)} · {p.phone.replace("+88", "")}</div>
            </button>
          ))}
        </div>
      )}
      {remote && remote.phone === phone && remote.names.length > 0 && (
        <div className="small muted">Also on this number at other clinics: {remote.names.join(", ")}. Add them as a new profile here if this is the same person; their history from other doctors needs the patient's OTP.</div>
      )}
      {phone && <NewPatient phone={phone} onCreated={(p) => { onSelect(p.id); }} firstOnNumber={onNumber.length === 0} />}
      {!q && today.length > 0 && (
        <div><div className="section-title">Today</div>
          <div className="plist">{today.map((p) => (
            <button key={p.id} className={"pitem" + (p.id === selected ? " active" : "")} onClick={() => onSelect(p.id)}>
              <div style={{ fontWeight: 600 }}>{p.name}</div><div className="small muted">{p.phone.replace("+88", "")}</div>
            </button>))}
          </div>
        </div>
      )}
    </div>
  );
}

function NewPatient({ phone, onCreated, firstOnNumber }: { phone: string; onCreated: (p: Patient) => void; firstOnNumber: boolean }) {
  const { store } = useApp();
  const [open, setOpen] = useState(firstOnNumber);
  const [name, setName] = useState("");
  const [gender, setGender] = useState<Gender>("male");
  const [age, setAge] = useState("");
  const [err, setErr] = useState("");
  if (!open) return <button className="btn small" onClick={() => setOpen(true)}>+ Another person on this number</button>;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      const p = await createPatient(store, { phone, name, gender, ageYears: age ? Number(age) : undefined });
      setName(""); setAge(""); setOpen(false); onCreated(p);
    } catch (x) { setErr((x as Error).message); }
  }
  return (
    <form className="card stack" onSubmit={save}>
      <div className="section-title" style={{ margin: 0 }}>New patient · {phone.replace("+88", "")}</div>
      <label>Name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
      <div className="row">
        <label className="grow">Age (years)<input inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, ""))} /></label>
        <label className="grow">Gender
          <select value={gender} onChange={(e) => setGender(e.target.value as Gender)}><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></select>
        </label>
      </div>
      {err && <div className="alert small">{err}</div>}
      <button className="btn primary">Save patient</button>
      <p className="small muted" style={{ margin: 0 }}>This number becomes the patient's login. All prescriptions are saved to it.</p>
    </form>
  );
}
