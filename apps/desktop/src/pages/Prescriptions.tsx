import { useState } from "react";
import { useApp } from "../lib/context";
import { can } from "../lib/perm";
import { dateOf, removePractice, today } from "../lib/actions";
import { docFor, sendSms, smsText } from "../lib/extras";
import { fmtTime } from "../lib/ui";
import { fmtDate, go, num, phoneText, t } from "../lib/ui";
import { Icon } from "../components/Icon";
import { Empty, PageHead, toast } from "../components/Kit";
import { letterheadOf, printPrescription, RxPrint, verifyUrl } from "../components/PrintView";

export function Prescriptions() {
  const { store } = useApp();
  const [q, setQ] = useState("");
  const [period, setPeriod] = useState<7 | 30 | 90 | 0>(30);
  const me = store.ownerId();
  const from = period ? today(-period) : "";
  const s = q.trim().toLowerCase();
  const rows = store.list("prescriptions")
    .filter((r) => (!r.doctorId || r.doctorId === me) && dateOf(r.clientCreatedAt) >= from)
    .map((r) => ({ r, p: store.get("patients", r.patientId) }))
    .filter(({ r, p }) => !s || p?.name.toLowerCase().includes(s) || p?.phone.includes(s.replace(/\D/g, "") || "~") || r.diagnosis.toLowerCase().includes(s) || r.items.some((i) => i.brandText.toLowerCase().includes(s)))
    .sort((a, b) => b.r.clientCreatedAt.localeCompare(a.r.clientCreatedAt));
  const drafts = store.practice("draft").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return (
    <>
      <PageHead title={t("Prescriptions", "প্রেসক্রিপশন")} sub={`${num(rows.length)} ${t("prescriptions", "টি প্রেসক্রিপশন")}`}>
        <div className="seg">{([7, 30, 90, 0] as const).map((n) => <button key={n} className={period === n ? "on" : ""} onClick={() => setPeriod(n)}>{n ? `${num(n)} ${t("days", "দিন")}` : t("All", "সব")}</button>)}</div>
        <a className="btn primary" href="#/rx"><Icon name="plus" />{t("New", "নতুন")}</a>
      </PageHead>
      <div className="page-body stack">
        {drafts.length > 0 && <div className="card">
          <div className="section-title" style={{ marginTop: 0 }}><Icon name="draft" size={16} /> {t("Unfinished drafts", "অসমাপ্ত ড্রাফট")} <span className="muted">{num(drafts.length)}</span></div>
          {drafts.map((dr) => {
            const p = store.get("patients", dr.patientId);
            const x = dr.draft as { diagnosis?: string[]; items?: { brandText: string }[] };
            return (
              <div key={dr.id} className="row adv-row">
                <b>{p?.name ?? "—"}</b><span className="small muted grow">{(x.diagnosis ?? []).join(", ") || t("No diagnosis yet", "রোগনির্ণয় নেই")} · {num(x.items?.length ?? 0)} {t("medicines", "ওষুধ")} · {fmtDate(dr.updatedAt, { day: "numeric", month: "short" })} {fmtTime(dr.updatedAt)}</span>
                <button className="btn small" onClick={() => removePractice(store, "draft", dr)}>{t("Discard", "বাদ দিন")}</button>
                <a className="btn small green" href={`#/rx?patient=${dr.patientId}${dr.visitId ? `&visit=${dr.visitId}` : ""}`}>{t("Continue", "চালিয়ে যান")}</a>
              </div>);
          })}
        </div>}
        <div className="topsearch" style={{ width: "100%" }}><Icon name="search" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search by patient, mobile, diagnosis or medicine", "রোগী, মোবাইল, রোগ বা ওষুধ দিয়ে খুঁজুন")} /></div>
        <div className="card flat">
          {rows.length === 0 ? <Empty title={t("No prescriptions in this period", "এই সময়ে কোনো প্রেসক্রিপশন নেই")} /> : (
            <table className="tbl">
              <thead><tr><th>{t("Date", "তারিখ")}</th><th>{t("Patient", "রোগী")}</th><th>{t("Diagnosis", "রোগনির্ণয়")}</th><th>{t("Medicines", "ওষুধ")}</th><th /></tr></thead>
              <tbody>{rows.slice(0, 300).map(({ r, p }) => (
                <tr key={r.id} className="click" onClick={() => go(`/prescriptions/${r.id}`)}>
                  <td className="nowrap">{fmtDate(r.clientCreatedAt)}</td>
                  <td><b>{p?.name ?? "—"}</b><div className="small muted">{p ? phoneText(p.phone) : ""}</div></td>
                  <td>{r.diagnosis || <span className="muted">—</span>}</td>
                  <td className="small">{r.items.map((i) => i.brandText).slice(0, 3).join(", ")}{r.items.length > 3 ? ` +${num(r.items.length - 3)}` : ""}</td>
                  <td className="right"><Icon name="chevron" size={18} /></td>
                </tr>))}
              </tbody>
            </table>)}
        </div>
      </div>
    </>
  );
}

export function PrescriptionView({ id }: { id: string }) {
  const { store } = useApp();
  const rx = store.get("prescriptions", id);
  const p = rx ? store.get("patients", rx.patientId) : undefined;
  if (!rx || !p) return <><PageHead title={t("Prescription", "প্রেসক্রিপশন")} /><div className="page-body"><div className="card"><Empty title={t("Not found on this computer", "এই কম্পিউটারে পাওয়া যায়নি")} /></div></div></>;
  const visit = store.practice("visit").find((v) => v.prescriptionId === rx.id);
  const lh = letterheadOf(store, visit?.chamberId);
  const link = verifyUrl(rx.id);
  const text = [`${lh.profile?.nameEn ?? lh.doctorName} — ${fmtDate(rx.clientCreatedAt)}`, `${p.name}`, rx.diagnosis && `Dx: ${rx.diagnosis}`,
    ...rx.items.map((i, n) => `${n + 1}. ${i.brandText} — ${i.dose}${i.durationDays ? ` × ${i.durationDays}d` : ""}`), rx.advice, `${t("Verify", "যাচাই")}: ${link}`].filter(Boolean).join("\n");
  const pending = store.list("outbox").some((o) => o.id === rx.id);
  return (
    <>
      <PageHead title={p.name} sub={<>{fmtDate(rx.clientCreatedAt, { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" })} · {phoneText(p.phone)} {pending && <span className="tag amber">{t("waiting to upload", "আপলোডের অপেক্ষায়")}</span>}</>}>
        <a className="btn" href={`#/patients/${p.id}`}><Icon name="user" />{t("Patient", "রোগী")}</a>
        <button className="btn" onClick={() => go(`/rx?patient=${p.id}&repeat=${rx.id}`)}><Icon name="repeat" />{t("Repeat", "আবার দিন")}</button>
        <button className="btn" onClick={async () => {
          try { await sendSms(store, p.phone, smsText.prescription(docFor(store, visit?.chamberId), link), "prescription", p.id); toast(t("SMS sent", "SMS পাঠানো হয়েছে")); } catch (e) { toast((e as Error).message); }
        }}><Icon name="message" />SMS</button>
        <a className="btn" href={`https://wa.me/${p.phone.replace("+", "")}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">WhatsApp</a>
        <button className="btn" onClick={async () => { await navigator.clipboard.writeText(link); toast(t("Verify link copied", "যাচাই লিংক কপি হয়েছে")); }}><Icon name="link" />{t("Copy verify link", "যাচাই লিংক")}</button>
        {can(store, "print") && <button className="btn primary" onClick={() => printPrescription(rx, p, lh)}><Icon name="printer" />{t("Print", "প্রিন্ট")}</button>}
      </PageHead>
      <div className="page-body">
        <div className="info small" style={{ marginBottom: "1rem" }}>{t("The patient can see this prescription by logging in with", "রোগী এই প্রেসক্রিপশন দেখতে পাবেন লগইন করে:")} <b>{phoneText(p.phone)}</b>. {t("Pharmacies can scan the QR to check it is real.", "ফার্মেসি QR স্ক্যান করে আসল কিনা যাচাই করতে পারবে।")}</div>
        <div className="paper" style={{ maxWidth: "52rem", aspectRatio: "auto" }}><div style={{ padding: "2rem" }}><RxPrint rx={rx} p={p} lh={lh} /></div></div>
      </div>
    </>
  );
}
