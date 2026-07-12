-- Phase 3: file attachments for invoices and expenses.
-- Polymorphic table — one row per uploaded image/document, tied to an
-- invoice or an expense. The file itself is kept as a base64 data URL so the
-- backend needs no filesystem writes (same approach as settings.clinic_logo).
USE clinic_db;

CREATE TABLE IF NOT EXISTS attachments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  entity_type ENUM('invoice','expense') NOT NULL,
  entity_id INT UNSIGNED NOT NULL,
  filename VARCHAR(255) NOT NULL,          -- original file name (display only)
  mime_type VARCHAR(120) NOT NULL,         -- e.g. image/png, application/pdf
  size_bytes INT UNSIGNED NOT NULL DEFAULT 0,
  data LONGTEXT NOT NULL,                  -- full data URL: data:<mime>;base64,<...>
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_att_entity (entity_type, entity_id)
) ENGINE=InnoDB;
