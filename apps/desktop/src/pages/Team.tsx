import { useEffect, useState } from "react";
import { useApp } from "../lib/context";
import { api, Offline } from "../lib/api";
import { fmtDate, phoneText, t } from "../lib/ui";
import { Dialog, Empty, PageHead, toast } from "../components/Kit";
import { Icon } from "../components/Icon";
import { PERMISSIONS, type Permission, type Permissions } from "../lib/perm";

interface Member { id: string; name: string; phone: string; active: boolean; createdAt: string; permissions?: Permissions }

/** Each switch the doctor can give or take away, in the words a doctor uses. */
export const PERM_LABEL: Record<Permission, [string, string, string, string]> = {
  serial: ["Patient entry & serial", "রোগী এন্ট্রি ও সিরিয়াল", "Name, age, mobile, address; add to today's line", "নাম, বয়স, মোবাইল, ঠিকানা; আজকের লাইনে যোগ"],
  vitals: ["BP, sugar, pulse", "প্রেশার, সুগার, পালস", "Check vitals before the patient comes in", "রোগী ঢোকার আগে ভাইটালস লেখা"],
  fees: ["Take fees", "ফি নেওয়া", "Mark fee paid, discounts", "ফি জমা ও ছাড়"],
  print: ["Print", "প্রিন্ট", "Print prescriptions, certificates, referrals", "প্রেসক্রিপশন, সার্টিফিকেট, রেফারেল প্রিন্ট"],
  history: ["See old prescriptions", "পুরোনো প্রেসক্রিপশন দেখা", "Patient history and past Rx", "রোগীর ইতিহাস ও আগের Rx"],
  reports: ["Lab reports", "ল্যাব রিপোর্ট", "Add and open test reports", "টেস্ট রিপোর্ট যোগ ও দেখা"],
  sms: ["Send SMS", "এসএমএস পাঠানো", "Serial and follow-up messages", "সিরিয়াল ও ফলো-আপ মেসেজ"],
  vaccines: ["Vaccines", "টিকা", "Record EPI doses", "ইপিআই টিকা লেখা"],
};
export const PRESETS: { label: [string, string]; p: Permissions }[] = [
  { label: ["Serial + vitals only", "শুধু সিরিয়াল + ভাইটালস"], p: { serial: true, vitals: true } },
  { label: ["Front desk", "ফ্রন্ট ডেস্ক"], p: { serial: true, vitals: true, fees: true, reports: true, sms: true, vaccines: true } },
  { label: ["Everything", "সব"], p: Object.fromEntries(PERMISSIONS.map((k) => [k, true])) },
];

function PermPicker({ value, onChange }: { value: Permissions; onChange: (p: Permissions) => void }) {
  return (
    <div className="stack">
      <div className="row" style={{ gap: ".5rem", flexWrap: "wrap" }}>
        <span className="small muted">{t("Quick pick:", "এক ক্লিকে:")}</span>
        {PRESETS.map((x) => <button key={x.label[0]} type="button" className="btn small" onClick={() => onChange({ ...Object.fromEntries(PERMISSIONS.map((k) => [k, false])), ...x.p })}>{t(...x.label)}</button>)}
      </div>
      <div className="perm-grid">
        {PERMISSIONS.map((k) => {
          const [en, bn, den, dbn] = PERM_LABEL[k];
          return (
            <label key={k} className={"perm" + (value[k] ? " on" : "")} data-perm={k}>
              <input type="checkbox" checked={!!value[k]} onChange={(e) => onChange({ ...value, [k]: e.target.checked })} />
              <span><b>{t(en, bn)}</b><span className="tiny muted" style={{ display: "block" }}>{t(den, dbn)}</span></span>
            </label>);
        })}
      </div>
    </div>
  );
}

function PermEdit({ m, onClose, onDone }: { m: Member; onClose: () => void; onDone: () => void }) {
  const { store } = useApp();
  const s = store.meta.session!;
  const [p, setP] = useState<Permissions>({ ...m.permissions });
  return (
    <Dialog title={`${t("What can", "কী করতে পারবেন")} · ${m.name}`} onClose={onClose} foot={<><button className="btn" onClick={onClose}>{t("Cancel", "বাতিল")}</button><button className="btn green" onClick={async () => {
      try { await api(s.serverUrl, `/team/${m.id}`, { token: s.token, body: { permissions: Object.fromEntries(PERMISSIONS.map((k) => [k, !!p[k]])) } }); toast(t("Access saved. It applies on their next sync.", "অ্যাক্সেস সেভ হয়েছে। পরের সিঙ্কে চালু হবে।")); onDone(); onClose(); } catch (e) { toast((e as Error).message); }
    }}>{t("Save", "সেভ")}</button></>}>
      <PermPicker value={p} onChange={setP} />
      <div className="small muted" style={{ marginTop: ".75rem" }}>{t("Writing prescriptions, money and settings always stay with you.", "প্রেসক্রিপশন লেখা, টাকার হিসাব ও সেটিংস সবসময় শুধু আপনার।")}</div>
    </Dialog>
  );
}

/** The doctor's assistants: each gets their own login and sees the doctor's queue, patients and reports, not money settings. */
export function Team() {
  const { store } = useApp();
  const s = store.meta.session!;
  const [members, setMembers] = useState<Member[] | null>(null);
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState(false);
  const [reset, setReset] = useState<Member | null>(null);
  const [perm, setPerm] = useState<Member | null>(null);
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
              <thead><tr><th>{t("Name", "নাম")}</th><th>{t("Mobile (login)", "মোবাইল (লগইন)")}</th><th>{t("Can do", "যা পারবেন")}</th><th>{t("Status", "অবস্থা")}</th><th /></tr></thead>
              <tbody>{members.map((m) => (
                <tr key={m.id}><td><b>{m.name}</b></td><td>{phoneText(m.phone)}</td><td className="small">{PERMISSIONS.filter((k) => m.permissions?.[k]).map((k) => <span key={k} className="tag green" style={{ marginRight: ".25rem" }}>{t(PERM_LABEL[k][0], PERM_LABEL[k][1])}</span>)}
                    {!m.permissions?.print && <span className="tag">{t("No print", "প্রিন্ট নয়")}</span>}<div className="tiny muted">{t("Added", "যোগ")} {fmtDate(m.createdAt)}</div></td>
                  <td>{m.active ? <span className="tag green">{t("Active", "চালু")}</span> : <span className="tag">{t("Off", "বন্ধ")}</span>}</td>
                  <td className="right nowrap">
                    <button className="btn small green" onClick={() => setPerm(m)}>{t("Access", "অ্যাক্সেস")}</button>
                    <button className="btn small" onClick={() => setReset(m)}>{t("New password", "নতুন পাসওয়ার্ড")}</button>
                    <button className="btn small" onClick={() => toggle(m)}>{m.active ? t("Turn off", "বন্ধ করুন") : t("Turn on", "চালু করুন")}</button>
                  </td></tr>
              ))}</tbody>
            </table>)}
        </div>
        <div className="grid3" style={{ marginTop: "1rem" }}>
          {[
            [t("You choose", "আপনি ঠিক করবেন"), t("Press Access to choose what each assistant can do: serial, BP/sugar/pulse, fees, print and more.", "অ্যাক্সেস চাপুন: প্রতিটি সহকারী কী পারবেন বেছে দিন — সিরিয়াল, প্রেশার/সুগার/পালস, ফি, প্রিন্ট ইত্যাদি।")],
            [t("You get notified", "আপনি নোটিফিকেশন পাবেন"), t("When the assistant enters a patient with vitals, the bell rings. Click it to start the prescription.", "সহকারী রোগী ও ভাইটালস লিখলে বেল বাজবে। ক্লিক করলেই প্রেসক্রিপশন খুলবে।")],
            [t("Only you can", "শুধু আপনি পারবেন"), t("Write prescriptions, chambers and fees, settlement, letterhead, team", "প্রেসক্রিপশন লেখা, চেম্বার ও ফি, হিসাব মেলানো, প্যাড ডিজাইন, টিম")],
            [t("Every change is logged", "সব পরিবর্তন লেখা থাকে"), t("You can see who added a patient or took a fee.", "কে রোগী যোগ করেছেন বা ফি নিয়েছেন দেখা যায়।")],
          ].map(([h, b]) => <div key={h} className="card"><b>{h}</b><div className="small muted" style={{ marginTop: ".35rem" }}>{b}</div></div>)}
        </div>
      </div>
      {adding && <AddMember onClose={() => setAdding(false)} onDone={load} />}
      {reset && <ResetPassword m={reset} onClose={() => setReset(null)} />}
      {perm && <PermEdit m={perm} onClose={() => setPerm(null)} onDone={load} />}
    </>
  );
}

function AddMember({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { store } = useApp();
  const s = store.meta.session!;
  const [name, setName] = useState(""), [phone, setPhone] = useState(""), [pw, setPw] = useState(""), [err, setErr] = useState("");
  const [perms, setPerms] = useState<Permissions>(PRESETS[0]!.p);
  async function save() {
    try { await api(s.serverUrl, "/team", { token: s.token, body: { name, phone, password: pw, permissions: Object.fromEntries(PERMISSIONS.map((k) => [k, !!perms[k]])) } }); toast(t("Assistant added", "সহকারী যোগ হয়েছে")); onDone(); onClose(); }
    catch (e) { setErr((e as Error).message); }
  }
  return (
    <Dialog title={t("Add assistant", "সহকারী যোগ করুন")} onClose={onClose} foot={<><button className="btn" onClick={onClose}>{t("Cancel", "বাতিল")}</button><button className="btn green" onClick={save} disabled={!name || !phone || pw.length < 6}>{t("Add", "যোগ করুন")}</button></>}>
      <div className="stack">
        <label>{t("Name", "নাম")}<input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>{t("Mobile number (used to log in)", "মোবাইল নম্বর (লগইনের জন্য)")}<input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" /></label>
        <label>{t("Password (at least 6 letters)", "পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)")}<input value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        <div><b className="small">{t("What can they do?", "তিনি কী করতে পারবেন?")}</b><div style={{ marginTop: ".5rem" }}><PermPicker value={perms} onChange={setPerms} /></div></div>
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
