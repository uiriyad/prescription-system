import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { api, ApiError } from "./api";
import { tr, type Lang } from "./i18n";

type Profile = { id: string; name: string; gender: string; age: number | null };
type Item = { id: string; brandText: string; genericName: string; dose: string; instructionBn: string };
type Rx = { id: string; clientCreatedAt: string; doctorName: string; complaints: string; diagnosis: string; advice: string; tests: string[]; followUpDate: string | null; items: Item[] };
type Allergy = { id: string; genericName: string; reaction: string };

export function App() {
  const [lang, setLang] = useState<Lang>((localStorage.getItem("lang") as Lang) ?? "bn");
  const [token, setToken] = useState<string | null>(localStorage.getItem("token"));
  const t = tr(lang);
  const toggle = () => { const l = lang === "bn" ? "en" : "bn"; setLang(l); localStorage.setItem("lang", l); };
  const logout = () => { localStorage.removeItem("token"); setToken(null); };
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  return (
    <>
      <div className="hero">
        <div className="wrap">
          <div className="top">
            <div className="brand"><img src="/pharmus-mark.svg" alt="" />Pharmus</div>
            <div>
              <button className="lang" onClick={toggle}>{lang === "bn" ? "English" : "বাংলা"}</button>
              {token && <button className="lang" style={{ marginLeft: 6 }} onClick={logout}>{t("logout")}</button>}
            </div>
          </div>
          <h1 style={{ margin: "18px 0 0", fontSize: 24 }}>{t("title")}</h1>
        </div>
      </div>
      {token ? <Home token={token} t={t} lang={lang} onExpired={logout} /> : <Login t={t} onToken={(x) => { localStorage.setItem("token", x); setToken(x); }} />}
    </>
  );
}

function Login({ t, onToken }: { t: ReturnType<typeof tr>; onToken: (t: string) => void }) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [needId, setNeedId] = useState(false);
  const [name, setName] = useState("");
  const [year, setYear] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => { setBusy(true); setErr(""); try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };

  const send = () => run(async () => {
    const r = await api<{ devCode?: string }>("/auth/patient/otp", { body: { phone } });
    setSent(true);
    if (r.devCode) setCode(r.devCode); // demo only: the server returns the code when no SMS gateway is set
  });
  const verify = () => run(async () => {
    try {
      const r = await api<{ token: string }>("/auth/patient/verify", { body: { phone, code, ...(needId ? { name, birthYear: Number(year) } : {}) } });
      onToken(r.token);
    } catch (e) {
      if (e instanceof ApiError && e.code === "IDENTITY_REQUIRED") { setNeedId(true); return; }
      if (e instanceof ApiError && e.code === "IDENTITY_MISMATCH") { setSent(false); setCode(""); }
      throw e;
    }
  });

  return (
    <div className="wrap">
      <form className="card login-card" style={{ display: "flex", flexDirection: "column", gap: 14 }} onSubmit={(e) => { e.preventDefault(); void (sent ? verify() : send()); }}>
        <p className="muted small" style={{ margin: 0 }}>{t("loginHint")}</p>
        <label>{t("phone")}<input inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" disabled={sent} /></label>
        {sent && <label>{t("code")}<input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} autoFocus /></label>}
        {needId && <>
          <div className="small" style={{ fontWeight: 600 }}>{t("identity")}</div>
          <div className="row">
            <label>{t("name")}<input value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label>{t("birthYear")}<input inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="1985" /></label>
          </div>
        </>}
        {import.meta.env.VITE_DEMO && <div className="small muted">Demo: 01811000001 · {t("name")}: Karim · {t("birthYear")}: {new Date().getFullYear() - 52}</div>}
        {err && <div className="err">{err}</div>}
        <button className="btn" disabled={busy}>{sent ? t("login") : t("sendCode")}</button>
      </form>
    </div>
  );
}

function Home({ token, t, lang, onExpired }: { token: string; t: ReturnType<typeof tr>; lang: Lang; onExpired: () => void }) {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [data, setData] = useState<{ prescriptions: Rx[]; allergies: Allergy[] } | null>(null);
  const [view, setView] = useState<"rx" | "log" | "add">("rx");
  const [qr, setQr] = useState(false);
  const [err, setErr] = useState("");

  const guard = async <T,>(p: Promise<T>) => { try { return await p; } catch (e) { if (e instanceof ApiError && e.status === 401) onExpired(); setErr((e as Error).message); throw e; } };
  const loadProfiles = () => guard(api<{ profiles: Profile[] }>("/me/profiles", { token })).then((r) => { setProfiles(r.profiles); setActive((a) => a ?? r.profiles[0]?.id ?? null); });
  useEffect(() => { void loadProfiles(); }, []);
  useEffect(() => { if (active) { setData(null); void guard(api<{ prescriptions: Rx[]; allergies: Allergy[] }>(`/me/profiles/${active}/prescriptions`, { token })).then(setData); } }, [active]);

  return (
    <div className="wrap" style={{ marginTop: -24 }}>
      <div className="tabs">
        {profiles.map((p) => <button key={p.id} className={"tab" + (p.id === active && view === "rx" ? " on" : "")} onClick={() => { setActive(p.id); setView("rx"); }}>{p.name}</button>)}
        <button className="tab" onClick={() => setView("add")}>{t("addMember")}</button>
      </div>
      {err && <div className="err">{err}</div>}
      {view === "add" && <AddMember t={t} token={token} onDone={(id) => { void loadProfiles(); setActive(id); setView("rx"); }} />}
      {view === "log" && <AccessLog t={t} token={token} lang={lang} />}
      {view === "rx" && <>
        <div className="row">
          <button className="btn green" onClick={() => setQr(true)}>{t("showQr")}</button>
          <button className="btn light" onClick={() => setView("log")}>{t("log")}</button>
        </div>
        {data?.allergies.length ? <div className="alert">⚠ {t("allergy")}: {data.allergies.map((a) => `${a.genericName} (${a.reaction})`).join(", ")}</div> : null}
        {data && data.prescriptions.length === 0 && <div className="card muted">{t("noRx")}</div>}
        {data?.prescriptions.map((rx) => <RxCard key={rx.id} rx={rx} t={t} lang={lang} />)}
      </>}
      {qr && <QrModal token={token} t={t} onClose={() => setQr(false)} />}
    </div>
  );
}

const date = (iso: string, lang: Lang) => new Date(iso).toLocaleDateString(lang === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "long", year: "numeric" });

function RxCard({ rx, t, lang }: { rx: Rx; t: ReturnType<typeof tr>; lang: Lang }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="card">
      <div className="rx-head"><span className="rx-date">{date(rx.clientCreatedAt, lang)}</span><span className="small muted" style={{ fontFamily: "var(--f-en)" }}>{rx.doctorName}</span></div>
      {rx.diagnosis && <div className="small" style={{ marginTop: 4 }}>{rx.diagnosis}</div>}
      <div className="section">{t("medicines")}</div>
      {rx.items.map((i) => <div key={i.id} className="med"><b>{i.brandText}</b> <span className="small muted">({i.genericName})</span><div className="inst">{i.instructionBn}</div></div>)}
      {open && <>
        {rx.complaints && <><div className="section">{t("complaints")}</div><div className="small">{rx.complaints}</div></>}
        {rx.tests.length > 0 && <><div className="section">{t("tests")}</div><div className="small">{rx.tests.join(", ")}</div></>}
        {rx.advice && <><div className="section">{t("advice")}</div><div className="small">{rx.advice}</div></>}
      </>}
      {rx.followUpDate && <><div className="section">{t("followUp")}</div><div className="small">{date(rx.followUpDate, lang)}</div></>}
      {(rx.complaints || rx.advice || rx.tests.length > 0) && <button className="link" onClick={() => setOpen(!open)}>{open ? "−" : "+"} {lang === "bn" ? "বিস্তারিত" : "Details"}</button>}
    </div>
  );
}

function QrModal({ token, t, onClose }: { token: string; t: ReturnType<typeof tr>; onClose: () => void }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    const load = async () => { const r = await api<{ qrToken: string }>("/me/qr", { token }); setSrc(await QRCode.toDataURL(r.qrToken, { width: 280, margin: 1, color: { dark: "#06150F" } })); };
    void load();
    const id = setInterval(load, 270_000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="modal" onClick={onClose}>
      <div className="card" onClick={(e) => e.stopPropagation()}>
        {src ? <img src={src} width={260} height={260} alt="QR" /> : <div style={{ height: 260 }} />}
        <p className="small muted">{t("qrHint")}</p>
        <button className="btn light" onClick={onClose}>{t("close")}</button>
      </div>
    </div>
  );
}

function AccessLog({ t, token, lang }: { t: ReturnType<typeof tr>; token: string; lang: Lang }) {
  const [rows, setRows] = useState<{ action: string; at: string; doctorName: string | null }[] | null>(null);
  useEffect(() => { void api<{ entries: typeof rows }>("/me/access-log", { token }).then((r) => setRows(r.entries)); }, []);
  const label = (a: string) => ({
    "rx.create": lang === "bn" ? "প্রেসক্রিপশন লিখেছেন" : "Wrote a prescription",
    "patient.history.view": lang === "bn" ? "পুরো ইতিহাস দেখেছেন" : "Viewed full history",
    "patient.summary.view": lang === "bn" ? "সারাংশ দেখেছেন" : "Viewed summary",
    "grant.otp": lang === "bn" ? "আপনার কোড দিয়ে অনুমতি" : "Access with your code",
    "grant.qr": lang === "bn" ? "QR দিয়ে অনুমতি" : "Access with QR",
    "grant.emergency": lang === "bn" ? "জরুরি অবস্থায় দেখেছেন" : "Emergency access",
  } as Record<string, string>)[a] ?? a;
  return (
    <div className="card">
      <div style={{ fontWeight: 600, marginBottom: 6 }}>{t("log")}</div>
      {rows?.map((r, i) => <div key={i} className="logrow"><span><b style={{ fontFamily: "var(--f-en)" }}>{r.doctorName ?? "—"}</b><br /><span className={r.action === "grant.emergency" ? "" : "muted"} style={r.action === "grant.emergency" ? { color: "var(--c-alert)" } : {}}>{label(r.action)}</span></span><span className="muted">{new Date(r.at).toLocaleString(lang === "bn" ? "bn-BD" : "en-GB", { dateStyle: "medium", timeStyle: "short" })}</span></div>)}
    </div>
  );
}

function AddMember({ t, token, onDone }: { t: ReturnType<typeof tr>; token: string; onDone: (id: string) => void }) {
  const [name, setName] = useState("");
  const [gender, setGender] = useState("female");
  const [dob, setDob] = useState("");
  const [err, setErr] = useState("");
  return (
    <form className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }} onSubmit={async (e) => {
      e.preventDefault();
      try { const r = await api<{ id: string }>("/me/profiles", { token, body: { name, gender, ...(dob ? { dateOfBirth: dob } : {}) } }); onDone(r.id); }
      catch (x) { setErr((x as Error).message); }
    }}>
      <label>{t("name")}<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
      <div className="row">
        <label>{t("gender")}<select value={gender} onChange={(e) => setGender(e.target.value)}><option value="female">{t("female")}</option><option value="male">{t("male")}</option><option value="other">{t("other")}</option></select></label>
        <label>{t("dob")}<input type="date" value={dob} onChange={(e) => setDob(e.target.value)} /></label>
      </div>
      {err && <div className="err">{err}</div>}
      <button className="btn">{t("save")}</button>
    </form>
  );
}
