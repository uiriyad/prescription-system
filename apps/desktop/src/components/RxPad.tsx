import { useEffect, useMemo, useRef, useState } from "react";
import { doseInstructionBn, parseDose } from "@rx/shared";
import { allergyAlertsFor, emptyDraft, savePrescription, uuid, type Draft } from "../lib/actions";
import { useApp } from "../lib/context";
import type { Item, Prescription, Timing } from "../lib/types";
import { MedicineSearch } from "./MedicineSearch";
import { ageText } from "./PatientPanel";
import { printPrescription } from "./PrintView";

const DOSES = ["1+0+1", "1+1+1", "1+0+0", "0+0+1", "0+1+0", "½+0+½"];
const FOLLOW = [7, 15, 30];
const VITALS: [key: string, label: string][] = [["bpSystolic", "BP sys"], ["bpDiastolic", "BP dia"], ["pulse", "Pulse"], ["weightKg", "Weight kg"], ["tempF", "Temp °F"]];

export function RxPad({ patientId, initial }: { patientId: string; initial?: Draft }) {
  const { store, sync } = useApp();
  const patient = store.get("patients", patientId)!;
  const [d, setD] = useState<Draft>(initial ?? emptyDraft());
  const [testText, setTestText] = useState((initial?.tests ?? []).join(", "));
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const addRef = useRef<HTMLInputElement>(null);
  const allergies = store.allergiesOf(patientId);
  const allergicGenerics = useMemo(() => new Set(allergies.map((a) => a.genericId)), [allergies.length]);
  const alerts = allergyAlertsFor(store, patientId, d.items);

  const save = async (print: boolean) => {
    setError("");
    try {
      const rx = await savePrescription(store, patientId, { ...d, tests: testText.split(",").map((t) => t.trim()).filter(Boolean) });
      void sync.run();
      if (print) printPrescription(rx, patient, store.meta.session?.user.name ?? "");
      setD(emptyDraft()); setTestText("");
      setToast("Saved. It will appear in the patient's account" + (sync.state.online ? "." : " when the internet is back."));
      setTimeout(() => setToast(""), 3500);
    } catch (e) { setError((e as Error).message); }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); void save(true); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); addRef.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const setItem = (id: string, patch: Partial<Item>) => setD((x) => ({ ...x, items: x.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));

  return (
    <div className="pad">
      <div className="pt-strip">
        <h2>{patient.name}</h2>
        <span className="muted">{ageText(patient)} · {patient.gender} · {patient.phone.replace("+88", "")}</span>
      </div>
      {allergies.length > 0 && (
        <div className="alert">⚠ Do not give: {allergies.map((a) => <span key={a.id}><strong>{a.genericName}</strong> ({a.reaction}, {a.severity}) </span>)}</div>
      )}

      <div className="card stack">
        <label>Complaints<textarea rows={2} value={d.complaints} onChange={(e) => setD({ ...d, complaints: e.target.value })} /></label>
        <div className="vitals">
          {VITALS.map(([k, l]) => (
            <label key={k}>{l}<input inputMode="decimal" value={d.vitals[k] ?? ""} onChange={(e) => {
              const v = e.target.value; const vitals = { ...d.vitals };
              if (v === "" || Number.isNaN(Number(v))) delete vitals[k]; else vitals[k] = Number(v);
              setD({ ...d, vitals });
            }} /></label>
          ))}
        </div>
        <label>Diagnosis<input value={d.diagnosis} onChange={(e) => setD({ ...d, diagnosis: e.target.value })} /></label>
      </div>

      <div className="stack">
        <div className="section-title" style={{ margin: 0 }}>℞ Medicines</div>
        {d.items.map((it) => {
          const hit = alerts.find((a) => a.item.genericId === it.genericId);
          const parsed = parseDose(it.dose);
          return (
            <div key={it.id} className={"med" + (hit ? " allergic" : "")}>
              <div>
                <div className="name">{it.brandText}</div>
                <div className="small muted">{it.genericName}</div>
                {parsed && <div className="small bn" style={{ marginTop: 4 }}>{doseInstructionBn(parsed, it.timing, it.durationDays)}</div>}
                {hit && (
                  <div style={{ marginTop: 6 }}>
                    <div className="small" style={{ color: "var(--c-alert)", fontWeight: 600 }}>Allergy: {hit.allergy.reaction} ({hit.allergy.severity}). Remove, or give a reason:</div>
                    <input placeholder="Reason to give it anyway" value={it.allergyOverrideReason ?? ""} onChange={(e) => setItem(it.id, { allergyOverrideReason: e.target.value })} />
                  </div>
                )}
              </div>
              <div>
                <input value={it.dose} onChange={(e) => setItem(it.id, { dose: e.target.value })} style={parsed ? {} : { borderColor: "var(--c-alert)" }} />
                <div className="chips">{DOSES.map((x) => <button key={x} className={"chip" + (it.dose === x ? " on" : "")} onClick={() => setItem(it.id, { dose: x })}>{x}</button>)}</div>
              </div>
              <div className="seg">
                {(["before_food", "after_food", "any"] as Timing[]).map((t) => (
                  <button key={t} className={it.timing === t ? "on" : ""} onClick={() => setItem(it.id, { timing: t })}>{t === "before_food" ? "Before" : t === "after_food" ? "After" : "Any"}</button>
                ))}
              </div>
              <div>
                <input inputMode="numeric" placeholder="Days" value={it.durationDays ?? ""} onChange={(e) => setItem(it.id, { durationDays: e.target.value ? Number(e.target.value.replace(/\D/g, "")) || null : null })} />
                <div className="small muted">{it.durationDays ? "days" : "continue"}</div>
              </div>
              <button className="btn small ghost" title="Remove" onClick={() => setD({ ...d, items: d.items.filter((i) => i.id !== it.id) })}>✕</button>
            </div>
          );
        })}
        <MedicineSearch ref={addRef} allergicGenerics={allergicGenerics} onPick={(m) => setD((x) => ({
          ...x, items: [...x.items, { id: uuid(), medicineId: m.id, genericId: m.genericId, genericName: m.genericName, brandText: [m.brandName, m.strength].filter(Boolean).join(" "), dose: "1+0+1", timing: "after_food", durationDays: 7 }],
        }))} />
      </div>

      <div className="card stack">
        <label>Tests (comma separated)<input value={testText} onChange={(e) => setTestText(e.target.value)} placeholder="CBC, RBS" /></label>
        <label>Advice<textarea rows={2} className="bn" value={d.advice} onChange={(e) => setD({ ...d, advice: e.target.value })} /></label>
        <div className="row">
          <span className="small muted" style={{ fontWeight: 600 }}>Follow-up</span>
          {FOLLOW.map((n) => {
            const date = new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
            return <button key={n} className={"chip" + (d.followUpDate === date ? " on" : "")} onClick={() => setD({ ...d, followUpDate: d.followUpDate === date ? null : date })}>{n} days</button>;
          })}
          <input type="date" style={{ width: 160 }} value={d.followUpDate ?? ""} onChange={(e) => setD({ ...d, followUpDate: e.target.value || null })} />
        </div>
      </div>

      {error && <div className="alert">{error}</div>}
      <div className="footer-bar">
        <button className="btn" onClick={() => save(false)}>Save</button>
        <button className="btn green" onClick={() => save(true)}>Save &amp; Print <span className="small">(Ctrl+Enter)</span></button>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
export type { Prescription };
