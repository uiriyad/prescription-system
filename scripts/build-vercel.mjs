// Builds the online demo as Vercel Build Output (v3):
//   /          sends doctors to /doctor/ (patient portal is paused; build with PORTAL=on to open it again)
//   /doctor/   doctor app (browser version, IndexedDB)
//   /v/<id>    prescription check from the QR code (always on, printed prescriptions point here)
//   /api/*     the real API on in-memory PGlite with sample data
import { execSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { build } from "esbuild";

const root = process.cwd();
/** The patient portal (login, booking page) is paused for now; PORTAL=on brings it back. */
const portalOn = process.env.PORTAL === "on";
const out = join(root, ".vercel/output");
const run = (cmd, env = {}) => execSync(cmd, { stdio: "inherit", env: { ...process.env, VITE_DEMO: "1", ...env } });
rmSync(out, { recursive: true, force: true });

run("pnpm --filter @rx/portal build");
run("pnpm --filter @rx/desktop exec vite build --outDir dist-web", { APP_BASE: "/doctor/" });
cpSync("apps/portal/dist", join(out, "static"), { recursive: true });
cpSync("apps/desktop/dist-web", join(out, "static/doctor"), { recursive: true });

const fn = join(out, "functions/api/index.func");
mkdirSync(fn, { recursive: true });
await build({
  entryPoints: ["apps/server/src/demo/handler.ts"], bundle: true, platform: "node", target: "node22", format: "esm",
  outfile: join(fn, "index.mjs"), external: ["@electric-sql/pglite"],
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
});
cpSync("apps/server/drizzle", join(fn, "drizzle"), { recursive: true });
cpSync("apps/server/data/dgda-medicines.json.gz", join(fn, "dgda-medicines.json.gz"));
const req = createRequire(join(root, "apps/server/package.json"));
const pgliteDir = dirname(dirname(req.resolve("@electric-sql/pglite")));
cpSync(pgliteDir, join(fn, "node_modules/@electric-sql/pglite"), { recursive: true, dereference: true });
writeFileSync(join(fn, ".vc-config.json"), JSON.stringify({
  runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", shouldAddHelpers: false, supportsResponseStreaming: true, maxDuration: 30,
}));
writeFileSync(join(fn, "package.json"), JSON.stringify({ type: "module" }));

writeFileSync(join(out, "config.json"), JSON.stringify({
  version: 3,
  routes: portalOn ? [
    { src: "^/api/(.*)$", dest: "/api" },
    { src: "^/health$", dest: "/api" },
    { handle: "filesystem" },
    { src: "^/doctor/.*", dest: "/doctor/index.html" },
    { src: "^/(.*)$", dest: "/index.html" },
  ] : [
    { src: "^/api/(.*)$", dest: "/api" },
    { src: "^/health$", dest: "/api" },
    { src: "^/(index\\.html)?$", status: 307, headers: { Location: "/doctor/" } },
    { src: "^/d/.*", status: 307, headers: { Location: "/doctor/" } },
    { handle: "filesystem" },
    { src: "^/doctor/.*", dest: "/doctor/index.html" },
    { src: "^/v/[0-9a-fA-F-]{36}$", dest: "/index.html" },
    { src: "^/(.*)$", status: 307, headers: { Location: "/doctor/" } },
  ],
}, null, 2));
console.log("Build output ready in .vercel/output");
