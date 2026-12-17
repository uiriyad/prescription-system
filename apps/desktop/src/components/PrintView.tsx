import { createRoot } from "react-dom/client";
import { doseInstructionBn, parseDose } from "@rx/shared";
import type { Patient, Prescription } from "../lib/types";
import { ageText } from "./PatientPanel";

/** Renders the prescription into the hidden #print element and opens the print dialog. */
export function printPrescription(rx: Prescription, p: Patient, doctorName: string) {
  let el = document.getElementById("print");
  if (!el) { el = document.createElement("div"); el.id = "print"; document.body.appendChild(el); }
  const root = createRoot(el);
  root.render(<RxPrint rx={rx} p={p} doctorName={doctorName} />);
  setTimeout(() => { window.print(); root.unmount(); }, 150);
}

export function RxPrint({ rx, p, doctorName }: { rx: Prescription; p: Patient; doctorName: string }) {
  const v = rx.vitals;
  return (
    <div className="rx-print">
      <header>
        <div><div style={{ fontSize: 18, fontWeight: 700 }}>{doctorName}</div></div>
        <div style={{ textAlign: "right" }}><img src={`${import.meta.env.BASE_URL}pharmus-mark.svg`} width={28} alt="" /></div>
      </header>
      <div className="ptline">
        <span><b>Name:</b> {p.name}</span><span><b>Age:</b> {ageText(p)}</span><span><b>Sex:</b> {p.gender}</span>
        <span><b>Date:</b> {new Date(rx.clientCreatedAt).toLocaleDateString("en-GB")}</span>
      </div>
      <div className="body">
        <div className="left">
          {rx.complaints && <><h4>Complaints</h4><div>{rx.complaints}</div></>}
          {Object.keys(v).length > 0 && <><h4>Examination</h4>
            {v.bpSystolic && <div>BP: {v.bpSystolic}/{v.bpDiastolic ?? "?"} mmHg</div>}
            {v.pulse && <div>Pulse: {v.pulse}/min</div>}{v.spo2 && <div>SpO₂: {v.spo2}%</div>}{v.weightKg && <div>Weight: {v.weightKg} kg</div>}{v.tempF && <div>Temp: {v.tempF} °F</div>}</>}
          {rx.diagnosis && <><h4>Diagnosis</h4><div>{rx.diagnosis}</div></>}
          {rx.tests.length > 0 && <><h4>Tests</h4><ul style={{ paddingLeft: 16 }}>{rx.tests.map((t) => <li key={t}>{t}</li>)}</ul></>}
        </div>
        <div>
          <div className="rxsym">℞</div>
          <ol>{rx.items.map((i) => {
            const d = parseDose(i.dose);
            return <li key={i.id}><b>{i.brandText}</b> <span style={{ color: "#555" }}>({i.genericName})</span><br /><span className="bn">{i.dose} — {d ? doseInstructionBn(d, i.timing, i.durationDays) : ""}</span></li>;
          })}</ol>
          {rx.advice && <><h4>Advice</h4><ul className="bn" style={{ paddingLeft: 16, margin: 0 }}>{rx.advice.split("\n").filter(Boolean).map((a) => <li key={a}>{a}</li>)}</ul></>}
          {rx.followUpDate && <><h4>Follow-up</h4><div>{new Date(rx.followUpDate).toLocaleDateString("en-GB")}</div></>}
        </div>
      </div>
      <footer><span>This prescription is saved to {p.phone.replace("+88", "")}. Log in with this number to see all your prescriptions.</span><span>Pharmus</span></footer>
    </div>
  );
}
