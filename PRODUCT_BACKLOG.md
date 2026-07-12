# Green Leaf Clinic — Product Review & Prioritized Backlog

*Reviewed by Dr. Nan (คุณหมอนัน), owner-operator — a practicing GP who owns a small Thai private clinic.*
*Scope: full system review — schema, all backend modules, and the real screens (patients, appointments/calendar, EMR, stock, POS/billing, documents, analytics/dashboard, accounting, settings).*

---

## Summary

This is a genuinely capable build for a small clinic. The core loop (register → book → visit/EMR → bill → document) works, billing is unusually solid (partial payments, restock-on-cancel, an `invoice_revisions` audit log, payment-based accounting), and touches like ID-card-reader field ordering, BE-date entry, vitals prefill, and the medication-label sticker show real front-desk thinking.

**But it cannot go live yet**, for two reasons: (1) there is **no login, no user accounts, and no access/audit trail** over sensitive patient data — a direct PDPA problem, and on a WLAN with a few shared devices anyone on the network can read/edit/delete every เวชระเบียน; and (2) **deleting a patient hard-cascades and destroys their visits, invoices and documents**, losing money records and violating the ~5-year retention rule. Fix those first. Next-highest value is making the clinic's official outputs correct and Thai — proper แพทยสภา certificates (with the doctor's license number), a proper Thai receipt with PromptPay — plus a **backup button + weekly reminder** so a dead disk never wipes the clinic.

*Inference note: judged from source code; the app was reviewed statically, not run.*

---

## Deployment & policy decisions (confirmed with owner)

- **Deployment:** a few devices over WLAN → the API is network-reachable; authentication is mandatory, not optional.
- **VAT:** optional — build an on/off toggle in Settings (default off).
- **Controlled drugs:** none stocked → controlled-drug register is out of scope.
- **Most-used certificates:** sick leave, driving licence, 5-disease pre-employment check.
- **Backups:** owner wants a manual backup button + a reminder every 7 days.

---

## P0 — blocks real daily use / compliance / getting paid

### P0-1 · No authentication, roles, or audit trail
- **Problem:** No `users` table, no login, every `/api/*` route is open. On a few WLAN-shared devices, anyone on the wireless network can read, edit or delete all patient records, and there's no record of *who* did *what*. Medical records are "sensitive personal data" under PDPA; a clinic must control access and be able to answer "who viewed this file."
- **Suggestion:** Add a real login (staff accounts, hashed passwords), at least two roles (**doctor** vs **front-desk/nurse**), gate every API route, and write an append-only **audit log** (user, action, entity, timestamp) for reads/writes on `patients`, `visits`, `documents`, `invoices`. Bind the PHP API to the LAN. Since staff hop between devices, keep sessions simple (per-device PIN re-entry) rather than long-lived tokens.
- **User story:** *As the owner, I want each staff member to log in and every access to a patient file to be logged, so that I meet PDPA and can trace mistakes or snooping.*
- **Effort:** L
- **Compliance/√:** PDPA — medical records are sensitive data requiring access control, consent management and breach-readiness ([PDPA Thailand — clinics](https://pdpathailand.com/news-article/clinic/), [PDPA for hospitals](https://pdpathailand.com/news-article/pdpa-hospital/)). Confirm specifics with a DPO.

### P0-2 · Deleting a patient destroys medical & financial history
- **Problem:** `DELETE /api/patients/{id}` is a hard delete, and the schema cascades `patients → appointments, visits → prescriptions, documents`. One mis-click wipes a patient's entire clinical history and orphans invoices. A clinic must keep เวชระเบียน ~5 years; this makes irreversible loss trivial. (Doctors/products/services already soft-delete on FK violation — patients should too.)
- **Suggestion:** Replace patient hard-delete with **soft delete / archive** (`archived_at`, hidden from default lists but retained). Reserve true deletion for a PDPA erasure request, and block it where retention law applies. Same treatment for anything referenced by an invoice.
- **User story:** *As the owner, I want an archived patient's visits, bills and certificates to survive, so that I keep legally-required records and never lose an audit trail because a receptionist tapped Delete.*
- **Effort:** S–M
- **Compliance/√:** PDPA retention — clinics may refuse erasure where healthcare law requires keeping records (~5 years) ([PDPA Thailand — clinics](https://pdpathailand.com/news-article/clinic/)).

### P0-3 · Medical certificates aren't the แพทยสภา standard and omit the doctor's license number
- **Problem:** The seeded "Medical Certificate" is a generic English letter. Thai certificates follow **แพทยสภา (Thai Medical Council) standard forms** (general form adopted by council resolution 4/2561, valid 1 month from exam). Ours also has no **doctor's license number (เลขที่ใบประกอบวิชาชีพเวชกรรม ว.xxxxx)** — and `doctors` has no field for it — though it belongs on every real certificate. A cert printed from this may be questioned or rejected.
- **Suggestion:** Add `license_no` to `doctors` and a `{{doctor_license_no}}` placeholder. Build the three most-used แพทยสภา templates in Thai, **in this order**:
  1. **ใบรับรองแพทย์ ลาป่วย / sick leave**
  2. **ใบรับรองแพทย์สำหรับใบอนุญาตขับรถ / driving licence**
  3. **ตรวจสุขภาพ 5 โรค / 5-disease pre-employment** (enumerates the five prohibited conditions with tick boxes)

  These are *distinct แพทยสภา layouts*, not one cert with different text — budget for three real templates plus the shared license-number field. Verify current PDFs on the แพทยสภา download page before finalizing wording.
- **User story:** *As the doctor, I want to print certificates in the official แพทยสภา format with my license number, so that employers and the DLT accept them.*
- **Effort:** M
- **Compliance/√:** แพทยสภา standard cert forms ([official cert PDF](https://tmc.or.th/pdf/MedCertificate/Medical_Certificate_TH.pdf); [driving-licence cert](https://www.tmc.or.th/Media/media-20210215143722.pdf); [tmc.or.th downloads](https://www.tmc.or.th/download.php)).

### P0-4 · One-click backup + 7-day backup reminder *(owner-requested)*
- **Problem:** The whole clinic lives in a single local `clinic_db` on one machine, now shared over WLAN, with no backup. A disk failure or bad delete loses every patient record, bill and certificate — against a 5-year retention duty.
- **Suggestion:** Add a **"Back up now" button** (Settings) that runs a `mysqldump` of `clinic_db` and downloads a timestamped `.sql`. (Attachments/logo/receipt images live as data-URLs in the DB, so a DB dump captures them too.) Track `last_backup_at` in settings and show a **banner reminder when it's been 7+ days** ("สำรองข้อมูลครั้งล่าสุด X วันก่อน — Back up now"). Lean v1 = manual button + nag; scheduled copy to a second location can follow. Save backups to a USB stick or mapped network folder, **not** the DB's own disk.
- **User story:** *As the owner, I want a one-tap backup and a weekly reminder, so that a dead hard drive never wipes my patients' records and my books.*
- **Effort:** S–M
- **Compliance/√:** supports PDPA availability/retention of medical records.

---

## P1 — major efficiency, patient-experience, or getting-paid wins

### P1-4 · No PromptPay QR at billing
- **Problem:** Payment methods are cash/card/**transfer**/other, but "transfer" produces nothing to scan — staff read out an account number. Every clinic now shows a PromptPay QR; not having one slows the queue.
- **Suggestion:** Store the clinic's PromptPay ID (phone or tax ID) in `settings`; on the POS cart + receipt render a **PromptPay QR encoding the exact amount** (standard EMVCo/BOT PromptPay payload, generated client-side). Lean v1: amount-embedded QR only.
- **User story:** *As a receptionist, I want a PromptPay QR with the total to appear when I charge, so that the patient scans and pays in seconds.*
- **Effort:** M
- **Compliance/√:** PromptPay is a Bank of Thailand standard QR; confirm the clinic's registered PromptPay ID.

### P1-5 · Receipt isn't a proper Thai ใบเสร็จรับเงิน; VAT should be an optional toggle
- **Problem:** The receipt is titled "Receipt/Thank you!" with no clinic **tax ID (เลขประจำตัวผู้เสียภาษี)**, no Thai heading, no payer line. `tax` is a single lump field on the whole invoice — but medical-treatment services (มาตรา 40(6)) are VAT-exempt while medicine/product sales (40(8)) are taxable only if VAT-registered (turnover > ฿1.8M/yr). VAT is optional for this clinic.
- **Suggestion:** Add **`vat_enabled` (default off)**, `tax_id`, and `vat_rate` in Settings. When off (the common case): no tax; receipt prints as **ใบเสร็จรับเงิน** with clinic name/address/tax ID, a receipt number, and "ได้รับเงินจาก…". When on: apply VAT to **product lines only**, leave services exempt, and label that portion **ใบกำกับภาษี/ใบเสร็จรับเงิน**. Confirm the split with a Thai accountant.
- **User story:** *As the owner, I want a proper Thai receipt (and VAT only when I switch it on), so that I look legitimate and stay compliant without VAT complexity I don't need.*
- **Effort:** M
- **Compliance/√:** Service income VAT-exempt vs product income taxable ([ACC Consulting — clinic accounting](https://www.accconsultingservice.com/accounting-for-medical-clinic/); [Revenue Dept ruling 81/40793](https://www.rd.go.th/27827.html)). Recommend accountant review.

### P1-6 · No drug-allergy check when prescribing
- **Problem:** The visit page shows an allergy banner, but nothing stops prescribing a drug the patient is allergic to. On a busy evening a penicillin-allergic patient can get amoxicillin. `patients.allergies` is free text, unused at prescribing time.
- **Suggestion:** When adding a prescription, if the patient's `allergies` matches the product name/generic, show a **hard-to-miss warning** requiring confirmation. Lean v1: substring/keyword match; later, a proper allergen→drug mapping.
- **User story:** *As the doctor, I want a warning when I prescribe something the patient is allergic to, so that I don't cause a reaction during a rushed clinic.*
- **Effort:** S–M
- **Compliance/√:** patient safety (standard of care).

### P1-7 · Duplicate patients and unvalidated citizen ID
- **Problem:** Registration doesn't check for an existing patient, so the same person easily gets two HNs. `citizen_id` isn't validated (13-digit checksum) and isn't unique; HN comes from `MAX(id)+1` with no dedup safety net.
- **Suggestion:** On create, if `citizen_id` or name+birthdate already exists, warn and offer to open the existing record. Validate the **13-digit เลขบัตรประชาชน checksum**. Consider a unique index on `citizen_id` (nullable).
- **User story:** *As a receptionist, I want to be told when a walk-in is already registered, so that I don't create a duplicate file and lose their history.*
- **Effort:** S
- **Compliance/√:** data quality; supports PDPA accuracy principle.

### P1-8 · No walk-in queue / "today's patients" board
- **Problem:** Walk-ins outnumber booked appointments, but the only structured day-view is the appointment calendar. A walk-in must be turned into a full appointment or you skip to creating a visit — no shared **queue** (running number + check-in) for front desk and doctor.
- **Suggestion:** Add a lightweight **Today / Queue** screen: add walk-in → assign queue no. → waiting → in-room → done, feeding straight into a visit. Reuse the appointment `arrived`/`completed` statuses so it stays one flow.
- **User story:** *As a receptionist on a busy evening, I want to drop walk-ins into a queue and see who's next, so that patients are seen in order without booking fake slots.*
- **Effort:** M

### P1-10 · Capture PDPA consent + support patient data requests
- **Problem:** There's a "Consent Form" *document* template, but no structured **consent record** (collected? withdrawn? when?) and no way to export a patient's data for an access request. PDPA requires consent management and giving patients a copy of their record.
- **Suggestion:** Add a consent flag/date on the patient (captured at registration) and a **"Export patient record"** action (PDF/print of `patients/{id}/summary`).
- **User story:** *As the owner, I want each patient's PDPA consent recorded and a one-click export of their data, so that I can prove consent and honour access requests.*
- **Effort:** M
- **Compliance/√:** PDPA consent + data-subject rights ([PDPA Thailand — clinics](https://pdpathailand.com/news-article/clinic/)).

### P1-11 · Printed documents & receipts use English dates, not Thai BE
- **Problem:** Registration accepts/shows **พ.ศ.** dates, but the document renderer (`documents.php`) prints `date('j F Y')` → "12 July 2026", and receipts do the same. Official Thai paperwork is expected in Thai with Buddhist-era years. The frontend already has `fmtDateBE`.
- **Suggestion:** Render document/receipt dates as Thai BE (e.g. "12 ก.ค. 2569") using a clinic-wide locale setting, consistent with the certificate work (P0-3).
- **User story:** *As the doctor, I want certificates and receipts dated in Thai พ.ศ., so that they read as proper Thai documents.*
- **Effort:** S

---

## P2 — nice polish / later

- **P2-12 · Drug batch/lot + per-lot expiry (FEFO).** Each product has one `expiry_date`, but real stock arrives in lots with different expiries; dispensing can't follow first-expiry-first-out. Expiry *alerts* already exist (dashboard `expiring_count`); batch tracking is the heavier follow-on. **Effort:** L.
- **P2-13 · Appointment reminders via LINE/SMS.** No reminders today; no-shows cost money. Even a copyable LINE/text reminder helps. Needs external integration. **Effort:** M–L.
- **P2-14 · Accountant-friendly exports.** Reports are good on-screen but there's no CSV/PDF export or withholding-tax (ภ.ง.ด.) view for the bookkeeper. **Effort:** M.
- **P2-15 · Dashboard vs accounting revenue mismatch.** Dashboard "revenue" sums `invoices.total` where status='paid' (`analytics.php`), while Accounting income sums `payments.amount`. A **partial** invoice shows ฿0 on the dashboard but real income in accounting. Align the dashboard to payment-based income. **Effort:** S.
- **P2-16 · Multiple diagnoses per visit.** A visit stores one `diagnosis` text + one `icd10`, though a `diagnoses` catalog exists. Common to have 2–3. **Effort:** M.
- **P2-17 · UI language consistency.** Clinical labels are mostly English ("Weight", "Diagnosis", "Chief complaint") while patient/label areas are Thai. For fast onboarding of Thai-first staff, offer Thai labels throughout. **Effort:** M.
- **P2-18 · Per-line discount + reason.** POS discount is a single lump on the invoice; no per-item discount or reason for margin analysis. **Effort:** S.

---

## What's already good (please don't "fix" these)

1. **Billing integrity.** POS creation, edits, cancellation and payments are transactional with `FOR UPDATE` stock locks, stock auto-restocks on cancel, and every change is snapshotted into `invoice_revisions`. Partial payments and pay-later are correctly modeled and payment-based accounting is the right call. Strongest part of the app — keep it.
2. **Front-desk ergonomics.** ID-card field/tab ordering, BE-date entry with validation, vitals prefill from the last visit, BMI auto-calc, the allergy banner, and the one-click medication-label sticker are exactly the small time-savers a busy clinic notices.
3. **Owner's accounting view.** `accounting.php` gives income/expense/net, AR aging (`receivables`), and true item-level profitability from a cost snapshot taken at sale time (`invoice_items.unit_cost`) — the "did today make money?" answer I actually want.

---

## Open questions for the team

1. **Backup destination:** USB stick or mapped network folder? (Must not be the DB's own disk.)
2. **Will VAT ever be switched on?** Confirm the service-vs-product split with the clinic's accountant before shipping P1-5's "on" path.
3. **PromptPay identity** to embed in the QR — clinic phone or clinic/owner tax ID? (P1-4)
4. **Retention policy** for archived vs truly-deleted patients (P0-2) — confirm the exact year count with a lawyer/DPO.
5. **Session model** for WLAN devices (P0-1) — shared login + per-user PIN, or individual accounts per device?
