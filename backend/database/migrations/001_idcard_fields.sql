-- Thai ID-card reader fields for patients (title, EN names, citizen id, structured address)
USE clinic_db;

ALTER TABLE patients
  ADD COLUMN title VARCHAR(40) NULL AFTER hn,
  ADD COLUMN first_name_en VARCHAR(100) NULL AFTER last_name,
  ADD COLUMN last_name_en VARCHAR(100) NULL AFTER first_name_en,
  ADD COLUMN citizen_id VARCHAR(20) NULL AFTER last_name_en,
  ADD COLUMN soi VARCHAR(120) NULL AFTER address,
  ADD COLUMN road VARCHAR(120) NULL AFTER soi,
  ADD COLUMN province VARCHAR(120) NULL AFTER road,
  ADD COLUMN district VARCHAR(120) NULL AFTER province,
  ADD COLUMN subdistrict VARCHAR(120) NULL AFTER district,
  ADD INDEX idx_patients_citizen (citizen_id);
