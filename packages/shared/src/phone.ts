const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

/** Normalise a Bangladeshi mobile number to E.164 (+8801XXXXXXXXX). Returns null if invalid. */
export function normalizeBdPhone(input: string): string | null {
  const n = input.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d))).replace(/\D/g, "");
  const local = n.startsWith("8801") ? n.slice(2) : n;
  // Mobile operators use 013-019
  if (!/^01[3-9]\d{8}$/.test(local)) return null;
  return "+88" + local;
}
