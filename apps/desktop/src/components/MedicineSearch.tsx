import { forwardRef, useState } from "react";
import { useApp } from "../lib/context";
import type { Medicine } from "../lib/types";

export type Pick = Medicine & { genericName: string };

/** Type a brand or generic; Enter picks the highlighted one. */
export const MedicineSearch = forwardRef<HTMLInputElement, { onPick: (m: Pick) => void; allergicGenerics: Set<string> }>(
  function MedicineSearch({ onPick, allergicGenerics }, ref) {
    const { store } = useApp();
    const [q, setQ] = useState("");
    const [hl, setHl] = useState(0);
    const results = store.searchMedicines(q);
    const pick = (m: Pick) => { onPick(m); setQ(""); setHl(0); };
    return (
      <div className="search">
        <input ref={ref} value={q} placeholder="+ Add medicine: type brand or generic (Ctrl+K)" onChange={(e) => { setQ(e.target.value); setHl(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setHl((h) => Math.min(h + 1, results.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setHl((h) => Math.max(h - 1, 0)); }
            if (e.key === "Enter" && results[hl]) { e.preventDefault(); pick(results[hl]!); }
            if (e.key === "Escape") setQ("");
          }} />
        {q && (
          <div className="dropdown">
            {results.length === 0 && <div className="small muted" style={{ padding: 12 }}>No medicine found{store.list("medicines").length === 0 ? " (medicine list not downloaded yet: connect once to sync)" : ""}</div>}
            {results.map((m, i) => (
              <button key={m.id} className={i === hl ? "hl" : ""} onMouseEnter={() => setHl(i)} onMouseDown={(e) => { e.preventDefault(); pick(m); }}>
                <span className="grow"><b>{m.brandName}</b> <span className="muted">{m.strength} {m.form}</span><br /><span className="small muted">{m.genericName}</span></span>
                {allergicGenerics.has(m.genericId) && <span className="tag red">Allergy</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  });
