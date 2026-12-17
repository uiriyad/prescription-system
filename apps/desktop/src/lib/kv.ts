/**
 * Local persistence. On the desktop (Tauri) data lives in SQLite; in a browser (demo) in IndexedDB.
 * Both store JSON rows by (collection, id).
 * TODO before real patient data: switch the SQLite file to SQLCipher encryption (key in the OS keychain).
 */
export interface Kv {
  all<T>(col: string): Promise<T[]>;
  put(col: string, id: string, value: unknown): Promise<void>;
  putMany(col: string, rows: { id: string; value: unknown }[]): Promise<void>;
  del(col: string, id: string): Promise<void>;
  clear(): Promise<void>;
}

export const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function openKv(): Promise<Kv> {
  return isTauri() ? sqliteKv() : idbKv();
}

async function sqliteKv(): Promise<Kv> {
  const { default: Database } = await import("@tauri-apps/plugin-sql");
  const db = await Database.load("sqlite:pharmus.db");
  await db.execute("create table if not exists kv (col text not null, id text not null, json text not null, primary key (col, id))");
  const put = (col: string, id: string, v: unknown) =>
    db.execute("insert into kv (col, id, json) values ($1, $2, $3) on conflict (col, id) do update set json = excluded.json", [col, id, JSON.stringify(v)]);
  return {
    async all<T>(col: string) {
      const rows = await db.select<{ json: string }[]>("select json from kv where col = $1", [col]);
      return rows.map((r) => JSON.parse(r.json) as T);
    },
    async put(col, id, v) { await put(col, id, v); },
    async putMany(col, rows) {
      // Note: the SQL plugin has no explicit transaction API across calls; rows are written one by one.
      for (const r of rows) await put(col, r.id, r.value);
    },
    async del(col, id) { await db.execute("delete from kv where col = $1 and id = $2", [col, id]); },
    async clear() { await db.execute("delete from kv"); },
  };
}

export async function idbKv(name = "pharmus"): Promise<Kv> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => { const s = req.result.createObjectStore("kv", { keyPath: ["col", "id"] }); s.createIndex("col", "col"); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const run = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void) =>
    new Promise<T>((resolve, reject) => {
      const tx = db.transaction("kv", mode);
      const req = fn(tx.objectStore("kv"));
      tx.oncomplete = () => resolve((req ? req.result : undefined) as T);
      tx.onerror = () => reject(tx.error);
    });
  return {
    async all<T>(col: string) {
      const rows = await run<{ value: T }[]>("readonly", (s) => s.index("col").getAll(col));
      return rows.map((r) => r.value);
    },
    put: (col, id, value) => run("readwrite", (s) => { s.put({ col, id, value }); }),
    putMany: (col, rows) => run("readwrite", (s) => { for (const r of rows) s.put({ col, id: r.id, value: r.value }); }),
    del: (col, id) => run("readwrite", (s) => { s.delete([col, id]); }),
    clear: () => run("readwrite", (s) => { s.clear(); }),
  };
}
