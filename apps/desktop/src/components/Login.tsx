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
      const r = await api<{ token: string; user: { id: string; name: string; role: string } }>(serverUrl, "/auth/staff/login", { body: { phone, password } });
      if (r.user.role !== "doctor" && r.user.role !== "assistant") throw new Error("This app is for doctors and assistants");
      await store.resetIfOtherUser(r.user.id);
      const deviceId = localStorage.getItem("pharmus.deviceId") ?? crypto.randomUUID();
      localStorage.setItem("pharmus.deviceId", deviceId);
      await store.setMeta({ session: { serverUrl, token: r.token, user: r.user, deviceId } });
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="login">
      <form className="card stack" onSubmit={submit}>
        <div className="brand"><img src={`${import.meta.env.BASE_URL}pharmus-mark.svg`} alt="" />Pharmus</div>
        <p className="muted" style={{ margin: 0 }}>Doctor login. After the first login the app works offline.</p>
        <label>Mobile number<input autoFocus value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <details><summary className="small muted">Server</summary><input value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} /></details>
        {import.meta.env.VITE_DEMO && <div className="small muted">Demo: doctor 01700000001 or 01700000002, password demo1234. Sample data only.</div>}
        {error && <div className="alert">{error}</div>}
        <button className="btn primary" disabled={busy}>{busy ? "Logging in…" : "Log in"}</button>
      </form>
    </div>
  );
}
