# Prescription system

Prescription management for doctors in Bangladesh. The patient's mobile number is their user ID: when a doctor writes a prescription for a number, it is saved to that patient's record, which the patient sees after logging in with an OTP.

## Structure
```
apps/
  server/     Fastify + Drizzle + PostgreSQL API (auth, patients, prescriptions, sync)
  desktop/    Tauri 2 + React doctor app, offline-first with local SQLite
  portal/     React + Vite PWA: patient portal and admin panel
packages/
  shared/     Zod schemas, phone normalisation, dose parsing, allergy check (used by all apps)
  tokens/     Design tokens: colours, fonts, spacing (change the theme here only)
brand/        Logo SVG files
docs/         API design
docker-compose.yml   PostgreSQL + MinIO + server, for local dev and Bangladesh hosting
```

## Run locally
```
pnpm install
docker compose up -d db minio
pnpm --filter @rx/server db:migrate && pnpm --filter @rx/server db:seed
pnpm dev:server      # http://localhost:4000
pnpm dev:portal      # http://localhost:5173
pnpm dev:desktop     # Tauri window; needs Rust + Tauri prerequisites
pnpm --filter @rx/desktop dev   # same doctor app in a browser (IndexedDB instead of SQLite)
```

## Data rules
- Real patient data must be hosted in Bangladesh (DGHS telehealth guideline). Any Vercel deployment is a demo with sample data only.
- Prescriptions are append-only and stored as rows, not files. PDFs are generated on demand.
- Files (lab reports, photos) go to MinIO; the database keeps only the object key.

## Medicine list
The app ships with every human medicine registered with DGDA (38,643 products, 1,916 generics) from the DGHS
national terminology server (`tr.ocl.dghs.gov.bd`, source `MoHFW/DGDA-Drugs`). Refresh it:
```
python3 scripts/dgda/fetch.py /tmp/concepts.json
python3 scripts/dgda/build.py /tmp/concepts.json apps/server/data/dgda-medicines.json.gz
pnpm --filter @rx/server db:import-medicines
```
Registration data belongs to DGDA; check reuse terms with DGDA/DGHS before a commercial launch.
Diagnostic test suggestions come from a curated list in `packages/shared/src/data/tests.ts`.

## Tests
Server tests run against a real PostgreSQL database (`TEST_DATABASE_URL`, default `postgres://rx:rx@localhost:5432/rx_test`; the test wipes it):
```
pnpm --filter @rx/server test
```
Demo logins after `db:seed`: doctor `01700000001` / `demo1234`, second doctor `01700000002`, assistant `01700000003`.

## Online demo
https://pharmus-demo.vercel.app (portal) and https://pharmus-demo.vercel.app/doctor/ (doctor app).
Built by `scripts/build-vercel.mjs`; the API runs on an in-memory database with sample data and resets on restart.
Sample data only: real patient data must be hosted in Bangladesh.

## Doctor app pages
Left menu (light, large text; text size Normal / Large / Extra large and English / বাংলা at the bottom):
- **Today**: patients today, prescriptions this month, money collected, follow-ups due, who is with the doctor now, what needs attention, 14-day collection chart.
- **Serial & queue**: walk-ins per chamber with serial numbers, fee from the chamber (free follow-up window applied), take fee (cash, bKash, Nagad, card), vitals by the assistant, call in, write Rx. **TV display** (`#/display`) shows "now serving" for the waiting room.
- **Appointments**: book a serial for a later date, WhatsApp reminder, check in on the day.
- **Prescriptions**: search and filter; each one can be printed, repeated, sent by WhatsApp, or checked by a pharmacy through the QR (`/v/<id>` on the portal, no login, patient shown by initials).
- **Patients**: list and profile (visits and payments, vitals trend, allergies, network history from other doctors with the patient's OTP), edit, refer, certificate.
- **Follow-ups**, **Diabetes & BP** register, **Referrals** (letter on the letterhead, tracked to completion).
- **Earnings** (by chamber and month, after the centre's share, rent and expenses, printable statement) and **Settlement** (daily or monthly hand-over per chamber).
- **Chambers & fees**, **Ready sets** (a disease's medicines, tests and advice in one tap; any prescription can be saved as one), **Certificates** (sick leave, fitness), **Settings** (letterhead, plain paper or printed pad).

Practice data (chambers, queue, ready sets, profile...) is stored in `practice_records` and synced like the rest: saved on the computer first, the newest edit wins, shared with the doctor's assistants.

## Not done yet (before real patients)
- TOTP 2FA for doctors and admins (column ready)
- SQLCipher encryption of the desktop SQLite file
- Admin panel (BMDC verification, clinics, medicine list), lab report upload to MinIO
- Real SMS gateway (lib/sms.ts), QR scanning in the doctor app, Tauri installers (code compiles)
