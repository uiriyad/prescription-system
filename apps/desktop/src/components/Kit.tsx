import { useEffect, useState, type ReactNode } from "react";
import { normalizeBdPhone } from "@rx/shared";
import { createPatient, savePractice } from "../lib/actions";
import { can } from "../lib/perm";
import { useApp } from "../lib/context";
import type { Gender, Patient } from "../lib/types";
import { phoneText, t } from "../lib/ui";
import { Icon } from "./Icon";
import { ageText } from "./PatientPanel";

export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-head">
      <div className="grow"><h1>{title}</h1>{sub && <div className="sub">{sub}</div>}</div>
      {children}
    </header>
  );
}

export function Dialog({ title, onClose, children, foot, wide }: { title: string; onClose: () => void; children: ReactNode; foot?: ReactNode; wide?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={"dialog" + (wide ? " wide" : "")} role="dialog" aria-label={title}>
        <div className="dialog-head"><h2>{title}</h2><button className="iconbtn" onClick={onClose} aria-label={t("Close", "বন্ধ")}><Icon name="x" /></button></div>
        <div className="dialog-body">{children}</div>
        {foot && <div className="dialog-foot">{foot}</div>}
      </div>
    </div>
  );
}

let toastSet: ((s: string) => void) | null = null;
export const toast = (s: string) => toastSet?.(s);
export function Toaster() {
  const [s, set] = useState("");
  useEffect(() => { toastSet = (x) => { set(x); setTimeout(() => set(""), 3200); }; return () => { toastSet = null; }; }, []);
  return s ? <div className="toast" role="status">{s}</div> : null;
}

/**
 * Find a patient by mobile number or name, or register a new one on that number.
 * The mobile number is the patient's account: everyone on it shares one login.
 */
export function PatientPicker({ onPick, autoFocus = true }: { onPick: (p: Patient) => void; autoFocus?: boolean }) {
  const { store } = useApp();
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const phone = normalizeBdPhone(q);
  const list = phone ? store.patientsByPhone(phone) : store.searchPatients(q);
  return (
    <div className="stack">
      <label>{t("Mobile number or name", "মোবাইল নম্বর বা নাম")}
        <input autoFocus={autoFocus} value={q} placeholder="01XXXXXXXXX" onChange={(e) => { setQ(e.target.value); setAdding(false); }}
          onKeyDown={(e) => { if (e.key === "Enter" && list.length === 1) onPick(list[0]!); }} />
      </label>
      {list.length > 0 && <div className="plist">
        {list.map((p) => (
          <button key={p.id} className="pitem" onClick={() => onPick(p)}>
            <div className="row"><b className="grow">{p.name}</b><span className="small muted">{ageText(p)} · {p.gender === "male" ? t("Male", "পুরুষ") : p.gender === "female" ? t("Female", "মহিলা") : t("Other", "অন্যান্য")}</span></div>
            <div className="small muted">{phoneText(p.phone)}</div>
          </button>
        ))}
      </div>}
      {phone && can(store, "serial") && (adding || list.length === 0
        ? <NewPatientForm phone={phone} onCreated={onPick} />
        : <button className="btn" onClick={() => setAdding(true)}><Icon name="plus" />{t("Another person on this number", "এই নম্বরে আরেকজন")}</button>)}
      {!phone && q.length >= 2 && list.length === 0 && <div className="small muted">{t("No match. Type the full mobile number to register a new patient.", "মিল নেই। নতুন রোগী যোগ করতে পুরো মোবাইল নম্বর লিখুন।")}</div>}
    </div>
  );
}

function NewPatientForm({ phone, onCreated }: { phone: string; onCreated: (p: Patient) => void }) {
  const { store } = useApp();
  const [name, setName] = useState("");
  const [gender, setGender] = useState<Gender>("male");
  const [age, setAge] = useState("");
  const [address, setAddress] = useState("");
  const [err, setErr] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      const p = await createPatient(store, { phone, name, gender, ageYears: age ? Number(age) : undefined });
      if (address.trim()) await savePractice(store, "patientInfo", { patientId: p.id, address: address.trim() });
      onCreated(p);
    } catch (x) { setErr((x as Error).message); }
  }
  return (
    <form className="card stack" onSubmit={save} style={{ background: "#FAFAF8" }}>
      <div className="section-title" style={{ margin: 0 }}>{t("New patient", "নতুন রোগী")} · {phoneText(phone)}</div>
      <label>{t("Name", "নাম")}<input value={name} onChange={(e) => setName(e.target.value)} required autoFocus /></label>
      <div className="grid2">
        <label>{t("Age (years)", "বয়স (বছর)")}<input inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, ""))} /></label>
        <label>{t("Gender", "লিঙ্গ")}
          <select value={gender} onChange={(e) => setGender(e.target.value as Gender)}>
            <option value="male">{t("Male", "পুরুষ")}</option><option value="female">{t("Female", "মহিলা")}</option><option value="other">{t("Other", "অন্যান্য")}</option>
          </select>
        </label>
      </div>
      <label>{t("Address (optional)", "ঠিকানা (ইচ্ছা হলে)")}<input value={address} onChange={(e) => setAddress(e.target.value)} placeholder={t("Area, upazila", "এলাকা, উপজেলা")} /></label>
      {err && <div className="alert small">{err}</div>}
      <button className="btn primary">{t("Save patient", "রোগী সেভ করুন")}</button>
      <div className="small muted">{t("This number becomes the patient's login. Every prescription is saved to it.", "এই নম্বরটাই রোগীর লগইন। সব প্রেসক্রিপশন এই নম্বরে জমা থাকবে।")}</div>
    </form>
  );
}

/** Chamber picker remembered per device. */
export function useChamber() {
  const { store } = useApp();
  const chambers = store.practice("chamber").filter((c) => c.active !== false).sort((a, b) => a.name.localeCompare(b.name));
  const saved = store.meta.prefs?.chamberId;
  const current = chambers.find((c) => c.id === saved) ?? chambers[0];
  const set = (id: string) => store.setMeta({ prefs: { ...store.meta.prefs, chamberId: id } });
  return { chambers, current, set };
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty-state"><b>{title}</b>{children}</div>;
}
