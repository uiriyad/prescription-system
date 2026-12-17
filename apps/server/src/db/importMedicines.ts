/**
 * Loads the DGDA medicine list (data/dgda-medicines.json.gz, built by scripts/dgda/build.py)
 * into generics and medicines. Safe to run again: rows are matched by name / DGDA code and updated.
 */
import { readFileSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { sql } from "drizzle-orm";
import type { Db } from "./client.js";
import { generics, medicines } from "./schema.js";
import { takeSyncLock } from "../lib/syncLock.js";
import { stableId } from "../lib/stableId.js";

type Data = { source: string; retrieved: string; generics: [key: string, name: string, components: string[]][]; medicines: string[][] };

export const defaultDataFile = () => process.env.MEDICINES_FILE ?? new URL("../../data/dgda-medicines.json.gz", import.meta.url).pathname;

export async function importMedicines(db: Db, file = defaultDataFile()) {
  if (!existsSync(file)) return { medicines: 0, generics: 0, skipped: "no data file" };
  const data = JSON.parse(gunzipSync(readFileSync(file)).toString("utf8")) as Data;
  const ids = new Map<string, string>();

  await db.transaction(async (tx) => {
    await takeSyncLock(tx);
    // Single generics first, then combinations (which point to them).
    const ordered = [...data.generics].sort((a, b) => a[2].length - b[2].length);
    for (let i = 0; i < ordered.length; i += 500) {
      const rows = await tx.insert(generics).values(ordered.slice(i, i + 500).map(([key, name]) => ({ id: stableId("generic", key), name })))
        .onConflictDoUpdate({ target: generics.name, set: { name: sql`excluded.name` } })
        .returning({ id: generics.id, name: generics.name });
      for (const r of rows) ids.set(r.name.toLowerCase(), r.id);
    }
    for (const [key, , comps] of ordered.filter((g) => g[2].length)) {
      await tx.update(generics).set({ components: comps.map((c) => ids.get(c)!).filter(Boolean) })
        .where(sql`${generics.id} = ${ids.get(key)!}`);
    }
    for (let i = 0; i < data.medicines.length; i += 1000) {
      const batch = data.medicines.slice(i, i + 1000).map(([code, darNumber, brandName, form, manufacturer, genericKey, strength, genericText]) => ({
        id: stableId("medicine", code!), code, darNumber, brandName: brandName!, form: form || null, manufacturer: manufacturer || null,
        genericId: ids.get(genericKey!)!, strength: strength || null, genericText: genericText || null,
      })).filter((m) => m.genericId);
      await tx.insert(medicines).values(batch).onConflictDoUpdate({
        target: medicines.code,
        set: { brandName: sql`excluded.brand_name`, form: sql`excluded.form`, manufacturer: sql`excluded.manufacturer`, genericId: sql`excluded.generic_id`,
          strength: sql`excluded.strength`, genericText: sql`excluded.generic_text`, darNumber: sql`excluded.dar_number`, serverSeq: sql`nextval('sync_seq')` },
      });
    }
  });
  return { medicines: data.medicines.length, generics: data.generics.length, source: data.source, retrieved: data.retrieved };
}
