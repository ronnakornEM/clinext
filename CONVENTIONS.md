# Clinic System — Build Conventions

Simple clinic management system for a small clinic. Clean white + pastel green theme.

## Stack & layout
- **Backend**: plain PHP 8.2 (XAMPP at `C:\xampp\php\php.exe`), served with `php -S localhost:8080 backend/public/index.php` from `C:\coding\clinic`.
- **Database**: local MySQL 8.0 (`clinic_db`), credentials in `backend/config.php`. Schema: `backend/database/schema.sql` (READ IT — it is the single source of truth). Seed data already loaded.
- **Frontend**: Next.js 16 (App Router, TypeScript, Tailwind v4) in `frontend/`. Dev server: `npm run dev` (port 3000).

## Backend conventions
- Router `backend/public/index.php` maps resources to module files in `backend/modules/` (map is FIXED — do not edit the router). URL shape: `/api/<resource>[/<id>][/<action>]`.
- Each module file defines exactly one function: `handle_request(string $method, string $resource, array $seg): void`. `$seg` is the path segments after the resource (e.g. `["5"]` or `["5","render"]`). Respond and exit with `json_ok($data)` / `json_error($msg, $code)`. If nothing matches, just return (router sends 404).
- Shared helpers in `backend/lib/helpers.php` (already loaded): `db(): PDO`, `q_all`, `q_one`, `q_exec`, `insert_row($table,$data,$allowedCols)`, `update_row`, `input()` (JSON body), `require_fields`, `json_ok`, `json_error`. Always use prepared statements via these helpers.
- List endpoints should JOIN in display fields (e.g. `patient_name`, `doctor_name`) — see `frontend/lib/types.ts` for the exact joined field names the frontend expects.
- Success envelope `{"ok":true,"data":...}`, error `{"ok":false,"error":"..."}` — handled by helpers.
- Note: `handle_request` is required once per request, and only ONE module file is loaded per request, so a name collision between modules is impossible — but keep any extra helper functions in your module file prefixed with your module name.

## Frontend conventions
- Pages are client components (`"use client"`) that fetch via `api` from `@/lib/api` (`api.get/post/put/del`, throws `Error` on failure). Formatters: `money`, `fmtDate`, `fmtDateTime`, `fmtTime`, `ageFrom`, `todayStr` from `@/lib/api`.
- Entity types: `@/lib/types` — **MySQL DECIMALs arrive as strings**; use `money()` or `Number()` before math.
- UI kit: `@/components/ui` exports `Button, Card, PageHeader, StatCard, Field, Input, Select, Textarea, SearchInput, Badge, Table, Tr, Td, Modal, Spinner, EmptyState, ErrorBanner`. Use these — do not restyle from scratch. Icons: `lucide-react`. Charts: `recharts` (already installed).
- Layout/sidebar/theme already exist (`app/layout.tsx`, `components/Sidebar.tsx`, `app/globals.css`). Do not modify them.
- Theme tokens available as Tailwind colors: `primary` (#10b981), `primary-soft`, `primary-mist`, `primary-dark`. Style: white cards, `rounded-2xl`, soft shadows, generous whitespace. Keep every screen dead simple to use.
- **Next.js 16**: dynamic route `params` is a `Promise` — in client components unwrap with `use(params)` from React. Read `frontend/node_modules/next/dist/docs/` if unsure.
- Printing: wrap printable content in `<div className="print-area">`; controls get `no-print`; call `window.print()` (print CSS already in globals.css).
- Loading state → `<Spinner />`; failures → `<ErrorBanner />`; empty lists → `<EmptyState />`. Data-mutating flows should refetch after save.

## Module ownership (do not touch files owned by other modules)
| Module | Backend file | Resources | Frontend dirs |
|---|---|---|---|
| patients | `modules/patients.php` | patients | `app/patients/` |
| appointments | `modules/appointments.php` | appointments, doctors | `app/appointments/`, `app/calendar/`, `app/settings/` |
| emr | `modules/emr.php` | visits, prescriptions | `app/visits/` |
| stock | `modules/stock.php` | products, stock-movements | `app/stock/` |
| pos | `modules/pos.php` | services, invoices | `app/pos/` |
| documents | `modules/documents.php` | templates, documents | `app/documents/` |
| analytics | `modules/analytics.php` | analytics | `app/page.tsx`, `app/analytics/` (if needed) |
| settings (done) | `modules/settings.php` | settings | — |

Cross-module READS of other tables (SQL JOINs, GET calls to other resources) are expected and fine; writes to another module's tables only where explicitly specified (e.g. POS deducts stock).

## Phase 2 additions (accounting, pay-later billing, ICD-10, doc numbers, labels)

Migration `backend/database/migrations/002_accounting_billing_docs.sql` is ALREADY APPLIED to the live DB. New tables: `expenses`, `payments`, `invoice_revisions` (JSON snapshot audit log), `icd10_codes` (37 seeded), `diagnoses`, `doc_sequences`; new columns: `documents.doc_no` (unique), `products.warning`; `invoices.status` enum now includes `'partial'`; settings key `clinic_logo` (data-URL string, may be empty). A "Medication Label (Sticker)" template (category `label`) is seeded in `doc_templates`. Read the migration file for exact definitions.

New router mappings (already wired): `icd10`, `diagnoses` → emr.php; `payments` → pos.php; `expenses`, `accounting` → accounting.php.

New shared components (already built — import, don't reinvent):
- `@/components/Wysiwyg` — `<Wysiwyg value={html} onChange={setHtml} minHeight={300} />` rich-text editor with built-in HTML source toggle.
- `@/components/Combobox` — `<Combobox value={text} onChange={(v, option?) => ...} onSearch={async q => ComboOption[]} placeholder=... />` where `ComboOption = {value, label, hint?}`. Typing fires `onChange(text)` immediately (free text always allowed); picking a suggestion calls `onChange(option.value, option)`.
- New types in `@/lib/types`: `Payment`, `InvoiceRevision`, `Expense`, `Icd10Code`, `Diagnosis`; `Invoice` gained `paid_amount?`/`balance?`; `InvoiceStatus` gained `"partial"`; `Product.warning`; `ClinicDocument.doc_no`.

### Phase-2 module ownership
| Module | Backend file | Resources | Frontend |
|---|---|---|---|
| accounting | `modules/accounting.php` (new) | accounting, expenses | `app/accounting/**` (new) |
| billing | `modules/pos.php` | services, invoices, payments | `app/pos/**` |
| emr | `modules/emr.php` | visits, prescriptions, icd10, diagnoses | `app/visits/**` |
| documents | `modules/documents.php` | templates, documents | `app/documents/**`, `app/settings/page.tsx` |

### Cross-module contracts (must match exactly)
- **Payments**: `POST /api/payments {invoice_id, amount, method, note?}` records a payment, recomputes invoice status (`SUM(payments) >= total` → paid + paid_at; `> 0` → partial; else pending) and logs an `invoice_revisions` row (action `payment`). `GET /api/payments?invoice_id=`. Invoice list/detail responses include `paid_amount` and `balance` (LEFT JOIN SUM of payments). Owned by billing.
- **Medication label**: EMR links each prescription row to `/documents/label?prescription={id}` (new tab). The documents module owns that page: it loads label-category templates, calls `GET /api/templates/{tid}/render?prescription_id={id}`, previews at sticker size and prints. Label placeholders resolved from the prescription: `{{medication_name}}` (product name), `{{instruction}}` (dosage + frequency + duration + instructions joined), `{{amount}}` (quantity + unit), `{{warning}}` (products.warning or "—"), plus patient/doctor/clinic/date placeholders from the prescription's visit. `{{clinic_logo}}` → `<img src="(settings.clinic_logo)" style="height:32px">` when set, else empty string.
- **Documents in a visit**: `GET /api/documents?visit_id={id}` filter (documents module implements; EMR consumes).
- **Doc numbers**: assigned by documents backend on POST /api/documents from `doc_sequences` — format `{PREFIX}-{BE year}{4-digit no}` (e.g. `MC-25690001`), prefix by template category: certificate→MC, referral→RF, consent→CS, prescription→RX, label→LB, else DOC. `{{doc_number}}` placeholder supported in templates.
- **Income** (accounting) = SUM of `payments.amount` in period (payments were backfilled for historical paid invoices). Accounting reads `invoices`/`payments`/`expenses` read-only.

## Testing your module
- DB is live. Test backend with your assigned port: `C:\xampp\php\php.exe -S localhost:<your-port> backend/public/index.php` (run from `C:\coding\clinic`), then `curl.exe http://localhost:<your-port>/api/...`. Kill your server when done.
- Frontend type-check: `npx tsc --noEmit` in `frontend/` (do NOT run `npm run dev` or `npm run build` — other agents are working in the same tree).
