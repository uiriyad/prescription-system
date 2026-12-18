import { useState } from "react";
import { useApp } from "../lib/context";
import { today } from "../lib/actions";
import { followUps } from "../lib/insights";
import { docFor, portalLink, sendSms, smsText, type SmsKind } from "../lib/extras";
import { fmtDate, fmtTime, num, phoneText, t } from "../lib/ui";
import { Dialog, Empty, PageHead, PatientPicker, toast } from "../components/Kit";
import { Icon } from "../components/Icon";
import type { Patient } from "../lib/types";

const KIND_LABEL: Record<string, [string, string]> = {
  serial: ["Serial", "সিরিয়াল"], reminder: ["Follow-up", "ফলো-আপ"], prescription: ["Prescription", "প্রেসক্রিপশন"],
  booking: ["Online booking", "অনলাইন বুকিং"], video: ["Video call", "ভিডিও কল"], other: ["Other", "অন্যান্য"],
};

export function Messages() {
  const { store } = useApp();
  const [compose, setCompose] = useState<{ patient?: Patient; text?: string; kind?: SmsKind } | null>(null);
  const [busy, setBusy] = useState(false);
  const log = store.practice("sms").sort((a, b) => b.sentAt.localeCompare(a.sentAt));
  const tomorrow = today(1);
  const dueTomorrow = followUps(store).filter((f) => f.due === tomorrow).map((f) => ({ date: f.due, patient: store.get("patients", f.rx.patientId) })).filter((f): f is { date: string; patient: Patient } => !!f.patient);
  const sentToday = log.filter((m) => m.sentAt.slice(0, 10) === new Date().toISOString().slice(0, 10)).length;
  async function remindAll() {
    setBusy(true);
    let ok = 0;
    for (const f of dueTomorrow) {
      try { await sendSms(store, f.patient.phone, smsText.reminder(docFor(store), fmtDate(f.date)), "reminder", f.patient.id); ok++; } catch (e) { toast((e as Error).message); break; }
    }
    setBusy(false);
    if (ok) toast(t(`${ok} reminders sent`, `${num(ok)}টি রিমাইন্ডার পাঠানো হয়েছে`));
  }
  return (
    <>
      <PageHead title={t("SMS", "এসএমএস")} sub={t("Serial numbers, follow-up reminders and prescription links, in Bangla, to any mobile.", "সিরিয়াল নম্বর, ফলো-আপ রিমাইন্ডার ও প্রেসক্রিপশন লিংক, বাংলায়, যেকোনো মোবাইলে।")}>
        <button className="btn green" onClick={() => setCompose({})}><Icon name="send" />{t("New SMS", "নতুন SMS")}</button>
      </PageHead>
      <div className="page-body">
        <div className="grid3">
          <div className="stat"><span className="lbl">{t("Sent today", "আজ পাঠানো")}</span><span className="val">{num(sentToday)}</span></div>
          <div className="stat"><span className="lbl">{t("Follow-ups tomorrow", "আগামীকাল ফলো-আপ")}</span><span className="val">{num(dueTomorrow.length)}</span>
            {dueTomorrow.length > 0 && <button className="btn small green" disabled={busy} onClick={remindAll} style={{ marginTop: ".5rem", alignSelf: "flex-start" }}>{t("Remind all by SMS", "সবাইকে SMS রিমাইন্ডার")}</button>}</div>
          <div className="stat"><span className="lbl">{t("All messages", "সব মেসেজ")}</span><span className="val">{num(log.length)}</span></div>
        </div>
        <div className="card flat" style={{ marginTop: "1rem" }}>
          {log.length === 0 ? <Empty title={t("No SMS sent yet", "এখনো কোনো SMS পাঠানো হয়নি")} /> : (
            <table className="tbl">
              <thead><tr><th>{t("When", "কখন")}</th><th>{t("To", "কাকে")}</th><th>{t("Type", "ধরন")}</th><th>{t("Message", "মেসেজ")}</th><th>{t("Status", "অবস্থা")}</th></tr></thead>
              <tbody>{log.slice(0, 200).map((m) => {
                const p = m.patientId ? store.get("patients", m.patientId) : undefined;
                return (
                  <tr key={m.id}><td className="nowrap small">{fmtDate(m.sentAt, { day: "numeric", month: "short" })} {fmtTime(m.sentAt)}</td>
                    <td className="nowrap">{p ? <b>{p.name}</b> : null}<div className="small muted">{phoneText(m.to)}</div></td>
                    <td><span className="tag">{t(...(KIND_LABEL[m.kind] ?? KIND_LABEL.other!))}</span></td>
                    <td className="small bn-text">{m.text}</td>
                    <td>{m.status === "sent" ? <span className="tag green">{t("Sent", "গেছে")}</span> : m.status === "logged" ? <span className="tag amber" title={t("No SMS gateway set on the server yet", "সার্ভারে এখনো SMS গেটওয়ে সেট হয়নি")}>{t("Saved (test)", "সেভ (টেস্ট)")}</span> : <span className="tag red">{t("Failed", "যায়নি")}</span>}</td></tr>);
              })}</tbody>
            </table>)}
        </div>
      </div>
      {compose && <SmsDialog {...compose} onClose={() => setCompose(null)} />}
    </>
  );
}

/** Write and send one SMS, with ready Bangla templates. */
export function SmsDialog({ patient: given, text: initial, kind: initialKind, onClose }: { patient?: Patient; text?: string; kind?: SmsKind; onClose: () => void }) {
  const { store } = useApp();
  const [patient, setPatient] = useState<Patient | undefined>(given);
  const [text, setText] = useState(initial ?? "");
  const [kind, setKind] = useState<SmsKind>(initialKind ?? "other");
  const [busy, setBusy] = useState(false);
  if (!patient) return <Dialog title={t("Send SMS to", "কাকে SMS পাঠাবেন")} onClose={onClose}><PatientPicker onPick={setPatient} /></Dialog>;
  const d = docFor(store);
  const templates: [SmsKind, string, string][] = [
    ["reminder", t("Follow-up reminder", "ফলো-আপ রিমাইন্ডার"), smsText.reminder(d, fmtDate(today(1)))],
    ["prescription", t("Prescription link", "প্রেসক্রিপশন লিংক"), smsText.prescription(d, portalLink(store))],
    ["other", t("Report arrived", "রিপোর্ট এসেছে"), smsText.report(d)],
    ["other", t("Chamber closed", "চেম্বার বন্ধ"), `আজ ${d.name} এর চেম্বার বন্ধ থাকবে। অসুবিধার জন্য দুঃখিত।${d.chamberPhone ? ` ফোন ${d.chamberPhone}` : ""}`],
  ];
  const parts = Math.max(1, Math.ceil(text.length / 70));
  return (
    <Dialog title={`SMS · ${patient.name}`} onClose={onClose} foot={<><span className="small muted grow">{num(text.length)} {t("letters", "অক্ষর")} · {num(parts)} SMS</span>
      <button className="btn" onClick={onClose}>{t("Cancel", "বাতিল")}</button>
      <button className="btn green" disabled={busy || !text.trim()} onClick={async () => {
        setBusy(true);
        try { await sendSms(store, patient.phone, text.trim(), kind, patient.id); toast(t("SMS sent", "SMS পাঠানো হয়েছে")); onClose(); } catch (e) { toast((e as Error).message); setBusy(false); }
      }}><Icon name="send" />{t("Send", "পাঠান")}</button></>}>
      <div className="stack">
        <div className="small muted">{t("To", "প্রাপক")}: <b>{phoneText(patient.phone)}</b></div>
        <div className="row wrap" style={{ gap: ".4rem" }}>{templates.map(([k, label, body]) => <button key={label} className="chip" onClick={() => { setText(body); setKind(k); }}>{label}</button>)}</div>
        <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("Write in Bangla or English", "বাংলা বা ইংরেজিতে লিখুন")} autoFocus />
      </div>
    </Dialog>
  );
}
