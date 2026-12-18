import { useEffect, useRef, useState } from "react";
import { useApp } from "../lib/context";
import { today, updateVisit } from "../lib/actions";
import { go, minutesSince, num, t } from "../lib/ui";
import type { Visit } from "../lib/types";
import { Icon } from "./Icon";
import { toast } from "./Kit";

/** Patients the assistant checked in (with BP, sugar, pulse) that the doctor has not opened yet, newest first. */
export function readyList(store: ReturnType<typeof useApp>["store"]) {
  return store.practice("visit")
    .filter((v) => v.date === today() && v.readyAt && !v.seenByDoctorAt && (v.status === "waiting" || v.status === "booked"))
    .sort((a, b) => (b.readyAt ?? "").localeCompare(a.readyAt ?? ""));
}

function beep() {
  try {
    const ctx = new AudioContext(); const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.value = 880; g.gain.setValueAtTime(.08, ctx.currentTime); g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + .35);
    o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + .35);
  } catch { /* no sound available */ }
}

/** Opens the prescription for a patient the assistant sent in. */
export async function openReady(store: ReturnType<typeof useApp>["store"], v: Visit) {
  await updateVisit(store, v, { status: "consult", calledAt: new Date().toISOString(), seenByDoctorAt: new Date().toISOString() });
  go(`/rx?patient=${v.patientId}&visit=${v.id}`);
}

/** Doctor's bell: a notification each time the assistant enters a patient. Click one to start writing. */
export function ReadyBell({ closed }: { closed: boolean }) {
  const { store } = useApp();
  const [open, setOpen] = useState(false);
  const list = readyList(store);
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    const ids = new Set(list.map((v) => v.id + v.readyAt));
    if (known.current) {
      const fresh = list.filter((v) => !known.current!.has(v.id + v.readyAt));
      if (fresh.length) {
        const p = store.get("patients", fresh[0]!.patientId);
        toast(`🔔 ${t("Ready", "প্রস্তুত")}: ${t("serial", "সিরিয়াল")} ${num(fresh[0]!.serial)} · ${p?.name ?? ""}${fresh[0]!.readyBy ? ` (${fresh[0]!.readyBy})` : ""}`);
        beep();
      }
    }
    known.current = ids;
  }, [list.map((v) => v.id + v.readyAt).join()]);
  return (
    <div className="bellwrap">
      <button className={"iconbtn bell" + (list.length ? " has" : "")} onClick={() => setOpen(!open)} title={t("Patients ready from your assistant", "সহকারীর পাঠানো রোগী")} aria-label={t("Notifications", "নোটিফিকেশন")}>
        <Icon name="bell" />{list.length > 0 && <span className="bell-n">{num(list.length)}</span>}
      </button>
      {open && <div className={"bell-panel" + (closed ? " closed" : "")} role="dialog">
        <div className="row" style={{ padding: ".75rem 1rem", borderBottom: "1px solid var(--line)" }}><b className="grow">{t("Ready for you", "আপনার জন্য প্রস্তুত")}</b><button className="iconbtn" onClick={() => setOpen(false)}><Icon name="x" size={16} /></button></div>
        {list.length === 0 ? <div className="small muted" style={{ padding: "1rem" }}>{t("No new patients from your assistant.", "সহকারী নতুন কোনো রোগী পাঠাননি।")}</div> : list.map((v) => {
          const p = store.get("patients", v.patientId); const x = v.vitals ?? {};
          return (
            <button key={v.id} className="bell-item" onClick={() => { setOpen(false); void openReady(store, v); }}>
              <span className="serial-s">{num(v.serial)}</span>
              <span className="grow">
                <b>{p?.name ?? "—"}</b> <span className="small muted">{p?.ageYears != null ? `${num(p.ageYears)}y` : ""}</span>
                <span className="small" style={{ display: "block" }}>
                  {x.bpSystolic ? `BP ${x.bpSystolic}/${x.bpDiastolic ?? "–"}` : ""}{x.pulse ? ` · ${t("Pulse", "পালস")} ${x.pulse}` : ""}{x.rbs ? ` · ${t("Sugar", "সুগার")} ${x.rbs}` : ""}{x.weightKg ? ` · ${x.weightKg} kg` : ""}
                  {!Object.keys(x).length && t("Checked in", "লাইনে যোগ হয়েছে")}
                </span>
                <span className="tiny muted">{v.readyBy} · {num(minutesSince(v.readyAt))} {t("min ago", "মিনিট আগে")}</span>
              </span>
              <span className="btn small green">{t("Write Rx", "Rx লিখুন")}</span>
            </button>);
        })}
      </div>}
    </div>
  );
}

/** On the doctor's Today screen: the patients the assistant has checked and sent in, ready to open. */
export function ReadyStrip() {
  const { store } = useApp();
  if (store.meta.session?.user.role !== "doctor") return null;
  const list = readyList(store);
  if (!list.length) return null;
  return (
    <section className="card ready-strip">
      <div className="card-head"><h3><Icon name="bell" size={18} /> {t("Ready for you", "আপনার জন্য প্রস্তুত")} <span className="tag green">{num(list.length)}</span></h3><span className="small muted">{t("Your assistant checked these patients", "সহকারী এই রোগীদের চেক করেছেন")}</span></div>
      {list.slice(0, 5).map((v) => {
        const p = store.get("patients", v.patientId); const x = v.vitals ?? {};
        return (
          <button key={v.id} className="bell-item" onClick={() => void openReady(store, v)}>
            <span className="serial-s">{num(v.serial)}</span>
            <span className="grow"><b>{p?.name ?? "—"}</b> <span className="small muted">{p?.ageYears != null ? `${num(p.ageYears)}y` : ""}</span>
              <span className="small" style={{ display: "block" }}>{x.bpSystolic ? `BP ${x.bpSystolic}/${x.bpDiastolic ?? "–"}` : ""}{x.pulse ? ` · ${t("Pulse", "পালস")} ${x.pulse}` : ""}{x.rbs ? ` · ${t("Sugar", "সুগার")} ${x.rbs}` : ""}</span>
              <span className="tiny muted">{v.readyBy} · {num(minutesSince(v.readyAt))} {t("min ago", "মিনিট আগে")}</span></span>
            <span className="btn small green">{t("Write Rx", "Rx লিখুন")}</span>
          </button>);
      })}
    </section>
  );
}
