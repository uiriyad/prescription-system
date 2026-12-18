import { useEffect, useState } from "react";

// ---- language: English or Bangla labels. Medicine names and doses stay as written. ----
let lang: "en" | "bn" = "en";
export const setLang = (l: "en" | "bn") => { lang = l; document.documentElement.lang = l; };
export const getLang = () => lang;
/** Pick the label for the current language. */
export const t = (en: string, bn: string) => (lang === "bn" ? bn : en);

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
export const num = (n: number | string) => (lang === "bn" ? String(n).replace(/\d/g, (d) => BN_DIGITS[Number(d)]!) : String(n));
export const money = (n: number) => (n < 0 ? "-" : "") + "৳" + num(Math.abs(Math.round(n)).toLocaleString("en-IN"));

export const fmtDate = (d: string | Date, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) =>
  new Date(typeof d === "string" && d.length === 10 ? d + "T00:00:00" : d).toLocaleDateString(lang === "bn" ? "bn-BD" : "en-GB", opts);
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString(lang === "bn" ? "bn-BD" : "en-US", { hour: "numeric", minute: "2-digit" });
export const minutesSince = (iso?: string) => (iso ? Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000)) : 0);

// ---- tiny hash router: #/queue, #/patients/<id>, #/rx?patient=<id>&visit=<id> ----
export type Route = { path: string; parts: string[]; query: URLSearchParams };
const read = (): Route => {
  const raw = location.hash.replace(/^#/, "") || "/today";
  const [path = "/today", qs = ""] = raw.split("?");
  return { path, parts: path.split("/").filter(Boolean), query: new URLSearchParams(qs) };
};
export function useRoute() {
  const [r, setR] = useState(read);
  useEffect(() => { const on = () => setR(read()); window.addEventListener("hashchange", on); return () => window.removeEventListener("hashchange", on); }, []);
  return r;
}
export const go = (path: string) => { location.hash = path; };
export const initials = (name: string) => name.replace(/^(Dr\.?|ডা\.)\s*/i, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
export const phoneText = (p: string) => p.replace(/^\+88/, "");
