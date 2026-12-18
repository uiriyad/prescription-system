import { useState } from "react";
import { searchTests } from "@rx/shared";
import { useApp } from "../lib/context";
import { removePractice, savePractice } from "../lib/actions";
import { num, t } from "../lib/ui";
import type { ReadySet } from "../lib/types";
import { Icon } from "../components/Icon";
import { ChipField } from "../components/ChipField";
import { Dialog, Empty, PageHead, toast } from "../components/Kit";

/** A disease's usual medicines, tests and advice, saved once and added to a prescription with one tap. Not AI. */
export function ReadySets() {
  const { store } = useApp();
  const [edit, setEdit] = useState<ReadySet | "new" | null>(null);
  const sets = store.practice("set").sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <PageHead title={t("Ready sets", "রেডি সেট")} sub={t("Set up a disease's usual medicines, tests and advice once. Add them to a prescription with one tap.", "এক রোগের ওষুধ, টেস্ট ও উপদেশ একবার সাজান, পরে এক চাপে যোগ করুন।")}>
        <button className="btn primary" onClick={() => setEdit("new")}><Icon name="plus" />{t("New ready set", "নতুন রেডি সেট")}</button>
      </PageHead>
      <div className="page-body">
        <div className="info small" style={{ marginBottom: "1rem" }}>{t("Tip: on any prescription, press \"Save as ready set\" to keep it as a set.", "টিপ: যেকোনো প্রেসক্রিপশনে \"রেডি সেট হিসেবে রাখুন\" চাপলেই সেট তৈরি হবে।")}</div>
        {sets.length === 0 && <div className="card"><Empty title={t("No ready sets yet", "এখনো কোনো রেডি সেট নেই")} /></div>}
        <div className="grid3">
          {sets.map((s) => (
            <section key={s.id} className="card setcard">
              <div className="row"><h3 className="grow" style={{ fontSize: "1.15rem" }}>{s.name}</h3>{s.nameBn && <span className="bn muted">{s.nameBn}</span>}</div>
              <div className="small">{s.items.map((i) => <div key={i.genericId}>• <b>{i.brandText}</b> <span className="muted">{i.dose}{i.durationDays ? ` · ${num(i.durationDays)}d` : ""}</span></div>)}</div>
              {s.tests.length > 0 && <div className="chips">{s.tests.map((x) => <span key={x} className="tag blue">{x}</span>)}</div>}
              {s.advice.length > 0 && <div className="small bn muted">{s.advice.join(" · ")}</div>}
              <div className="row"><span className="tag">{num(s.items.length)} {t("medicines", "ওষুধ")}</span><span className="grow" /><button className="btn small" onClick={() => setEdit(s)}><Icon name="edit" size={16} />{t("Edit", "এডিট")}</button></div>
            </section>
          ))}
        </div>
      </div>
      {edit && <SetDialog value={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function SetDialog({ value, onClose }: { value?: ReadySet; onClose: () => void }) {
  const { store } = useApp();
  const [s, setS] = useState<Omit<ReadySet, "id"> & { id?: string }>(value ?? { name: "", nameBn: "", diagnosis: "", complaints: [], items: [], tests: [], advice: [] });
  const [q, setQ] = useState("");
  const results = q ? store.searchMedicines(q, new Map(), 8) : [];
  return (
    <Dialog wide title={value ? t("Edit ready set", "রেডি সেট এডিট") : t("New ready set", "নতুন রেডি সেট")} onClose={onClose}
      foot={<>{value && <button className="btn danger" style={{ marginRight: "auto" }} onClick={async () => { await removePractice(store, "set", value); onClose(); }}>{t("Delete", "মুছুন")}</button>}
        <button className="btn" onClick={onClose}>{t("Cancel", "বাতিল")}</button>
        <button className="btn primary" disabled={!s.name} onClick={async () => { await savePractice(store, "set", { ...s, diagnosis: s.diagnosis || s.name }); toast(t("Saved", "সেভ হয়েছে")); onClose(); }}>{t("Save", "সেভ")}</button></>}>
      <div className="grid2">
        <label>{t("Name", "নাম")}<input value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} placeholder="Viral fever" autoFocus /></label>
        <label>{t("Name in Bangla (optional)", "বাংলা নাম (ঐচ্ছিক)")}<input className="bn" value={s.nameBn ?? ""} onChange={(e) => setS({ ...s, nameBn: e.target.value })} /></label>
      </div>
      <div className="section-title">{t("Medicines", "ওষুধ")}</div>
      {s.items.map((i, n) => (
        <div key={i.genericId + n} className="row">
          <b className="grow">{i.brandText}</b>
          <input value={i.dose} style={{ width: "7rem" }} onChange={(e) => setS({ ...s, items: s.items.map((x, k) => (k === n ? { ...x, dose: e.target.value } : x)) })} />
          <input value={i.durationDays ?? ""} placeholder={t("days", "দিন")} style={{ width: "5rem" }} onChange={(e) => setS({ ...s, items: s.items.map((x, k) => (k === n ? { ...x, durationDays: e.target.value ? Number(e.target.value.replace(/\D/g, "")) : null } : x)) })} />
          <button className="iconbtn" onClick={() => setS({ ...s, items: s.items.filter((_, k) => k !== n) })}><Icon name="x" size={18} /></button>
        </div>))}
      <div className="search"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("+ Add medicine (brand or generic)", "+ ওষুধ যোগ (ব্র্যান্ড বা জেনেরিক)")} />
        {results.length > 0 && <div className="dropdown">{results.map((m) => <button key={m.id} onMouseDown={(e) => { e.preventDefault(); setS({ ...s, items: [...s.items, { medicineId: m.id, genericId: m.genericId, brandText: [m.brandName, m.strength].filter(Boolean).join(" "), dose: "1+0+1", timing: "after_food", durationDays: 7 }] }); setQ(""); }}>
          <span className="grow"><b>{m.brandName}</b> {m.strength}<br /><span className="small muted">{m.genericName} · {m.manufacturer}</span></span></button>)}</div>}
      </div>
      <ChipField label={t("Complaints", "উপসর্গ")} values={s.complaints} onChange={(v) => setS({ ...s, complaints: v })} />
      <ChipField label={t("Tests", "টেস্ট")} values={s.tests} onChange={(v) => setS({ ...s, tests: v })} suggest={(q) => searchTests(q).map((x) => ({ label: x.name, hint: x.group }))} />
      <ChipField label={t("Advice", "উপদেশ")} className="bn" values={s.advice} onChange={(v) => setS({ ...s, advice: v })} />
    </Dialog>
  );
}
