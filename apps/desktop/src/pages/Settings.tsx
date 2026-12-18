import { useState } from "react";
import { useApp } from "../lib/context";
import { savePractice } from "../lib/actions";
import { fmtDate, t } from "../lib/ui";
import type { Profile } from "../lib/types";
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
  const field = (k: keyof Profile, label: string, ph = "") => <label>{label}<input value={(f[k] as string) ?? ""} placeholder={ph} onChange={(e) => setF({ ...f, [k]: e.target.value })} disabled={!isDoctor} /></label>;
  return (
    <>
      <PageHead title={t("Settings", "সেটিংস")}>
        {isDoctor && <button className="btn primary" onClick={async () => { await savePractice(store, "profile", f as Profile); toast(t("Saved", "সেভ হয়েছে")); }}>{t("Save changes", "সেভ করুন")}</button>}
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
                <label>{t("Header colour", "হেডারের রং")}<input type="color" value={f.headerColor ?? "#2F5410"} onChange={(e) => setF({ ...f, headerColor: e.target.value })} style={{ padding: ".25rem" }} /></label>
              </div>
            </section>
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
          <div className="stack">
            <div className="section-title">{t("Preview", "প্রিভিউ")}</div>
            <div className="paper" style={{ aspectRatio: "auto" }}><div className="rx-print" style={{ padding: "1.25rem", fontSize: ".75rem" }}><Head lh={{ ...letterheadOf(store), profile: f as Profile }} /><div style={{ height: "8rem" }} /></div></div>
          </div>
        </div>
      </div>
    </>
  );
}
