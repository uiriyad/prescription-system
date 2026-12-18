import { useEffect, useState } from "react";
import { useApp } from "../lib/context";
import { can } from "../lib/perm";
import { savePractice } from "../lib/actions";
import { fmtDate, go, num, t, useRoute } from "../lib/ui";
import type { Referral } from "../lib/types";
import { Dialog, Empty, PageHead, PatientPicker } from "../components/Kit";
import { letterheadOf, printNode } from "../components/PrintView";
import { ageText } from "../components/PatientPanel";
import { CertPrint } from "./Certificates";
import { ReferDialog } from "./Patients";

export function Referrals() {
  const { store } = useApp();
  const r = useRoute();
  const [tab, setTab] = useState<Referral["status"] | "all">("pending");
  const [pick, setPick] = useState(false);
  const [patientId, setPatientId] = useState<string | null>(null);
  const all = store.practice("referral").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const list = tab === "all" ? all : all.filter((x) => x.status === tab);
  const print = (ref: Referral) => {
    const p = store.get("patients", ref.patientId); if (!p) return;
    const last = store.prescriptionsOf(p.id)[0];
    const text = `Dear ${ref.to},\n\nI am referring ${p.name} (${ageText(p)}, ${p.gender}) for your kind evaluation and management.\n\nReason: ${ref.reason}\n${last ? `\nCurrent diagnosis: ${last.diagnosis || "—"}\nCurrent medicines: ${last.items.map((i) => `${i.brandText} ${i.dose}`).join(", ")}\n` : ""}${store.allergiesOf(p.id).length ? `\nAllergies: ${store.allergiesOf(p.id).map((a) => a.genericName).join(", ")}\n` : ""}\nUrgency: ${ref.urgency}.\n\nThe patient's full prescription history is available on Pharmus with the patient's consent (mobile ${p.phone.replace("+88", "")}).\n\nThank you.`;
    printNode(<CertPrint lh={letterheadOf(store)} title="REFERRAL LETTER" text={text} />);
  };
  useEffect(() => { const id = r.query.get("print"); const ref = id && store.practiceOne("referral", id); if (ref) { print(ref); go("/referrals"); } }, [r.query.get("print")]);
  return (
    <>
      <PageHead title={t("Referrals", "রেফারেল")} sub={t("Refer, print the letter, and track it until the patient is seen.", "রেফার করুন, চিঠি প্রিন্ট করুন, রোগী দেখানো পর্যন্ত খেয়াল রাখুন।")}>
        <div className="seg">{(["pending", "completed", "cancelled", "all"] as const).map((s) => <button key={s} className={tab === s ? "on" : ""} onClick={() => setTab(s)}>{s === "pending" ? t("Pending", "চলমান") : s === "completed" ? t("Completed", "সম্পন্ন") : s === "cancelled" ? t("Cancelled", "বাতিল") : t("All", "সব")} {num(s === "all" ? all.length : all.filter((x) => x.status === s).length)}</button>)}</div>
        <button className="btn primary" onClick={() => setPick(true)}>{t("New referral", "নতুন রেফারেল")}</button>
      </PageHead>
      <div className="page-body">
        <div className="card flat">
          {list.length === 0 ? <Empty title={t("No referrals here", "এখানে কোনো রেফারেল নেই")} /> : (
            <table className="tbl"><thead><tr><th>{t("Date", "তারিখ")}</th><th>{t("Patient", "রোগী")}</th><th>{t("Referred to", "কার কাছে")}</th><th>{t("Reason", "কারণ")}</th><th>{t("Urgency", "জরুরিতা")}</th><th /></tr></thead>
              <tbody>{list.map((x) => {
                const p = store.get("patients", x.patientId);
                return (
                  <tr key={x.id}><td className="nowrap">{fmtDate(x.createdAt)}</td><td><a href={`#/patients/${x.patientId}`}><b>{p?.name}</b></a></td><td><b>{x.to}</b></td><td className="small">{x.reason}</td>
                    <td><span className={"tag " + (x.urgency === "urgent" ? "red" : x.urgency === "soon" ? "amber" : "")}>{x.urgency}</span></td>
                    <td className="right nowrap">{can(store, "print") && <button className="btn small" onClick={() => print(x)}>{t("Print", "প্রিন্ট")}</button>}
                      {x.status === "pending" && <button className="btn small primary" onClick={() => savePractice(store, "referral", { ...x, status: "completed" })}>{t("Seen", "দেখানো হয়েছে")}</button>}</td></tr>);
              })}</tbody></table>)}
        </div>
      </div>
      {pick && !patientId && <Dialog title={t("Who are you referring?", "কাকে রেফার করছেন?")} onClose={() => setPick(false)}><PatientPicker onPick={(p) => setPatientId(p.id)} /></Dialog>}
      {patientId && <ReferDialog patientId={patientId} onClose={() => { setPatientId(null); setPick(false); }} />}
    </>
  );
}
