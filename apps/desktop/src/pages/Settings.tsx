import { useState } from "react";
import { useApp } from "../lib/context";
import { savePractice } from "../lib/actions";
import { fmtDate, t } from "../lib/ui";
import type { Letterhead, Profile } from "../lib/types";
import { bookingLink, readAsDataUrl } from "../lib/extras";
import { api } from "../lib/api";
import { Icon } from "../components/Icon";
import { PageHead, toast } from "../components/Kit";
import { Head, letterheadOf } from "../components/PrintView";
import { SyncPill } from "../App";

export function Settings() {
  const { store } = useApp();
  const session = store.meta.session!;
  const isDoctor = session.user.role === "doctor";
  const cur = store.practice("profile")[0];
  const [f, setF] = useState<Omit<Profile, "id"> & { id?: string }>(cur ?? { nameEn: session.user.name, padMode: "plain", padTopMm: 40, headerColor: "#2F5410" });
  const prefs = store.meta.prefs ?? {};
  const setPrefs = (p: Partial<typeof prefs>) => store.setMeta({ prefs: { ...prefs, ...p } });
  const lhd: Letterhead = f.letterhead ?? {};
  const setLh = (patch: Partial<Letterhead>) => setF({ ...f, letterhead: { ...lhd, ...patch } });
  const slugOk = /^[a-z0-9-]{3,60}$/.test(f.bookingSlug ?? "");
  const link = f.bookingSlug ? bookingLink(store, f.bookingSlug) : "";
  const suggestSlug = () => (f.nameEn || "doctor").toLowerCase().replace(/^dr\.?\s*/, "dr ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  const field = (k: keyof Profile, label: string, ph = "") => <label>{label}<input value={(f[k] as string) ?? ""} placeholder={ph} onChange={(e) => setF({ ...f, [k]: e.target.value })} disabled={!isDoctor} /></label>;
  return (
    <>
      <PageHead title={t("Settings", "সেটিংস")}>
        {isDoctor && <button className="btn green" onClick={async () => {
          if (f.bookingOn && !slugOk) { toast(t("Page address: use 3+ small letters, numbers or -", "পেজের ঠিকানা: ৩+ ছোট অক্ষর, সংখ্যা বা -")); return; }
          if (f.bookingOn && f.bookingSlug) {
            try { const r = await api<{ free: boolean }>(session.serverUrl, `/public/slug/${f.bookingSlug}`, { token: session.token }); if (!r.free) { toast(t("This page address is taken. Try another.", "এই ঠিকানা আগে নেওয়া। অন্যটি দিন।")); return; } } catch { /* offline: checked again on the server */ }
          }
          await savePractice(store, "profile", f as Profile); toast(t("Saved", "সেভ হয়েছে"));
        }}>{t("Save changes", "সেভ করুন")}</button>}
      </PageHead>
      <div className="page-body">
        <div className="two">
          <div className="stack lg">
            <section className="card stack">
              <div className="card-head"><h3>{t("Your letterhead", "আপনার প্যাড")}</h3></div>
              <div className="grid2">
                {field("nameEn", t("Name (English)", "নাম (ইংরেজি)"), "Dr. ...")}
                <label>{t("Name (Bangla)", "নাম (বাংলা)")}<input className="bn" value={f.nameBn ?? ""} onChange={(e) => setF({ ...f, nameBn: e.target.value })} disabled={!isDoctor} /></label>
                {field("degrees", t("Degrees", "ডিগ্রি"), "MBBS, FCPS (Medicine)")}
                {field("designation", t("Designation", "পদবি"), "Consultant, ...")}
                {field("specialty", t("Specialty", "বিশেষত্ব"), "Internal Medicine")}
                {field("bmdcNo", t("BMDC registration no.", "বিএমডিসি নম্বর"), "A-12345")}
                {field("phone", t("Phone", "ফোন"))}
              </div>
            </section>
            <section className="card stack designer">
              <div className="card-head"><h3><Icon name="palette" size={18} /> {t("Letterhead designer", "প্যাড ডিজাইন")}</h3></div>
              <div className="opt"><span>{t("Layout", "লেআউট")}</span>
                <div className="seg">{([["split", t("Classic (3 columns)", "ক্লাসিক (৩ কলাম)")], ["left", t("Logo left", "লোগো বামে")], ["center", t("Centred", "মাঝখানে")]] as const).map(([k, l]) => <button key={k} className={(lhd.layout ?? "split") === k ? "on" : ""} onClick={() => setLh({ layout: k })} disabled={!isDoctor}>{l}</button>)}</div></div>
              <div className="opt"><span>{t("Header style", "হেডারের ধরন")}</span>
                <div className="seg">{([["line", t("Line under", "নিচে দাগ")], ["bar", t("Colour band", "রঙিন ব্যান্ড")], ["none", t("Plain", "সাধারণ")]] as const).map(([k, l]) => <button key={k} className={(lhd.band ?? "line") === k ? "on" : ""} onClick={() => setLh({ band: k })} disabled={!isDoctor}>{l}</button>)}</div></div>
              <div className="opt"><span>{t("Colour", "রং")}</span>
                <div className="swatches">{["#2F5410", "#0C506B", "#F27925", "#363636", "#7A1F3D", "#1D4ED8"].map((c) => <button key={c} className={f.headerColor === c ? "on" : ""} style={{ background: c }} onClick={() => setF({ ...f, headerColor: c })} disabled={!isDoctor} aria-label={c} />)}</div>
                <input type="color" value={f.headerColor ?? "#2F5410"} onChange={(e) => setF({ ...f, headerColor: e.target.value })} style={{ width: "3rem", padding: ".15rem" }} disabled={!isDoctor} /></div>
              <div className="opt"><span>{t("Logo", "লোগো")}</span>
                <div className="logo-box">{lhd.logo ? <img src={lhd.logo} alt="" /> : <span className="tiny muted">{t("None", "নেই")}</span>}</div>
                <label className="btn small" style={{ margin: 0 }}>{t("Upload", "আপলোড")}<input type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" style={{ display: "none" }} disabled={!isDoctor} onChange={async (e) => {
                  const file = e.target.files?.[0]; if (!file) return;
                  if (file.size > 300 * 1024) { toast(t("Logo must be under 300 KB", "লোগো ৩০০ KB এর কম হতে হবে")); return; }
                  setLh({ logo: await readAsDataUrl(file) });
                }} /></label>
                {lhd.logo && <button className="btn small ghost" onClick={() => setLh({ logo: null })}>{t("Remove", "সরান")}</button>}
                {lhd.logo && <label className="row" style={{ margin: 0, gap: ".4rem" }}>{t("Size", "আকার")}<input type="range" min={10} max={30} value={lhd.logoSize ?? 18} onChange={(e) => setLh({ logoSize: Number(e.target.value) })} style={{ width: "7rem" }} /></label>}</div>
              <div className="opt"><span>{t("Name size", "নামের আকার")}</span><input type="range" min={15} max={28} value={lhd.nameSize ?? 19} onChange={(e) => setLh({ nameSize: Number(e.target.value) })} style={{ width: "10rem" }} disabled={!isDoctor} />
                <div className="seg"><button className={lhd.font !== "serif" ? "on" : ""} onClick={() => setLh({ font: "sans" })}>Sans</button><button className={lhd.font === "serif" ? "on" : ""} onClick={() => setLh({ font: "serif" })} style={{ fontFamily: "Georgia, serif" }}>Serif</button></div></div>
              <div className="opt"><span>{t("Show", "দেখান")}</span>
                {([["showBn", t("Bangla name", "বাংলা নাম"), true], ["showBmdc", "BMDC", true], ["showChambers", t("All chambers", "সব চেম্বার"), false]] as const).map(([k, l, def]) => (
                  <button key={k} className={"chip" + ((lhd[k] ?? def) ? " on" : "")} onClick={() => setLh({ [k]: !(lhd[k] ?? def) })} disabled={!isDoctor}>{(lhd[k] ?? def) ? "✓ " : ""}{l}</button>))}</div>
              <label>{t("Footer line (optional)", "নিচের লাইন (ইচ্ছা হলে)")}<input value={lhd.footer ?? ""} onChange={(e) => setLh({ footer: e.target.value })} placeholder={t("e.g. Emergency: 01XXXXXXXXX · Closed on Friday", "যেমন: জরুরি: 01XXXXXXXXX · শুক্রবার বন্ধ")} disabled={!isDoctor} /></label>
              <div className="opt"><span>{t("Page margin", "পাতার মার্জিন")}</span><input type="range" min={4} max={20} value={lhd.marginMm ?? 10} onChange={(e) => setLh({ marginMm: Number(e.target.value) })} style={{ width: "10rem" }} disabled={!isDoctor} /><span className="small muted">{lhd.marginMm ?? 10} mm</span></div>
            </section>
            {isDoctor && <section className="card stack">
              <div className="card-head"><h3><Icon name="globe" size={18} /> {t("Online booking page", "অনলাইন বুকিং পেজ")}</h3></div>
              <div className="small muted">{t("Patients open your page on their phone, pick a chamber and day, and get a serial. It shows in Appointments with an Online tag.", "রোগী ফোনে আপনার পেজ খুলে চেম্বার ও দিন বেছে সিরিয়াল নেবেন। অ্যাপয়েন্টমেন্টে 'অনলাইন' ট্যাগসহ দেখাবে।")}</div>
              <div className="row"><span className="grow">{t("Take bookings online", "অনলাইনে বুকিং নিন")}</span>
                <div className="seg"><button className={!f.bookingOn ? "on" : ""} onClick={() => setF({ ...f, bookingOn: false })}>{t("Off", "বন্ধ")}</button><button className={f.bookingOn ? "on" : ""} onClick={() => setF({ ...f, bookingOn: true, bookingSlug: f.bookingSlug || suggestSlug() })}>{t("On", "চালু")}</button></div></div>
              {f.bookingOn && <>
                <label>{t("Page address", "পেজের ঠিকানা")}<input value={f.bookingSlug ?? ""} onChange={(e) => setF({ ...f, bookingSlug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} className={slugOk ? "" : "bad"} /></label>
                <label>{t("About you (shown on the page)", "আপনার সম্পর্কে (পেজে দেখাবে)")}<textarea rows={2} value={f.about ?? ""} onChange={(e) => setF({ ...f, about: e.target.value })} /></label>
                {cur?.bookingOn && cur.bookingSlug === f.bookingSlug && <div className="row" style={{ gap: ".5rem" }}>
                  <input readOnly value={link} className="grow" onFocus={(e) => e.target.select()} />
                  <button className="btn small" onClick={async () => { await navigator.clipboard.writeText(link); toast(t("Link copied", "লিংক কপি হয়েছে")); }}><Icon name="link" size={14} />{t("Copy", "কপি")}</button>
                  <a className="btn small" href={link} target="_blank" rel="noreferrer">{t("Open", "খুলুন")}</a>
                </div>}
                <div className="tiny muted">{t("Share the link on Facebook, Google Maps or print it as a QR at the chamber. At most 3 bookings per number per day.", "লিংকটি ফেসবুক, গুগল ম্যাপে দিন বা চেম্বারে QR হিসেবে প্রিন্ট করুন। একটি নম্বর থেকে দিনে সর্বোচ্চ ৩টি বুকিং।")}</div>
              </>}
            </section>}
            <section className="card stack">
              <div className="card-head"><h3>{t("What do you print on?", "কিসে প্রিন্ট করেন?")}</h3></div>
              <div className="seg"><button className={f.padMode !== "pad" ? "on" : ""} onClick={() => setF({ ...f, padMode: "plain" })}>{t("Plain A4 paper (we print the header)", "সাদা A4 কাগজ (হেডারসহ)")}</button><button className={f.padMode === "pad" ? "on" : ""} onClick={() => setF({ ...f, padMode: "pad" })}>{t("My printed pad", "আমার ছাপানো প্যাড")}</button></div>
              {f.padMode === "pad" && <label>{t("Space to leave for the printed header (mm)", "ছাপানো হেডারের জন্য উপরে ফাঁকা (মিমি)")}<input inputMode="numeric" value={f.padTopMm ?? 40} onChange={(e) => setF({ ...f, padTopMm: Number(e.target.value.replace(/\D/g, "") || 0) })} /></label>}
            </section>
            <section className="card stack">
              <div className="card-head"><h3>{t("Screen", "স্ক্রিন")}</h3></div>
              <div className="row wrap"><span className="grow">{t("Text size", "লেখার আকার")}</span>
                <div className="seg">{(["normal", "large", "xl"] as const).map((s) => <button key={s} className={(prefs.textSize ?? "normal") === s ? "on" : ""} onClick={() => setPrefs({ textSize: s })}>{s === "normal" ? t("Normal", "সাধারণ") : s === "large" ? t("Large", "বড়") : t("Extra large", "অনেক বড়")}</button>)}</div></div>
              <div className="row wrap"><span className="grow">{t("Language", "ভাষা")}</span>
                <div className="seg"><button className={(prefs.lang ?? "en") === "en" ? "on" : ""} onClick={() => setPrefs({ lang: "en" })}>English</button><button className={prefs.lang === "bn" ? "on bn" : "bn"} onClick={() => setPrefs({ lang: "bn" })}>বাংলা</button></div></div>
              <div className="small muted">{t("Medicine names and doses always stay as written. Patient instructions print in Bangla.", "ওষুধের নাম ও ডোজ যেমন লেখা তেমনই থাকে। রোগীর নির্দেশনা বাংলায় প্রিন্ট হয়।")}</div>
            </section>
            <section className="card stack">
              <div className="card-head"><h3>{t("This computer", "এই কম্পিউটার")}</h3></div>
              <div className="row"><span className="grow">{t("Sync", "সিঙ্ক")}</span><SyncPill /></div>
              <div className="small muted">{t("Last synced", "শেষ সিঙ্ক")}: {store.meta.lastSyncAt ? fmtDate(store.meta.lastSyncAt, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—"} · {store.list("medicines").length.toLocaleString()} {t("medicines offline", "ওষুধ অফলাইনে")}</div>
              <div className="small muted">{t("Everything you write is saved on this computer first, so the app keeps working without internet. It uploads by itself when the connection is back.", "সব কিছু আগে এই কম্পিউটারে সেভ হয়, তাই ইন্টারনেট ছাড়াও কাজ চলে। সংযোগ ফিরলে নিজে থেকেই আপলোড হয়।")}</div>
              <button className="btn danger" onClick={() => { if (store.pendingCount() && !confirm(t("Some changes have not uploaded yet. Log out anyway?", "কিছু পরিবর্তন এখনো আপলোড হয়নি। তবুও লগআউট করবেন?"))) return; void store.setMeta({ session: null }); }}>{t("Log out", "লগআউট")}</button>
            </section>
          </div>
          <div className="stack" style={{ position: "sticky", top: "1rem", alignSelf: "flex-start" }}>
            <div className="section-title">{t("Live preview", "লাইভ প্রিভিউ")}</div>
            <div className="paper" style={{ aspectRatio: "auto" }}><div className="rx-print" style={{ padding: `${(lhd.marginMm ?? 10) * 1.6}px`, fontSize: ".75rem" }}>
              <Head lh={{ ...letterheadOf(store), profile: f as Profile }} />
              <div className="ptline"><span><b>Name:</b> Abdul Karim</span><span><b>Age:</b> 58y</span><span><b>Sex:</b> M</span><span><b>Date:</b> {new Date().toLocaleDateString("en-GB")}</span></div>
              <div style={{ height: "9rem", display: "grid", gridTemplateColumns: "34% 1fr", gap: 12, paddingTop: 8 }}><div style={{ borderRight: "1px solid #ccc" }} /><div className="rxsym">℞</div></div>
              {lhd.footer && <div className="lh-footer">{lhd.footer}</div>}
            </div></div>
          </div>
        </div>
      </div>
    </>
  );
}
