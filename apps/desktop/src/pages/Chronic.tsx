import { useState } from "react";
import { useApp } from "../lib/context";
import { today } from "../lib/actions";
import { vitalSeries } from "../lib/insights";
import { fmtDate, go, num, phoneText, t } from "../lib/ui";
import { Empty, PageHead } from "../components/Kit";

/** Diabetes and high blood pressure patients: last reading, control, and who is overdue for review (90 days). */
export function Chronic() {
  const { store } = useApp();
  const [tab, setTab] = useState<"dm" | "htn">("htn");
  const enrolled = store.practice("patientInfo").filter((i) => i.chronic?.includes(tab));
  const rows = enrolled.map((i) => {
    const p = store.get("patients", i.patientId);
    const rxs = store.prescriptionsOf(i.patientId);
    const lastVisit = rxs[0]?.clientCreatedAt;
    const sys = vitalSeries(store, i.patientId, "bpSystolic").at(-1), dia = vitalSeries(store, i.patientId, "bpDiastolic").at(-1);
    const sugar = vitalSeries(store, i.patientId, "rbs").at(-1);
    const overdue = !lastVisit || lastVisit.slice(0, 10) < today(-90);
    const control = tab === "htn" ? (sys ? (sys.v >= 140 || (dia?.v ?? 0) >= 90 ? "high" : "ok") : "none") : (sugar ? (sugar.v > 10 ? "high" : "ok") : "none");
    return { i, p, lastVisit, sys, dia, sugar, overdue, control };
  }).filter((r) => r.p).sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.control === "high" ? -1 : 1));
  const high = rows.filter((r) => r.control === "high").length, overdue = rows.filter((r) => r.overdue).length;
  return (
    <>
      <PageHead title={t("Diabetes & blood pressure", "ডায়াবেটিস ও প্রেসার")} sub={t("Mark a patient from their profile to add them here.", "রোগীর প্রোফাইল থেকে চিহ্নিত করলে এখানে আসবে।")}>
        <div className="seg"><button className={tab === "htn" ? "on" : ""} onClick={() => setTab("htn")}>{t("Blood pressure", "উচ্চ রক্তচাপ")}</button><button className={tab === "dm" ? "on" : ""} onClick={() => setTab("dm")}>{t("Diabetes", "ডায়াবেটিস")}</button></div>
      </PageHead>
      <div className="page-body stack lg">
        <div className="stats" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
          <div className="stat"><span className="lbl">{t("Enrolled", "তালিকাভুক্ত")}</span><span className="val">{num(rows.length)}</span></div>
          <div className="stat"><span className="lbl">{t("Not controlled (last reading)", "নিয়ন্ত্রণে নেই")}</span><span className="val" style={{ color: high ? "#D92D20" : undefined }}>{num(high)}</span></div>
          <div className="stat"><span className="lbl">{t("No review in 90 days", "৯০ দিনে দেখানো হয়নি")}</span><span className="val" style={{ color: overdue ? "var(--c-orange-ink)" : undefined }}>{num(overdue)}</span></div>
        </div>
        <div className="card flat">
          {rows.length === 0 ? <Empty title={t("No one enrolled yet", "এখনো কেউ তালিকায় নেই")} /> : (
            <table className="tbl">
              <thead><tr><th>{t("Patient", "রোগী")}</th><th>{tab === "htn" ? t("Last BP", "শেষ বিপি") : t("Last sugar", "শেষ সুগার")}</th><th>{t("Control", "নিয়ন্ত্রণ")}</th><th>{t("Last review", "শেষ দেখা")}</th><th /></tr></thead>
              <tbody>{rows.map(({ i, p, lastVisit, sys, dia, sugar, overdue, control }) => (
                <tr key={i.id} className="click" onClick={() => go(`/patients/${p!.id}`)}>
                  <td><b>{p!.name}</b><div className="small muted">{phoneText(p!.phone)}</div></td>
                  <td>{tab === "htn" ? (sys ? <b>{sys.v}/{dia?.v ?? "–"}</b> : <span className="muted">—</span>) : (sugar ? <b>{sugar.v} mmol/L</b> : <span className="muted">{t("No reading", "রিডিং নেই")}</span>)}</td>
                  <td>{control === "high" ? <span className="tag red">{t("High", "বেশি")}</span> : control === "ok" ? <span className="tag green">{t("In range", "ঠিক আছে")}</span> : <span className="tag">—</span>}</td>
                  <td>{lastVisit ? fmtDate(lastVisit) : "—"} {overdue && <span className="tag amber">{t("Overdue", "সময় পার")}</span>}</td>
                  <td className="right"><button className="btn small" onClick={(e) => { e.stopPropagation(); go(`/rx?patient=${p!.id}&repeat=${store.prescriptionsOf(p!.id)[0]?.id ?? ""}`); }}>{t("Repeat Rx", "আবার Rx")}</button></td>
                </tr>))}
              </tbody>
            </table>)}
        </div>
        <div className="small muted">{t("Control is advisory, from the last recorded reading: BP 140/90 or above is high; random sugar above 10 mmol/L is high.", "নিয়ন্ত্রণ শুধু শেষ রিডিং দেখে পরামর্শ: বিপি ১৪০/৯০ বা বেশি হলে বেশি; র‍্যান্ডম সুগার ১০ এর বেশি হলে বেশি।")}</div>
      </div>
    </>
  );
}
