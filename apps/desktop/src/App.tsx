import { useEffect } from "react";
import { useApp, useSyncState } from "./lib/context";
import { followUps, isOpen, isPast, periods, todaysVisits } from "./lib/insights";
import { go, initials, setLang, t, useRoute } from "./lib/ui";
import { Icon, type IconName } from "./components/Icon";
import { Login } from "./components/Login";
import { Empty, PageHead, Toaster } from "./components/Kit";
import { Today } from "./pages/Today";
import { Queue, QueueDisplay } from "./pages/Queue";
import { Appointments } from "./pages/Appointments";
import { Prescriptions, PrescriptionView } from "./pages/Prescriptions";
import { Patients, PatientProfile } from "./pages/Patients";
import { FollowUps } from "./pages/FollowUps";
import { Chronic } from "./pages/Chronic";
import { Earnings } from "./pages/Earnings";
import { Settlement } from "./pages/Settlement";
import { Chambers } from "./pages/Chambers";
import { ReadySets } from "./pages/ReadySets";
import { Certificates } from "./pages/Certificates";
import { Referrals } from "./pages/Referrals";
import { Settings } from "./pages/Settings";
import { Compose } from "./pages/Compose";
import { LabReports } from "./pages/LabReports";
import { Team } from "./pages/Team";
import { Messages } from "./pages/Messages";
import { Vaccines } from "./pages/Vaccines";
import { AdviceLibrary } from "./pages/AdviceLibrary";
import { Reports } from "./pages/Reports";
import { ReadyBell } from "./components/ReadyBell";
import { can, isDoctor, type Permission } from "./lib/perm";

export function App() {
  const { store, sync } = useApp();
  const session = store.meta.session;
  const prefs = store.meta.prefs ?? {};
  setLang(prefs.lang ?? "en");
  useEffect(() => {
    const el = document.documentElement;
    el.classList.toggle("large", prefs.textSize === "large");
    el.classList.toggle("xl", prefs.textSize === "xl");
  }, [prefs.textSize]);
  useEffect(() => { if (session) { sync.start(); return () => sync.stop(); } }, [session?.token]);
  useEffect(() => {
    // "N" anywhere outside a text box starts a new prescription.
    const onKey = (e: KeyboardEvent) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName);
      if (!typing && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "n") { e.preventDefault(); go("/rx"); }
    };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, []);
  const route = useRoute();
  if (!session) return <Login />;
  if (route.path === "/display") return <QueueDisplay />;
  // Writing a prescription needs the width: the menu folds to icons there.
  const closed = prefs.sidebar === "closed" || route.path === "/rx";
  return (
    <div className={"shell" + (closed ? " closed" : "")}>
      <Sidebar path={route.path} closed={closed} />
      <main className="page" id="main">
        <Page />
      </main>
      <Toaster />
    </div>
  );
}

/** Screens an assistant opens only if the doctor allowed it (Team → Access). */
const GUARD: Record<string, Permission | "doctor"> = {
  prescriptions: "history", followups: "history", chronic: "history", lab: "reports", sms: "sms", vaccines: "vaccines",
  certificates: "print", earnings: "doctor", settlement: "doctor", reports: "doctor", rx: "doctor", team: "doctor",
  chambers: "doctor", sets: "doctor", advice: "doctor",
};

function Page() {
  const r = useRoute();
  const { store } = useApp();
  const [a, b] = r.parts;
  const g = a ? GUARD[a] : undefined;
  if (g && !(g === "doctor" ? isDoctor(store) : can(store, g)))
    return <><PageHead title={t("Not allowed", "অনুমতি নেই")} /><div className="page-body"><div className="card"><Empty title={t("Your doctor has not turned this on for your login", "আপনার ডাক্তার আপনার লগইনে এটি চালু করেননি")} ><div className="small muted">{t("Ask the doctor to change it in Team → Access.", "ডাক্তারকে টিম → অ্যাক্সেস থেকে চালু করতে বলুন।")}</div></Empty></div></div></>;
  switch (a) {
    case "today": return isDoctor(store) ? <Today /> : <Queue />;
    case "queue": return <Queue />;
    case "appointments": return <Appointments />;
    case "prescriptions": return b ? <PrescriptionView id={b} /> : <Prescriptions />;
    case "patients": return b ? <PatientProfile id={b} /> : <Patients />;
    case "followups": return <FollowUps />;
    case "chronic": return <Chronic />;
    case "earnings": return <Earnings />;
    case "settlement": return <Settlement />;
    case "chambers": return <Chambers />;
    case "sets": return <ReadySets />;
    case "certificates": return <Certificates />;
    case "referrals": return <Referrals />;
    case "settings": return <Settings />;
    case "lab": return <LabReports />;
    case "team": return <Team />;
    case "sms": return <Messages />;
    case "vaccines": return <Vaccines />;
    case "advice": return <AdviceLibrary />;
    case "reports": return <Reports />;
    case "rx": return <Compose key={r.query.toString()} />;
    default: return isDoctor(store) ? <Today /> : <Queue />;
  }
}

function Sidebar({ path, closed }: { path: string; closed: boolean }) {
  const { store } = useApp();
  const user = store.meta.session!.user;
  const prefs = store.meta.prefs ?? {};
  const setPrefs = (p: Partial<typeof prefs>) => store.setMeta({ prefs: { ...prefs, ...p } });
  const waiting = todaysVisits(store).filter((v) => v.status === "waiting").length;
  const overdue = followUps(store).filter((f) => f.state === "overdue").length;
  const unsettled = periods(store).filter((p) => isOpen(p) && isPast(p)).length;
  const profile = store.practice("profile")[0];
  const newReports = store.practice("labReport").filter((r) => !r.seen).length;
  const item = (to: string, icon: IconName, label: string, badge?: number, green?: boolean) => (
    <a href={"#" + to} className={path.startsWith(to) ? "on" : ""} title={closed ? label : undefined} aria-current={path.startsWith(to) ? "page" : undefined}>
      <Icon name={icon} /><span className="hide-closed">{label}</span>
      {badge ? <span className={"badge hide-closed" + (green ? " green" : "")}>{badge}</span> : null}
    </a>
  );
  return (
    <aside className="side" aria-label={t("Main menu", "মূল মেনু")}>
      <div className="side-top">
        <div className="row">
          <div className="brand grow"><img src={`${import.meta.env.BASE_URL}pharmus-mark.svg`} alt="" /><span>Pharmus</span></div>
          {user.role === "doctor" && !closed && <ReadyBell closed={false} />}
          <button className="iconbtn hide-closed" onClick={() => setPrefs({ sidebar: "closed" })} title={t("Close sidebar", "সাইডবার বন্ধ")}><Icon name="sidebar" /></button>
        </div>
        {closed && user.role === "doctor" && <div className="show-closed-only"><ReadyBell closed /></div>}
        {closed && <button className="iconbtn" onClick={() => setPrefs({ sidebar: "open" })} title={t("Open sidebar", "সাইডবার খুলুন")}><Icon name="sidebar" /></button>}
        <button className="usercard hide-closed" onClick={() => go("/settings")}>
          <span className="avatar">{initials(profile?.nameEn ?? user.name)}</span>
          <span className="grow"><b style={{ display: "block" }}>{profile?.nameEn ?? user.name}</b><span className="tiny muted">{user.role === "doctor" ? (profile?.specialty ?? t("Doctor", "ডাক্তার")) : t("Assistant", "সহকারী")}</span></span>
          <Icon name="chevron" size={16} />
        </button>
        {user.role === "doctor" && <a className="newrx" href="#/rx" title={t("New prescription (N)", "নতুন প্রেসক্রিপশন (N)")}><Icon name="plus" /><span>{t("New prescription", "নতুন প্রেসক্রিপশন")}</span></a>}
      </div>
      <nav className="nav">
        <div className="nav-group hide-closed">{t("Daily work", "প্রতিদিনের কাজ")}</div>
        {item("/today", "today", t("Today", "আজ"))}
        {item("/queue", "queue", t("Serial & queue", "সিরিয়াল ও লাইন"), waiting, true)}
        {item("/appointments", "calendar", t("Appointments", "অ্যাপয়েন্টমেন্ট"))}
        {can(store, "history") && item("/prescriptions", "rx", t("Prescriptions", "প্রেসক্রিপশন"))}
        {can(store, "reports") && item("/lab", "flask", t("Lab reports", "ল্যাব রিপোর্ট"), newReports, true)}
        {can(store, "sms") && item("/sms", "message", t("SMS", "এসএমএস"))}
        <div className="nav-group hide-closed">{t("Patients", "রোগী")}</div>
        {item("/patients", "users", t("All patients", "সব রোগী"))}
        {can(store, "history") && item("/followups", "bell", t("Follow-ups", "ফলো-আপ"), overdue)}
        {can(store, "history") && item("/chronic", "heart", t("Diabetes & BP", "ডায়াবেটিস ও প্রেসার"))}
        {item("/referrals", "link", t("Referrals", "রেফারেল"))}
        {can(store, "vaccines") && item("/vaccines", "syringe", t("Vaccines (EPI)", "টিকা (ইপিআই)"))}
        {user.role === "doctor" && <>
        <div className="nav-group hide-closed">{t("Money", "হিসাব")}</div>
        {item("/earnings", "wallet", t("Earnings", "আয়"))}
        {item("/settlement", "settle", t("Settlement", "হিসাব মেলানো"), unsettled)}
        {item("/reports", "chart", t("Reports & export", "রিপোর্ট ও এক্সপোর্ট"))}
        </>}
        <div className="nav-group hide-closed">{t("Setup", "সেটআপ")}</div>
        {user.role === "doctor" && <>
        {item("/chambers", "building", t("Chambers & fees", "চেম্বার ও ফি"))}
        {item("/sets", "layers", t("Ready sets", "রেডি সেট"))}
        {item("/advice", "book", t("Advice library", "উপদেশ লাইব্রেরি"))}
        </>}
        {can(store, "print") && item("/certificates", "award", t("Certificates", "সার্টিফিকেট"))}
        {user.role === "doctor" && item("/team", "user", t("Team", "টিম"))}
        {item("/settings", "settings", t("Settings", "সেটিংস"))}
      </nav>
      <div className="side-bottom hide-closed">
        <div className="prefs" aria-label={t("Display", "প্রদর্শন")}>
          <div className="seg" role="group" aria-label={t("Text size", "লেখার আকার")}>
            {(["normal", "large", "xl"] as const).map((s, i) => (
              <button key={s} className={(prefs.textSize ?? "normal") === s ? "on" : ""} onClick={() => setPrefs({ textSize: s })} title={t("Text size", "লেখার আকার")} style={{ fontSize: `${.8 + i * .15}rem` }}>A</button>
            ))}
          </div>
          <div className="seg" role="group" aria-label={t("Language", "ভাষা")}>
            <button className={(prefs.lang ?? "en") === "en" ? "on" : ""} onClick={() => setPrefs({ lang: "en" })}>EN</button>
            <button className={prefs.lang === "bn" ? "on bn" : "bn"} onClick={() => setPrefs({ lang: "bn" })}>বাংলা</button>
          </div>
        </div>
        <div className="helpcard row">
          <span className="hc-ico"><Icon name="help" size={16} /></span>
          <span className="grow muted">{t("Need help?", "সাহায্য দরকার?")}</span>
          <a className="btn primary" href="tel:+8801700000000" title={t("Call Pharmus support", "ফার্মাস সাপোর্টে কল")}><Icon name="phone" size={13} />{t("Call", "কল")}</a>
        </div>
        <SyncPill />
      </div>
    </aside>
  );
}

export function SyncPill() {
  const { store, sync } = useApp();
  const st = useSyncState();
  const pending = store.pendingCount();
  const failed = store.failed().length;
  if (st.error === "SESSION_EXPIRED") return <button className="pill warn" onClick={() => store.setMeta({ session: null })}><span className="dot" />{t("Session expired · log in again", "আবার লগইন করুন")}</button>;
  const cls = failed ? "pill warn" : st.online ? "pill" : "pill off";
  const label = failed ? t(`${failed} not saved on server`, `${failed}টি সার্ভারে সেভ হয়নি`)
    : !st.online ? t(`Offline${pending ? ` · ${pending} waiting` : ""} · still works`, `অফলাইন${pending ? ` · ${pending}টি অপেক্ষায়` : ""} · কাজ চলবে`)
    : st.syncing ? t("Syncing…", "সিঙ্ক হচ্ছে…") : pending ? t(`${pending} waiting to upload`, `${pending}টি আপলোডের অপেক্ষায়`) : t("All saved · synced", "সব সেভ · সিঙ্কড");
  return <button className={cls} title={t("Sync now", "এখন সিঙ্ক করুন")} onClick={() => sync.run()}><span className="dot" />{label}</button>;
}
