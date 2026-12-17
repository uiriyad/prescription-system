import { useEffect, useState } from "react";
import { useApp, useSyncState } from "./lib/context";
import { Login } from "./components/Login";
import { PatientPanel } from "./components/PatientPanel";
import { RxPad } from "./components/RxPad";
import { SummaryPanel } from "./components/SummaryPanel";
import { ageText } from "./components/PatientPanel";
import type { Draft } from "./lib/actions";

export function App() {
  const { store, sync } = useApp();
  const session = store.meta.session;
  const [patientId, setPatientId] = useState<string | null>(null);
  const [seed, setSeed] = useState<{ draft: Draft; key: number } | null>(null);

  useEffect(() => { if (session) { sync.start(); return () => sync.stop(); } }, [session?.token]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") { e.preventDefault(); setPatientId(null); } };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, []);
  if (!session) return <Login />;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><img src={`${import.meta.env.BASE_URL}pharmus-mark.svg`} alt="" />Pharmus</div>
        <div className="grow" />
        <SyncPill />
        <span className="muted">{session.user.name}</span>
        <button className="btn small ghost" onClick={() => store.setMeta({ session: null })}>Log out</button>
      </header>
      <div className="main2">
        <aside className="col left">
          {patientId && store.get("patients", patientId)
            ? <PatientContext patientId={patientId} onChange={() => setPatientId(null)} onRepeat={(draft) => setSeed({ draft, key: Date.now() })} />
            : <PatientPanel selected={patientId} onSelect={(id) => { setPatientId(id); setSeed(null); }} />}
        </aside>
        <main className="col center">
          {patientId
            ? <RxPad key={patientId + (seed?.key ?? "")} patientId={patientId} initial={seed?.draft} />
            : <div className="empty"><div><img src={`${import.meta.env.BASE_URL}pharmus-mark.svg`} width={56} alt="" style={{ opacity: .9 }} /><p>Type the patient's mobile number on the left to start.</p><p className="small">Keyboard: <b>Ctrl+P</b> change patient · <b>Ctrl+K</b> add medicine · <b>Ctrl+Enter</b> save &amp; print</p></div></div>}
        </main>
      </div>
    </div>
  );
}

function SyncPill() {
  const { store, sync } = useApp();
  const st = useSyncState();
  const pending = store.pendingCount();
  const failed = store.failed().length;
  if (st.error === "SESSION_EXPIRED") return <button className="pill warn" onClick={() => store.setMeta({ session: null })}><span className="dot" />Session expired · log in again</button>;
  const cls = failed ? "pill warn" : st.online ? "pill" : "pill off";
  const label = failed ? `${failed} not saved on server` : !st.online ? `Offline${pending ? ` · ${pending} waiting` : ""}` : st.syncing ? "Syncing…" : pending ? `${pending} waiting` : "Synced";
  return <button className={cls} style={{ border: 0, cursor: "pointer" }} title="Sync now" onClick={() => sync.run()}><span className="dot" />{label}</button>;
}

function PatientContext({ patientId, onChange, onRepeat }: { patientId: string; onChange: () => void; onRepeat: (d: Draft) => void }) {
  const { store } = useApp();
  const p = store.get("patients", patientId)!;
  return (
    <div className="stack">
      <div className="pt-card">
        <div className="row"><h2 className="grow">{p.name}</h2><button className="btn small" onClick={onChange} title="Ctrl+P">Change</button></div>
        <div className="muted small">{ageText(p)} · {p.gender} · {p.phone.replace("+88", "")}</div>
      </div>
      <SummaryPanel patientId={patientId} onRepeat={onRepeat} />
    </div>
  );
}
