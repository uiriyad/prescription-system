import { useMemo, useState } from "react";
import { useApp } from "../lib/context";
import { dateOf, doctorShareOf, today } from "../lib/actions";
import { followUps } from "../lib/insights";
import { fmtDate, money, num, phoneText, t } from "../lib/ui";
import { csv, download, xlsx, type Cell } from "../lib/xlsx";
import { PageHead } from "../components/Kit";
import { Icon } from "../components/Icon";
import { Head, letterheadOf, printNode } from "../components/PrintView";
import { ageText } from "../components/PatientPanel";
import type { Store } from "../lib/store";

type Kind = "visits" | "earnings" | "prescriptions" | "patients" | "followups" | "medicines";
const KINDS: [Kind, string, string][] = [
  ["visits", "Visits & payments", "ভিজিট ও পেমেন্ট"],
  ["earnings", "Earnings by month", "মাসভিত্তিক আয়"],
  ["prescriptions", "Prescriptions", "প্রেসক্রিপশন"],
  ["patients", "Patient list", "রোগীর তালিকা"],
  ["followups", "Follow-ups due", "ফলো-আপ বাকি"],
  ["medicines", "Most written medicines", "বেশি লেখা ওষুধ"],
];

/** Builds the table for one report. First row is the header. */
function build(store: Store, kind: Kind, from: string, to: string, chamberId: string): { rows: Cell[][]; widths: number[]; total?: string } {
  const inRange = (d: string) => d >= from && d <= to;
  const chName = (id: string) => store.practiceOne("chamber", id)?.name ?? "";
  const pt = (id: string) => store.get("patients", id);
  const visits = store.practice("visit").filter((v) => inRange(v.date) && (chamberId === "all" || v.chamberId === chamberId) && v.status !== "cancelled");
  switch (kind) {
    case "visits": {
      const rows: Cell[][] = [["Date", "Chamber", "Serial", "Patient", "Mobile", "Type", "Status", "Fee", "Paid", "Method", "Booked online"]];
      let paid = 0;
      for (const v of visits.sort((a, b) => a.date.localeCompare(b.date) || a.serial - b.serial)) {
        const p = pt(v.patientId); paid += v.paid;
        rows.push([v.date, chName(v.chamberId), v.serial || "", p?.name ?? "", p ? phoneText(p.phone) : "", v.type, v.status, v.fee, v.paid, v.payMethod ?? "", v.source === "online" ? "Yes" : ""]);
      }
      return { rows, widths: [12, 22, 8, 24, 14, 10, 10, 8, 8, 10, 12], total: `${num(visits.length)} ${t("visits", "ভিজিট")} · ${money(paid)} ${t("collected", "আদায়")}` };
    }
    case "earnings": {
      const by = new Map<string, { month: string; chamber: string; visits: number; collected: number; share: number }>();
      for (const v of visits) {
        const k = v.date.slice(0, 7) + v.chamberId;
        const c = store.practiceOne("chamber", v.chamberId);
        const e = by.get(k) ?? { month: v.date.slice(0, 7), chamber: c?.name ?? "", visits: 0, collected: 0, share: 0 };
        e.visits++; e.collected += v.paid; e.share += doctorShareOf(c, v.paid);
        by.set(k, e);
      }
      const rows: Cell[][] = [["Month", "Chamber", "Patients", "Fees collected", "Your share"]];
      let share = 0;
      for (const e of [...by.values()].sort((a, b) => a.month.localeCompare(b.month) || a.chamber.localeCompare(b.chamber))) { rows.push([e.month, e.chamber, e.visits, e.collected, e.share]); share += e.share; }
      return { rows, widths: [10, 24, 10, 14, 12], total: `${t("Your share", "আপনার অংশ")} ${money(share)}` };
    }
    case "prescriptions": {
      const me = store.ownerId();
      const list = store.list("prescriptions").filter((r) => (!r.doctorId || r.doctorId === me) && inRange(dateOf(r.clientCreatedAt))).sort((a, b) => a.clientCreatedAt.localeCompare(b.clientCreatedAt));
      const rows: Cell[][] = [["Date", "Patient", "Age", "Mobile", "Diagnosis", "Medicines", "Tests", "Follow-up"]];
      for (const r of list) { const p = pt(r.patientId); rows.push([dateOf(r.clientCreatedAt), p?.name ?? "", p ? ageText(p) : "", p ? phoneText(p.phone) : "", r.diagnosis, r.items.map((i) => `${i.brandText} ${i.dose}`).join("; "), r.tests.join("; "), r.followUpDate ?? ""]); }
      return { rows, widths: [12, 22, 6, 14, 24, 50, 24, 12], total: `${num(list.length)} ${t("prescriptions", "প্রেসক্রিপশন")}` };
    }
    case "patients": {
      const lastVisit = new Map<string, string>();
      for (const v of store.practice("visit")) if ((lastVisit.get(v.patientId) ?? "") < v.date) lastVisit.set(v.patientId, v.date);
      const info = new Map(store.practice("patientInfo").map((i) => [i.patientId, i]));
      const rows: Cell[][] = [["Name", "Age", "Sex", "Mobile", "Address", "Blood group", "Long-term", "Last visit", "Prescriptions"]];
      const list = store.list("patients").sort((a, b) => a.name.localeCompare(b.name));
      for (const p of list) { const i = info.get(p.id); rows.push([p.name, ageText(p), p.gender, phoneText(p.phone), i?.address ?? "", i?.bloodGroup ?? "", (i?.chronic ?? []).map((c) => (c === "dm" ? "Diabetes" : "BP")).join(", "), lastVisit.get(p.id) ?? "", store.prescriptionsOf(p.id).length]); }
      return { rows, widths: [24, 6, 8, 14, 26, 10, 14, 12, 12], total: `${num(list.length)} ${t("patients", "রোগী")}` };
    }
    case "followups": {
      const rows: Cell[][] = [["Due", "State", "Patient", "Mobile", "Diagnosis", "Days late"]];
      const list = followUps(store);
      for (const f of list) { const p = pt(f.rx.patientId); rows.push([f.due, f.state, p?.name ?? "", p ? phoneText(p.phone) : "", f.rx.diagnosis, f.state === "overdue" ? f.days : ""]); }
      return { rows, widths: [12, 10, 24, 14, 26, 10], total: `${num(list.length)} ${t("due", "বাকি")}` };
    }
    case "medicines": {
      const me = store.ownerId();
      const tally = new Map<string, { brand: string; generic: string; n: number }>();
      for (const r of store.list("prescriptions")) {
        if ((r.doctorId && r.doctorId !== me) || !inRange(dateOf(r.clientCreatedAt))) continue;
        for (const i of r.items) { const k = i.brandText; const e = tally.get(k) ?? { brand: i.brandText, generic: i.genericName || store.genericName(i.genericId), n: 0 }; e.n++; tally.set(k, e); }
      }
      const rows: Cell[][] = [["Brand", "Generic", "Times written"]];
      for (const e of [...tally.values()].sort((a, b) => b.n - a.n)) rows.push([e.brand, e.generic, e.n]);
      return { rows, widths: [28, 28, 14], total: `${num(tally.size)} ${t("medicines", "ওষুধ")}` };
    }
  }
}

export function Reports() {
  const { store } = useApp();
  const [kind, setKind] = useState<Kind>("visits");
  const [from, setFrom] = useState(today().slice(0, 8) + "01");
  const [to, setTo] = useState(today());
  const [chamberId, setChamberId] = useState("all");
  const chambers = store.practice("chamber");
  const rep = useMemo(() => build(store, kind, from, to, chamberId), [store.getVersion(), kind, from, to, chamberId]);
  const label = KINDS.find((k) => k[0] === kind)!;
  const file = `pharmus-${kind}-${from}-to-${to}`;
  const preset = (f: string, tt: string) => { setFrom(f); setTo(tt); };
  const print = () => printNode(
    <div className="rx-print report-print">
      <Head lh={letterheadOf(store)} />
      <h2 style={{ margin: "5mm 0 1mm" }}>{label[1]}</h2>
      <div style={{ marginBottom: "3mm", color: "#555" }}>{fmtDate(from)} – {fmtDate(to)}{chamberId !== "all" ? ` · ${store.practiceOne("chamber", chamberId)?.name}` : ""} · {rep.total}</div>
      <table className="print-tbl"><thead><tr>{rep.rows[0]!.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{rep.rows.slice(1).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{typeof c === "number" && j > 0 && /Fee|Paid|share|collected/i.test(String(rep.rows[0]![j])) ? c.toLocaleString("en-IN") : c}</td>)}</tr>)}</tbody></table>
      <footer><span>Printed {new Date().toLocaleString("en-GB")}</span><span>Pharmus</span></footer>
    </div>,
  );
  return (
    <>
      <PageHead title={t("Reports & export", "রিপোর্ট ও এক্সপোর্ট")} sub={t("Download any list as Excel, or print it as PDF for your accountant or the centre.", "যেকোনো তালিকা Excel এ নামান, বা হিসাবরক্ষক বা সেন্টারের জন্য PDF প্রিন্ট করুন।")}>
        <button className="btn" onClick={() => download(csv(rep.rows), file + ".csv")}>CSV</button>
        <button className="btn" onClick={print}><Icon name="printer" />{t("PDF / Print", "PDF / প্রিন্ট")}</button>
        <button className="btn green" onClick={() => download(xlsx([{ name: label[1], rows: rep.rows, widths: rep.widths }]), file + ".xlsx")}><Icon name="download" />{t("Excel", "এক্সেল")}</button>
      </PageHead>
      <div className="page-body">
        <div className="card row wrap" style={{ gap: "1rem", alignItems: "flex-end" }}>
          <div className="seg wrap">{KINDS.map(([k, en, bn]) => <button key={k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{t(en, bn)}</button>)}</div>
        </div>
        <div className="card row wrap" style={{ gap: "1rem", alignItems: "flex-end", marginTop: "1rem" }}>
          <label>{t("From", "থেকে")}<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label>{t("To", "পর্যন্ত")}<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <label>{t("Chamber", "চেম্বার")}<select value={chamberId} onChange={(e) => setChamberId(e.target.value)}><option value="all">{t("All chambers", "সব চেম্বার")}</option>{chambers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <div className="row" style={{ gap: ".4rem" }}>
            <button className="chip" onClick={() => preset(today(), today())}>{t("Today", "আজ")}</button>
            <button className="chip" onClick={() => preset(today().slice(0, 8) + "01", today())}>{t("This month", "এই মাস")}</button>
            <button className="chip" onClick={() => { const d = new Date(); d.setDate(0); const last = dateOf(d.toISOString()); preset(last.slice(0, 8) + "01", last); }}>{t("Last month", "গত মাস")}</button>
            <button className="chip" onClick={() => preset(today().slice(0, 4) + "-01-01", today())}>{t("This year", "এই বছর")}</button>
          </div>
          <span className="grow" />
          <b>{rep.total}</b>
        </div>
        <div className="card flat" style={{ marginTop: "1rem", overflowX: "auto" }}>
          <table className="tbl">
            <thead><tr>{rep.rows[0]!.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
            <tbody>{rep.rows.slice(1, 201).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={"small" + (j === 0 ? " nowrap" : "")}>{c}</td>)}</tr>)}</tbody>
          </table>
          {rep.rows.length > 201 && <div className="small muted" style={{ padding: ".75rem" }}>{t(`Showing 200 of ${rep.rows.length - 1}. The download has all of them.`, `${num(rep.rows.length - 1)} এর মধ্যে ২০০টি দেখানো হচ্ছে। ডাউনলোডে সবগুলো আছে।`)}</div>}
        </div>
      </div>
    </>
  );
}
