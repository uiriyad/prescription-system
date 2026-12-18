import { useState } from "react";
import { useApp } from "../lib/context";
import { can } from "../lib/perm";
import { addVisit, feeFor, nextSerial, today, updateVisit } from "../lib/actions";
import { fmtDate, money, num, phoneText, t, useRoute } from "../lib/ui";
import type { Patient, VisitType } from "../lib/types";
import { Icon } from "../components/Icon";
import { Dialog, Empty, PageHead, PatientPicker, toast, useChamber } from "../components/Kit";
import { typeLabel } from "./Queue";

export function Appointments() {
  const { store } = useApp();
  const route = useRoute();
  const [booking, setBooking] = useState(!!route.query.get("book"));
  const [range, setRange] = useState<"today" | "week" | "all">("week");
  const end = range === "today" ? today() : range === "week" ? today(14) : "9999";
  const list = store.practice("visit").filter((v) => v.status === "booked" && v.date >= today() && v.date <= end)
    .sort((a, b) => (a.date + (a.time ?? "")).localeCompare(b.date + (b.time ?? "")));
  const byDate = new Map<string, typeof list>();
  for (const v of list) byDate.set(v.date, [...(byDate.get(v.date) ?? []), v]);
  return (
    <>
      <PageHead title={t("Appointments", "অ্যাপয়েন্টমেন্ট")} sub={t("Booked serials. Check a patient in when they arrive and they join today's queue.", "বুক করা সিরিয়াল। রোগী এলে চেক-ইন করুন, তিনি আজকের লাইনে চলে যাবেন।")}>
        <div className="seg">{(["today", "week", "all"] as const).map((r) => <button key={r} className={range === r ? "on" : ""} onClick={() => setRange(r)}>{r === "today" ? t("Today", "আজ") : r === "week" ? t("Next 14 days", "১৪ দিন") : t("All", "সব")}</button>)}</div>
        {can(store, "serial") && <button className="btn primary" onClick={() => setBooking(true)}><Icon name="plus" />{t("Book serial", "সিরিয়াল বুক")}</button>}
      </PageHead>
      <div className="page-body stack lg">
        {list.length === 0 && <div className="card"><Empty title={t("No bookings", "কোনো বুকিং নেই")}>{t("Book a serial for a patient who calls ahead.", "যে রোগী আগে ফোন করেন তার জন্য সিরিয়াল বুক করুন।")}</Empty></div>}
        {[...byDate].map(([date, vs]) => (
          <section key={date} className="card flat">
            <div className="qcol-head"><h3 className="grow" style={{ fontSize: "1.125rem" }}>{date === today() ? t("Today", "আজ") : date === today(1) ? t("Tomorrow", "আগামীকাল") : fmtDate(date, { weekday: "long", day: "numeric", month: "short" })}</h3><span className="tag">{num(vs.length)}</span></div>
            <table className="tbl"><tbody>
              {vs.map((v) => {
                const p = store.get("patients", v.patientId); const c = store.practiceOne("chamber", v.chamberId);
                return (
                  <tr key={v.id}>
                    <td style={{ width: "6rem" }}><b>{v.time ?? "—"}</b></td>
                    <td><b>{p?.name}</b><div className="small muted">{p ? phoneText(p.phone) : ""}</div></td>
                    <td>{c?.name}</td><td><span className="tag">{typeLabel(v.type)}</span>{v.source === "online" && <span className="tag blue" style={{ marginLeft: 4 }}>{t("Online", "অনলাইন")}</span>}</td><td className="num">{money(v.fee)}</td>
                    <td className="right nowrap">
                      {p && <a className="btn small ghost" href={`https://wa.me/${p.phone.replace("+", "")}?text=${encodeURIComponent(`আসসালামু আলাইকুম ${p.name}, ${fmtDate(v.date)} ${v.time ?? ""} ${c?.name ?? ""} চেম্বারে আপনার সিরিয়াল আছে।`)}`} target="_blank" rel="noreferrer">{t("Remind", "মনে করান")}</a>}
                      {v.date === today() && <button className="btn small primary" onClick={async () => { await updateVisit(store, v, { status: "waiting", serial: nextSerial(store, v.chamberId, v.date), checkedInAt: new Date().toISOString() }); toast(t("Checked in", "চেক-ইন হয়েছে")); }}>{t("Check in", "চেক-ইন")}</button>}
                      <button className="btn small ghost" onClick={() => updateVisit(store, v, { status: "cancelled" })}>{t("Cancel", "বাতিল")}</button>
                    </td>
                  </tr>);
              })}
            </tbody></table>
          </section>
        ))}
      </div>
      {booking && <BookDialog onClose={() => setBooking(false)} />}
    </>
  );
}

function BookDialog({ onClose }: { onClose: () => void }) {
  const { store } = useApp();
  const { chambers, current } = useChamber();
  const [cid, setCid] = useState(current?.id ?? "");
  const [date, setDate] = useState(today(1));
  const [time, setTime] = useState("19:00");
  const [type, setType] = useState<VisitType>("followUp");
  const [patient, setPatient] = useState<Patient | null>(null);
  const fee = patient ? feeFor(store, store.practiceOne("chamber", cid), patient.id, type).fee : 0;
  return (
    <Dialog title={t("Book a serial", "সিরিয়াল বুক করুন")} onClose={onClose}
      foot={<><button className="btn" onClick={onClose}>{t("Cancel", "বাতিল")}</button><button className="btn primary" disabled={!patient} onClick={async () => { await addVisit(store, { chamberId: cid, patientId: patient!.id, type, date, time, booked: true }); toast(t("Booked", "বুক হয়েছে")); onClose(); }}>{t("Book", "বুক করুন")}</button></>}>
      {!patient ? <PatientPicker onPick={setPatient} /> : <div className="card row" style={{ background: "var(--c-green-soft)" }}><b className="grow">{patient.name}</b><button className="btn small" onClick={() => setPatient(null)}>{t("Change", "বদলান")}</button></div>}
      <label>{t("Chamber", "চেম্বার")}<select value={cid} onChange={(e) => setCid(e.target.value)}>{chambers.map((c) => <option key={c.id} value={c.id}>{c.name} — {c.schedule}</option>)}</select></label>
      <div className="grid2"><label>{t("Date", "তারিখ")}<input type="date" value={date} min={today()} onChange={(e) => setDate(e.target.value)} /></label><label>{t("Time", "সময়")}<input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label></div>
      <div className="seg">{(["new", "followUp", "report"] as VisitType[]).map((x) => <button key={x} className={type === x ? "on" : ""} onClick={() => setType(x)}>{typeLabel(x)}</button>)}</div>
      {patient && <div className="muted">{t("Fee", "ফি")}: <b>{money(fee)}</b></div>}
    </Dialog>
  );
}
