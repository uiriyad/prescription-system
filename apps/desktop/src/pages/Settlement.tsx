import { useState } from "react";
import { useApp } from "../lib/context";
import { removePractice, savePractice } from "../lib/actions";
import { isOpen, periods } from "../lib/insights";
import { fmtDate, money, num, t } from "../lib/ui";
import { Empty, PageHead, toast } from "../components/Kit";

/**
 * Handing over the counter money: daily chambers settle each day, monthly ones at month end.
 * Settling records what was collected and the doctor's share; more patients later reopen it.
 */
export function Settlement() {
  const { store } = useApp();
  const [show, setShow] = useState<"open" | "all">("open");
  const all = periods(store);
  const list = show === "open" ? all.filter(isOpen) : all;
  const label = (p: string) => (p.length === 7 ? fmtDate(p + "-01", { month: "long", year: "numeric" }) : fmtDate(p, { weekday: "short", day: "numeric", month: "short", year: "numeric" }));
  return (
    <>
      <PageHead title={t("Settlement", "হিসাব মেলানো")} sub={t("Hand over and close each day's (or month's) collection, chamber by chamber.", "প্রতিদিনের (বা মাসের) আদায় চেম্বার অনুযায়ী মিলিয়ে বন্ধ করুন।")}>
        <div className="seg"><button className={show === "open" ? "on" : ""} onClick={() => setShow("open")}>{t("To settle", "বাকি")}</button><button className={show === "all" ? "on" : ""} onClick={() => setShow("all")}>{t("All", "সব")}</button></div>
      </PageHead>
      <div className="page-body">
        <div className="card flat">
          {list.length === 0 ? <Empty title={t("Everything is settled", "সব হিসাব মেলানো হয়েছে")} /> : (
            <table className="tbl">
              <thead><tr><th>{t("Period", "সময়")}</th><th>{t("Chamber", "চেম্বার")}</th><th className="num">{t("Patients", "রোগী")}</th><th className="num">{t("Collected", "আদায়")}</th><th className="num">{t("Your share", "আপনার ভাগ")}</th><th className="num">{t("Chamber gets", "চেম্বার পাবে")}</th><th /></tr></thead>
              <tbody>{list.map((p) => {
                const rec = store.practice("settlement").find((s) => s.chamberId === p.chamber.id && s.period === p.period);
                return (
                  <tr key={p.chamber.id + p.period}>
                    <td><b>{label(p.period)}</b><div className="tiny muted">{p.chamber.settle === "monthly" ? t("Monthly", "মাসিক") : t("Daily", "দৈনিক")}</div></td>
                    <td>{p.chamber.name}</td><td className="num">{num(p.visits.length)}</td><td className="num">{money(p.gross)}</td>
                    <td className="num"><b>{money(p.doctorShare)}</b></td><td className="num">{money(p.gross - p.doctorShare)}</td>
                    <td className="right nowrap">
                      {isOpen(p) ? <button className="btn small primary" onClick={async () => { await savePractice(store, "settlement", { id: rec?.id, chamberId: p.chamber.id, period: p.period, gross: p.gross, doctorShare: p.doctorShare, patients: p.visits.length, settledAt: new Date().toISOString() }); toast(t("Settled", "মেলানো হয়েছে")); }}>
                        {p.settled ? t("Settle again", "আবার মেলান") : t("Settle", "মেলান")}</button>
                        : <><span className="tag green">{t("Settled", "মেলানো")} {fmtDate(p.settled!.settledAt, { day: "numeric", month: "short" })}</span> {rec && <button className="btn small ghost" onClick={() => removePractice(store, "settlement", rec)}>{t("Reopen", "খুলুন")}</button>}</>}
                    </td>
                  </tr>);
              })}</tbody>
            </table>)}
        </div>
      </div>
    </>
  );
}
