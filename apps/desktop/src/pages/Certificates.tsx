import { useState } from "react";
import { useApp } from "../lib/context";
import { can } from "../lib/perm";
import { today } from "../lib/actions";
import { fmtDate, t, useRoute } from "../lib/ui";
import type { Patient } from "../lib/types";
import { Icon } from "../components/Icon";
import { PageHead, PatientPicker } from "../components/Kit";
import { Head, letterheadOf, printNode, type Letterhead } from "../components/PrintView";
import { ageText } from "../components/PatientPanel";

type Kind = "fitness" | "sick" | "general";
const TITLES: Record<Kind, string> = { fitness: "MEDICAL FITNESS CERTIFICATE", sick: "MEDICAL CERTIFICATE (SICK LEAVE)", general: "MEDICAL CERTIFICATE" };

function template(kind: Kind, p: Patient | null, f: { dx: string; from: string; to: string }) {
  const who = p ? `${p.name}, ${ageText(p)}, ${p.gender === "male" ? "son/husband of ______" : "daughter/wife of ______"}` : "______";
  if (kind === "fitness") return `This is to certify that I have examined ${who}, and found him/her physically and mentally fit for ______.\n\nHe/She has no disease or disability that would prevent the above.`;
  if (kind === "sick") return `This is to certify that ${who} has been under my treatment for ${f.dx || "______"}.\n\nHe/She was advised complete rest from ${fmtDate(f.from)} to ${fmtDate(f.to)} and is fit to resume duty from ${fmtDate(new Date(Date.parse(f.to) + 86_400_000))}.`;
  return `This is to certify that ${who} ______.`;
}

/** Fitness, sick-leave or general certificates on the doctor's letterhead. The wording is a starting point the doctor can edit. */
export function Certificates() {
  const { store } = useApp();
  const r = useRoute();
  const pre = r.query.get("patient");
  const [kind, setKind] = useState<Kind>("sick");
  const [patient, setPatient] = useState<Patient | null>(pre ? store.get("patients", pre) ?? null : null);
  const [f, setF] = useState({ dx: "", from: today(), to: today(3) });
  const [text, setText] = useState<string | null>(null);
  const body = text ?? template(kind, patient, f);
  const lh = letterheadOf(store);
  const doc = <CertPrint lh={lh} title={TITLES[kind]} text={body} />;
  return (
    <>
      <PageHead title={t("Certificates", "সার্টিফিকেট")} sub={t("Printed on your letterhead with your registration number and signature line.", "আপনার প্যাডে, রেজিস্ট্রেশন নম্বর ও স্বাক্ষরসহ প্রিন্ট হবে।")}>
        {can(store, "print") ? <button className="btn primary" disabled={!patient} onClick={() => printNode(doc)}><Icon name="printer" />{t("Print", "প্রিন্ট")}</button> : <span className="small muted">{t("Printing is off for your login", "আপনার লগইনে প্রিন্ট বন্ধ")}</span>}
      </PageHead>
      <div className="page-body">
        <div className="two">
          <div className="stack lg">
            <section className="card stack">
              <div className="section-title">{t("1 · What are you issuing?", "১ · কোন সার্টিফিকেট?")}</div>
              <div className="seg">{(["sick", "fitness", "general"] as Kind[]).map((k) => <button key={k} className={kind === k ? "on" : ""} onClick={() => { setKind(k); setText(null); }}>{k === "sick" ? t("Sick leave", "অসুস্থতার ছুটি") : k === "fitness" ? t("Fitness", "ফিটনেস") : t("General", "সাধারণ")}</button>)}</div>
            </section>
            <section className="card stack">
              <div className="section-title">{t("2 · Patient", "২ · রোগী")}</div>
              {patient ? <div className="row"><b className="grow">{patient.name}</b><span className="muted small">{ageText(patient)}</span><button className="btn small" onClick={() => { setPatient(null); setText(null); }}>{t("Change", "বদলান")}</button></div> : <PatientPicker onPick={(p) => { setPatient(p); setText(null); }} autoFocus={false} />}
            </section>
            {kind === "sick" && <section className="card stack"><div className="section-title">{t("3 · Details", "৩ · বিস্তারিত")}</div>
              <label>{t("Illness", "রোগ")}<input value={f.dx} onChange={(e) => { setF({ ...f, dx: e.target.value }); setText(null); }} /></label>
              <div className="grid2"><label>{t("Rest from", "ছুটি শুরু")}<input type="date" value={f.from} onChange={(e) => { setF({ ...f, from: e.target.value }); setText(null); }} /></label><label>{t("Rest until", "ছুটি শেষ")}<input type="date" value={f.to} onChange={(e) => { setF({ ...f, to: e.target.value }); setText(null); }} /></label></div></section>}
            <section className="card stack"><div className="section-title">{t("Wording (edit freely)", "লেখা (ইচ্ছেমতো বদলান)")}</div><textarea rows={8} value={body} onChange={(e) => setText(e.target.value)} /></section>
          </div>
          <div className="paper" style={{ aspectRatio: "auto" }}><div style={{ padding: "1.5rem", fontSize: ".8rem" }}>{doc}</div></div>
        </div>
      </div>
    </>
  );
}

export function CertPrint({ lh, title, text }: { lh: Letterhead; title: string; text: string }) {
  return (
    <div className="rx-print doc-print">
      <Head lh={lh} />
      <div style={{ textAlign: "right", marginTop: 12 }}>Date: {new Date().toLocaleDateString("en-GB")}</div>
      <div className="title">{title}</div>
      <div className="text">{text}</div>
      <div className="sign">______________________<br />{lh.profile?.nameEn || lh.doctorName}<br />{lh.profile?.degrees}<br />{lh.profile?.bmdcNo && `BMDC Reg. No: ${lh.profile.bmdcNo}`}</div>
    </div>
  );
}
