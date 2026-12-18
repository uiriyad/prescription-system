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

export type Letterhead = { profile?: Profile; chamber?: Chamber; doctorName: string };
export const printPrescription = (rx: Prescription, p: Patient, lh: Letterhead) => printNode(<RxPrint rx={rx} p={p} lh={lh} />);

export function QrSvg({ text, size = 64 }: { text: string; size?: number }) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.modules.get(x, y)) d += `M${x} ${y}h1v1h-1z`;
  return <svg width={size} height={size} viewBox={`-1 -1 ${n + 2} ${n + 2}`} shapeRendering="crispEdges" aria-label="QR code"><rect x={-1} y={-1} width={n + 2} height={n + 2} fill="#fff" /><path d={d} fill="#000" /></svg>;
}

/** Letterhead used by prescriptions, certificates and referral letters. On a pre-printed pad only the space is kept. */
export function Head({ lh }: { lh: Letterhead }) {
  const pf = lh.profile;
  if (pf?.padMode === "pad") return <div style={{ height: `${pf.padTopMm ?? 40}mm` }} />;
  return (
    <div className="head" style={{ ["--hc" as string]: pf?.headerColor ?? "#2F5410" }}>
      <div>
        <div className="dn">{pf?.nameEn || lh.doctorName}</div>
        {pf?.degrees && <div><b>{pf.degrees}</b></div>}
        {pf?.designation && <div>{pf.designation}</div>}
        {pf?.bmdcNo && <div>BMDC Reg. No: {pf.bmdcNo}</div>}
      </div>
      {pf?.nameBn && <div className="bn" style={{ textAlign: "center", alignSelf: "center" }}><div className="dn">{pf.nameBn}</div></div>}
      <div style={{ textAlign: "right" }}>
        {lh.chamber ? <><b>{lh.chamber.name}</b><div>{lh.chamber.address}</div><div>{lh.chamber.schedule}</div>{lh.chamber.phone && <div>☎ {lh.chamber.phone}</div>}</> : pf?.phone && <div>☎ {pf.phone}</div>}
      </div>
    </div>
  );
}

export function RxPrint({ rx, p, lh }: { rx: Prescription; p: Patient; lh: Letterhead }) {
  const v = rx.vitals;
  const real = rx.id !== "preview";
  return (
    <div className="rx-print">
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
    chamber: (chamberId ? store.practiceOne("chamber", chamberId) : undefined) ?? chambers.find((c) => c.id === store.meta.prefs?.chamberId) ?? chambers[0],
    doctorName: store.meta.session?.user.name ?? "",
  };
};
