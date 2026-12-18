import { createRoot } from "react-dom/client";
import type { ReactNode } from "react";
import QRCode from "qrcode";
import { doseInstructionBn, parseDose } from "@rx/shared";
import type { Chamber, Patient, Prescription, Profile } from "../lib/types";
import type { Store } from "../lib/store";
import { ageText } from "./PatientPanel";

/** Where the QR on the paper points: the public "is this prescription real?" page. */
export const verifyUrl = (id: string) => {
  const base = import.meta.env.VITE_VERIFY_BASE ?? (location.protocol.startsWith("http") ? location.origin : "https://pharmus.app");
  return `${base}/v/${id}`;
};

/** Renders a page into the hidden #print element and opens the print dialog. */
export function printNode(node: ReactNode) {
  let el = document.getElementById("print");
  if (!el) { el = document.createElement("div"); el.id = "print"; document.body.appendChild(el); }
  const root = createRoot(el);
  root.render(node);
  setTimeout(() => { window.print(); root.unmount(); }, 200);
}

export type Letterhead = { profile?: Profile; chamber?: Chamber; chambers?: Chamber[]; doctorName: string };
export const printPrescription = (rx: Prescription, p: Patient, lh: Letterhead) => printNode(<RxPrint rx={rx} p={p} lh={lh} />);

export function QrSvg({ text, size = 64 }: { text: string; size?: number }) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.modules.get(x, y)) d += `M${x} ${y}h1v1h-1z`;
  return <svg width={size} height={size} viewBox={`-1 -1 ${n + 2} ${n + 2}`} shapeRendering="crispEdges" aria-label="QR code"><rect x={-1} y={-1} width={n + 2} height={n + 2} fill="#fff" /><path d={d} fill="#000" /></svg>;
}

/**
 * Letterhead used by prescriptions, certificates and referral letters, laid out from the doctor's design
 * (Settings → Letterhead designer). On a pre-printed pad only the space is kept.
 */
export function Head({ lh }: { lh: Letterhead }) {
  const pf = lh.profile;
  if (pf?.padMode === "pad") return <div style={{ height: `${pf.padTopMm ?? 40}mm` }} />;
  const d = pf?.letterhead ?? {};
  const color = pf?.headerColor ?? "#2F5410";
  const layout = d.layout ?? "split";
  const band = d.band ?? "line";
  const showBn = d.showBn !== false, showBmdc = d.showBmdc !== false;
  const logo = d.logo ? <img src={d.logo} alt="" style={{ height: `${d.logoSize ?? 18}mm`, width: "auto", objectFit: "contain" }} /> : null;
  const who = (
    <div style={{ minWidth: layout === "split" ? "42%" : undefined }}>
      <div className="dn" style={{ fontSize: `${d.nameSize ?? 19}px` }}>{pf?.nameEn || lh.doctorName}</div>
      {pf?.degrees && <div><b>{pf.degrees}</b></div>}
      {pf?.designation && <div>{pf.designation}</div>}
      {pf?.specialty && layout !== "split" && <div>{pf.specialty}</div>}
      {showBmdc && pf?.bmdcNo && <div>BMDC Reg. No: {pf.bmdcNo}</div>}
    </div>
  );
  const bn = showBn && pf?.nameBn ? <div className="bn"><div className="dn" style={{ fontSize: `${(d.nameSize ?? 19) - 1}px` }}>{pf.nameBn}</div></div> : null;
  const chambers = d.showChambers && lh.chambers?.length ? lh.chambers : lh.chamber ? [lh.chamber] : [];
  const where = chambers.length === 1
    ? <><b>{chambers[0]!.name}</b><div>{chambers[0]!.address}</div><div>{chambers[0]!.schedule}</div>{chambers[0]!.phone && <div>☎ {chambers[0]!.phone}</div>}</>
    : chambers.length ? null : pf?.phone ? <div>☎ {pf.phone}</div> : null;
  const many = chambers.length > 1 && (
    <div className="lh-chambers">{chambers.map((c) => <div key={c.id}><b>{c.name}</b>{c.area ? `, ${c.area}` : ""}<br />{c.schedule}{c.phone ? ` · ☎ ${c.phone}` : ""}</div>)}</div>
  );
  const cls = `head lh-${layout} band-${band}${d.font === "serif" ? " serif" : ""}`;
  const style = { ["--hc" as string]: color };
  if (layout === "center") return (
    <div className={cls} style={style}>
      <div className="lh-center">{logo}{who}{bn}{where && <div className="lh-where">{where}</div>}</div>
      {many}
    </div>
  );
  if (layout === "left") return (
    <div className={cls} style={style}>
      <div className="lh-row">{logo}<div className="grow">{who}{bn}</div><div style={{ textAlign: "right" }}>{where}</div></div>
      {many}
    </div>
  );
  return (
    <div className={cls} style={style}>
      <div className="lh-row">
        {logo}{who}
        {bn && <div style={{ textAlign: "center", alignSelf: "center", flex: 1 }}>{bn}</div>}
        <div style={{ textAlign: "right", marginLeft: "auto" }}>{where}</div>
      </div>
      {many}
    </div>
  );
}

export function RxPrint({ rx, p, lh }: { rx: Prescription; p: Patient; lh: Letterhead }) {
  const v = rx.vitals;
  const real = rx.id !== "preview";
  return (
    <div className="rx-print" style={lh.profile?.letterhead?.marginMm != null ? { padding: `${lh.profile.letterhead.marginMm}mm` } : undefined}>
      <Head lh={lh} />
      <div className="ptline">
        <span><b>Name:</b> {p.name}</span><span><b>Age:</b> {ageText(p)}</span><span><b>Sex:</b> {p.gender === "male" ? "M" : p.gender === "female" ? "F" : "O"}</span>
        <span><b>Mobile:</b> {p.phone.replace("+88", "")}</span>
        <span><b>Date:</b> {new Date(rx.clientCreatedAt).toLocaleDateString("en-GB")}</span>
      </div>
      <div className="body">
        <div className="left">
          {rx.complaints && <><h4>Chief complaints</h4><div>{rx.complaints}</div></>}
          {Object.keys(v).length > 0 && <><h4>On examination</h4>
            {v.bpSystolic && <div>BP: {v.bpSystolic}/{v.bpDiastolic ?? "?"} mmHg</div>}
            {v.pulse && <div>Pulse: {v.pulse}/min</div>}{v.spo2 && <div>SpO₂: {v.spo2}%</div>}{v.weightKg && <div>Weight: {v.weightKg} kg</div>}{v.tempF && <div>Temp: {v.tempF} °F</div>}{v.rbs && <div>Blood sugar: {v.rbs} mmol/L</div>}</>}
          {rx.diagnosis && <><h4>Diagnosis</h4><div>{rx.diagnosis}</div></>}
          {rx.tests.length > 0 && <><h4>Investigations</h4><ul style={{ paddingLeft: 16, margin: 0 }}>{rx.tests.map((t) => <li key={t}>{t}</li>)}</ul></>}
        </div>
        <div>
          <div className="rxsym">℞</div>
          <ol>{rx.items.map((i) => {
            const d = parseDose(i.dose);
            return <li key={i.id}><b>{i.brandText}</b> <span style={{ color: "#555" }}>({i.genericName})</span><br /><span className="bn">{i.dose} — {d ? doseInstructionBn(d, i.timing, i.durationDays) : ""}</span>{i.note ? <div className="bn">{i.note}</div> : null}</li>;
          })}</ol>
          {rx.advice && <><h4>Advice · উপদেশ</h4><ul className="bn" style={{ paddingLeft: 16, margin: 0 }}>{rx.advice.split("\n").filter(Boolean).map((a) => <li key={a}>{a}</li>)}</ul></>}
          {rx.followUpDate && <><h4>Follow-up · আবার আসবেন</h4><div>{new Date(rx.followUpDate).toLocaleDateString("en-GB")}</div></>}
          <div className="sign">______________________<br />{lh.profile?.nameEn || lh.doctorName}</div>
        </div>
      </div>
      {lh.profile?.letterhead?.footer && <div className="lh-footer">{lh.profile.letterhead.footer}</div>}
      <footer>
        <span className="bn">এই প্রেসক্রিপশন {p.phone.replace("+88", "")} নম্বরে জমা আছে। এই নম্বর দিয়ে লগইন করে সব প্রেসক্রিপশন দেখুন।</span>
        {real ? <span className="verify"><span>Scan to verify<br />Pharmus</span><QrSvg text={verifyUrl(rx.id)} size={58} /></span> : <span>Pharmus</span>}
      </footer>
    </div>
  );
}

/** Letterhead for a chamber (or the doctor's first chamber). */
export const letterheadOf = (store: Store, chamberId?: string): Letterhead => {
  const chambers = store.practice("chamber");
  return {
    profile: store.practice("profile")[0],
    chambers: chambers.filter((c) => c.active !== false),
    chamber: (chamberId ? store.practiceOne("chamber", chamberId) : undefined) ?? chambers.find((c) => c.id === store.meta.prefs?.chamberId) ?? chambers[0],
    doctorName: store.meta.session?.user.name ?? "",
  };
};
