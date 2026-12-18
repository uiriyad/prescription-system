import { useState } from "react";
import { useApp } from "../lib/context";
import { doctorShareOf, savePractice, today } from "../lib/actions";
import { fmtDate, money, num, t } from "../lib/ui";
import { Icon } from "../components/Icon";
import { Dialog, PageHead, toast } from "../components/Kit";
import { Head, letterheadOf, printNode } from "../components/PrintView";

const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));

/** Year statement: collected, the chamber's share, rent and expenses, and what the doctor keeps — by chamber and by month. */
export function Earnings() {
  const { store } = useApp();
  const [year, setYear] = useState(today().slice(0, 4));
  const [addExp, setAddExp] = useState(false);
  const chambers = store.practice("chamber");
  const visits = store.practice("visit").filter((v) => v.date.startsWith(year) && v.paid > 0 && v.status !== "cancelled" && v.status !== "booked");
  const expenses = store.practice("expense").filter((e) => e.month.startsWith(year));
  const byChamber = chambers.map((c) => {
    const vs = visits.filter((v) => v.chamberId === c.id);
    const collected = vs.reduce((s, v) => s + v.paid, 0);
    const share = vs.reduce((s, v) => s + doctorShareOf(c, v.paid), 0);
    // Rent is counted for the months the doctor sat in that chamber (months with at least one visit).
    const rent = c.model === "rent" ? new Set(vs.map((v) => v.date.slice(0, 7))).size * c.rent : 0;
    const exp = expenses.filter((e) => e.chamberId === c.id).reduce((s, e) => s + e.amount, 0);
    return { c, patients: vs.length, collected, chamberShare: collected - share, rent, exp, net: share - rent - exp };
  });
  const byMonth = MONTHS.map((m) => {
    const key = `${year}-${m}`;
    const vs = visits.filter((v) => v.date.startsWith(key));
    const collected = vs.reduce((s, v) => s + v.paid, 0);
    const share = vs.reduce((s, v) => s + doctorShareOf(chambers.find((c) => c.id === v.chamberId), v.paid), 0);
    const rent = chambers.filter((c) => c.model === "rent" && vs.some((v) => v.chamberId === c.id)).reduce((s, c) => s + c.rent, 0);
    const exp = expenses.filter((e) => e.month === key).reduce((s, e) => s + e.amount, 0);
    return { m: key, patients: vs.length, collected, chamberShare: collected - share, rent, exp, net: share - rent - exp };
  });
  const tot = byChamber.reduce((a, r) => ({ patients: a.patients + r.patients, collected: a.collected + r.collected, chamberShare: a.chamberShare + r.chamberShare, rent: a.rent + r.rent, exp: a.exp + r.exp, net: a.net + r.net }), { patients: 0, collected: 0, chamberShare: 0, rent: 0, exp: 0, net: 0 });
  const max = Math.max(1, ...byMonth.map((m) => m.collected));
  const modelText = (m: string, pct: number) => (m === "full" ? t("Full", "পুরো") : m === "split" ? `${t("Split", "ভাগ")} ${num(pct)}%` : t("Rent", "ভাড়া"));
  const statement = (
    <div className="rx-print"><Head lh={letterheadOf(store)} />
      <h2 style={{ margin: "16px 0" }}>Earnings statement — {year}</h2>
      <table className="tbl"><thead><tr><th>Chamber</th><th className="num">Patients</th><th className="num">Collected</th><th className="num">Chamber share</th><th className="num">Rent</th><th className="num">Expenses</th><th className="num">Net</th></tr></thead>
        <tbody>{byChamber.map((r) => <tr key={r.c.id}><td>{r.c.name}</td><td className="num">{r.patients}</td><td className="num">{money(r.collected)}</td><td className="num">{money(r.chamberShare)}</td><td className="num">{money(r.rent)}</td><td className="num">{money(r.exp)}</td><td className="num">{money(r.net)}</td></tr>)}</tbody>
        <tfoot><tr><td>Total</td><td className="num">{tot.patients}</td><td className="num">{money(tot.collected)}</td><td className="num">{money(tot.chamberShare)}</td><td className="num">{money(tot.rent)}</td><td className="num">{money(tot.exp)}</td><td className="num">{money(tot.net)}</td></tr></tfoot></table>
      <p style={{ fontSize: 11, marginTop: 24 }}>Printed {new Date().toLocaleString("en-GB")} · Pharmus</p></div>
  );
  return (
    <>
      <PageHead title={t("Earnings", "আয়")} sub={t("What you collected, the chamber's share, rent and costs, and what you keep.", "আদায়, চেম্বারের ভাগ, ভাড়া ও খরচ বাদে আপনার আয়।")}>
        <select value={year} onChange={(e) => setYear(e.target.value)} style={{ width: "7rem" }}>{[0, 1, 2].map((n) => { const y = String(Number(today().slice(0, 4)) - n); return <option key={y}>{y}</option>; })}</select>
        <button className="btn" onClick={() => setAddExp(true)}><Icon name="plus" />{t("Add expense", "খরচ যোগ")}</button>
        <button className="btn primary" onClick={() => printNode(statement)}><Icon name="printer" />{t("Print statement", "স্টেটমেন্ট প্রিন্ট")}</button>
      </PageHead>
      <div className="page-body stack lg">
        <div className="stats">
          <div className="stat accent"><span className="lbl">{t("You keep", "আপনার আয়")} · {num(year)}</span><span className="val">{money(tot.net)}</span><span className="foot">{t("after share, rent and costs", "ভাগ, ভাড়া ও খরচ বাদে")}</span></div>
          <div className="stat"><span className="lbl">{t("Collected", "আদায়")}</span><span className="val">{money(tot.collected)}</span><span className="foot">{num(tot.patients)} {t("paid visits", "টি ভিজিট")}</span></div>
          <div className="stat"><span className="lbl">{t("Chamber share", "চেম্বারের ভাগ")}</span><span className="val">{money(tot.chamberShare)}</span></div>
          <div className="stat"><span className="lbl">{t("Rent & costs", "ভাড়া ও খরচ")}</span><span className="val">{money(tot.rent + tot.exp)}</span></div>
        </div>
        <section className="card">
          <div className="card-head"><h3>{t("By month", "মাস অনুযায়ী")}</h3></div>
          <div className="bars" style={{ height: "10rem" }}>{byMonth.map((m) => <div key={m.m} className={m.collected ? "" : "zero"} style={{ height: `${(m.collected / max) * 100}%` }} data-v={`${fmtDate(m.m + "-01", { month: "short" })}: ${money(m.collected)}`} />)}</div>
          <div className="row tiny muted" style={{ justifyContent: "space-between" }}>{byMonth.map((m) => <span key={m.m}>{fmtDate(m.m + "-01", { month: "short" })}</span>)}</div>
        </section>
        <section className="card flat">
          <div className="card-head" style={{ padding: "1rem 1.25rem 0" }}><h3>{t("By chamber", "চেম্বার অনুযায়ী")}</h3></div>
          <table className="tbl">
            <thead><tr><th>{t("Chamber", "চেম্বার")}</th><th>{t("Model", "ধরন")}</th><th className="num">{t("Patients", "রোগী")}</th><th className="num">{t("Collected", "আদায়")}</th><th className="num">{t("Chamber share", "চেম্বারের ভাগ")}</th><th className="num">{t("Rent", "ভাড়া")}</th><th className="num">{t("Expenses", "খরচ")}</th><th className="num">{t("You keep", "আপনার")}</th></tr></thead>
            <tbody>{byChamber.map((r) => <tr key={r.c.id}><td><b>{r.c.name}</b></td><td>{modelText(r.c.model, r.c.doctorPct)}</td><td className="num">{num(r.patients)}</td><td className="num">{money(r.collected)}</td><td className="num">{money(r.chamberShare)}</td><td className="num">{money(r.rent)}</td><td className="num">{money(r.exp)}</td><td className="num"><b style={{ color: r.net < 0 ? "#D92D20" : undefined }}>{money(r.net)}</b></td></tr>)}</tbody>
            <tfoot><tr><td colSpan={2}>{t("Total", "মোট")}</td><td className="num">{num(tot.patients)}</td><td className="num">{money(tot.collected)}</td><td className="num">{money(tot.chamberShare)}</td><td className="num">{money(tot.rent)}</td><td className="num">{money(tot.exp)}</td><td className="num">{money(tot.net)}</td></tr></tfoot>
          </table>
        </section>
        {expenses.length > 0 && <section className="card flat"><div className="card-head" style={{ padding: "1rem 1.25rem 0" }}><h3>{t("Expenses", "খরচ")}</h3></div>
          <table className="tbl"><tbody>{expenses.map((e) => <tr key={e.id}><td>{fmtDate(e.month + "-01", { month: "long", year: "numeric" })}</td><td>{store.practiceOne("chamber", e.chamberId)?.name}</td><td>{e.note}</td><td className="num">{money(e.amount)}</td></tr>)}</tbody></table></section>}
      </div>
      {addExp && <ExpenseDialog onClose={() => setAddExp(false)} />}
    </>
  );
}

function ExpenseDialog({ onClose }: { onClose: () => void }) {
  const { store } = useApp();
  const chambers = store.practice("chamber");
  const [f, setF] = useState({ chamberId: chambers[0]?.id ?? "", month: today().slice(0, 7), amount: "", note: "" });
  return (
    <Dialog title={t("Add expense", "খরচ যোগ")} onClose={onClose} foot={<><button className="btn" onClick={onClose}>{t("Cancel", "বাতিল")}</button>
      <button className="btn primary" disabled={!f.amount} onClick={async () => { await savePractice(store, "expense", { chamberId: f.chamberId, month: f.month, amount: Number(f.amount), note: f.note }); toast(t("Saved", "সেভ হয়েছে")); onClose(); }}>{t("Save", "সেভ")}</button></>}>
      <label>{t("Chamber", "চেম্বার")}<select value={f.chamberId} onChange={(e) => setF({ ...f, chamberId: e.target.value })}>{chambers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <div className="grid2"><label>{t("Month", "মাস")}<input type="month" value={f.month} onChange={(e) => setF({ ...f, month: e.target.value })} /></label>
        <label>{t("Amount (৳)", "টাকা (৳)")}<input inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\D/g, "") })} /></label></div>
      <label>{t("What for", "কিসের জন্য")}<input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={t("Assistant salary, electricity…", "সহকারীর বেতন, বিদ্যুৎ…")} /></label>
    </Dialog>
  );
}
