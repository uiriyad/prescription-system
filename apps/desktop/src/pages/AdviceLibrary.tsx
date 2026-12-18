import { useState } from "react";
import { useApp } from "../lib/context";
import { removePractice, savePractice } from "../lib/actions";
import { num, t } from "../lib/ui";
import type { Advice } from "../lib/types";
import { Empty, PageHead, toast } from "../components/Kit";
import { Icon } from "../components/Icon";

const GROUPS = ["Diet", "Lifestyle", "Medicine", "Follow-up", "Danger signs", "Other"];
const GROUP_BN: Record<string, string> = { Diet: "খাবার", Lifestyle: "জীবনযাপন", Medicine: "ওষুধ", "Follow-up": "ফলো-আপ", "Danger signs": "বিপদ চিহ্ন", Other: "অন্যান্য" };

/** The doctor's own advice lines. They show up as one-tap chips when writing a prescription. */
export function AdviceLibrary() {
  const { store } = useApp();
  const [text, setText] = useState("");
  const [group, setGroup] = useState("Diet");
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Advice | null>(null);
  const all = store.practice("advice").sort((a, b) => a.text.localeCompare(b.text));
  const shown = q ? all.filter((a) => a.text.toLowerCase().includes(q.toLowerCase())) : all;
  const byGroup = GROUPS.map((g) => [g, shown.filter((a) => (a.group ?? "Other") === g)] as const).filter(([, xs]) => xs.length);
  async function add() {
    if (!text.trim()) return;
    if (all.some((a) => a.text.trim() === text.trim())) { toast(t("Already in the library", "আগেই আছে")); return; }
    await savePractice(store, "advice", { text: text.trim(), group });
    setText(""); toast(t("Added", "যোগ হয়েছে"));
  }
  return (
    <>
      <PageHead title={t("Advice library", "উপদেশ লাইব্রেরি")} sub={t("Write each advice once. While writing a prescription, tap it to add.", "প্রতিটি উপদেশ একবার লিখুন। প্রেসক্রিপশন লেখার সময় এক চাপে যোগ করুন।")}>
        <input className="search" placeholder={t("Search advice", "উপদেশ খুঁজুন")} value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: "16rem" }} />
      </PageHead>
      <div className="page-body">
        <div className="card row" style={{ gap: ".75rem", alignItems: "flex-end" }}>
          <label className="grow">{t("New advice (Bangla or English)", "নতুন উপদেশ (বাংলা বা ইংরেজি)")}<input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="যেমন: খালি পেটে ওষুধ খাবেন না" /></label>
          <label style={{ width: "12rem" }}>{t("Group", "ধরন")}<select value={group} onChange={(e) => setGroup(e.target.value)}>{GROUPS.map((g) => <option key={g} value={g}>{t(g, GROUP_BN[g]!)}</option>)}</select></label>
          <button className="btn green" onClick={add}><Icon name="plus" />{t("Add", "যোগ")}</button>
        </div>
        {byGroup.length === 0 ? <div className="card flat" style={{ marginTop: "1rem" }}><Empty title={t("No advice yet", "এখনো কোনো উপদেশ নেই")} /></div> : byGroup.map(([g, xs]) => (
          <div key={g} className="card flat" style={{ marginTop: "1rem" }}>
            <div className="section-title" style={{ marginTop: 0 }}>{t(g, GROUP_BN[g]!)} <span className="muted">{num(xs.length)}</span></div>
            {xs.map((a) => (
              <div key={a.id} className="row adv-row">
                {edit?.id === a.id
                  ? <><input className="grow" autoFocus value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} onKeyDown={async (e) => { if (e.key === "Enter") { await savePractice(store, "advice", edit); setEdit(null); } }} />
                      <button className="btn small primary" onClick={async () => { await savePractice(store, "advice", edit); setEdit(null); }}>{t("Save", "সেভ")}</button></>
                  : <><span className="grow bn-text">{a.text}</span>
                      <button className="iconbtn" title={t("Edit", "এডিট")} onClick={() => setEdit(a)}><Icon name="edit" size={16} /></button>
                      <button className="iconbtn" title={t("Delete", "মুছুন")} onClick={() => removePractice(store, "advice", a)}><Icon name="trash" size={16} /></button></>}
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
