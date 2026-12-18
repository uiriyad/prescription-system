import { useEffect, useState } from "react";
import { api } from "./api";

type Result = { valid: false } | {
  valid: true; issuedAt: string;
  doctor: { name: string; degrees: string | null; bmdcNo: string | null; bmdcVerified: boolean };
  patient: { initials: string; ageYears: number | null; gender: string };
  items: { brandText: string; dose: string; durationDays: number | null }[];
};

/** Public page behind the QR on a printed prescription: a pharmacist checks it is real. Shows no patient name. */
export function Verify({ id }: { id: string }) {
  const [r, setR] = useState<Result | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { api<Result>(`/verify/${id}`).then(setR, (e) => setErr((e as Error).message)); }, [id]);
  return (
    <>
      <div className="hero"><div className="wrap"><div className="top"><div className="brand"><img src="/pharmus-mark.svg" alt="" />Pharmus</div></div>
        <h1 style={{ margin: "18px 0 0", fontSize: 24 }}>প্রেসক্রিপশন যাচাই · Verify prescription</h1></div></div>
      <div className="wrap" style={{ paddingTop: 16 }}>
        {!r && !err && <div className="card">Checking…</div>}
        {err && <div className="card">{err}</div>}
        {r && !r.valid && <div className="card" style={{ borderLeft: "6px solid #D92D20" }}><h2 style={{ color: "#D92D20", margin: 0 }}>✕ পাওয়া যায়নি · Not found</h2><p>This prescription is not in Pharmus. Do not dispense without checking with the doctor.</p></div>}
        {r && r.valid && (
          <div className="card" style={{ borderLeft: "6px solid #8CC63F" }}>
            <h2 style={{ color: "#3E6B12", margin: 0 }}>✓ আসল প্রেসক্রিপশন · Genuine</h2>
            <p style={{ margin: "8px 0 16px" }}>Issued {new Date(r.issuedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</p>
            <div><b>{r.doctor.name}</b>{r.doctor.degrees ? `, ${r.doctor.degrees}` : ""}</div>
            {r.doctor.bmdcNo && <div>BMDC {r.doctor.bmdcNo} {r.doctor.bmdcVerified ? "· verified ✓" : "· not yet verified"}</div>}
            <div style={{ marginTop: 8 }}>Patient: {r.patient.initials} · {r.patient.ageYears ?? "?"}y · {r.patient.gender}</div>
            <ol style={{ marginTop: 12 }}>{r.items.map((i, n) => <li key={n}><b>{i.brandText}</b> — {i.dose}{i.durationDays ? ` × ${i.durationDays} days` : " (continue)"}</li>)}</ol>
            <p className="muted" style={{ fontSize: 13 }}>Match the medicines with the paper. The patient's name is hidden for privacy.</p>
          </div>
        )}
      </div>
    </>
  );
}
