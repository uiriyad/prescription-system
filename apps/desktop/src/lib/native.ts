/**
 * The few places where the installed app (Tauri) must act differently from a browser tab:
 * external links open in the system browser, downloads go through a Save dialog.
 */
import { isTauri } from "./kv";

export async function openExternal(url: string) {
  if (!isTauri()) { window.open(url, "_blank", "noopener"); return; }
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  await openUrl(url);
}

export async function saveBlob(blob: Blob, name: string) {
  if (!isTauri()) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    return;
  }
  const { save } = await import("@tauri-apps/plugin-dialog");
  const { writeFile } = await import("@tauri-apps/plugin-fs");
  const path = await save({ defaultPath: name });
  if (path) await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
}

/** Opens a stored file: a new tab in the browser, or saved and opened with the system viewer in the app. */
export async function openBlob(blob: Blob, name: string) {
  if (!isTauri()) {
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }
  await saveBlob(blob, name);
}

/** In the installed app, links that leave the app (WhatsApp, video rooms, booking page) open in the system browser. */
export function routeExternalLinks() {
  if (!isTauri()) return;
  document.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest?.("a");
    const href = a?.getAttribute("href");
    if (!a || !href || !/^(https?:|mailto:|tel:)/i.test(href)) return;
    e.preventDefault();
    void openExternal(href);
  }, true);
}
