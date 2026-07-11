-- Phase 2: accounting, pay-later billing with revision history, ICD-10 catalogs,
-- document numbers, medication label support.
USE clinic_db;

-- ---------- Accounting ----------
CREATE TABLE expenses (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  date DATE NOT NULL,
  category VARCHAR(100) NOT NULL DEFAULT 'other',   -- rent, salary, stock purchase, utilities...
  description VARCHAR(255) NULL,
  amount DECIMAL(10,2) NOT NULL,
  payment_method ENUM('cash','card','transfer','other') NOT NULL DEFAULT 'cash',
  reference VARCHAR(100) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_exp_date (date)
) ENGINE=InnoDB;

-- ---------- Payments / pay-later ----------
CREATE TABLE payments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  invoice_id INT UNSIGNED NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  method ENUM('cash','card','transfer','other') NOT NULL DEFAULT 'cash',
  note VARCHAR(255) NULL,
  paid_at DATETIME NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
  INDEX idx_pay_invoice (invoice_id),
  INDEX idx_pay_date (paid_at)
) ENGINE=InnoDB;

ALTER TABLE invoices MODIFY COLUMN status ENUM('pending','partial','paid','cancelled') NOT NULL DEFAULT 'pending';

-- Backfill: every already-paid invoice gets a matching payment row so
-- payment-based income reports include historical sales.
INSERT INTO payments (invoice_id, amount, method, paid_at)
SELECT id, total, payment_method, COALESCE(paid_at, created_at) FROM invoices WHERE status = 'paid';

-- ---------- Billing modification history ----------
CREATE TABLE invoice_revisions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  invoice_id INT UNSIGNED NOT NULL,
  action ENUM('created','updated','payment','paid','cancelled') NOT NULL,
  snapshot JSON NULL,               -- invoice + items state BEFORE the change (or the payment details)
  note VARCHAR(255) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
  INDEX idx_rev_invoice (invoice_id)
) ENGINE=InnoDB;

-- ---------- ICD-10 + diagnosis catalogs ----------
CREATE TABLE icd10_codes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(20) NOT NULL UNIQUE,
  description VARCHAR(255) NOT NULL,
  is_custom TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE diagnoses (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL UNIQUE,
  icd10 VARCHAR(20) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT INTO icd10_codes (code, description) VALUES
('A09','Infectious gastroenteritis and colitis'),
('B34.9','Viral infection, unspecified'),
('E11.9','Type 2 diabetes mellitus without complications'),
('E66.9','Obesity, unspecified'),
('E78.5','Hyperlipidaemia, unspecified'),
('F41.9','Anxiety disorder, unspecified'),
('G43.9','Migraine, unspecified'),
('H10.9','Conjunctivitis, unspecified'),
('H66.9','Otitis media, unspecified'),
('I10','Essential (primary) hypertension'),
('J00','Acute nasopharyngitis (common cold)'),
('J02.9','Acute pharyngitis, unspecified'),
('J03.9','Acute tonsillitis, unspecified'),
('J06.9','Acute upper respiratory infection, unspecified'),
('J11.1','Influenza with other respiratory manifestations'),
('J20.9','Acute bronchitis, unspecified'),
('J30.4','Allergic rhinitis, unspecified'),
('J45.9','Asthma, unspecified'),
('K21.0','Gastro-oesophageal reflux disease with oesophagitis'),
('K29.7','Gastritis, unspecified'),
('K30','Functional dyspepsia'),
('K52.9','Noninfective gastroenteritis and colitis, unspecified'),
('K59.0','Constipation'),
('L23.9','Allergic contact dermatitis, unspecified cause'),
('L30.9','Dermatitis, unspecified'),
('L50.9','Urticaria, unspecified'),
('M54.5','Low back pain'),
('M79.1','Myalgia'),
('N39.0','Urinary tract infection, site not specified'),
('R05','Cough'),
('R10.4','Other and unspecified abdominal pain'),
('R11','Nausea and vomiting'),
('R42','Dizziness and giddiness'),
('R50.9','Fever, unspecified'),
('R51','Headache'),
('T14.0','Superficial injury of unspecified body region'),
('Z00.0','General medical examination');

-- Remember diagnoses already used in visits
INSERT IGNORE INTO diagnoses (name, icd10)
SELECT DISTINCT diagnosis, icd10 FROM visits WHERE diagnosis IS NOT NULL AND diagnosis <> '';

-- ---------- Document numbers ----------
ALTER TABLE documents
  ADD COLUMN doc_no VARCHAR(30) NULL AFTER id,
  ADD UNIQUE INDEX idx_doc_no (doc_no);

CREATE TABLE doc_sequences (
  prefix VARCHAR(10) NOT NULL,
  seq_year INT NOT NULL,            -- Buddhist Era year, e.g. 2569
  next_no INT NOT NULL DEFAULT 1,
  PRIMARY KEY (prefix, seq_year)
) ENGINE=InnoDB;

-- ---------- Medication label support ----------
ALTER TABLE products ADD COLUMN warning VARCHAR(255) NULL AFTER sell_price;

UPDATE products SET warning = CASE sku
  WHEN 'MED-001' THEN 'ห้ามรับประทานเกิน 8 เม็ดต่อวัน / Do not exceed 8 tablets per day'
  WHEN 'MED-002' THEN 'รับประทานติดต่อกันจนหมด / Take until finished'
  WHEN 'MED-003' THEN 'อาจทำให้ง่วงซึม หลีกเลี่ยงการขับรถ / May cause drowsiness'
  WHEN 'MED-004' THEN 'รับประทานก่อนอาหาร 30 นาที / Take 30 minutes before meals'
  WHEN 'MED-005' THEN 'รับประทานหลังอาหารทันที / Take immediately after meals'
  ELSE warning END
WHERE sku IN ('MED-001','MED-002','MED-003','MED-004','MED-005');

INSERT INTO doc_templates (name, category, content) VALUES
('Medication Label (Sticker)', 'label',
'<div style="font-family:sans-serif;font-size:11px;line-height:1.35;width:100%">
<div style="display:flex;gap:6px;align-items:center;border-bottom:1px solid #000;padding-bottom:3px;margin-bottom:4px">{{clinic_logo}}<div><strong style="font-size:12px">{{clinic_name}}</strong><br/>{{clinic_address}} โทร {{clinic_phone}}</div></div>
<div style="display:flex;justify-content:space-between"><strong>{{patient_name}}</strong><span>{{date}}</span></div>
<div style="font-size:13px;font-weight:bold;margin:2px 0">{{medication_name}}<span style="float:right">#{{amount}}</span></div>
<div>{{instruction}}</div>
<div style="font-size:10px;margin-top:2px">&#9888; {{warning}}</div>
<div style="margin-top:3px;font-size:10px">ผู้สั่งยา: {{doctor_name}}</div>
</div>');

INSERT INTO settings (`key`,`value`) VALUES ('clinic_logo','')
ON DUPLICATE KEY UPDATE `value` = `value`;
