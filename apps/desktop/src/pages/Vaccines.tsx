import { useState } from "react";
import { useApp } from "../lib/context";
import { can } from "../lib/perm";
import { savePractice, today, updatePatient } from "../lib/actions";
import { epiPlan, sendSms, smsText, tdPlan, type DoseRow } from "../lib/extras";
import { fmtDate, num, phoneText, t } from "../lib/ui";
import type { Patient, VaccineRecord } from "../lib/types";
import { Dialog, Empty, PageHead, PatientPicker, toast } from "../components/Kit";
import { Icon } from "../components/Icon";
import { ageText } from "../components/PatientPanel";
import { Head, letterheadOf, printNode } from "../components/PrintView";

const isChild = (p: Patient) => !!p.dateOfBirth && Date.now() - Date.parse(p.dateOfBirth) < 6 * 365.25 * 86_400_000;
const stateTag = (r: DoseRow) =>
  r.state === "given" ? <span className="tag green">✓ {fmtDate(r.given!, { day: "numeric", month: "short", year: "2-digit" })}</span>
  : r.state === "overdue" ? <span className="tag red">{t("Overdue", "সময় পার")}</span>
  : r.state === "due" ? <span className="tag amber">{t("Due now", "এখন দিতে হবে")}</span>
  : <span className="tag">{r.due ? fmtDate(r.due, { day: "numeric", month: "short" }) : t("After previous", "আগেরটির পরে")}</span>;

export function planFor(p: Patient, rec?: VaccineRecord) {
  const given = rec?.given ?? {};
  if (isChild(p)) return epiPlan(p.dateOfBirth!, given);
  if (p.gender === "female") return tdPlan(given);
  return [];
}

export function Vaccines() {
  const { store } = useApp();
  const [pick, setPick] = useState(false);
  const [open, setOpen] = useState<Patient | null>(null);
  const [tab, setTab] = useState<"due" | "all">("due");
  const recs = new Map(store.practice("vaccine").map((r) => [r.patientId, r]));
  const rows = store.list("patients")
    .filter((p) => isChild(p) || recs.has(p.id))
    .map((p) => {
      const plan = planFor(p, recs.get(p.id));
      return { p, plan, overdue: plan.filter((r) => r.state === "overdue"), due: plan.filter((r) => r.state === "due"), next: plan.find((r) => r.state !== "given") };
    })
    .sort((a, b) => b.overdue.length - a.overdue.length || b.due.length - a.due.length || (a.next?.due ?? "9").localeCompare(b.next?.due ?? "9"));
  const list = tab === "due" ? rows.filter((r) => r.overdue.length || r.due.length) : rows;
  const nOver = rows.filter((r) => r.overdue.length).length, nDue = rows.filter((r) => r.due.length && !r.overdue.length).length;
  return (
    <>
      <PageHead title={t("Vaccines (EPI)", "টিকা (ইপিআই)")} sub={t("Bangladesh EPI schedule for children, and Td for women. Due dates come from the birth date.", "শিশুদের জন্য বাংলাদেশ ইপিআই সূচি, আর নারীদের টিডি। জন্মতারিখ থেকে তারিখ হিসাব হয়।")}>
        <div className="seg">
          <button className={tab === "due" ? "on" : ""} onClick={() => setTab("due")}>{t("Due & overdue", "বাকি ও সময় পার")} {num(nOver + nDue)}</button>
          <button className={tab === "all" ? "on" : ""} onClick={() => setTab("all")}>{t("All", "সব")} {num(rows.length)}</button>
        </div>
        <button className="btn green" onClick={() => setPick(true)}><Icon name="plus" />{t("Add child", "শিশু যোগ করুন")}</button>
      </PageHead>
      <div className="page-body">
        <div className="grid3">
          <div className="stat"><span className="lbl">{t("Overdue", "সময় পার")}</span><span className="val" style={{ color: "var(--c-alert)" }}>{num(nOver)}</span><span className="foot">{t("children or women", "শিশু বা নারী")}</span></div>
          <div className="stat"><span className="lbl">{t("Due this week", "এই সপ্তাহে")}</span><span className="val">{num(nDue)}</span></div>
          <div className="stat"><span className="lbl">{t("On the register", "তালিকায় আছে")}</span><span className="val">{num(rows.length)}</span></div>
        </div>
        <div className="card flat" style={{ marginTop: "1rem" }}>
          {list.length === 0 ? <Empty title={tab === "due" ? t("Nothing due. Well done.", "কোনো টিকা বাকি নেই।") : t("No children on the register yet", "তালিকায় এখনো কোনো শিশু নেই")}>
            <div className="small muted">{t("Add a child with a birth date to start their card.", "জন্মতারিখসহ শিশু যোগ করলে টিকা কার্ড শুরু হবে।")}</div></Empty> : (
            <table className="tbl">
              <thead><tr><th>{t("Name", "নাম")}</th><th>{t("Age", "বয়স")}</th><th>{t("Mobile", "মোবাইল")}</th><th>{t("Next vaccine", "পরের টিকা")}</th><th>{t("Status", "অবস্থা")}</th><th /></tr></thead>
              <tbody>{list.map(({ p, next, overdue, due }) => (
                <tr key={p.id}><td><b>{p.name}</b></td><td>{ageText(p)}</td><td className="small">{phoneText(p.phone)}</td>
                  <td>{next ? <>{next.v.name} <span className="small muted">· {next.v.group}</span></> : <span className="tag green">{t("All done", "সব দেওয়া হয়েছে")}</span>}</td>
                  <td>{overdue.length ? <span className="tag red">{num(overdue.length)} {t("overdue", "সময় পার")}</span> : due.length ? <span className="tag amber">{num(due.length)} {t("due", "বাকি")}</span> : next ? <span className="tag">{fmtDate(next.due || today(), { day: "numeric", month: "short" })}</span> : null}</td>
                  <td className="right"><button className="btn small primary" onClick={() => setOpen(p)}>{t("Open card", "কার্ড খুলুন")}</button></td></tr>
              ))}</tbody>
            </table>)}
        </div>
      </div>
      {pick && <AddChild onClose={() => setPick(false)} onDone={(p) => { setPick(false); setOpen(p); }} />}
      {open && <VaccineDialog patient={store.get("patients", open.id) ?? open} onClose={() => setOpen(null)} />}
    </>
  );
}

function AddChild({ onClose, onDone }: { onClose: () => void; onDone: (p: Patient) => void }) {
  const { store } = useApp();
  const [p, setP] = useState<Patient | null>(null);
  const [dob, setDob] = useState("");
  if (!p) return <Dialog title={t("Which child?", "কোন শিশু?")} onClose={onClose}><PatientPicker onPick={(x) => { setP(x); setDob(x.dateOfBirth ?? ""); }} /></Dialog>;
  return (
    <Dialog title={`${t("Birth date", "জন্মতারিখ")} · ${p.name}`} onClose={onClose} foot={<button className="btn green" disabled={!dob} onClick={async () => {
      await updatePatient(store, p, { name: p.name, gender: p.gender, ageYears: 0, dateOfBirth: dob });
      if (!store.practice("vaccine").some((r) => r.patientId === p.id)) await savePractice(store, "vaccine", { patientId: p.id, given: {} });
      onDone({ ...p, dateOfBirth: dob });
    }}>{t("Start vaccine card", "টিকা কার্ড শুরু করুন")}</button>}>
      <label>{t("Date of birth", "জন্মতারিখ")}<input type="date" value={dob} max={today()} onChange={(e) => setDob(e.target.value)} autoFocus /></label>
    </Dialog>
  );
}

export function VaccineDialog({ patient: p, onClose }: { patient: Patient; onClose: () => void }) {
  const { store } = useApp();
  const rec = store.practice("vaccine").find((r) => r.patientId === p.id);
  const plan = planFor(p, rec);
  const [busy, setBusy] = useState(false);
  const mark = async (code: string, date: string | null) => {
    const given = { ...(rec?.given ?? {}) };
    if (date) given[code] = date; else delete given[code];
    await savePractice(store, "vaccine", { ...(rec ?? {}), patientId: p.id, given });
  };
  const pending = plan.filter((r) => r.state === "due" || r.state === "overdue");
  const next = plan.find((r) => r.state !== "given");
  const groupDue = next ? plan.filter((r) => r.state !== "given" && r.due === next.due) : [];
  const print = () => printNode(<VaccinePrint p={p} plan={plan} store={store} />);
  return (
    <Dialog title={`${t("Vaccine card", "টিকা কার্ড")} · ${p.name} (${ageText(p)})`} onClose={onClose} wide foot={<>
      {next && next.due && <button className="btn" disabled={busy} onClick={async () => {
        setBusy(true);
        try { await sendSms(store, p.phone, smsText.vaccine(p.name, groupDue.map((r) => r.v.nameBn).join(", "), fmtDate(next.due)), "reminder", p.id); toast(t("Reminder sent", "রিমাইন্ডার পাঠানো হয়েছে")); } catch (e) { toast((e as Error).message); }
        setBusy(false);
      }}><Icon name="send" />{t("SMS reminder", "SMS রিমাইন্ডার")}</button>}
      {can(store, "print") && <button className="btn" onClick={print}><Icon name="printer" />{t("Print card", "কার্ড প্রিন্ট")}</button>}
      {pending.length > 0 && <button className="btn green" onClick={async () => { for (const r of pending) await mark(r.v.code, today()); toast(t("Marked as given today", "আজ দেওয়া হয়েছে")); }}>
        <Icon name="check" />{t(`Give ${pending.length} due today`, `বাকি ${num(pending.length)}টি আজ দিন`)}</button>}
    </>}>
      {plan.length === 0 ? <div className="muted">{t("Add a birth date to see the child schedule.", "শিশুর সূচি দেখতে জন্মতারিখ দিন।")}</div> : (
        <table className="tbl">
          <thead><tr><th>{t("Age", "বয়স")}</th><th>{t("Vaccine", "টিকা")}</th><th>{t("Protects against", "যে রোগ থেকে")}</th><th>{t("Due", "তারিখ")}</th><th>{t("Status", "অবস্থা")}</th><th /></tr></thead>
          <tbody>{plan.map((r) => (
            <tr key={r.v.code}><td className="small muted">{r.v.group}</td><td><b>{r.v.name}</b> <span className="small muted bn-text">{r.v.nameBn}</span></td><td className="small">{r.v.disease}</td>
              <td className="small">{r.due ? fmtDate(r.due) : "—"}</td><td>{stateTag(r)}</td>
              <td className="right nowrap">{r.state === "given"
                ? <button className="btn small" onClick={() => mark(r.v.code, null)}>{t("Undo", "বাতিল")}</button>
                : <button className="btn small primary" onClick={() => mark(r.v.code, today())}>{t("Given today", "আজ দেওয়া হলো")}</button>}</td></tr>
          ))}</tbody>
        </table>)}
    </Dialog>
  );
}

/** Small card for the patient profile. */
export function VaccineCard({ patient }: { patient: Patient }) {
  const { store } = useApp();
  const [open, setOpen] = useState(false);
  const rec = store.practice("vaccine").find((r) => r.patientId === patient.id);
  if (!isChild(patient) && !rec) return null;
  const plan = planFor(patient, rec);
  const done = plan.filter((r) => r.state === "given").length;
  const late = plan.filter((r) => r.state === "overdue").length;
  const next = plan.find((r) => r.state !== "given");
  return (
    <div className="card">
      <div className="row"><div className="section-title grow" style={{ margin: 0 }}>{t("Vaccines", "টিকা")}</div><button className="btn small" onClick={() => setOpen(true)}>{t("Open card", "কার্ড খুলুন")}</button></div>
      <div className="small" style={{ marginTop: ".5rem" }}>{num(done)}/{num(plan.length)} {t("given", "দেওয়া হয়েছে")}{late ? <> · <span className="tag red">{num(late)} {t("overdue", "সময় পার")}</span></> : null}</div>
      {next && <div className="small muted">{t("Next", "পরের")}: {next.v.name}{next.due ? ` · ${fmtDate(next.due)}` : ""}</div>}
      {open && <VaccineDialog patient={patient} onClose={() => setOpen(false)} />}
    </div>
  );
}

function VaccinePrint({ p, plan, store }: { p: Patient; plan: DoseRow[]; store: Parameters<typeof letterheadOf>[0] }) {
  return (
    <div className="rx-print">
      <Head lh={letterheadOf(store)} />
      <h2 style={{ textAlign: "center", margin: "6mm 0 2mm" }}>VACCINATION CARD · টিকা কার্ড</h2>
      <div className="ptline"><span><b>Name:</b> {p.name}</span><span><b>Date of birth:</b> {p.dateOfBirth ? new Date(p.dateOfBirth).toLocaleDateString("en-GB") : "—"}</span><span><b>Mobile:</b> {phoneText(p.phone)}</span></div>
      <table className="print-tbl">
        <thead><tr><th>Age</th><th>Vaccine</th><th>Due date</th><th>Given on</th></tr></thead>
        <tbody>{plan.map((r) => <tr key={r.v.code}><td>{r.v.group}</td><td>{r.v.name} ({r.v.nameBn})</td><td>{r.due ? new Date(r.due).toLocaleDateString("en-GB") : "—"}</td><td>{r.given ? new Date(r.given).toLocaleDateString("en-GB") : ""}</td></tr>)}</tbody>
      </table>
      <footer><span className="bn">টিকা কার্ড প্রতিবার সাথে আনবেন।</span><span>Pharmus</span></footer>
    </div>
  );
}
