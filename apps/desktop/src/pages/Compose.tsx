import { useApp } from "../lib/context";
import { repeatOf } from "../lib/actions";
import { go, phoneText, t, useRoute } from "../lib/ui";
import { PageHead, PatientPicker } from "../components/Kit";
import { RxPad } from "../components/RxPad";
import { SummaryPanel } from "../components/SummaryPanel";
import { ageText } from "../components/PatientPanel";
import { Icon } from "../components/Icon";

/** New prescription: pick the patient, then write. History and allergies stay on the left. */
export function Compose() {
  const { store } = useApp();
  const r = useRoute();
  const patientId = r.query.get("patient");
  const visitId = r.query.get("visit") ?? undefined;
  const repeat = r.query.get("repeat");
  const p = patientId ? store.get("patients", patientId) : undefined;
  if (!p) {
    return (
      <>
        <PageHead title={t("New prescription", "নতুন প্রেসক্রিপশন")} sub={t("Find the patient by mobile number. A new number creates the patient's account.", "মোবাইল নম্বর দিয়ে রোগী খুঁজুন। নতুন নম্বর দিলে রোগীর অ্যাকাউন্ট তৈরি হবে।")} />
        <div className="page-body"><div className="card pick"><PatientPicker onPick={(x) => go(`/rx?patient=${x.id}`)} /></div></div>
      </>
    );
  }
  const seed = repeat ? store.get("prescriptions", repeat) : undefined;
  const visit = visitId ? store.practiceOne("visit", visitId) : undefined;
  return (
    <div className="rxpage">
      <aside className="rxside">
        <div className="pt-card">
          <div className="row"><span className="avatar lg">{p.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("")}</span>
            <div className="grow"><h2>{p.name}</h2><div className="muted small">{ageText(p)} · {p.gender} · {phoneText(p.phone)}</div></div></div>
          <div className="row" style={{ marginTop: ".75rem" }}>
            {visit && <span className="tag green">{t("Serial", "সিরিয়াল")} {visit.serial}</span>}
            <span className="grow" />
            <a className="btn small" href={`#/patients/${p.id}`}><Icon name="user" size={16} />{t("Profile", "প্রোফাইল")}</a>
            <button className="btn small" onClick={() => go("/rx")}>{t("Change", "বদলান")}</button>
          </div>
        </div>
        <SummaryPanel patientId={p.id} onRepeat={(rx) => go(`/rx?patient=${p.id}${visitId ? `&visit=${visitId}` : ""}&repeat=${rx.id}`)} />
      </aside>
      <RxPad key={p.id + (repeat ?? "")} patientId={p.id} visitId={visitId} initial={seed ? repeatOf(seed) : undefined} />
    </div>
  );
}
