import { useEffect, useState } from "react";
import { useApp } from "../lib/context";
import { api, Offline } from "../lib/api";
import { fmtDate, phoneText, t } from "../lib/ui";
import { Dialog, Empty, PageHead, toast } from "../components/Kit";
import { Icon } from "../components/Icon";

interface Member { id: string; name: string; phone: string; active: boolean; createdAt: string }

/** The doctor's assistants: each gets their own login and sees the doctor's queue, patients and reports, not money settings. */
export function Team() {
  const { store } = useApp();
  const s = store.meta.session!;
  const [members, setMembers] = useState<Member[] | null>(null);
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState(false);
  const [reset, setReset] = useState<Member | null>(null);
  const load = () => api<{ members: Member[] }>(s.serverUrl, "/team", { token: s.token })
    .then((r) => { setMembers(r.members); setErr(""); })
    .catch((e) => setErr(e instanceof Offline ? t("Managing the team needs internet.", "টিম ম্যানেজ করতে ইন্টারনেট লাগবে।") : (e as Error).message));
  useEffect(() => { void load(); }, []);
  const toggle = async (m: Member) => {
    try { await api(s.serverUrl, `/team/${m.id}`, { token: s.token, body: { active: !m.active } }); await load(); toast(m.active ? t("Login turned off", "লগইন বন্ধ করা হয়েছে") : t("Login turned on", "লগইন চালু হয়েছে")); }
    catch (e) { toast((e as Error).message); }
  };
  if (s.user.role !== "doctor") return <><PageHead title={t("Team", "টিম")} /><div className="page-body"><Empty title={t("Only the doctor manages the team", "শুধু ডাক্তার টিম ম্যানেজ করেন")} /></div></>;
  return (
    <>
      <PageHead title={t("Team", "টিম")} sub={t("Give each assistant their own login. They run the serial, the queue and reports; prescriptions and money stay with you.", "প্রতিটি সহকারীকে আলাদা লগইন দিন। তাঁরা সিরিয়াল, লাইন ও রিপোর্ট সামলাবেন; প্রেসক্রিপশন ও টাকার হিসাব আপনার কাছে থাকবে।")}>
        <button className="btn green" onClick={() => setAdding(true)}><Icon name="plus" />{t("Add assistant", "সহকারী যোগ করুন")}</button>
      </PageHead>
      <div className="page-body">
        {err && <div className="alert">{err}</div>}
        <div className="card flat">
          {!members ? <div className="muted">{t("Loading…", "লোড হচ্ছে…")}</div> : members.length === 0 ? <Empty title={t("No assistants yet", "এখনো কোনো সহকারী নেই")} /> : (
            <table className="tbl">
              <thead><tr><th>{t("Name", "নাম")}</th><th>{t("Mobile (login)", "মোবাইল (লগইন)")}</th><th>{t("Added", "যোগ হয়েছে")}</th><th>{t("Status", "অবস্থা")}</th><th /></tr></thead>
              <tbody>{members.map((m) => (
                <tr key={m.id}><td><b>{m.name}</b></td><td>{phoneText(m.phone)}</td><td className="small">{fmtDate(m.createdAt)}</td>
                  <td>{m.active ? <span className="tag green">{t("Active", "চালু")}</span> : <span className="tag">{t("Off", "বন্ধ")}</span>}</td>
                  <td className="right nowrap">
                    <button className="btn small" onClick={() => setReset(m)}>{t("New password", "নতুন পাসওয়ার্ড")}</button>
                    <button className="btn small" onClick={() => toggle(m)}>{m.active ? t("Turn off", "বন্ধ করুন") : t("Turn on", "চালু করুন")}</button>
                  </td></tr>
              ))}</tbody>
            </table>)}
        </div>
        <div className="grid3" style={{ marginTop: "1rem" }}>
          {[
            [t("Assistant can", "সহকারী পারবেন"), t("Serial and queue, appointments, add patients, vitals, take fees, lab reports, SMS, vaccines", "সিরিয়াল ও লাইন, অ্যাপয়েন্টমেন্ট, রোগী যোগ, ভাইটালস, ফি নেওয়া, ল্যাব রিপোর্ট, SMS, টিকা")],
            [t("Only you can", "শুধু আপনি পারবেন"), t("Write prescriptions, chambers and fees, settlement, letterhead, team", "প্রেসক্রিপশন লেখা, চেম্বার ও ফি, হিসাব মেলানো, প্যাড ডিজাইন, টিম")],
            [t("Every change is logged", "সব পরিবর্তন লেখা থাকে"), t("You can see who added a patient or took a fee.", "কে রোগী যোগ করেছেন বা ফি নিয়েছেন দেখা যায়।")],
          ].map(([h, b]) => <div key={h} className="card"><b>{h}</b><div className="small muted" style={{ marginTop: ".35rem" }}>{b}</div></div>)}
        </div>
      </div>
      {adding && <AddMember onClose={() => setAdding(false)} onDone={load} />}
      {reset && <ResetPassword m={reset} onClose={() => setReset(null)} />}
    </>
  );
}

function AddMember({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { store } = useApp();
  const s = store.meta.session!;
  const [name, setName] = useState(""), [phone, setPhone] = useState(""), [pw, setPw] = useState(""), [err, setErr] = useState("");
  async function save() {
    try { await api(s.serverUrl, "/team", { token: s.token, body: { name, phone, password: pw } }); toast(t("Assistant added", "সহকারী যোগ হয়েছে")); onDone(); onClose(); }
    catch (e) { setErr((e as Error).message); }
  }
  return (
    <Dialog title={t("Add assistant", "সহকারী যোগ করুন")} onClose={onClose} foot={<><button className="btn" onClick={onClose}>{t("Cancel", "বাতিল")}</button><button className="btn green" onClick={save} disabled={!name || !phone || pw.length < 6}>{t("Add", "যোগ করুন")}</button></>}>
      <div className="stack">
        <label>{t("Name", "নাম")}<input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>{t("Mobile number (used to log in)", "মোবাইল নম্বর (লগইনের জন্য)")}<input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" /></label>
        <label>{t("Password (at least 6 letters)", "পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)")}<input value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        {err && <div className="alert small">{err}</div>}
      </div>
    </Dialog>
  );
}

function ResetPassword({ m, onClose }: { m: Member; onClose: () => void }) {
  const { store } = useApp();
  const s = store.meta.session!;
  const [pw, setPw] = useState("");
  return (
    <Dialog title={`${t("New password", "নতুন পাসওয়ার্ড")} · ${m.name}`} onClose={onClose} foot={<button className="btn green" disabled={pw.length < 6} onClick={async () => {
      try { await api(s.serverUrl, `/team/${m.id}`, { token: s.token, body: { password: pw } }); toast(t("Password changed", "পাসওয়ার্ড বদলানো হয়েছে")); onClose(); } catch (e) { toast((e as Error).message); }
    }}>{t("Save", "সেভ")}</button>}>
      <label>{t("New password", "নতুন পাসওয়ার্ড")}<input autoFocus value={pw} onChange={(e) => setPw(e.target.value)} /></label>
    </Dialog>
  );
}
