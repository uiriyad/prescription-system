import { useState } from "react";
import { useApp } from "../lib/context";
import { removePractice, savePractice } from "../lib/actions";
import { money, num, t } from "../lib/ui";
import type { Chamber } from "../lib/types";
import { Icon } from "../components/Icon";
import { Dialog, Empty, PageHead, toast } from "../components/Kit";

const blank: Omit<Chamber, "id"> = { name: "", area: "", address: "", phone: "", schedule: "", fees: { new: 800, followUp: 500, report: 0 }, model: "full", doctorPct: 100, rent: 0, settle: "daily", freeFollowUpDays: 14, active: true, color: "#1FC690" };

export function Chambers() {
  const { store } = useApp();
  const [edit, setEdit] = useState<Partial<Chamber> | null>(null);
  const chambers = store.practice("chamber").sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <PageHead title={t("Chambers & fees", "চেম্বার ও ফি")} sub={t("Each chamber has its own fees, revenue sharing and settlement.", "প্রতিটি চেম্বারের আলাদা ফি, আয় ভাগ ও হিসাব।")}>
        {store.meta.session?.user.role === "doctor" && <button className="btn primary" onClick={() => setEdit({ ...blank })}><Icon name="plus" />{t("Add chamber", "চেম্বার যোগ")}</button>}
      </PageHead>
      <div className="page-body">
        {chambers.length === 0 && <div className="card"><Empty title={t("No chambers yet", "এখনো কোনো চেম্বার নেই")} /></div>}
        <div className="grid3">
          {chambers.map((c) => (
            <section key={c.id} className="card chamber-card stack" style={{ borderTopColor: c.color }}>
              <div><h3 style={{ fontSize: "1.2rem" }}>{c.name}</h3><div className="small muted">{[c.area, c.address].filter(Boolean).join(" · ")}</div></div>
              <div className="small"><Icon name="clock" size={16} /> {c.schedule || "—"} {c.phone && <> · <Icon name="phone" size={14} /> {c.phone}</>}</div>
              <div className="feegrid"><div><span className="tiny muted">{t("New", "নতুন")}</span><b>{money(c.fees.new)}</b></div><div><span className="tiny muted">{t("Follow-up", "ফলো-আপ")}</span><b>{money(c.fees.followUp)}</b></div><div><span className="tiny muted">{t("Report", "রিপোর্ট")}</span><b>{money(c.fees.report)}</b></div></div>
              <div className="row wrap">
                <span className="tag green">{c.model === "full" ? t("You keep all", "পুরোটা আপনার") : c.model === "split" ? `${num(c.doctorPct)}% ${t("to you", "আপনার")}` : `${t("Rent", "ভাড়া")} ${money(c.rent)}/${t("mo", "মাস")}`}</span>
                <span className="tag">{c.settle === "daily" ? t("Daily settlement", "দৈনিক হিসাব") : t("Monthly settlement", "মাসিক হিসাব")}</span>
                {c.freeFollowUpDays > 0 && <span className="tag blue">{t("Free follow-up", "ফ্রি ফলো-আপ")} {num(c.freeFollowUpDays)} {t("days", "দিন")}</span>}
              </div>
              {store.meta.session?.user.role === "doctor" && <button className="btn" onClick={() => setEdit(c)}><Icon name="edit" size={16} />{t("Edit chamber", "এডিট")}</button>}
            </section>
          ))}
        </div>
      </div>
      {edit && <ChamberDialog value={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function ChamberDialog({ value, onClose }: { value: Partial<Chamber>; onClose: () => void }) {
  const { store } = useApp();
  const [c, setC] = useState({ ...blank, ...value } as Chamber);
  const n = (s: string) => Number(s.replace(/\D/g, "") || 0);
  const save = async () => { await savePractice(store, "chamber", c); toast(t("Chamber saved", "চেম্বার সেভ হয়েছে")); onClose(); };
  return (
    <Dialog wide title={value.id ? t("Edit chamber", "চেম্বার এডিট") : t("Add chamber", "চেম্বার যোগ")} onClose={onClose}
      foot={<>{value.id && <button className="btn danger" style={{ marginRight: "auto" }} onClick={async () => { await removePractice(store, "chamber", c); onClose(); }}>{t("Remove", "মুছুন")}</button>}
        <button className="btn" onClick={onClose}>{t("Cancel", "বাতিল")}</button><button className="btn primary" disabled={!c.name} onClick={save}>{t("Save", "সেভ")}</button></>}>
      <div className="grid2">
        <label>{t("Chamber name", "চেম্বারের নাম")}<input value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} autoFocus /></label>
        <label>{t("Area", "এলাকা")}<input value={c.area ?? ""} onChange={(e) => setC({ ...c, area: e.target.value })} /></label>
        <label>{t("Address (printed)", "ঠিকানা (প্রিন্টে)")}<input value={c.address ?? ""} onChange={(e) => setC({ ...c, address: e.target.value })} /></label>
        <label>{t("Phone for serial (printed)", "সিরিয়ালের ফোন (প্রিন্টে)")}<input value={c.phone ?? ""} onChange={(e) => setC({ ...c, phone: e.target.value })} /></label>
        <label>{t("Days & time (printed)", "দিন ও সময় (প্রিন্টে)")}<input value={c.schedule ?? ""} onChange={(e) => setC({ ...c, schedule: e.target.value })} placeholder="Sat–Thu, 6–9 PM" /></label>
        <label>{t("Colour", "রং")}<input type="color" value={c.color ?? "#1FC690"} onChange={(e) => setC({ ...c, color: e.target.value })} style={{ padding: ".25rem" }} /></label>
      </div>
      <div className="section-title">{t("Fees (৳)", "ফি (৳)")}</div>
      <div className="grid3">
        <label>{t("New patient", "নতুন রোগী")}<input inputMode="numeric" value={c.fees.new} onChange={(e) => setC({ ...c, fees: { ...c.fees, new: n(e.target.value) } })} /></label>
        <label>{t("Follow-up", "ফলো-আপ")}<input inputMode="numeric" value={c.fees.followUp} onChange={(e) => setC({ ...c, fees: { ...c.fees, followUp: n(e.target.value) } })} /></label>
        <label>{t("Report showing", "রিপোর্ট দেখানো")}<input inputMode="numeric" value={c.fees.report} onChange={(e) => setC({ ...c, fees: { ...c.fees, report: n(e.target.value) } })} /></label>
      </div>
      <label>{t("Free follow-up within (days, 0 = never)", "এত দিনের মধ্যে ফলো-আপ ফ্রি (০ = না)")}<input inputMode="numeric" value={c.freeFollowUpDays} onChange={(e) => setC({ ...c, freeFollowUpDays: n(e.target.value) })} /></label>
      <div className="section-title">{t("How the money is shared", "টাকা কীভাবে ভাগ হয়")}</div>
      <div className="seg">{(["full", "split", "rent"] as const).map((m) => <button key={m} className={c.model === m ? "on" : ""} onClick={() => setC({ ...c, model: m, doctorPct: m === "split" ? (c.doctorPct === 100 ? 70 : c.doctorPct) : 100 })}>{m === "full" ? t("I keep all (own chamber)", "পুরোটা আমার") : m === "split" ? t("Split with centre", "সেন্টারের সাথে ভাগ") : t("I pay rent", "আমি ভাড়া দিই")}</button>)}</div>
      {c.model === "split" && <label>{t("Your share (%)", "আপনার ভাগ (%)")}<input inputMode="numeric" value={c.doctorPct} onChange={(e) => setC({ ...c, doctorPct: Math.min(100, n(e.target.value)) })} /></label>}
      {c.model === "rent" && <label>{t("Monthly rent (৳)", "মাসিক ভাড়া (৳)")}<input inputMode="numeric" value={c.rent} onChange={(e) => setC({ ...c, rent: n(e.target.value) })} /></label>}
      <div className="seg"><button className={c.settle === "daily" ? "on" : ""} onClick={() => setC({ ...c, settle: "daily" })}>{t("Settle daily", "দৈনিক হিসাব")}</button><button className={c.settle === "monthly" ? "on" : ""} onClick={() => setC({ ...c, settle: "monthly" })}>{t("Settle monthly", "মাসিক হিসাব")}</button></div>
    </Dialog>
  );
}
