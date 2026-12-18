import { useEffect, useMemo, useRef, useState } from "react";
import { doseInstructionBn, parseDose, searchTests } from "@rx/shared";
import { allergyAlertsFor, emptyDraft, savePractice, savePrescription, updateVisit, uuid, type Draft } from "../lib/actions";
import { useApp } from "../lib/context";
import { habits } from "../lib/habits";
import { parseQuick } from "../lib/quick";
import type { Item, ReadySet, Timing } from "../lib/types";
import { go, t } from "../lib/ui";
import { toast } from "./Kit";
import { ChipField } from "./ChipField";
import { letterheadOf, printPrescription, RxPrint } from "./PrintView";

const DOSES = ["1+0+1", "1+1+1", "1+0+0", "0+0+1", "0+1+0", "½+0+½"];
const DAYS: (number | null)[] = [3, 5, 7, 14, 30, null];
const FOLLOW = [3, 7, 15, 30];
const VITALS: [key: string, label: string, unit: string][] = [["bpSystolic", "BP", "sys"], ["bpDiastolic", "", "dia"], ["pulse", "Pulse", "/min"], ["weightKg", "Wt", "kg"], ["tempF", "Temp", "°F"], ["spo2", "SpO₂", "%"], ["rbs", "Sugar", "mmol"]];
const ADVICE_BN = [
  "প্রচুর পানি পান করবেন", "পর্যাপ্ত বিশ্রাম নিবেন", "তৈলাক্ত ও ভাজা খাবার এড়িয়ে চলবেন", "ধূমপান বর্জন করবেন",
  "প্রতিদিন ৩০ মিনিট হাঁটবেন", "লবণ কম খাবেন", "মিষ্টি ও চিনি এড়িয়ে চলবেন", "সময়মতো খাবার খাবেন",
  "ঠান্ডা খাবার এড়িয়ে চলবেন", "ওষুধের কোর্স সম্পূর্ণ করবেন", "জ্বর ১০২°F এর বেশি হলে দ্রুত যোগাযোগ করবেন",
];

/** Split and join helpers: the record keeps plain text; the screen edits chips. */
const toChips = (s: string, sep: RegExp) => s.split(sep).map((x) => x.trim()).filter(Boolean);
type UiDraft = Omit<Draft, "complaints" | "diagnosis" | "advice"> & { complaints: string[]; diagnosis: string[]; advice: string[] };
const fromDraft = (d: Draft): UiDraft => ({ ...d, complaints: toChips(d.complaints, /[,\n]/), diagnosis: toChips(d.diagnosis, /[,\n]/), advice: toChips(d.advice, /\n/) });
const toDraft = (d: UiDraft): Draft => ({ ...d, complaints: d.complaints.join(", "), diagnosis: d.diagnosis.join(", "), advice: d.advice.join("\n") });

export function RxPad({ patientId, initial, visitId }: { patientId: string; initial?: Draft; visitId?: string }) {
  const { store, sync } = useApp();
  const patient = store.get("patients", patientId)!;
  const visit = visitId ? store.practiceOne("visit", visitId) : undefined;
  const [d, setD] = useState<UiDraft>(() => { const x = fromDraft(initial ?? emptyDraft()); return visit?.vitals ? { ...x, vitals: { ...visit.vitals, ...x.vitals } } : x; });
  const [error, setError] = useState("");
  const lh = letterheadOf(store, visit?.chamberId);
  const sets = store.practice("set").sort((a, b) => a.name.localeCompare(b.name));
  const addRef = useRef<HTMLInputElement>(null);
  const h = useMemo(() => habits(store), [store.list("prescriptions").length]);
  const allergies = store.allergiesOf(patientId);
  const draft = toDraft(d);
  const alerts = allergyAlertsFor(store, patientId, d.items);
  const dupes = duplicateGenerics(d.items, (id) => store.genericParts(id));
  const needsReason = alerts.filter((a) => !d.items.find((i) => i.genericId === a.item.genericId)?.allergyOverrideReason?.trim()).length;

  const save = async (print: boolean) => {
    setError("");
    try {
      const rx = await savePrescription(store, patientId, draft);
      if (visit) await updateVisit(store, visit, { status: "done", prescriptionId: rx.id, doneAt: new Date().toISOString() });
      void sync.run();
      if (print) printPrescription(rx, patient, lh);
      toast(t("Saved to ", "সেভ হয়েছে: ") + patient.phone.replace("+88", "") + (sync.state.online ? "" : t(" · will upload when online", " · অনলাইনে এলে আপলোড হবে")));
      go(visit ? "/queue" : `/prescriptions/${rx.id}`);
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
  const fromHistory = (list: string[]) => (q: string) => list.filter((x) => x.toLowerCase().includes(q.toLowerCase())).map((label) => ({ label, hint: "used before" }));

  return (
    <div className="composer">
      <div className="compose-main">
        {allergies.length > 0 && <div className="alert">⚠ Do not give: {allergies.map((a) => <span key={a.id}><strong>{a.genericName}</strong> ({a.reaction}) </span>)}</div>}

        {sets.length > 0 && <div className="sets"><span className="cf-label" style={{ padding: 0 }}>{t("Ready sets", "রেডি সেট")}</span>
          {sets.map((s) => <button key={s.id} className="chip" title={t("Adds its medicines, tests and advice", "এর ওষুধ, টেস্ট ও উপদেশ যোগ হবে")} onClick={() => setD((x) => applySet(x, s, (id) => store.genericName(id)))}>+ {s.name}</button>)}</div>}
        <section className="block">
          <ChipField label="Complaints" values={d.complaints} onChange={(v) => setD({ ...d, complaints: v })} suggest={fromHistory(h.complaints)} placeholder="Fever 3 days, cough…" />
          <div className="vitals-row">
            {VITALS.map(([k, l, unit]) => (
              <label key={k} className="vital">{l || "\u00a0"}
                <span className="vinput"><input inputMode="decimal" aria-label={`${l || "BP"} ${unit}`} value={d.vitals[k] ?? ""} onChange={(e) => {
                  const v = e.target.value; const vitals = { ...d.vitals };
                  if (v === "" || Number.isNaN(Number(v))) delete vitals[k]; else vitals[k] = Number(v);
                  setD({ ...d, vitals });
                }} /><em>{unit}</em></span>
              </label>
            ))}
          </div>
          <ChipField label="Diagnosis" values={d.diagnosis} onChange={(v) => setD({ ...d, diagnosis: v })} suggest={fromHistory(h.diagnosis)} placeholder="Diagnosis" />
        </section>

        <section className="block meds">
          <div className="block-head"><span className="rx-mark">℞</span><span className="muted small">Type brand or generic. Add the dose in the same line: <code>napa 1+0+1 5d</code></span></div>
          <QuickAdd inputRef={addRef} usage={h.meds} allergic={new Set(allergies.flatMap((a) => [a.genericId]))} onAdd={(it) => setD((x) => ({ ...x, items: [...x.items, it] }))} />
          {d.items.length === 0 && <div className="empty-meds muted small">No medicines yet. Your most used medicines rise to the top as you prescribe.</div>}
          {d.items.map((it, n) => {
            const hit = alerts.find((a) => a.item.genericId === it.genericId);
            const dup = dupes.has(it.id);
            const parsed = parseDose(it.dose);
            const med = it.medicineId ? store.get("medicines", it.medicineId) : undefined;
            return (
              <div key={it.id} className={"med2" + (hit ? " allergic" : "")}>
                <div className="m-no">{n + 1}</div>
                <div className="m-name">
                  <div><b>{it.brandText}</b> {med?.form && <span className="tag">{med.form}</span>}</div>
                  <div className="small muted">{it.genericName}{med?.manufacturer ? ` · ${med.manufacturer}` : ""}</div>
                  {parsed && <div className="small bn inst">{doseInstructionBn(parsed, it.timing, it.durationDays)}</div>}
                  {dup && <div className="small warn">Same medicine (generic) twice in this prescription</div>}
                  {hit && <div className="allergy-reason">
                    <div className="small"><b>Allergy:</b> {hit.allergy.reaction} ({hit.allergy.severity}). Remove it, or write why you still give it:</div>
                    <input placeholder="Reason" value={it.allergyOverrideReason ?? ""} onChange={(e) => setItem(it.id, { allergyOverrideReason: e.target.value })} />
                  </div>}
                </div>
                <div className="m-dose">
                  <input aria-label="Dose" value={it.dose} onChange={(e) => setItem(it.id, { dose: e.target.value })} className={parsed ? "" : "bad"} />
                  <div className="chips">{DOSES.map((x) => <button key={x} className={"chip" + (it.dose === x ? " on" : "")} onClick={() => setItem(it.id, { dose: x })}>{x}</button>)}</div>
                </div>
                <div className="m-when">
                  <div className="seg">{(["before_food", "after_food", "any"] as Timing[]).map((t) => (
                    <button key={t} className={it.timing === t ? "on" : ""} onClick={() => setItem(it.id, { timing: t })}>{t === "before_food" ? "আগে" : t === "after_food" ? "পরে" : "যেকোনো"}</button>))}</div>
                  <div className="chips">{DAYS.map((x) => <button key={String(x)} className={"chip" + (it.durationDays === x ? " on" : "")} onClick={() => setItem(it.id, { durationDays: x })}>{x == null ? "চলবে" : x === 30 ? "১ মাস" : `${x}d`}</button>)}</div>
                </div>
                <button className="btn small ghost" title="Remove" onClick={() => setD({ ...d, items: d.items.filter((i) => i.id !== it.id) })}>✕</button>
              </div>
            );
          })}
        </section>

        <section className="block">
          <ChipField label="Tests" values={d.tests} onChange={(v) => setD({ ...d, tests: v })} placeholder="CBC, RBS, USG…"
            suggest={(q) => [...h.tests.filter((x) => x.toLowerCase().startsWith(q.toLowerCase())).map((label) => ({ label, hint: "used before" })),
              ...searchTests(q).map((t) => ({ label: t.name, hint: t.group }))]} />
          <ChipField label="Advice" className="bn" values={d.advice} onChange={(v) => setD({ ...d, advice: v })} placeholder="পরামর্শ লিখুন বা বেছে নিন"
            suggest={(q) => [...new Set([...h.advice, ...ADVICE_BN])].filter((x) => x.includes(q)).map((label) => ({ label }))} />
          <div className="row follow">
            <span className="cf-label">Follow-up</span>
            {FOLLOW.map((n) => {
              const date = new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
              return <button key={n} className={"chip" + (d.followUpDate === date ? " on" : "")} onClick={() => setD({ ...d, followUpDate: d.followUpDate === date ? null : date })}>{n} days</button>;
            })}
            <input type="date" aria-label="Follow-up date" style={{ width: 160 }} value={d.followUpDate ?? ""} onChange={(e) => setD({ ...d, followUpDate: e.target.value || null })} />
          </div>
        </section>

        {error && <div className="alert">{error}</div>}
        <div className="footer-bar">
          <span className="grow small muted">{d.items.length} medicine{d.items.length === 1 ? "" : "s"}
            {alerts.length ? <span className="tag red" style={{ marginLeft: 8 }}>{alerts.length} allergy alert</span> : <span className="tag green" style={{ marginLeft: 8 }}>No allergy alerts</span>}
            {dupes.size > 0 && <span className="tag" style={{ marginLeft: 6 }}>duplicate</span>}</span>
          {d.items.length > 0 && <button className="btn ghost" onClick={async () => {
            const name = prompt(t("Name for this ready set", "রেডি সেটের নাম"), d.diagnosis[0] ?? "");
            if (!name) return;
            await savePractice(store, "set", { name, diagnosis: d.diagnosis.join(", "), complaints: d.complaints, tests: d.tests, advice: d.advice,
              items: d.items.map((i) => ({ medicineId: i.medicineId, genericId: i.genericId, brandText: i.brandText, dose: i.dose, timing: i.timing, durationDays: i.durationDays })) });
            toast(t("Saved as ready set", "রেডি সেট হিসেবে সেভ হয়েছে"));
          }}>{t("Save as ready set", "রেডি সেট হিসেবে রাখুন")}</button>}
          <button className="btn" onClick={() => save(false)} disabled={needsReason > 0}>Save</button>
          <button className="btn green" onClick={() => save(true)} disabled={needsReason > 0}>Save &amp; Print <span className="small">Ctrl+Enter</span></button>
        </div>
      </div>

      <aside className="preview" aria-label="Print preview">
        <div className="section-title">Live preview · A4</div>
        <div className="paper"><div className="paper-inner">
          <RxPrint p={patient} lh={lh}
            rx={{ ...draft, id: "preview", patientId, clientCreatedAt: new Date().toISOString() }} />
        </div></div>
      </aside>
    </div>
  );
}

/** Adds a ready set to the draft: its medicines (fresh ids, no repeats), complaints, diagnosis, tests and advice. */
function applySet(x: UiDraft, s: ReadySet, nameOf: (genericId: string) => string): UiDraft {
  const have = new Set(x.items.map((i) => i.genericId));
  const merge = (a: string[], b: string[] = []) => [...a, ...b.filter((v) => !a.includes(v))];
  return {
    ...x,
    complaints: merge(x.complaints, s.complaints), diagnosis: merge(x.diagnosis, s.diagnosis ? [s.diagnosis] : []),
    tests: merge(x.tests, s.tests), advice: merge(x.advice, s.advice),
    items: [...x.items, ...s.items.filter((i) => !have.has(i.genericId)).map((i) => ({ ...i, id: uuid(), genericName: nameOf(i.genericId), allergyOverrideReason: null }))],
  };
}

function duplicateGenerics(items: Item[], parts: (id: string) => string[]) {
  const seen = new Map<string, string>(); const dup = new Set<string>();
  for (const i of items) for (const g of parts(i.genericId)) {
    const other = seen.get(g);
    if (other && other !== i.id) { dup.add(i.id); dup.add(other); } else seen.set(g, i.id);
  }
  return dup;
}

function QuickAdd({ inputRef, usage, allergic, onAdd }: { inputRef: React.RefObject<HTMLInputElement | null>; usage: Map<string, { count: number; dose: string; timing: Timing; days: number | null }>; allergic: Set<string>; onAdd: (i: Item) => void }) {
  const { store } = useApp();
  const [q, setQ] = useState("");
  const [hl, setHl] = useState(0);
  const quick = parseQuick(q);
  const results = store.searchMedicines(quick.query, usage);
  const pick = (m: (typeof results)[number]) => {
    const habit = usage.get(m.id);
    onAdd({
      id: uuid(), medicineId: m.id, genericId: m.genericId, genericName: m.genericName,
      brandText: [m.brandName, m.strength].filter(Boolean).join(" "),
      dose: quick.dose ?? habit?.dose ?? "1+0+1", timing: quick.timing ?? habit?.timing ?? "after_food",
      durationDays: quick.days !== undefined ? quick.days : habit ? habit.days : 7,
    });
    setQ(""); setHl(0);
  };
  const extras = [quick.dose, quick.days !== undefined ? (quick.days == null ? "continue" : `${quick.days} days`) : null, quick.timing && (quick.timing === "after_food" ? "after food" : "before food")].filter(Boolean);
  return (
    <div className="search quickadd">
      <input ref={inputRef} value={q} placeholder="+ Add medicine (Ctrl+K)" onChange={(e) => { setQ(e.target.value); setHl(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setHl((x) => Math.min(x + 1, results.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setHl((x) => Math.max(x - 1, 0)); }
          if (e.key === "Enter" && results[hl]) { e.preventDefault(); pick(results[hl]!); }
          if (e.key === "Escape") setQ("");
        }} />
      {quick.query && (
        <div className="dropdown wide">
          {extras.length > 0 && <div className="small qa-hint">Will add with: {extras.join(" · ")}</div>}
          {results.length === 0 && <div className="small muted" style={{ padding: 12 }}>No medicine found{store.list("medicines").length === 0 ? " (connect once to download the medicine list)" : ""}</div>}
          {results.map((m, i) => {
            const used = usage.get(m.id)?.count;
            return (
              <button key={m.id} className={i === hl ? "hl" : ""} onMouseEnter={() => setHl(i)} onMouseDown={(e) => { e.preventDefault(); pick(m); }}>
                <span className="qa-form">{m.form ?? ""}</span>
                <span className="grow"><b>{m.brandName}</b> <span>{m.strength}</span><br /><span className="small muted">{m.genericName}{m.manufacturer ? ` · ${m.manufacturer}` : ""}</span></span>
                {used ? <span className="tag green">used {used}×</span> : null}
                {store.genericParts(m.genericId).some((g) => allergic.has(g)) && <span className="tag red">Allergy</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
