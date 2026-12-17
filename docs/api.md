# API design (v1)

Base URL: `/api/v1`. JSON everywhere. Validation with Zod schemas from `@rx/shared`.
Auth: JWT in `Authorization: Bearer`. Two token kinds: **staff** (doctor, assistant, clinic_admin, super_admin) and **patient** (phone account).

## Auth
| Method | Path | Who | What |
|---|---|---|---|
| POST | `/auth/staff/login` | staff | phone + password (+ TOTP code for doctors/admins) → staff token |
| POST | `/auth/patient/otp` | public | `{ phone }` → sends OTP by SMS (rate-limited: 3 per 10 min) |
| POST | `/auth/patient/verify` | public | `{ phone, code }` → patient token. First login also needs `{ name, dateOfBirth }` matching one profile |

## Patients (staff)
| Method | Path | What |
|---|---|---|
| GET | `/patients/lookup?phone=` | Profiles on that number (name, age, gender only). Creates nothing |
| POST | `/patients` | Create profile; creates the phone account if new (the core rule) |
| GET | `/patients/:id/summary` | One-page summary. Own prescriptions always; other doctors' data only with a valid access grant |
| GET | `/patients/:id/timeline?type=&doctor=&from=&to=` | Full history with filters (same grant rule) |
| POST | `/patients/:id/allergies` | Add to do-not-give list |
| POST | `/patients/:id/conditions` | Add chronic condition |

## Access to other doctors' history
| Method | Path | What |
|---|---|---|
| POST | `/access/request-otp` | `{ patientId }` → OTP to the patient's phone (purpose `record_access`) |
| POST | `/access/verify` | `{ patientId, code }` → grant for this doctor, 24 h |
| POST | `/access/qr` | `{ qrToken }` from the patient's portal QR (signed, 5 min) → grant |
| POST | `/access/emergency` | `{ patientId, reason }` → grant 2 h, SMS to patient, audit `grant.emergency` |

## Prescriptions (staff)
| Method | Path | What |
|---|---|---|
| POST | `/prescriptions` | Create (append-only). Server re-runs the allergy check; an item matching the list needs `allergyOverrideReason` or the request fails with `409 ALLERGY_CONFLICT`. Sends SMS to the patient |
| GET | `/prescriptions/:id` | One prescription |
| GET | `/prescriptions/:id/pdf` | PDF generated on demand (never stored) |
| POST | `/prescriptions/check` | Allergy check only, for live alerts while typing |

## Medicines
| GET | `/medicines/search?q=` | Brand or generic, prefix match, favorites first |
| GET/POST/PATCH | `/admin/medicines`, `/admin/generics` | Admin: brand ↔ generic mapping |

## Templates & favorites (doctor)
`GET/POST/DELETE /templates`, `GET/POST/DELETE /favorites`

## Sync (desktop)
| Method | Path | What |
|---|---|---|
| POST | `/sync/push` | `{ deviceId, changes[] }` from the outbox. Idempotent by UUID: a change already on the server is acknowledged, not duplicated. Returns per-change `ok` / `error` |
| GET | `/sync/pull?after=<serverSeq>&limit=500` | Rows changed after the cursor, scoped to what this user may see (own patients, own clinic, medicine list). Returns `nextAfter` |

Conflict rule: prescriptions and allergies are append-only, so there are no edit conflicts. Patient profile edits: last write wins, by `clientUpdatedAt`.

## Patient portal (patient token)
| Method | Path | What |
|---|---|---|
| GET | `/me/profiles` | Family profiles on this number |
| POST | `/me/profiles` | Add family member |
| GET | `/me/profiles/:id/prescriptions` | All prescriptions, all doctors, newest first |
| GET | `/me/profiles/:id/documents` | Reports and uploaded photos |
| POST | `/me/profiles/:id/documents` | Upload photo/PDF (pre-signed MinIO URL; client compresses to WebP) |
| GET | `/me/access-log` | Which doctor viewed the record and when |
| GET | `/me/qr` | Short-lived signed QR token to show a doctor |

## Admin (clinic_admin, super_admin)
`/admin/doctors` (verify BMDC), `/admin/clinics`, `/admin/staff`, `/admin/reports/usage`, `/admin/documents` (lab report upload by patient phone).

## Errors
`{ error: { code, message } }` with codes such as `VALIDATION`, `UNAUTHORIZED`, `FORBIDDEN`, `NO_ACCESS_GRANT`, `ALLERGY_CONFLICT`, `OTP_INVALID`, `RATE_LIMITED`.
