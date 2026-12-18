import { useEffect, useState } from "react";
import { api } from "./api";

interface Chamber { id: string; name: string; area: string | null; address: string | null; schedule: string | null; phone: string | null; feeNew: number | null; feeFollowUp: number | null }
interface Doctor { name: string; nameBn: string | null; degrees: string | null; designation: string | null; specialty: string | null; about: string | null; bmdcNo: string | null; bmdcVerified: boolean; chambers: Chamber[] }

const BN = "০১২৩৪৫৬৭৮৯";
const bn = (s: string | number) => String(s).replace(/\d/g, (d) => BN[Number(d)]!);
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; });

/** Public page of one doctor: patients pick a chamber and a day and get a serial. No login. */
export function Book({ slug }: { slug: string }) {
  const [doc, setDoc] = useState<Doctor | null>(null);
  const [err, setErr] = useState("");
  const [chamber, setChamber] = useState<string>("");
  const [date, setDate] = useState(iso(days[0]!));
  const [name, setName] = useState(""), [phone, setPhone] = useState(""), [age, setAge] = useState(""), [gender, setGender] = useState("female"), [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ serial: number; date: string; chamber: string } | null>(null);
  useEffect(() => {
    api<Doctor>(`/public/doctors/${encodeURIComponent(slug)}`).then((d) => { setDoc(d); setChamber(d.chambers[0]?.id ?? ""); document.title = `${d.name} · Pharmus`; }, (e) => setErr((e as Error).message));
  }, [slug]);
  async function book(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    try { setDone(await api(`/public/doctors/${encodeURIComponent(slug)}/book`, { body: { chamberId: chamber, date, name, phone, gender, ageYears: age ? Number(age) : undefined, note: note || undefined } })); }
    catch (x) { setErr((x as Error).message); }
    setBusy(false);
  }
  const ch = doc?.chambers.find((c) => c.id === chamber);
  return (
    <>
      <div className="hero"><div className="wrap">
        <div className="top"><div className="brand"><img src="/pharmus-mark.svg" alt="" />Pharmus</div><span className="small" style={{ opacity: .8 }}>অনলাইন সিরিয়াল · Online serial</span></div>
        {doc && <div style={{ marginTop: 18 }}>
          <h1 style={{ margin: 0, fontSize: 24 }}>{doc.name}</h1>
          {doc.nameBn && <div style={{ fontSize: 18, opacity: .9 }}>{doc.nameBn}</div>}
          <div style={{ opacity: .85, marginTop: 4, fontFamily: "var(--f-en)" }}>{[doc.degrees, doc.designation].filter(Boolean).join(" · ")}</div>
          <div className="row" style={{ marginTop: 10, flexWrap: "wrap", gap: 8 }}>
            {doc.specialty && <span className="pill">{doc.specialty}</span>}
            {doc.bmdcNo && <span className="pill">BMDC {doc.bmdcNo}{doc.bmdcVerified ? " ✓" : ""}</span>}
          </div>
        </div>}
      </div></div>
      <div className="wrap" style={{ marginTop: -24 }}>
        {!doc && !err && <div className="card">লোড হচ্ছে… Loading…</div>}
        {err && !done && <div className="err">{err}</div>}
        {done && <div className="card" style={{ textAlign: "center", borderTop: "6px solid var(--c-green)" }}>
          <div className="muted small">আপনার সিরিয়াল · Your serial</div>
          <div style={{ fontSize: 64, fontWeight: 700, color: "var(--c-primary)", fontFamily: "var(--f-en)", lineHeight: 1.1 }}>{done.serial}</div>
          <div style={{ fontSize: 18, fontWeight: 600 }}>{bn(new Date(done.date + "T00:00:00").toLocaleDateString("bn-BD", { weekday: "long", day: "numeric", month: "long" }))}</div>
          <div className="muted">{done.chamber}{ch?.schedule ? ` · ${ch.schedule}` : ""}</div>
          <p className="small">একটি SMS এ সিরিয়াল পাঠানো হয়েছে। সময়মতো চেম্বারে আসবেন।<br />An SMS with your serial is on its way.</p>
          {ch?.phone && <a className="btn light" href={`tel:${ch.phone}`}>চেম্বারে কল করুন · Call chamber</a>}
        </div>}
        {doc && !done && <>
          {doc.about && <div className="card small">{doc.about}</div>}
          <div className="card">
            <div className="section" style={{ marginTop: 0 }}>১. চেম্বার বেছে নিন · Choose chamber</div>
            {doc.chambers.map((c) => (
              <button key={c.id} type="button" className={"choice" + (c.id === chamber ? " on" : "")} onClick={() => setChamber(c.id)}>
                <b>{c.name}{c.area ? `, ${c.area}` : ""}</b>
                {c.schedule && <span className="small">{c.schedule}</span>}
                {c.address && <span className="small muted">{c.address}</span>}
                {c.feeNew != null && <span className="small">ফি: নতুন ৳{bn(c.feeNew)}{c.feeFollowUp != null ? ` · ফলো-আপ ৳${bn(c.feeFollowUp)}` : ""}</span>}
              </button>
            ))}
            <div className="section">২. দিন বেছে নিন · Choose day</div>
            <div className="days">{days.map((d) => { const v = iso(d); return (
              <button key={v} type="button" className={"day" + (v === date ? " on" : "")} onClick={() => setDate(v)}>
                <span className="small">{d.toLocaleDateString("bn-BD", { weekday: "short" })}</span><b>{bn(d.getDate())}</b><span className="small">{d.toLocaleDateString("bn-BD", { month: "short" })}</span>
              </button>); })}</div>
          </div>
          <form className="card" onSubmit={book} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="section" style={{ marginTop: 0 }}>৩. রোগীর তথ্য · Patient</div>
            <label>রোগীর নাম · Name<input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} /></label>
            <label>মোবাইল নম্বর · Mobile<input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" required /></label>
            <div className="row">
              <label>বয়স · Age<input inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, "").slice(0, 3))} /></label>
              <label>লিঙ্গ · Sex<select value={gender} onChange={(e) => setGender(e.target.value)}><option value="female">মহিলা · Female</option><option value="male">পুরুষ · Male</option><option value="other">অন্যান্য · Other</option></select></label>
            </div>
            <label>সমস্যা (ইচ্ছা হলে) · Problem (optional)<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></label>
            <button className="btn" disabled={busy || !chamber}>{busy ? "…" : "সিরিয়াল নিন · Get serial"}</button>
            <div className="small muted">এই মোবাইল নম্বরেই আপনার সব প্রেসক্রিপশন জমা থাকবে। Your prescriptions are saved to this number.</div>
          </form>
        </>}
      </div>
    </>
  );
}
