import { useState } from "react";
import { useApp } from "../lib/context";
import { can, isDoctor } from "../lib/perm";
import { addVisit, savePractice, updatePatient } from "../lib/actions";
import { vitalSeries } from "../lib/insights";
import { fmtDate, go, initials, money, num, phoneText, t } from "../lib/ui";
import type { Gender, PatientInfo, Referral } from "../lib/types";
import { Icon } from "../components/Icon";
import { Dialog, Empty, PageHead, PatientPicker, toast, useChamber } from "../components/Kit";
import { ageText } from "../components/PatientPanel";
import { FullHistory, SummaryPanel } from "../components/SummaryPanel";
import { typeLabel } from "./Queue";
import { AddReport, PatientReports } from "./LabReports";
import { VaccineCard } from "./Vaccines";
import { SmsDialog } from "./Messages";

export const infoOf = (store: ReturnType<typeof useApp>["store"], patientId: string) => store.practice("patientInfo").find((i) => i.patientId === patientId);

export function Patients() {
  const { store } = useApp();
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [sort, setSort] = useState<"recent" | "name">("recent");
  const last = new Map<string, string>();
  for (const r of store.list("prescriptions")) if ((last.get(r.patientId) ?? "") < r.clientCreatedAt) last.set(r.patientId, r.clientCreatedAt);
  const count = new Map<string, number>();
  for (const r of store.list("prescriptions")) count.set(r.patientId, (count.get(r.patientId) ?? 0) + 1);
  const s = q.trim().toLowerCase(), digits = s.replace(/\D/g, "");
  const list = store.list("patients")
    .filter((p) => !s || p.name.toLowerCase().includes(s) || (digits.length >= 3 && p.phone.includes(digits)))
    .sort((a, b) => sort === "name" ? a.name.localeCompare(b.name) : (last.get(b.id) ?? b.createdAt ?? "").localeCompare(last.get(a.id) ?? a.createdAt ?? ""));
  return (
    <>
      <PageHead title={t("Patients", "রোগী")} sub={`${num(store.list("patients").length)} ${t("patients on this computer", "জন রোগী")}`}>
        <div className="seg"><button className={sort === "recent" ? "on" : ""} onClick={() => setSort("recent")}>{t("Recent", "সাম্প্রতিক")}</button><button className={sort === "name" ? "on" : ""} onClick={() => setSort("name")}>{t("A–Z", "নাম")}</button></div>
        <button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" />{t("Register patient", "রোগী নিবন্ধন")}</button>
      </PageHead>
      <div className="page-body stack">
        <div className="topsearch" style={{ width: "100%" }}><Icon name="search" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search name or mobile number", "নাম বা মোবাইল নম্বর দিয়ে খুঁজুন")} autoFocus /></div>
        <div className="card flat">
          {list.length === 0 ? <Empty title={t("No patients found", "কোনো রোগী পাওয়া যায়নি")} /> : (
            <table className="tbl">
              <thead><tr><th>{t("Name", "নাম")}</th><th>{t("Age / sex", "বয়স / লিঙ্গ")}</th><th>{t("Mobile", "মোবাইল")}</th><th className="num">{t("Visits", "ভিজিট")}</th><th>{t("Last visit", "শেষ ভিজিট")}</th><th /></tr></thead>
              <tbody>{list.slice(0, 300).map((p) => {
                const allergies = store.allergiesOf(p.id); const info = infoOf(store, p.id);
                return (
                  <tr key={p.id} className="click" onClick={() => go(`/patients/${p.id}`)}>
                    <td><div className="row"><span className="avatar">{initials(p.name)}</span><div><b>{p.name}</b>
                      <div className="row" style={{ gap: ".25rem" }}>{allergies.length > 0 && <span className="tag red">{t("Allergy", "অ্যালার্জি")}</span>}{info?.chronic?.includes("dm") && <span className="tag blue">DM</span>}{info?.chronic?.includes("htn") && <span className="tag blue">HTN</span>}</div></div></div></td>
                    <td>{ageText(p)} · {p.gender === "male" ? t("M", "পু") : p.gender === "female" ? t("F", "ম") : "O"}</td>
                    <td>{phoneText(p.phone)}</td><td className="num">{num(count.get(p.id) ?? 0)}</td>
                    <td>{last.get(p.id) ? fmtDate(last.get(p.id)!) : <span className="muted">—</span>}</td>
                    <td className="right">{isDoctor(store) && <button className="btn small" onClick={(e) => { e.stopPropagation(); go(`/rx?patient=${p.id}`); }}>{t("New Rx", "নতুন Rx")}</button>}</td>
                  </tr>);
              })}</tbody>
            </table>)}
        </div>
      </div>
      {adding && <Dialog title={t("Register patient", "রোগী নিবন্ধন")} onClose={() => setAdding(false)}><PatientPicker onPick={(p) => { setAdding(false); go(`/patients/${p.id}`); }} /></Dialog>}
    </>
  );
}

export function PatientProfile({ id }: { id: string }) {
  const { store } = useApp();
  const p = store.get("patients", id);
  const { current } = useChamber();
  const [edit, setEdit] = useState(false);
  const [refer, setRefer] = useState(false);
  const [sms, setSms] = useState(false);
  const [addReport, setAddReport] = useState(false);
  if (!p) return <><PageHead title={t("Patient", "রোগী")} /><div className="page-body"><div className="card"><Empty title={t("Not found", "পাওয়া যায়নি")} /></div></div></>;
  const info = infoOf(store, id);
  const visits = store.practice("visit").filter((v) => v.patientId === id && v.status !== "booked").sort((a, b) => b.date.localeCompare(a.date));
  const rxs = store.prescriptionsOf(id);
  const due = visits.reduce((s, v) => s + Math.max(0, v.fee - v.paid), 0);
  const refs = store.practice("referral").filter((r) => r.patientId === id);
  const setChronic = async (k: "dm" | "htn") => {
    const cur = new Set(info?.chronic ?? []); cur.has(k) ? cur.delete(k) : cur.add(k);
    await savePractice(store, "patientInfo", { ...(info ?? { patientId: id }), id: info?.id, chronic: [...cur] } as PatientInfo);
  };
  return (
    <>
      <PageHead title={p.name} sub={`${ageText(p)} · ${p.gender} · ${phoneText(p.phone)}`}>
        <button className="btn" onClick={() => setEdit(true)}><Icon name="edit" />{t("Edit", "এডিট")}</button>
        {can(store, "serial") && <button className="btn" onClick={() => setRefer(true)}><Icon name="send" />{t("Refer", "রেফার")}</button>}
        {can(store, "sms") && <button className="btn" onClick={() => setSms(true)}><Icon name="message" />SMS</button>}
        {can(store, "print") && <a className="btn" href={`#/certificates?patient=${p.id}`}><Icon name="award" />{t("Certificate", "সার্টিফিকেট")}</a>}
        {current && can(store, "serial") && <button className="btn" onClick={async () => { const v = await addVisit(store, { chamberId: current.id, patientId: p.id, type: rxs.length ? "followUp" : "new" }); toast(`${t("Added to queue · serial", "লাইনে যোগ হয়েছে · সিরিয়াল")} ${num(v.serial)}`); }}><Icon name="queue" />{t("Add to queue", "লাইনে যোগ")}</button>}
        {isDoctor(store) && <a className="btn primary" href={`#/rx?patient=${p.id}`}><Icon name="plus" />{t("New prescription", "নতুন প্রেসক্রিপশন")}</a>}
      </PageHead>
      <div className="page-body">
        <div className="two">
          <div className="stack lg">
            <section className="card">
              <div className="kv">
                <div><span>{t("Mobile (login)", "মোবাইল (লগইন)")}</span><b>{phoneText(p.phone)}</b></div>
                <div><span>{t("Age", "বয়স")}</span><b>{ageText(p) || "—"}</b></div>
                <div><span>{t("Blood group", "রক্তের গ্রুপ")}</span><b>{info?.bloodGroup || "—"}</b></div>
                <div><span>{t("Address", "ঠিকানা")}</span><b>{info?.address || "—"}</b></div>
                <div><span>{t("Prescriptions", "প্রেসক্রিপশন")}</span><b>{num(rxs.length)}</b></div>
                <div><span>{t("Fees due", "বাকি ফি")}</span><b style={{ color: due ? "var(--c-orange-ink)" : undefined }}>{money(due)}</b></div>
              </div>
              <div className="row wrap" style={{ marginTop: "1rem" }}>
                <span className="small muted">{t("Chronic care register:", "দীর্ঘমেয়াদি রোগের তালিকা:")}</span>
                <button className={"chip" + (info?.chronic?.includes("dm") ? " on" : "")} onClick={() => setChronic("dm")}>{t("Diabetes", "ডায়াবেটিস")}</button>
                <button className={"chip" + (info?.chronic?.includes("htn") ? " on" : "")} onClick={() => setChronic("htn")}>{t("High blood pressure", "উচ্চ রক্তচাপ")}</button>
              </div>
            </section>
            {can(store, "reports") && <PatientReports patientId={id} onAdd={() => setAddReport(true)} />}
            {can(store, "vaccines") && <VaccineCard patient={p} />}
            {can(store, "history") && <Trends patientId={id} />}
            <section className="card flat">
              <div className="card-head" style={{ padding: "1rem 1.25rem 0" }}><h3>{t("Visits & payments", "ভিজিট ও পেমেন্ট")}</h3></div>
              {visits.length === 0 ? <div className="small muted" style={{ padding: "0 1.25rem 1.25rem" }}>{t("No visits recorded yet.", "এখনো কোনো ভিজিট নেই।")}</div> : (
                <table className="tbl"><thead><tr><th>{t("Date", "তারিখ")}</th><th>{t("Chamber", "চেম্বার")}</th><th>{t("Type", "ধরন")}</th><th className="num">{t("Fee", "ফি")}</th><th className="num">{t("Paid", "দিয়েছেন")}</th><th /></tr></thead>
                  <tbody>{visits.map((v) => (
                    <tr key={v.id}><td>{fmtDate(v.date)}</td><td>{store.practiceOne("chamber", v.chamberId)?.name}</td><td>{typeLabel(v.type)}</td>
                      <td className="num">{money(v.fee)}</td><td className="num">{money(v.paid)}</td>
                      <td className="right">{v.prescriptionId && can(store, "history") && <a className="btn small ghost" href={`#/prescriptions/${v.prescriptionId}`}>Rx</a>}</td></tr>))}
                  </tbody></table>)}
            </section>
            {can(store, "history") && <section className="card">
              <div className="card-head"><h3>{t("Prescriptions", "প্রেসক্রিপশন")}</h3></div>
              {rxs.length === 0 && <div className="small muted">{t("None yet.", "এখনো নেই।")}</div>}
              {rxs.map((r) => (
                <a key={r.id} className="attn" href={`#/prescriptions/${r.id}`} style={{ padding: ".75rem 0" }}>
                  <span className="ico green"><Icon name="rx" size={18} /></span>
                  <span className="grow"><b>{fmtDate(r.clientCreatedAt)}</b> · {r.diagnosis || "—"}<div className="small muted">{r.items.map((i) => i.brandText).join(", ")}</div>{r.doctorName && r.doctorId !== store.ownerId() && <div className="tiny muted">{r.doctorName}</div>}</span>
                  <Icon name="chevron" size={16} />
                </a>))}
            </section>}
          </div>
          <div className="stack lg">
            {can(store, "history") && <section className="card"><SummaryPanelLite patientId={id} /></section>}
            {can(store, "history") && <FullHistory patientId={id} />}
            {refs.length > 0 && <section className="card"><div className="card-head"><h3>{t("Referrals", "রেফারেল")}</h3></div>{refs.map((r) => <div key={r.id} className="row small" style={{ padding: ".375rem 0" }}><b className="grow">{r.to}</b><span className="tag">{r.status}</span></div>)}</section>}
          </div>
        </div>
      </div>
      {edit && <EditPatient onClose={() => setEdit(false)} id={id} />}
      {refer && <ReferDialog patientId={id} onClose={() => setRefer(false)} />}
      {sms && <SmsDialog patient={p} onClose={() => setSms(false)} />}
      {addReport && <AddReport patient={p} onClose={() => setAddReport(false)} />}
    </>
  );
}

/** Allergies and current medicines (the summary panel without the visit list, which the page already shows). */
function SummaryPanelLite({ patientId }: { patientId: string }) {
  return <div className="lite"><SummaryPanel patientId={patientId} onRepeat={(rx) => go(`/rx?patient=${patientId}&repeat=${rx.id}`)} /></div>;
}

function Trends({ patientId }: { patientId: string }) {
  const { store } = useApp();
  const sys = vitalSeries(store, patientId, "bpSystolic"), dia = vitalSeries(store, patientId, "bpDiastolic"), wt = vitalSeries(store, patientId, "weightKg");
  if (sys.length < 2 && wt.length < 2) return null;
  const line = (pts: { v: number }[], lo: number, hi: number) => pts.map((p, i) => `${(i / Math.max(1, pts.length - 1)) * 300},${70 - ((p.v - lo) / Math.max(1, hi - lo)) * 60}`).join(" ");
  const lastS = sys[sys.length - 1], lastD = dia[dia.length - 1], lastW = wt[wt.length - 1];
  return (
    <section className="card">
      <div className="card-head"><h3 className="grow">{t("Vitals trend", "ভাইটালস প্রবণতা")}</h3></div>
      <div className="grid2">
        {sys.length >= 2 && <div><div className="small muted">{t("Blood pressure", "রক্তচাপ")}</div><b style={{ fontSize: "1.5rem" }}>{lastS?.v}/{lastD?.v ?? "–"}</b> <span className="small muted">mmHg · {fmtDate(lastS!.date)}</span>
          <svg className="spark" viewBox="0 0 300 75" preserveAspectRatio="none"><polyline fill="none" stroke="#D92D20" strokeWidth="2.5" points={line(sys, 60, 200)} /><polyline fill="none" stroke="#1D5FD1" strokeWidth="2.5" points={line(dia, 60, 200)} /></svg></div>}
        {wt.length >= 2 && <div><div className="small muted">{t("Weight", "ওজন")}</div><b style={{ fontSize: "1.5rem" }}>{lastW?.v}</b> <span className="small muted">kg · {fmtDate(lastW!.date)}</span>
          <svg className="spark" viewBox="0 0 300 75" preserveAspectRatio="none"><polyline fill="none" stroke="#8CC63F" strokeWidth="2.5" points={line(wt, Math.min(...wt.map((x) => x.v)) - 3, Math.max(...wt.map((x) => x.v)) + 3)} /></svg></div>}
      </div>
    </section>
  );
}

function EditPatient({ id, onClose }: { id: string; onClose: () => void }) {
  const { store } = useApp();
  const p = store.get("patients", id)!;
  const info = infoOf(store, id);
  const [f, setF] = useState({ name: p.name, gender: p.gender as Gender, age: p.ageYears != null ? String(p.ageYears) : "", address: info?.address ?? "", bloodGroup: info?.bloodGroup ?? "" });
  const save = async () => {
    if (f.name !== p.name || f.gender !== p.gender || String(p.ageYears ?? "") !== f.age) await updatePatient(store, p, { name: f.name, gender: f.gender, ageYears: f.age ? Number(f.age) : null });
    await savePractice(store, "patientInfo", { ...(info ?? { patientId: id }), id: info?.id, address: f.address, bloodGroup: f.bloodGroup } as PatientInfo);
    toast(t("Saved", "সেভ হয়েছে")); onClose();
  };
  return (
    <Dialog title={t("Edit patient", "রোগীর তথ্য এডিট")} onClose={onClose} foot={<><button className="btn" onClick={onClose}>{t("Cancel", "বাতিল")}</button><button className="btn primary" onClick={save}>{t("Save", "সেভ")}</button></>}>
      <label>{t("Name", "নাম")}<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <div className="grid2">
        <label>{t("Age (years)", "বয়স")}<input inputMode="numeric" value={f.age} onChange={(e) => setF({ ...f, age: e.target.value.replace(/\D/g, "") })} /></label>
        <label>{t("Gender", "লিঙ্গ")}<select value={f.gender} onChange={(e) => setF({ ...f, gender: e.target.value as Gender })}><option value="male">{t("Male", "পুরুষ")}</option><option value="female">{t("Female", "মহিলা")}</option><option value="other">{t("Other", "অন্যান্য")}</option></select></label>
        <label>{t("Blood group", "রক্তের গ্রুপ")}<select value={f.bloodGroup} onChange={(e) => setF({ ...f, bloodGroup: e.target.value })}><option value="">—</option>{["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"].map((b) => <option key={b}>{b}</option>)}</select></label>
        <label>{t("Address", "ঠিকানা")}<input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></label>
      </div>
      <div className="small muted">{t("The mobile number is the patient's account and cannot be changed here.", "মোবাইল নম্বর রোগীর অ্যাকাউন্ট, এখানে বদলানো যায় না।")} {phoneText(p.phone)}</div>
    </Dialog>
  );
}

export function ReferDialog({ patientId, onClose }: { patientId: string; onClose: () => void }) {
  const { store } = useApp();
  const [f, setF] = useState<Omit<Referral, "id" | "createdAt" | "patientId" | "status">>({ to: "", reason: "", urgency: "routine" });
  const SPECIALISTS = ["Cardiologist", "Nephrologist", "Neurologist", "Gastroenterologist", "Endocrinologist", "Orthopaedic surgeon", "Gynaecologist", "Paediatrician", "ENT specialist", "Eye specialist", "Dermatologist", "Psychiatrist", "General surgeon"];
  return (
    <Dialog title={t("Refer to a specialist", "বিশেষজ্ঞের কাছে রেফার")} onClose={onClose} foot={<><button className="btn" onClick={onClose}>{t("Cancel", "বাতিল")}</button>
      <button className="btn primary" disabled={!f.to || !f.reason} onClick={async () => { const r = await savePractice(store, "referral", { ...f, patientId, status: "pending", createdAt: new Date().toISOString() }); onClose(); go(`/referrals?print=${r.id}`); }}>{t("Save & print letter", "সেভ ও চিঠি প্রিন্ট")}</button></>}>
      <label>{t("Refer to", "কার কাছে")}<input list="specs" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} placeholder={t("e.g. Cardiologist, or a doctor's name", "যেমন: কার্ডিওলজিস্ট বা ডাক্তারের নাম")} /></label>
      <datalist id="specs">{SPECIALISTS.map((s) => <option key={s} value={s} />)}</datalist>
      <label>{t("Reason", "কারণ")}<textarea rows={3} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>
      <div className="seg">{(["routine", "soon", "urgent"] as const).map((u) => <button key={u} className={f.urgency === u ? "on" : ""} onClick={() => setF({ ...f, urgency: u })}>{u === "routine" ? t("Routine", "সাধারণ") : u === "soon" ? t("Soon", "শীঘ্রই") : t("Urgent", "জরুরি")}</button>)}</div>
    </Dialog>
  );
}
