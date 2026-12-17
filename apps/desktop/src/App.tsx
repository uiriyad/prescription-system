import { useEffect, useState } from "react";
import { useApp, useSyncState } from "./lib/context";
import { Login } from "./components/Login";
import { PatientPanel } from "./components/PatientPanel";
import { RxPad } from "./components/RxPad";
import { SummaryPanel } from "./components/SummaryPanel";
import type { Draft } from "./lib/actions";

export function App() {
  const { store, sync } = useApp();
  const session = store.meta.session;
  const [patientId, setPatientId] = useState<string | null>(null);
  const [seed, setSeed] = useState<{ draft: Draft; key: number } | null>(null);

  useEffect(() => { if (session) { sync.start(); return () => sync.stop(); } }, [session?.token]);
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
      <div className="main">
        <aside className="col left"><PatientPanel selected={patientId} onSelect={(id) => { setPatientId(id); setSeed(null); }} /></aside>
        <main className="col">
          {patientId
            ? <RxPad key={patientId + (seed?.key ?? "")} patientId={patientId} initial={seed?.draft} />
            : <div className="empty"><div><img src={`${import.meta.env.BASE_URL}pharmus-mark.svg`} width={56} alt="" style={{ opacity: .9 }} /><p>Type the patient's mobile number to start.</p><p className="small">Keyboard: <b>Ctrl+Enter</b> save &amp; print · <b>Ctrl+K</b> add medicine</p></div></div>}
        </main>
        <aside className="col right">{patientId && <SummaryPanel patientId={patientId} onRepeat={(draft) => setSeed({ draft, key: Date.now() })} />}</aside>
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
