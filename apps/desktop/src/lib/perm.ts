import type { Store } from "./store";

/** What the doctor allowed this login to do (Team page). A doctor can do everything. */
export type Permission = "serial" | "vitals" | "fees" | "print" | "history" | "reports" | "sms" | "vaccines";
export const PERMISSIONS: Permission[] = ["serial", "vitals", "fees", "print", "history", "reports", "sms", "vaccines"];
export type Permissions = Partial<Record<Permission, boolean>>;

export function can(store: Store, p: Permission) {
  if (store.meta.session?.user.role === "doctor") return true;
  return !!store.meta.permissions?.[p];
}
export const isDoctor = (store: Store) => store.meta.session?.user.role === "doctor";
