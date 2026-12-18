import { useApp } from "../lib/context";
import { addVisit, today } from "../lib/actions";
import { followUps } from "../lib/insights";
import { sendSms } from "../lib/extras";
import { fmtDate, go, num, phoneText, t } from "../lib/ui";
import { Icon } from "../components/Icon";
import { Empty, PageHead, toast, useChamber } from "../components/Kit";

/** Patients the doctor asked to come back. WhatsApp opens the doctor's own WhatsApp with the message ready: nothing is sent for them. */
export function FollowUps() {
  const { store } = useApp();
  const { current } = useChamber();
  const list = followUps(store);
  const profile = store.practice("profile")[0];
  const msg = (name: string, due: string) => `আসসালামু আলাইকুম ${name}, ${profile?.nameBn ?? profile?.nameEn ?? ""} আপনাকে ${fmtDate(due)} তারিখে আবার দেখাতে বলেছিলেন। সুবিধামতো সময়ে চেম্বারে আসুন।${current ? ` (${current.name}, ${current.schedule ?? ""})` : ""}`;
  const groups: [string, typeof list][] = [
    [t("Overdue — not back yet", "সময় পার হয়েছে, এখনো আসেননি"), list.filter((f) => f.state === "overdue")],
    [t("Due today", "আজ আসার কথা"), list.filter((f) => f.state === "today")],
    [t("Next 7 days", "আগামী ৭ দিন"), list.filter((f) => f.state === "soon")],
  ];
  return (
    <>
      <PageHead title={t("Follow-ups", "ফলো-আপ")} sub={t("From the follow-up date on your prescriptions.", "আপনার প্রেসক্রিপশনের ফলো-আপ তারিখ থেকে।")} />
      <div className="page-body stack lg">
        {list.length === 0 && <div className="card"><Empty title={t("No follow-ups due", "কোনো ফলো-আপ বাকি নেই")}>{t("Set a follow-up date when you write a prescription.", "প্রেসক্রিপশনে ফলো-আপ তারিখ দিন।")}</Empty></div>}
        {groups.filter(([, g]) => g.length).map(([title, g]) => (
          <section key={title} className="card flat">
            <div className="qcol-head"><h3 className="grow" style={{ fontSize: "1.125rem" }}>{title}</h3><span className="tag">{num(g.length)}</span></div>
            <table className="tbl"><tbody>{g.map(({ rx, due, days, state }) => {
              const p = store.get("patients", rx.patientId); if (!p) return null;
              return (
                <tr key={rx.id}>
                  <td><b>{p.name}</b><div className="small muted">{phoneText(p.phone)}</div></td>
                  <td>{rx.diagnosis || "—"}</td>
                  <td>{fmtDate(due)} {state === "overdue" && <span className="tag amber">{num(days)} {t("days late", "দিন পার")}</span>}</td>
                  <td className="right nowrap">
                    <button className="btn small" onClick={async () => { try { await sendSms(store, p.phone, msg(p.name, due), "reminder", p.id); toast(t("Reminder sent by SMS", "SMS রিমাইন্ডার পাঠানো হয়েছে")); } catch (e) { toast((e as Error).message); } }}>SMS</button>
                    <a className="btn small" href={`https://wa.me/${p.phone.replace("+", "")}?text=${encodeURIComponent(msg(p.name, due))}`} target="_blank" rel="noreferrer">WhatsApp</a>
                    <a className="btn small ghost" href={`tel:${p.phone}`}><Icon name="phone" size={16} /></a>
                    {current && <button className="btn small" onClick={async () => { await addVisit(store, { chamberId: current.id, patientId: p.id, type: "followUp", date: today(1), booked: true, time: "19:00" }); toast(t("Booked for tomorrow", "আগামীকালের জন্য বুক হয়েছে")); }}>{t("Book", "বুক")}</button>}
                    <button className="btn small primary" onClick={() => go(`/rx?patient=${p.id}&repeat=${rx.id}`)}>{t("Repeat Rx", "আবার Rx")}</button>
                  </td>
                </tr>);
            })}</tbody></table>
          </section>
        ))}
      </div>
    </>
  );
}
