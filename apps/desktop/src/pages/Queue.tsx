import { useEffect, useState } from "react";
import { useApp } from "../lib/context";
import { addVisit, feeFor, today, updateVisit } from "../lib/actions";
import { todaysVisits } from "../lib/insights";
import { fmtDate, go, minutesSince, money, num, t, useRoute } from "../lib/ui";
import type { Patient, Visit, VisitType } from "../lib/types";
import { Icon } from "../components/Icon";
import { Dialog, Empty, PageHead, PatientPicker, toast, useChamber } from "../components/Kit";
import { ageText } from "../components/PatientPanel";
import { docFor, sendSms, smsText, startVideo } from "../lib/extras";
import { can, isDoctor as isDoc } from "../lib/perm";
import { savePractice } from "../lib/actions";

export const typeLabel = (x: VisitType) => (x === "new" ? t("New", "নতুন") : x === "report" ? t("Report", "রিপোর্ট") : t("Follow-up", "ফলো-আপ"));

export function Queue() {
  const { store } = useApp();
  const route = useRoute();
  const { chambers } = useChamber();
  const [adding, setAdding] = useState<string | null>(route.query.get("new") ? (chambers[0]?.id ?? null) : null);
  const [pay, setPay] = useState<Visit | null>(null);
  const [vitals, setVitals] = useState<Visit | null>(null);
  const [video, setVideo] = useState<Visit | null>(null);
  const all = todaysVisits(store);
  const waiting = all.filter((v) => v.status === "waiting").length, consult = all.filter((v) => v.status === "consult").length;
  // Chambers with patients today first; the others stay visible so a walk-in can be added anywhere.
  const shown = [...chambers].sort((a, b) => all.filter((v) => v.chamberId === b.id).length - all.filter((v) => v.chamberId === a.id).length);
  return (
    <>
      <PageHead title={t("Serial & queue", "সিরিয়াল ও লাইন")} sub={<>{fmtDate(new Date(), { weekday: "long", day: "numeric", month: "long" })} · <b>{num(all.length)}</b> {t("total", "মোট")} · <b style={{ color: "var(--c-orange-ink)" }}>{num(waiting)}</b> {t("waiting", "অপেক্ষায়")} · <b style={{ color: "var(--c-pine)" }}>{num(consult)}</b> {t("with doctor", "ডাক্তারের কাছে")}</>}>
        <a className="btn" href="#/display" target="_blank" rel="noreferrer" title={t("Show serial numbers on a TV in the waiting room", "ওয়েটিং রুমের টিভিতে সিরিয়াল দেখান")}><Icon name="tv" />{t("TV display", "টিভি ডিসপ্লে")}</a>
        {can(store, "serial") && <button className="btn primary" onClick={() => setAdding(chambers[0]?.id ?? "")}><Icon name="plus" />{t("Add patient", "রোগী যোগ")}</button>}
      </PageHead>
      <div className="page-body">
        {chambers.length === 0 && <div className="card"><Empty title={t("Add a chamber first", "আগে চেম্বার যোগ করুন")}>{t("Fees and serials are kept per chamber.", "ফি ও সিরিয়াল চেম্বার অনুযায়ী থাকে।")} <a href="#/chambers">{t("Add chamber", "চেম্বার যোগ")}</a></Empty></div>}
        <div className="qcols">
          {shown.map((c) => {
            const list = all.filter((v) => v.chamberId === c.id);
            return (
              <section key={c.id} className="card flat">
                <div className="qcol-head"><span className="dot" style={{ background: c.color ?? "#8CC63F" }} /><h3 className="grow" style={{ fontSize: "1.125rem" }}>{c.name}{c.area ? `, ${c.area}` : ""}</h3>
                  <span className="tag">{num(list.length)} {t("today", "আজ")}</span>
                  {can(store, "serial") && <button className="btn small" onClick={() => setAdding(c.id)}><Icon name="plus" size={16} />{t("Add", "যোগ")}</button>}</div>
                {list.length === 0 && <div className="small muted" style={{ padding: "1.25rem" }}>{t("No patients in this chamber today.", "আজ এই চেম্বারে কোনো রোগী নেই।")}</div>}
                {list.map((v) => <Row key={v.id} v={v} onPay={() => setPay(v)} onVitals={() => setVitals(v)} />)}
              </section>
            );
          })}
        </div>
      </div>
      {adding !== null && <AddVisit chamberId={adding} onClose={() => setAdding(null)} />}
      {pay && <PayDialog v={pay} onClose={() => setPay(null)} />}
      {vitals && <VitalsDialog v={vitals} onClose={() => setVitals(null)} />}
      {video && <VideoDialog v={video} onClose={() => setVideo(null)} />}
    </>
  );

  function Row({ v, onPay, onVitals }: { v: Visit; onPay: () => void; onVitals: () => void }) {
    const p = store.get("patients", v.patientId);
    const allergies = store.allergiesOf(v.patientId);
    const isDoctor = store.meta.session?.user.role === "doctor";
    const call = async () => { await updateVisit(store, v, { status: "consult", calledAt: new Date().toISOString() }); if (isDoctor) go(`/rx?patient=${v.patientId}&visit=${v.id}`); };
    return (
      <div className={"qitem " + v.status}>
        <span className="serial">{num(v.serial)}</span>
        <div className="stack" style={{ gap: ".25rem" }}>
          <div className="row wrap"><span className="name">{p?.name}</span><span className="small muted">{p ? ageText(p) : ""}</span>
            <span className="tag">{typeLabel(v.type)}</span>
            {v.source === "online" && <span className="tag blue">{t("Booked online", "অনলাইনে বুক")}</span>}
            {v.videoUrl && <span className="tag green"><Icon name="video" size={14} />{t("Video", "ভিডিও")}</span>}
            {allergies.length > 0 && <span className="tag red"><Icon name="alert" size={14} />{allergies.map((a) => a.genericName).join(", ")}</span>}</div>
          <div className="small muted">
            {v.status === "waiting" && <>{t("Waiting", "অপেক্ষায়")} {num(minutesSince(v.checkedInAt))} {t("min", "মিনিট")}</>}
            {v.status === "consult" && <b style={{ color: "var(--c-pine)" }}>{t("With the doctor now", "এখন ডাক্তারের কাছে")}</b>}
            {v.status === "done" && <>{t("Done", "শেষ")}</>}
            {v.status === "cancelled" && <>{t("Cancelled", "বাতিল")}</>}
            {v.vitals && Object.keys(v.vitals).length > 0 && <> · BP {v.vitals.bpSystolic ?? "–"}/{v.vitals.bpDiastolic ?? "–"}{v.vitals.pulse ? ` · ${t("Pulse", "পালস")} ${v.vitals.pulse}` : ""}{v.vitals.rbs ? ` · ${t("Sugar", "সুগার")} ${v.vitals.rbs}` : ""}{v.vitals.weightKg ? ` · ${v.vitals.weightKg} kg` : ""}</>}
            {v.readyBy && <> · {t("by", "এন্ট্রি:")} {v.readyBy}</>}
          </div>
          <div className="row wrap" style={{ gap: ".75rem" }}>
            {!can(store, "fees") ? null : v.fee > v.paid ? <button className="linkbtn" onClick={onPay}>{t("Take fee", "ফি নিন")} {money(v.fee - v.paid)}</button>
              : <span className="small" style={{ color: "var(--c-pine)", fontWeight: 600 }}>{v.fee ? `${t("Paid", "পরিশোধ")} ${money(v.paid)}${v.payMethod ? ` · ${v.payMethod}` : ""}` : t("No fee", "ফি নেই")}</span>}
            {v.status !== "done" && v.status !== "cancelled" && can(store, "vitals") && <button className="linkbtn" onClick={onVitals}>{t("BP, sugar, pulse", "বিপি, সুগার, পালস")}</button>}
            {can(store, "history") && <a className="linkbtn" href={`#/patients/${v.patientId}`}>{t("History", "ইতিহাস")}</a>}
            {p && v.status !== "done" && v.status !== "cancelled" && can(store, "sms") && <button className="linkbtn" onClick={async () => {
              try { await sendSms(store, p.phone, smsText.serial(docFor(store, v.chamberId), v.serial, fmtDate(v.date), v.time), "serial", p.id); toast(t("Serial sent by SMS", "সিরিয়াল SMS এ পাঠানো হয়েছে")); } catch (e) { toast((e as Error).message); }
            }}>{t("SMS serial", "সিরিয়াল SMS")}</button>}
            {p && v.status !== "done" && v.status !== "cancelled" && isDoc(store) && <button className="linkbtn" onClick={() => setVideo(v)}>{t("Video call", "ভিডিও কল")}</button>}
          </div>
        </div>
        <div className="qactions">
          {v.status === "waiting" && <button className="btn primary" onClick={call}>{t("Call in", "ডাকুন")}</button>}
          {v.status === "consult" && isDoctor && <button className="btn green" onClick={() => go(`/rx?patient=${v.patientId}&visit=${v.id}`)}>{t("Write Rx", "Rx লিখুন")}</button>}
          {v.status === "done" && v.prescriptionId && can(store, "history") && <a className="btn small" href={`#/prescriptions/${v.prescriptionId}`}>{t("View Rx", "Rx দেখুন")}</a>}
          {(v.status === "waiting" || v.status === "consult") && <button className="btn small ghost" onClick={() => updateVisit(store, v, { status: v.status === "consult" ? "done" : "cancelled", doneAt: new Date().toISOString() })}>
            {v.status === "consult" ? t("Mark done", "শেষ") : t("Remove", "সরান")}</button>}
        </div>
      </div>
    );
  }
}

/** Add a walk-in to today's queue. The fee comes from the chamber, with its free follow-up rule. */
function AddVisit({ chamberId, onClose }: { chamberId: string; onClose: () => void }) {
  const { store } = useApp();
  const { chambers } = useChamber();
  const [cid, setCid] = useState(chamberId || chambers[0]?.id || "");
  const [patient, setPatient] = useState<Patient | null>(null);
  const [type, setType] = useState<VisitType>("new");
  const [paid, setPaid] = useState(true);
  const [smsOn, setSmsOn] = useState(false);
  const [vit, setVit] = useState<Record<string, string>>({});
  const chamber = store.practiceOne("chamber", cid);
  useEffect(() => { if (patient) setType(store.practice("visit").some((v) => v.patientId === patient.id && v.status === "done") ? "followUp" : "new"); }, [patient?.id]);
  const { fee, free } = patient ? feeFor(store, chamber, patient.id, type) : { fee: 0, free: false };
  const save = async () => {
    if (!patient || !cid) return;
    const added = await addVisit(store, { chamberId: cid, patientId: patient.id, type, paid: can(store, "fees") && paid ? fee : 0 });
    const vitals = toVitals(vit);
    // The doctor gets a notification when an assistant checks a patient in.
    const v = isDoc(store) && !Object.keys(vitals).length ? added
      : await savePractice(store, "visit", { ...added, ...(Object.keys(vitals).length ? { vitals } : {}), ...(isDoc(store) ? {} : { readyAt: new Date().toISOString(), readyBy: store.meta.session?.user.name }) });
    toast(`${patient.name} · ${t("serial", "সিরিয়াল")} ${num(v.serial)}`);
    if (smsOn) sendSms(store, patient.phone, smsText.serial(docFor(store, cid), v.serial, fmtDate(v.date)), "serial", patient.id).catch((e) => toast((e as Error).message));
    onClose();
  };
  return (
    <Dialog title={t("Add patient to today's queue", "আজকের লাইনে রোগী যোগ")} onClose={onClose}
      foot={<><button className="btn" onClick={onClose}>{t("Cancel", "বাতিল")}</button><button className="btn primary" disabled={!patient || !cid} onClick={save}>{t("Add to queue", "লাইনে যোগ করুন")}</button></>}>
      <label>{t("Chamber", "চেম্বার")}<select value={cid} onChange={(e) => setCid(e.target.value)}>{chambers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      {!patient ? <PatientPicker onPick={setPatient} /> : (
        <div className="card row" style={{ background: "var(--c-green-soft)" }}><b className="grow">{patient.name}</b><span className="small muted">{ageText(patient)}</span><button className="btn small" onClick={() => setPatient(null)}>{t("Change", "বদলান")}</button></div>
      )}
      {patient && <>
        <div><div className="section-title">{t("Visit type", "ভিজিটের ধরন")}</div>
          <div className="seg">{(["new", "followUp", "report"] as VisitType[]).map((x) => <button key={x} className={type === x ? "on" : ""} onClick={() => setType(x)}>{typeLabel(x)}</button>)}</div></div>
        <div className="row"><div className="grow"><div className="section-title">{t("Fee", "ফি")}</div><b style={{ fontSize: "1.5rem" }}>{money(fee)}</b> {free && <span className="tag green">{t("Free follow-up", "ফ্রি ফলো-আপ")} ({num(chamber!.freeFollowUpDays)} {t("days", "দিন")})</span>}</div>
          {fee > 0 && can(store, "fees") && <label className="row" style={{ margin: 0, gap: ".5rem" }}><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} style={{ width: "1.25rem", minHeight: "1.25rem" }} />{t("Paid now", "এখন দিয়েছেন")}</label>}</div>
        {can(store, "vitals") && <div><div className="section-title">{t("BP, sugar, pulse (if taken)", "বিপি, সুগার, পালস (মাপা হলে)")}</div><VitalsFields vals={vit} set={setVit} /></div>}
        {can(store, "sms") && <label className="row" style={{ margin: 0, gap: ".5rem" }}><input type="checkbox" checked={smsOn} onChange={(e) => setSmsOn(e.target.checked)} style={{ width: "1.25rem", minHeight: "1.25rem" }} />{t("Send the serial number by SMS", "সিরিয়াল নম্বর SMS এ পাঠান")}</label>}
      </>}
    </Dialog>
  );
}

function PayDialog({ v, onClose }: { v: Visit; onClose: () => void }) {
  const { store } = useApp();
  const [amount, setAmount] = useState(String(v.fee - v.paid));
  const [method, setMethod] = useState<NonNullable<Visit["payMethod"]>>("cash");
  return (
    <Dialog title={t("Take fee", "ফি নিন")} onClose={onClose}
      foot={<><button className="btn" onClick={onClose}>{t("Cancel", "বাতিল")}</button><button className="btn primary" onClick={async () => { await updateVisit(store, v, { paid: v.paid + Number(amount || 0), payMethod: method }); toast(t("Payment recorded", "পেমেন্ট সেভ হয়েছে")); onClose(); }}>{t("Save payment", "পেমেন্ট সেভ")}</button></>}>
      <div className="muted">{store.get("patients", v.patientId)?.name} · {t("fee", "ফি")} {money(v.fee)}</div>
      <label>{t("Amount (৳)", "টাকা (৳)")}<input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} autoFocus /></label>
      <div className="seg">{(["cash", "bkash", "nagad", "card"] as const).map((m) => <button key={m} className={method === m ? "on" : ""} onClick={() => setMethod(m)}>{m === "cash" ? t("Cash", "নগদ") : m === "bkash" ? "bKash" : m === "nagad" ? "Nagad" : t("Card", "কার্ড")}</button>)}</div>
      <button className="btn small ghost" onClick={async () => { await updateVisit(store, v, { fee: v.paid }); onClose(); }}>{t("Waive the rest (free)", "বাকিটা মাফ করুন")}</button>
    </Dialog>
  );
}

/** The assistant can take BP and weight before the patient goes in; they show up in the prescription. */
function VitalsDialog({ v, onClose }: { v: Visit; onClose: () => void }) {
  const { store } = useApp();
  const [vals, setVals] = useState<Record<string, string>>(Object.fromEntries(Object.entries(v.vitals ?? {}).map(([k, x]) => [k, String(x)])));
  const save = async () => {
    const vitals = toVitals(vals);
    await updateVisit(store, v, { vitals, ...(isDoc(store) ? {} : { readyAt: new Date().toISOString(), readyBy: store.meta.session?.user.name, seenByDoctorAt: undefined }) });
    if (!isDoc(store)) toast(t("Sent to the doctor", "ডাক্তারের কাছে পাঠানো হয়েছে"));
    onClose();
  };
  return (
    <Dialog title={`${t("Vitals", "ভাইটালস")} · ${store.get("patients", v.patientId)?.name ?? ""}`} onClose={onClose}
      foot={<><button className="btn" onClick={onClose}>{t("Cancel", "বাতিল")}</button><button className="btn primary" onClick={save}>{t("Save", "সেভ")}</button></>}>
      <VitalsFields vals={vals} set={setVals} />
    </Dialog>
  );
}

const VITAL_FIELDS = (): [string, string][] => [["bpSystolic", t("BP upper (systolic)", "বিপি উপরের")], ["bpDiastolic", t("BP lower (diastolic)", "বিপি নিচের")], ["pulse", t("Pulse /min", "পালস /মিনিট")], ["rbs", t("Blood sugar mmol/L", "ডায়াবেটিস/সুগার mmol/L")], ["weightKg", t("Weight kg", "ওজন কেজি")], ["tempF", t("Temp °F", "তাপমাত্রা °F")], ["spo2", "SpO₂ %"]];
const toVitals = (vals: Record<string, string>) => {
  const out: Record<string, number> = {};
  for (const [k, x] of Object.entries(vals)) if (x && !Number.isNaN(Number(x))) out[k] = Number(x);
  return out;
};
function VitalsFields({ vals, set }: { vals: Record<string, string>; set: (v: Record<string, string>) => void }) {
  return <div className="grid2">{VITAL_FIELDS().map(([k, l]) => <label key={k}>{l}<input inputMode="decimal" value={vals[k] ?? ""} onChange={(e) => set({ ...vals, [k]: e.target.value.replace(/[^\d.]/g, "") })} /></label>)}</div>;
}

/** Full-screen serial board for a TV in the waiting room. Opens in its own window. */
export function QueueDisplay() {
  const { store, sync } = useApp();
  const [, tick] = useState(0);
  useEffect(() => { sync.start(10_000); const i = setInterval(() => tick((x) => x + 1), 5000); return () => { clearInterval(i); sync.stop(); }; }, []);
  const { chambers } = useChamber();
  const visits = todaysVisits(store);
  const active = chambers.filter((c) => visits.some((v) => v.chamberId === c.id));
  return (
    <div className="display">
      <div className="row" style={{ fontSize: "3vh" }}><b className="grow">{store.practice("profile")[0]?.nameEn ?? ""}</b><span>{fmtDate(today(), { weekday: "long", day: "numeric", month: "long" })}</span>
        <button className="btn small ghost" style={{ color: "white" }} onClick={() => go("/queue")}>✕</button></div>
      <div className="boards">
        {(active.length ? active : chambers.slice(0, 1)).map((c) => {
          const list = visits.filter((v) => v.chamberId === c.id);
          const now = list.find((v) => v.status === "consult");
          const next = list.filter((v) => v.status === "waiting").slice(0, 3);
          return (
            <div key={c.id} className="board">
              <div style={{ fontSize: "3.2vh", opacity: .8 }}>{c.name}</div>
              <div style={{ fontSize: "3vh", marginTop: "2vh" }} className="bn">এখন চলছে · Now serving</div>
              <div className="big">{now ? num(now.serial) : "—"}</div>
              <div style={{ fontSize: "3vh", marginTop: "2vh", opacity: .85 }} className="bn">পরবর্তী · Next: {next.map((v) => num(v.serial)).join(", ") || "—"}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Video consult: a private room link for this visit. Open it here, and send it to the patient by SMS or WhatsApp. */
export function VideoDialog({ v, onClose }: { v: Visit; onClose: () => void }) {
  const { store } = useApp();
  const p = store.get("patients", v.patientId);
  const [url, setUrl] = useState(v.videoUrl ?? "");
  useEffect(() => { if (!url) void startVideo(store, v).then(setUrl); }, []);
  if (!p) return null;
  const msg = smsText.video(docFor(store, v.chamberId), url, v.time);
  return (
    <Dialog title={`${t("Video consult", "ভিডিও কনসাল্ট")} · ${p.name}`} onClose={onClose} foot={<>
      <a className="btn" href={`https://wa.me/${p.phone.replace("+", "")}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer"><Icon name="whatsapp" />WhatsApp</a>
      <button className="btn" disabled={!url} onClick={async () => { try { await sendSms(store, p.phone, msg, "video", p.id); toast(t("Link sent by SMS", "লিংক SMS এ পাঠানো হয়েছে")); } catch (e) { toast((e as Error).message); } }}><Icon name="message" />{t("Send link by SMS", "লিংক SMS এ পাঠান")}</button>
      <a className="btn green" href={url} target="_blank" rel="noreferrer" onClick={() => updateVisit(store, v, { status: "consult", calledAt: new Date().toISOString() })}><Icon name="video" />{t("Start video call", "ভিডিও কল শুরু")}</a>
    </>}>
      <div className="stack">
        <div className="small muted">{t("A private room for this visit. The patient opens the link on their phone; no app or account needed.", "এই ভিজিটের জন্য আলাদা রুম। রোগী ফোনে লিংক খুললেই হবে, কোনো অ্যাপ বা অ্যাকাউন্ট লাগবে না।")}</div>
        <div className="row" style={{ gap: ".5rem" }}><input readOnly value={url} className="grow" onFocus={(e) => e.target.select()} />
          <button className="btn small" onClick={async () => { await navigator.clipboard.writeText(url); toast(t("Link copied", "লিংক কপি হয়েছে")); }}><Icon name="link" size={14} />{t("Copy", "কপি")}</button></div>
        <div className="small muted">{t("After the call, write the prescription as usual. Tap SMS on the prescription to send it.", "কল শেষে যথারীতি প্রেসক্রিপশন লিখুন। প্রেসক্রিপশনের SMS বোতামে চাপ দিয়ে পাঠিয়ে দিন।")}</div>
      </div>
    </Dialog>
  );
}
