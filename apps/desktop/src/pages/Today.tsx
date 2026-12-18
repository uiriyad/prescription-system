import { useApp } from "../lib/context";
import { ReadyStrip } from "../components/ReadyBell";
import { dateOf, today, updateVisit } from "../lib/actions";
import { followUps, isOpen, isPast, periods, todaysVisits } from "../lib/insights";
import { fmtDate, go, minutesSince, money, num, t } from "../lib/ui";
import { Icon } from "../components/Icon";
import { PageHead, useChamber } from "../components/Kit";
import type { Visit } from "../lib/types";

export function Today() {
  const { store } = useApp();
  const user = store.meta.session!.user;
  const profile = store.practice("profile")[0];
  const { chambers } = useChamber();
  const visits = todaysVisits(store).filter((v) => v.status !== "cancelled");
  const seen = visits.filter((v) => v.status === "done").length;
  const waiting = visits.filter((v) => v.status === "waiting");
  const inConsult = visits.find((v) => v.status === "consult") ?? waiting[0];
  const month = today().slice(0, 7);
  const me = store.ownerId();
  const rxMonth = store.list("prescriptions").filter((r) => (!r.doctorId || r.doctorId === me) && dateOf(r.clientCreatedAt).startsWith(month)).length;
  const collected = visits.reduce((s, v) => s + v.paid, 0);
  const unpaid = visits.filter((v) => v.fee > v.paid && v.status !== "cancelled");
  const fu = followUps(store);
  const overdue = fu.filter((f) => f.state === "overdue");
  const dueToday = fu.filter((f) => f.state === "today");
  const unsettled = periods(store).filter((p) => isOpen(p) && isPast(p));
  const booked = store.practice("visit").filter((v) => v.status === "booked" && v.date >= today()).length;
  const hour = new Date().getHours();
  const greet = hour < 12 ? t("Good morning", "শুভ সকাল") : hour < 17 ? t("Good afternoon", "শুভ অপরাহ্ন") : t("Good evening", "শুভ সন্ধ্যা");
  const name = (profile?.nameEn ?? user.name).replace(/^Dr\.?\s*/i, "");

  // Collections over the last 14 days, all chambers.
  const days = Array.from({ length: 14 }, (_, i) => today(i - 13));
  const byDay = new Map<string, number>();
  for (const v of store.practice("visit")) if (v.paid && v.status !== "cancelled") byDay.set(v.date, (byDay.get(v.date) ?? 0) + v.paid);
  const max = Math.max(1, ...days.map((d) => byDay.get(d) ?? 0));
  const total14 = days.reduce((s, d) => s + (byDay.get(d) ?? 0), 0);
  const pct = visits.length ? seen / visits.length : 0;

  return (
    <>
      <PageHead title={t("Today", "আজ")} sub={fmtDate(new Date(), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}>
        <button className="btn" onClick={() => go("/queue?new=1")}><Icon name="plus" />{t("Add to queue", "লাইনে যোগ করুন")}</button>
        <button className="btn" onClick={() => go("/appointments?book=1")}><Icon name="calendar" />{t("Book serial", "সিরিয়াল বুক")}</button>
      </PageHead>
      <div className="page-body">
        <div className="hello">
          <div className="grow">
            <h2>{greet}, {user.role === "doctor" ? t("Dr. ", "ডা. ") : ""}{name}</h2>
            <div className="muted">{num(chambers.length)} {t("chambers", "চেম্বার")} · {num(visits.length - seen)} {t("patients still to see", "জন রোগী দেখা বাকি")} · <span className="tiny">{t("Press", "চাপুন")} <span className="kbd">N</span> {t("for a new prescription", "নতুন প্রেসক্রিপশনের জন্য")}</span></div>
          </div>
        </div>

        <ReadyStrip />

        <div className="stats">
          <a className="stat accent" href="#/queue">
            <span className="lbl">{t("Patients today", "আজকের রোগী")}<Icon name="users" /></span>
            <span className="val">{num(visits.length)}</span>
            <span className="foot">{num(seen)} {t("seen", "দেখা হয়েছে")} · {num(waiting.length)} {t("waiting", "অপেক্ষায়")}</span>
          </a>
          <a className="stat" href="#/prescriptions">
            <span className="lbl">{t("Prescriptions", "প্রেসক্রিপশন")}<Icon name="rx" /></span>
            <span className="val">{num(rxMonth)}</span>
            <span className="foot">{t("this month", "এই মাসে")}</span>
          </a>
          <a className="stat" href="#/earnings">
            <span className="lbl">{t("Collected today", "আজ আদায়")}<Icon name="wallet" /></span>
            <span className="val">{money(collected)}</span>
            <span className="foot">{unpaid.length ? `${num(unpaid.length)} ${t("not paid yet", "জন এখনো দেননি")}` : t("All paid", "সবাই দিয়েছেন")}</span>
          </a>
          <a className="stat" href="#/followups">
            <span className="lbl">{t("Follow-ups due", "ফলো-আপ বাকি")}<Icon name="bell" /></span>
            <span className="val">{num(overdue.length + dueToday.length)}</span>
            <span className="foot">{num(overdue.length)} {t("overdue", "সময় পার")} · {num(dueToday.length)} {t("due today", "আজ")}</span>
          </a>
        </div>

        <div className="two">
          <div className="stack">
            {inConsult ? <NowCard v={inConsult} /> : (
              <div className="now-card"><Icon name="check" size={28} /><div className="grow"><b>{t("No one waiting", "কেউ অপেক্ষায় নেই")}</b><div className="small muted">{t("Add a walk-in patient to the queue, or start a prescription directly.", "নতুন রোগী লাইনে যোগ করুন, বা সরাসরি প্রেসক্রিপশন শুরু করুন।")}</div></div>
                <button className="btn primary big" onClick={() => go("/rx")}>{t("Start prescription", "প্রেসক্রিপশন শুরু")}</button></div>
            )}
            <section className="card">
              <div className="card-head"><h3 className="grow">{t("Today's queue", "আজকের লাইন")}</h3><a className="btn small" href="#/queue">{t("Open queue", "লাইন খুলুন")}</a></div>
              {visits.length === 0 && <div className="muted small">{t("No patients yet today.", "আজ এখনো কোনো রোগী নেই।")}</div>}
              {visits.slice(0, 8).map((v) => <QRow key={v.id} v={v} />)}
              {visits.length > 8 && <a className="small" href="#/queue">+{num(visits.length - 8)} {t("more", "আরও")}</a>}
            </section>
          </div>
          <div className="stack">
            <section className="card">
              <div className="row" style={{ gap: "1.25rem" }}>
                <div className="ring">
                  <svg viewBox="0 0 36 36" width="100%" height="100%"><circle cx="18" cy="18" r="15.5" fill="none" stroke="#FDEBDD" strokeWidth="4" />
                    <circle cx="18" cy="18" r="15.5" fill="none" stroke="#F27925" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${pct * 97.4} 97.4`} transform="rotate(-90 18 18)" /></svg>
                  <b>{num(seen)}/{num(visits.length)}</b>
                </div>
                <div><h3>{t("Today's progress", "আজকের অগ্রগতি")}</h3><div className="muted small">{num(seen)} {t("of", "/")} {num(visits.length)} {t("patients seen", "জন দেখা হয়েছে")}<br />{num(booked)} {t("booked for coming days", "জন সামনের দিনে বুক করা")}</div></div>
              </div>
            </section>
            <section className="card flat">
              <div className="card-head" style={{ padding: "1rem 1rem 0" }}><h3>{t("Needs attention", "মনোযোগ দিন")}</h3></div>
              {overdue.length > 0 && <a className="attn" href="#/followups"><span className="ico"><Icon name="bell" size={18} /></span><span className="grow">{num(overdue.length)} {t("patients missed their follow-up", "জন রোগী ফলো-আপে আসেননি")}</span><Icon name="chevron" size={16} /></a>}
              {unpaid.length > 0 && <a className="attn" href="#/queue"><span className="ico red"><Icon name="money" size={18} /></span><span className="grow">{num(unpaid.length)} {t("visits today not paid", "টি ভিজিটের ফি বাকি")}</span><Icon name="chevron" size={16} /></a>}
              {unsettled.length > 0 && <a className="attn" href="#/settlement"><span className="ico"><Icon name="settle" size={18} /></span><span className="grow">{num(unsettled.length)} {t("chamber days to settle", "টি দিনের হিসাব মেলানো বাকি")}</span><Icon name="chevron" size={16} /></a>}
              {!profile?.bmdcNo && <a className="attn" href="#/settings"><span className="ico"><Icon name="shield" size={18} /></span><span className="grow">{t("Add your BMDC number to print it on prescriptions", "প্রেসক্রিপশনে ছাপাতে BMDC নম্বর দিন")}</span><Icon name="chevron" size={16} /></a>}
              {!overdue.length && !unpaid.length && !unsettled.length && profile?.bmdcNo && <div className="attn"><span className="ico green"><Icon name="check" size={18} /></span><span>{t("All clear", "সব ঠিক আছে")}</span></div>}
            </section>
            <section className="card">
              <div className="card-head"><h3 className="grow">{t("Collected, last 14 days", "গত ১৪ দিনের আদায়")}</h3><b>{money(total14)}</b></div>
              <div className="bars" role="img" aria-label={t("Daily collection chart", "দৈনিক আদায়ের চার্ট")}>
                {days.map((d) => { const v = byDay.get(d) ?? 0; return <div key={d} className={v ? "" : "zero"} style={{ height: `${(v / max) * 100}%` }} data-v={`${fmtDate(d, { day: "numeric", month: "short" })}: ${money(v)}`} />; })}
              </div>
              <div className="row tiny muted" style={{ justifyContent: "space-between", marginTop: ".375rem" }}><span>{fmtDate(days[0]!, { day: "numeric", month: "short" })}</span><span>{t("Today", "আজ")}</span></div>
            </section>
          </div>
        </div>
      </div>
    </>
  );

  function NowCard({ v }: { v: Visit }) {
    const p = store.get("patients", v.patientId);
    const allergies = store.allergiesOf(v.patientId);
    const ch = store.practiceOne("chamber", v.chamberId);
    return (
      <div className="now-card">
        <div className="serial">{num(v.serial)}</div>
        <div className="grow">
          <div className="section-title" style={{ margin: 0 }}>{v.status === "consult" ? t("In consultation now", "এখন দেখছেন") : t("Next patient", "পরের রোগী")}</div>
          <div style={{ fontSize: "1.3rem", fontWeight: 800 }}>{p?.name ?? "—"}</div>
          <div className="small muted">{ch?.name} · {v.type === "new" ? t("New", "নতুন") : v.type === "report" ? t("Report", "রিপোর্ট") : t("Follow-up", "ফলো-আপ")}
            {allergies.length > 0 && <span className="tag red" style={{ marginLeft: 8 }}><Icon name="alert" size={14} />{t("Allergy", "অ্যালার্জি")}: {allergies.map((a) => a.genericName).join(", ")}</span>}</div>
        </div>
        <button className="btn primary big" onClick={async () => { if (v.status !== "consult") await updateVisit(store, v, { status: "consult", calledAt: new Date().toISOString() }); go(`/rx?patient=${v.patientId}&visit=${v.id}`); }}>
          {t("Start prescription", "প্রেসক্রিপশন শুরু")} <Icon name="chevron" size={18} /></button>
      </div>
    );
  }
  function QRow({ v }: { v: Visit }) {
    const p = store.get("patients", v.patientId);
    const ch = store.practiceOne("chamber", v.chamberId);
    return (
      <div className={"qrow " + v.status}>
        <span className="serial">{num(v.serial)}</span>
        <div className="grow"><b>{p?.name}</b><div className="small muted">{ch?.name} · {v.status === "waiting" ? `${t("waiting", "অপেক্ষায়")} ${num(minutesSince(v.checkedInAt))} ${t("min", "মিনিট")}` : v.status === "consult" ? t("in consultation", "দেখছেন") : t("done", "শেষ")}</div></div>
        {v.fee > v.paid ? <span className="tag amber">{t("Due", "বাকি")} {money(v.fee - v.paid)}</span> : v.fee ? <span className="tag green">{t("Paid", "পরিশোধ")}</span> : <span className="tag">{t("Free", "ফ্রি")}</span>}
        {v.status !== "done" ? <button className="btn small" onClick={() => go(`/rx?patient=${v.patientId}&visit=${v.id}`)}>{t("Open Rx", "Rx খুলুন")}</button>
          : v.prescriptionId ? <a className="btn small ghost" href={`#/prescriptions/${v.prescriptionId}`}>{t("View", "দেখুন")}</a> : null}
      </div>
    );
  }
}
