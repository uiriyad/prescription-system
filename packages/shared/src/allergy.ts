/** Allergy / do-not-give check. Matches by generic, so any brand of the same generic triggers the alert. */
export interface AllergyRecord { genericId: string; genericName: string; reaction: string; severity: "mild" | "moderate" | "severe"; recordedAt: string }
export interface PrescribedItem { genericId: string; genericName: string; brandName?: string }
export interface AllergyAlert { item: PrescribedItem; allergy: AllergyRecord }

export function checkAllergies(items: PrescribedItem[], allergies: AllergyRecord[]): AllergyAlert[] {
  const byGeneric = new Map(allergies.map((a) => [a.genericId, a]));
  const alerts: AllergyAlert[] = [];
  for (const item of items) {
    const hit = byGeneric.get(item.genericId);
    if (hit) alerts.push({ item, allergy: hit });
  }
  return alerts;
}
