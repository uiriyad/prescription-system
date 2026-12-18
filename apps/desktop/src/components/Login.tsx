import { useState } from "react";
import { api } from "../lib/api";
import { useApp } from "../lib/context";

export function Login() {
  const { store } = useApp();
  const [serverUrl, setServerUrl] = useState(store.meta.session?.serverUrl ?? import.meta.env.VITE_API_URL ?? (import.meta.env.VITE_DEMO ? "" : "http://localhost:4000"));
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const r = await api<{ token: string; user: { id: string; name: string; role: string }; permissions?: import("../lib/perm").Permissions }>(serverUrl, "/auth/staff/login", { body: { phone, password } });
      if (r.user.role !== "doctor" && r.user.role !== "assistant") throw new Error("This app is for doctors and assistants");
      await store.resetIfOtherUser(r.user.id);
      const deviceId = localStorage.getItem("pharmus.deviceId") ?? crypto.randomUUID();
      localStorage.setItem("pharmus.deviceId", deviceId);
      await store.setMeta({ session: { serverUrl, token: r.token, user: r.user, deviceId }, permissions: r.permissions });
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="login">
      <div className="art">
        <div className="brand" style={{ color: "white" }}><img src={`${import.meta.env.BASE_URL}pharmus-mark.svg`} alt="" />Pharmus</div>
        <h1>Write a prescription in under a minute.<br /><span className="bn" style={{ color: "var(--c-primary)" }}>সহজে, দ্রুত, নিরাপদে।</span></h1>
        <ul>
          <li>Every patient's history from every Pharmus doctor, with their consent</li>
          <li>Allergy alerts before you print, even for combination medicines</li>
          <li>Works without internet: saves here first, uploads later</li>
          <li>38,000+ DGDA medicines with company names</li>
        </ul>
      </div>
      <div className="formside">
        <form className="stack lg" onSubmit={submit}>
          <div><h2 style={{ fontSize: "1.75rem" }}>Doctor login</h2><p className="muted" style={{ margin: ".25rem 0 0" }}>ডাক্তার ও সহকারী লগইন</p></div>
          <label>Mobile number · মোবাইল নম্বর<input autoFocus inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" /></label>
          <label>Password · পাসওয়ার্ড<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          {error && <div className="alert">{error}</div>}
          <button className="btn green big" disabled={busy}>{busy ? "Logging in…" : "Log in"}</button>
          {import.meta.env.VITE_DEMO && <div className="info small">Demo: doctor <b>01700000001</b>, password <b>demo1234</b>. Sample data only.</div>}
          <details><summary className="small muted">Server</summary><input value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} /></details>
        </form>
      </div>
    </div>
  );
}
