-- Clinic Management System — Database Schema
-- MariaDB 10.4 / MySQL 5.7+
CREATE DATABASE IF NOT EXISTS clinic_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE clinic_db;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS invoice_items, invoices, prescriptions, visits, appointments,
  stock_movements, products, services, documents, doc_templates, patients, doctors, settings;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------- Core ----------
CREATE TABLE patients (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  hn VARCHAR(20) NOT NULL UNIQUE,               -- hospital number, e.g. HN-000001
  title VARCHAR(40) NULL,                       -- คำนำหน้า (from ID card reader)
  first_name VARCHAR(100) NOT NULL,             -- ชื่อ (Thai)
  last_name VARCHAR(100) NOT NULL,              -- นามสกุล (Thai)
  first_name_en VARCHAR(100) NULL,
  last_name_en VARCHAR(100) NULL,
  citizen_id VARCHAR(20) NULL,                  -- เลขบัตรประชาชน
  gender ENUM('male','female','other') NOT NULL DEFAULT 'other',
  birth_date DATE NULL,                         -- stored CE; UI accepts/displays BE
  phone VARCHAR(30) NULL,
  email VARCHAR(150) NULL,
  address TEXT NULL,                            -- ที่อยู่ (house no / village)
  soi VARCHAR(120) NULL,
  road VARCHAR(120) NULL,
  province VARCHAR(120) NULL,
  district VARCHAR(120) NULL,                   -- เขต/อำเภอ
  subdistrict VARCHAR(120) NULL,                -- แขวง/ตำบล
  blood_type ENUM('A+','A-','B+','B-','AB+','AB-','O+','O-','unknown') DEFAULT 'unknown',
  allergies TEXT NULL,
  chronic_conditions TEXT NULL,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_patients_citizen (citizen_id)
) ENGINE=InnoDB;

CREATE TABLE doctors (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  specialty VARCHAR(100) NULL,
  phone VARCHAR(30) NULL,
  email VARCHAR(150) NULL,
  color VARCHAR(7) NOT NULL DEFAULT '#6ee7b7',  -- calendar color
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ---------- Appointments ----------
CREATE TABLE appointments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id INT UNSIGNED NOT NULL,
  doctor_id INT UNSIGNED NOT NULL,
  date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  status ENUM('scheduled','confirmed','arrived','completed','cancelled','no_show') NOT NULL DEFAULT 'scheduled',
  reason VARCHAR(255) NULL,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
  FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE,
  INDEX idx_appt_date (date),
  INDEX idx_appt_doctor (doctor_id, date)
) ENGINE=InnoDB;

-- ---------- EMR ----------
CREATE TABLE visits (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id INT UNSIGNED NOT NULL,
  doctor_id INT UNSIGNED NOT NULL,
  appointment_id INT UNSIGNED NULL,
  visit_date DATETIME NOT NULL,
  status ENUM('in_progress','completed') NOT NULL DEFAULT 'in_progress',
  chief_complaint TEXT NULL,
  present_illness TEXT NULL,
  physical_exam TEXT NULL,
  diagnosis TEXT NULL,
  icd10 VARCHAR(20) NULL,
  treatment_plan TEXT NULL,
  notes TEXT NULL,
  -- vitals
  weight_kg DECIMAL(5,2) NULL,
  height_cm DECIMAL(5,2) NULL,
  temperature_c DECIMAL(4,1) NULL,
  pulse_bpm SMALLINT NULL,
  resp_rate SMALLINT NULL,
  bp_systolic SMALLINT NULL,
  bp_diastolic SMALLINT NULL,
  spo2 SMALLINT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
  FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE,
  FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE SET NULL,
  INDEX idx_visit_patient (patient_id, visit_date)
) ENGINE=InnoDB;

CREATE TABLE prescriptions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  visit_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  dosage VARCHAR(100) NULL,        -- e.g. "500 mg"
  frequency VARCHAR(100) NULL,     -- e.g. "3x daily after meals"
  duration VARCHAR(100) NULL,      -- e.g. "5 days"
  quantity INT NOT NULL DEFAULT 1,
  instructions TEXT NULL,
  FOREIGN KEY (visit_id) REFERENCES visits(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------- Stock ----------
CREATE TABLE products (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  sku VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(200) NOT NULL,
  category ENUM('medicine','supply','equipment','other') NOT NULL DEFAULT 'medicine',
  unit VARCHAR(30) NOT NULL DEFAULT 'unit',     -- tablet, bottle, box...
  cost_price DECIMAL(10,2) NOT NULL DEFAULT 0,
  sell_price DECIMAL(10,2) NOT NULL DEFAULT 0,
  stock_qty INT NOT NULL DEFAULT 0,             -- maintained by stock_movements
  reorder_level INT NOT NULL DEFAULT 10,
  expiry_date DATE NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE stock_movements (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id INT UNSIGNED NOT NULL,
  type ENUM('in','out','adjustment') NOT NULL,
  quantity INT NOT NULL,                        -- positive number; sign implied by type (adjustment = new absolute qty delta)
  reason VARCHAR(255) NULL,                     -- e.g. "purchase", "sale INV-0001", "expired"
  reference VARCHAR(100) NULL,                  -- e.g. invoice no
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  INDEX idx_sm_product (product_id, created_at)
) ENGINE=InnoDB;

-- ---------- POS ----------
CREATE TABLE services (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  price DECIMAL(10,2) NOT NULL DEFAULT 0,
  active TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE invoices (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  invoice_no VARCHAR(20) NOT NULL UNIQUE,       -- INV-000001
  patient_id INT UNSIGNED NULL,
  visit_id INT UNSIGNED NULL,
  subtotal DECIMAL(10,2) NOT NULL DEFAULT 0,
  discount DECIMAL(10,2) NOT NULL DEFAULT 0,
  tax DECIMAL(10,2) NOT NULL DEFAULT 0,
  total DECIMAL(10,2) NOT NULL DEFAULT 0,
  payment_method ENUM('cash','card','transfer','other') NOT NULL DEFAULT 'cash',
  status ENUM('pending','paid','cancelled') NOT NULL DEFAULT 'pending',
  paid_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE SET NULL,
  FOREIGN KEY (visit_id) REFERENCES visits(id) ON DELETE SET NULL,
  INDEX idx_inv_created (created_at)
) ENGINE=InnoDB;

CREATE TABLE invoice_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  invoice_id INT UNSIGNED NOT NULL,
  item_type ENUM('product','service') NOT NULL,
  product_id INT UNSIGNED NULL,
  service_id INT UNSIGNED NULL,
  description VARCHAR(255) NOT NULL,            -- snapshot of name at sale time
  quantity INT NOT NULL DEFAULT 1,
  unit_price DECIMAL(10,2) NOT NULL DEFAULT 0,
  total DECIMAL(10,2) NOT NULL DEFAULT 0,
  FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------- Documents ----------
CREATE TABLE doc_templates (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  category VARCHAR(100) NOT NULL DEFAULT 'general',  -- certificate, referral, consent...
  content MEDIUMTEXT NOT NULL,                  -- HTML with {{placeholders}}
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE documents (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  template_id INT UNSIGNED NULL,
  patient_id INT UNSIGNED NULL,
  visit_id INT UNSIGNED NULL,
  title VARCHAR(255) NOT NULL,
  content MEDIUMTEXT NOT NULL,                  -- rendered HTML
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (template_id) REFERENCES doc_templates(id) ON DELETE SET NULL,
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
  FOREIGN KEY (visit_id) REFERENCES visits(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------- Settings ----------
CREATE TABLE settings (
  `key` VARCHAR(100) PRIMARY KEY,
  `value` TEXT NULL
) ENGINE=InnoDB;

INSERT INTO settings (`key`,`value`) VALUES
  ('clinic_name','Green Leaf Clinic'),
  ('clinic_address','123 Wellness Street'),
  ('clinic_phone','02-000-0000'),
  ('tax_rate','0'),
  ('currency','฿');
