# Green Leaf Clinic System 🌿

A simple, easy-to-use management system for a small clinic. Clean white + pastel green theme.

**Modules:** patient records · appointments · doctor week-calendar · EMR (visits, vitals, prescriptions) · stock management · POS / billing with receipts · documents from templates (medical certificate, referral, consent, prescription note) · business analytics dashboard.

## Stack

| Layer | Tech |
|---|---|
| Frontend | Next.js 16 (App Router, TypeScript, Tailwind 4) — port 3000 |
| Backend | Plain PHP 8.2 (XAMPP), REST-style JSON API — port 8080 |
| Database | Local MySQL 8.0, database `clinic_db` |

## Quick start

1. Make sure MySQL is running (XAMPP Control Panel or Windows service).
2. Double-click **`start.bat`** — it starts the PHP API (port 8080) and the Next.js frontend (port 3000), then opens the app.

Manual start:

```powershell
# API (from this folder)
C:\xampp\php\php.exe -S localhost:8080 backend\public\index.php

# Frontend
cd frontend
npm run dev
```

## Database setup / reset

Credentials live in `backend/config.php` (host, user, password, db name).

```powershell
# Recreates clinic_db with schema + sample data (destructive!), then applies migrations in order
cmd /c '"C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p --default-character-set=utf8mb4 < backend\database\schema.sql'
cmd /c '"C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p --default-character-set=utf8mb4 < backend\database\seed.sql'
cmd /c '"C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p --default-character-set=utf8mb4 < backend\database\migrations\002_accounting_billing_docs.sql'
```

Note: `schema.sql`/`seed.sql` are the phase-1 baseline. Numbered files in `backend/database/migrations/` must be applied on top, in order (001 is already folded into schema.sql; 002+ are not).

## Project layout

```
backend/
  config.php            # DB credentials
  public/index.php      # API front controller (/api/<resource>[/<id>][/<action>])
  lib/helpers.php       # PDO + JSON helpers
  modules/*.php         # one file per module (patients, appointments, emr, stock, pos, documents, analytics, settings)
  database/schema.sql   # schema (source of truth)
  database/seed.sql     # sample data
frontend/
  app/                  # pages: / (dashboard), /patients, /appointments, /calendar, /visits, /stock, /pos, /documents, /settings
  components/ui.tsx     # shared UI kit (white + pastel green)
  lib/api.ts            # API client + formatters
  lib/types.ts          # entity types
CONVENTIONS.md          # build conventions / architecture contract
```

## Typical flow

1. **Patients** — register a patient (HN auto-generated).
2. **Appointments / Calendar** — book a slot; statuses flow scheduled → confirmed → arrived → completed.
3. **EMR** — start a visit (optionally from an appointment), record vitals, notes, diagnosis, prescriptions.
4. **POS** — bill the visit (prescriptions prefill the cart), stock is deducted automatically, print the receipt.
5. **Documents** — generate a medical certificate or referral from a template; placeholders fill from the patient/visit; print.
6. **Dashboard** — revenue, appointment, and stock analytics at a glance. **Stock** — receive/dispense/adjust with full movement history.
