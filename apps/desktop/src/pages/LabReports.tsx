import { useState } from "react";
import { useApp } from "../lib/context";
import { savePractice, today } from "../lib/actions";
import { docFor, openFile, sendSms, smsText, uploadFile } from "../lib/extras";
import { fmtDate, num, t } from "../lib/ui";
import type { LabReport, LabResult, Patient } from "../lib/types";
import { Dialog, Empty, PageHead, PatientPicker, toast } from "../components/Kit";
import { Icon } from "../components/Icon";
import { ageText } from "../components/PatientPanel";

const flagged = (r: LabReport) => r.results.filter((x) => x.flag === "high" || x.flag === "low").length;

export function LabReports() {
  const { store } = useApp();
  const [tab, setTab] = useState<"new" | "all">("new");
  const [open, setOpen] = useState<LabReport | null>(null);
  const [adding, setAdding] = useState(false);
  const all = store.practice("labReport").sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  const fresh = all.filter((r) => !r.seen);
  const list = tab === "new" ? fresh : all;
  return (
    <>
      <PageHead title={t("Lab reports", "ল্যাব রিপোর্ট")} sub={t("Reports from the diagnostic centre arrive here by themselves, matched to the patient's mobile number.", "ডায়াগনস্টিক সেন্টারের রিপোর্ট নিজে থেকেই এখানে আসে, রোগীর মোবাইল নম্বর মিলিয়ে।")}>
        <div className="seg">
          <button className={tab === "new" ? "on" : ""} onClick={() => setTab("new")}>{t("New", "নতুন")} {num(fresh.length)}</button>
          <button className={tab === "all" ? "on" : ""} onClick={() => setTab("all")}>{t("All", "সব")} {num(all.length)}</button>
        </div>
        <button className="btn green" onClick={() => setAdding(true)}><Icon name="plus" />{t("Add report", "রিপোর্ট যোগ করুন")}</button>
      </PageHead>
      <div className="page-body">
        <div className="card flat">
          {list.length === 0 ? <Empty title={tab === "new" ? t("No new reports", "নতুন রিপোর্ট নেই") : t("No reports yet", "এখনো কোনো রিপোর্ট নেই")} /> : (
            <table className="tbl">
              <thead><tr><th>{t("Received", "এসেছে")}</th><th>{t("Patient", "রোগী")}</th><th>{t("Test", "পরীক্ষা")}</th><th>{t("From", "কোথা থেকে")}</th><th>{t("Result", "ফলাফল")}</th><th /></tr></thead>
              <tbody>{list.map((r) => {
                const p = store.get("patients", r.patientId);
                const f = flagged(r);
                return (
                  <tr key={r.id} className={r.seen ? "" : "unread"}>
                    <td className="nowrap">{!r.seen && <span className="dot-new" />}{fmtDate(r.reportDate)}</td>
                    <td><a href={`#/patients/${r.patientId}`}><b>{p?.name ?? "—"}</b></a><div className="tiny muted">{p ? ageText(p) : ""}</div></td>
                    <td><b>{r.title}</b>{r.fileId && <span className="tag" style={{ marginLeft: 6 }}>PDF</span>}</td>
                    <td className="small">{r.source === "centre" ? r.centre : t("Uploaded", "আপলোড")}</td>
                    <td>{f ? <span className="tag red">{num(f)} {t("abnormal", "অস্বাভাবিক")}</span> : r.results.length ? <span className="tag green">{t("Normal", "স্বাভাবিক")}</span> : <span className="muted small">—</span>}</td>
                    <td className="right nowrap"><button className="btn small primary" onClick={() => setOpen(r)}>{t("View", "দেখুন")}</button></td>
                  </tr>);
              })}</tbody>
            </table>)}
        </div>
        <div className="card flat small muted row" style={{ marginTop: "1rem", gap: ".75rem" }}>
          <Icon name="link" />
          <span className="grow">{t("Linked with the diagnostic centre: when a test is ready, the lab system sends it to this inbox and to the patient's app. No paper, no WhatsApp photo.", "ডায়াগনস্টিক সেন্টারের সাথে যুক্ত: টেস্ট রেডি হলে ল্যাব সিস্টেম রিপোর্ট এই ইনবক্সে আর রোগীর অ্যাপে পাঠিয়ে দেয়। কাগজ বা হোয়াটসঅ্যাপ ছবি লাগে না।")}</span>
        </div>
      </div>
      {open && <ReportDialog report={open} onClose={() => setOpen(null)} />}
      {adding && <AddReport onClose={() => setAdding(false)} />}
    </>
  );
}

export function ReportDialog({ report, onClose }: { report: LabReport; onClose: () => void }) {
  const { store } = useApp();
  const p = store.get("patients", report.patientId);
  const [busy, setBusy] = useState(false);
  const markSeen = () => !report.seen && savePractice(store, "labReport", { ...report, seen: true });
  const close = () => { void markSeen(); onClose(); };
  return (
    <Dialog title={`${report.title} · ${p?.name ?? ""}`} onClose={close} wide foot={<>
      {p && <button className="btn" disabled={busy} onClick={async () => {
        setBusy(true);
        try { await sendSms(store, p.phone, smsText.report(docFor(store)), "other", p.id); toast(t("SMS sent", "SMS পাঠানো হয়েছে")); } catch (e) { toast((e as Error).message); }
        setBusy(false);
      }}><Icon name="send" />{t("SMS: come with the report", "SMS: রিপোর্ট নিয়ে আসুন")}</button>}
      {report.fileId && <button className="btn" onClick={() => openFile(store, report.fileId!, report.fileName).catch((e) => toast((e as Error).message))}><Icon name="text" />{t("Open file", "ফাইল খুলুন")}</button>}
      <a className="btn green" href={`#/rx?patient=${report.patientId}`} onClick={() => void markSeen()}><Icon name="rx" />{t("Write prescription", "প্রেসক্রিপশন লিখুন")}</a>
    </>}>
      <div className="small muted" style={{ marginBottom: ".75rem" }}>
        {fmtDate(report.reportDate)} · {report.source === "centre" ? report.centre : t("Uploaded", "আপলোড")}{p ? ` · ${ageText(p)}` : ""}
      </div>
      {report.results.length ? <ResultTable results={report.results} /> : <div className="muted">{t("No values typed. Open the file to read it.", "কোনো মান লেখা নেই। ফাইল খুলে দেখুন।")}</div>}
      {report.note && <p className="small" style={{ marginTop: ".75rem" }}>{report.note}</p>}
    </Dialog>
  );
}

export function ResultTable({ results }: { results: LabResult[] }) {
  return (
    <table className="tbl">
      <thead><tr><th>{t("Test", "পরীক্ষা")}</th><th>{t("Value", "মান")}</th><th>{t("Normal range", "স্বাভাবিক মাত্রা")}</th><th /></tr></thead>
      <tbody>{results.map((x, i) => (
        <tr key={i}><td>{x.name}</td><td><b className={x.flag === "high" || x.flag === "low" ? "text-red" : ""}>{x.value}</b> <span className="muted small">{x.unit}</span></td>
          <td className="small muted">{x.range}</td>
          <td>{x.flag === "high" ? <span className="tag red">↑ {t("High", "বেশি")}</span> : x.flag === "low" ? <span className="tag amber">↓ {t("Low", "কম")}</span> : x.flag === "normal" ? <span className="tag green">{t("Normal", "স্বাভাবিক")}</span> : null}</td></tr>
      ))}</tbody>
    </table>
  );
}

/** Reports of one patient, for the patient profile. */
export function PatientReports({ patientId, onAdd }: { patientId: string; onAdd?: () => void }) {
  const { store } = useApp();
  const [open, setOpen] = useState<LabReport | null>(null);
  const list = store.practice("labReport").filter((r) => r.patientId === patientId).sort((a, b) => b.reportDate.localeCompare(a.reportDate));
  return (
    <div className="card">
      <div className="row" style={{ marginBottom: ".5rem" }}>
        <div className="section-title grow" style={{ margin: 0 }}>{t("Lab reports", "ল্যাব রিপোর্ট")}</div>
        {onAdd && <button className="btn small" onClick={onAdd}><Icon name="plus" size={14} />{t("Add", "যোগ")}</button>}
      </div>
      {list.length === 0 ? <div className="small muted">{t("No reports yet", "এখনো রিপোর্ট নেই")}</div> : list.map((r) => (
        <button key={r.id} className="pitem" onClick={() => setOpen(r)}>
          <div className="row"><b className="grow">{!r.seen && <span className="dot-new" />}{r.title}</b><span className="small muted">{fmtDate(r.reportDate)}</span></div>
          <div className="small muted">{r.results.slice(0, 3).map((x) => `${x.name} ${x.value}${x.unit ? " " + x.unit : ""}${x.flag === "high" ? " ↑" : x.flag === "low" ? " ↓" : ""}`).join(" · ") || r.fileName}</div>
        </button>
      ))}
      {open && <ReportDialog report={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

export function AddReport({ onClose, patient: given }: { onClose: () => void; patient?: Patient }) {
  const { store } = useApp();
  const [patient, setPatient] = useState<Patient | undefined>(given);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(today());
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<LabResult[]>([{ name: "", value: "" }]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!patient) return <Dialog title={t("Whose report?", "কার রিপোর্ট?")} onClose={onClose}><PatientPicker onPick={setPatient} /></Dialog>;
  const set = (i: number, patch: Partial<LabResult>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  async function save() {
    if (!title.trim()) { setErr(t("Write the test name", "পরীক্ষার নাম লিখুন")); return; }
    setBusy(true); setErr("");
    try {
      const up = file ? await uploadFile(store, file) : null;
      await savePractice(store, "labReport", {
        patientId: patient!.id, title: title.trim(), reportDate: date, source: "upload", results: rows.filter((r) => r.name.trim() && r.value.trim()),
        fileId: up?.id ?? null, fileName: file?.name ?? null, mime: file?.type ?? null, seen: true, receivedAt: new Date().toISOString(),
      });
      toast(t("Report saved", "রিপোর্ট সেভ হয়েছে")); onClose();
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Dialog title={`${t("Add report", "রিপোর্ট যোগ")} · ${patient.name}`} onClose={onClose} wide foot={<><button className="btn" onClick={onClose}>{t("Cancel", "বাতিল")}</button><button className="btn green" disabled={busy} onClick={save}>{busy ? t("Saving…", "সেভ হচ্ছে…") : t("Save report", "রিপোর্ট সেভ")}</button></>}>
      <div className="stack">
        <div className="grid2">
          <label>{t("Test name", "পরীক্ষার নাম")}<input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="CBC, HbA1c, X-ray chest…" list="test-names" /></label>
          <label>{t("Report date", "রিপোর্টের তারিখ")}<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        <datalist id="test-names">{["CBC", "HbA1c", "FBS", "RBS", "Lipid profile", "Serum creatinine", "SGPT", "TSH", "Urine R/E", "X-ray chest P/A", "ECG", "USG whole abdomen"].map((x) => <option key={x} value={x} />)}</datalist>
        <label>{t("File (PDF or photo, up to 5 MB)", "ফাইল (PDF বা ছবি, ৫ MB পর্যন্ত)")}<input type="file" accept="application/pdf,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
        <div className="section-title" style={{ margin: 0 }}>{t("Values (optional)", "মান (ইচ্ছা হলে)")}</div>
        {rows.map((r, i) => (
          <div key={i} className="row" style={{ gap: ".5rem" }}>
            <input placeholder={t("Name", "নাম")} value={r.name} onChange={(e) => set(i, { name: e.target.value })} style={{ flex: 2 }} />
            <input placeholder={t("Value", "মান")} value={r.value} onChange={(e) => set(i, { value: e.target.value })} style={{ flex: 1 }} />
            <input placeholder={t("Unit", "একক")} value={r.unit ?? ""} onChange={(e) => set(i, { unit: e.target.value })} style={{ flex: 1 }} />
            <select value={r.flag ?? ""} onChange={(e) => set(i, { flag: (e.target.value || undefined) as LabResult["flag"] })} style={{ flex: 1 }}>
              <option value="">—</option><option value="normal">{t("Normal", "স্বাভাবিক")}</option><option value="high">{t("High", "বেশি")}</option><option value="low">{t("Low", "কম")}</option>
            </select>
          </div>
        ))}
        <button className="btn small" style={{ alignSelf: "flex-start" }} onClick={() => setRows([...rows, { name: "", value: "" }])}><Icon name="plus" size={14} />{t("Another value", "আরেকটি মান")}</button>
        {err && <div className="alert small">{err}</div>}
      </div>
    </Dialog>
  );
}
