import { useState } from "react";

/**
 * Type, press Enter or comma: it becomes a chip. Suggestions come from the doctor's own history
 * (and, for tests, the standard test list). Backspace on an empty box removes the last chip.
 */
export function ChipField({ label, values, onChange, suggest, placeholder, className }: {
  label: string; values: string[]; onChange: (v: string[]) => void;
  suggest?: (q: string) => { label: string; hint?: string }[]; placeholder?: string; className?: string;
}) {
  const [q, setQ] = useState("");
  const [hl, setHl] = useState(0);
  const [focus, setFocus] = useState(false);
  const list = (suggest ? suggest(q) : []).filter((s) => !values.includes(s.label)).slice(0, 8);
  const add = (v: string) => { const x = v.trim(); if (x && !values.includes(x)) onChange([...values, x]); setQ(""); setHl(0); };
  return (
    <div className={"chipfield " + (className ?? "")}>
      <span className="cf-label">{label}</span>
      <div className="cf-box search">
        {values.map((v) => <span key={v} className="cf-chip">{v}<button aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))}>×</button></span>)}
        <input aria-label={label} value={q} placeholder={values.length ? "" : placeholder}
          onFocus={() => setFocus(true)} onBlur={() => { setFocus(false); if (q.trim()) add(q); }}
          onChange={(e) => { setQ(e.target.value.replace(/,$/, "")); setHl(0); if (e.target.value.endsWith(",")) add(e.target.value.slice(0, -1)); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setHl((h) => Math.min(h + 1, list.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setHl((h) => Math.max(h - 1, 0)); }
            else if (e.key === "Enter" || e.key === "Tab") { if (q.trim() || (e.key === "Enter" && list[hl])) { e.preventDefault(); add(q && !list[hl] ? q : list[hl]?.label ?? q); } }
            else if (e.key === "Backspace" && !q && values.length) onChange(values.slice(0, -1));
          }} />
        {focus && q && list.length > 0 && (
          <div className="dropdown">
            {list.map((s, i) => <button key={s.label} className={i === hl ? "hl" : ""} onMouseEnter={() => setHl(i)} onMouseDown={(e) => { e.preventDefault(); add(s.label); }}>
              <span className="grow">{s.label}</span>{s.hint && <span className="small muted">{s.hint}</span>}
            </button>)}
          </div>
        )}
      </div>
    </div>
  );
}
