import type { Timing } from "./types";

/**
 * Quick entry: "napa 1+0+1 7d after" → search "napa", dose 1+0+1, 7 days, after food.
 * Anything that is not a dose, a duration or a food word is the search text.
 */
export interface Quick { query: string; dose?: string; days?: number | null; timing?: Timing }

const DOSE = /^[\d½¼.]+\+[\d½¼.]+\+[\d½¼.]+$/;
export function parseQuick(input: string): Quick {
  const out: Quick = { query: "" };
  const rest: string[] = [];
  for (const tok of input.trim().split(/\s+/)) {
    const t = tok.toLowerCase();
    if (DOSE.test(t)) out.dose = t;
    else if (/^\d+(d|day|days|দিন)$/.test(t)) out.days = parseInt(t, 10);
    else if (/^\d+(m|mo|month)$/.test(t)) out.days = parseInt(t, 10) * 30;
    else if (/^(cont|continue|চলবে)$/.test(t)) out.days = null;
    else if (/^(after|pc|পরে)$/.test(t)) out.timing = "after_food";
    else if (/^(before|ac|আগে)$/.test(t)) out.timing = "before_food";
    else rest.push(tok);
  }
  out.query = rest.join(" ");
  return out;
}
