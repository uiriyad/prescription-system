import { createContext, useContext, useSyncExternalStore } from "react";
import type { Store } from "./store";
import type { SyncEngine } from "./sync";

export const Ctx = createContext<{ store: Store; sync: SyncEngine } | null>(null);
export function useApp() {
  const c = useContext(Ctx);
  if (!c) throw new Error("No app context");
  useSyncExternalStore(c.store.subscribe, c.store.getVersion);
  return c;
}
export function useSyncState() {
  const { sync } = useApp();
  return useSyncExternalStore(sync.subscribe, sync.getState);
}
