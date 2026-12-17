/** Parse a dose pattern like "1+0+1" or "½+0+½" into morning/noon/night amounts. */
export interface DosePattern { morning: number; noon: number; night: number }

const FRACTIONS: Record<string, number> = { "½": 0.5, "¼": 0.25, "১": 1, "০": 0, "২": 2 };

export function parseDose(pattern: string): DosePattern | null {
  const parts = pattern.trim().split("+").map((p) => p.trim());
  if (parts.length !== 3) return null;
  const nums = parts.map((p) => (p in FRACTIONS ? FRACTIONS[p]! : Number(p)));
  if (nums.some((n) => Number.isNaN(n) || n < 0)) return null;
  const [morning, noon, night] = nums as [number, number, number];
  return { morning, noon, night };
}

const BN = "০১২৩৪৫৬৭৮৯";
const toBn = (s: string | number) => String(s).replace(/\d/g, (d) => BN[Number(d)]!);

/** Bangla instruction line, e.g. "সকালে ১টা, রাতে ১টা — খাবারের পরে — ৭ দিন" */
export function doseInstructionBn(p: DosePattern, timing: "before_food" | "after_food" | "any", days?: number | null): string {
  const slots: string[] = [];
  const amt = (n: number) => (n === 0.5 ? "আধা" : toBn(n) + "টা");
  if (p.morning) slots.push(`সকালে ${amt(p.morning)}`);
  if (p.noon) slots.push(`দুপুরে ${amt(p.noon)}`);
  if (p.night) slots.push(`রাতে ${amt(p.night)}`);
  const t = timing === "before_food" ? "খাবারের আগে" : timing === "after_food" ? "খাবারের পরে" : "";
  return [slots.join(", "), t, days ? `${toBn(days)} দিন` : "চলবে"].filter(Boolean).join(" — ");
}
