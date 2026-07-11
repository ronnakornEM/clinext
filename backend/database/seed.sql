-- Sample data for Clinic Management System
USE clinic_db;

INSERT INTO doctors (name, specialty, phone, email, color) VALUES
('Dr. Somchai Prasert', 'General Practice', '081-111-1111', 'somchai@clinic.test', '#34d399'),
('Dr. Nara Wong', 'Pediatrics', '081-222-2222', 'nara@clinic.test', '#60a5fa'),
('Dr. Kanya Srisuk', 'Dermatology', '081-333-3333', 'kanya@clinic.test', '#f9a8d4');

INSERT INTO patients (hn, first_name, last_name, gender, birth_date, phone, email, blood_type, allergies, chronic_conditions) VALUES
('HN-000001','Anan','Chaiyo','male','1985-04-12','089-000-0001','anan@example.com','O+','Penicillin','Hypertension'),
('HN-000002','Malee','Suksan','female','1992-11-03','089-000-0002','malee@example.com','A+',NULL,NULL),
('HN-000003','Preecha','Wongsa','male','1978-01-25','089-000-0003',NULL,'B+','Aspirin','Diabetes type 2'),
('HN-000004','Suda','Rattana','female','2015-06-30','089-000-0004',NULL,'AB+',NULL,'Asthma'),
('HN-000005','Wichai','Thongdee','male','1965-09-18','089-000-0005',NULL,'O-',NULL,'Hyperlipidemia');

INSERT INTO products (sku, name, category, unit, cost_price, sell_price, stock_qty, reorder_level, expiry_date) VALUES
('MED-001','Paracetamol 500mg','medicine','tablet',0.50,2.00,500,100,'2027-05-01'),
('MED-002','Amoxicillin 500mg','medicine','capsule',2.00,5.00,300,80,'2026-12-01'),
('MED-003','Cetirizine 10mg','medicine','tablet',1.00,3.00,200,50,'2027-02-01'),
('MED-004','Omeprazole 20mg','medicine','capsule',1.50,4.00,150,40,'2026-10-15'),
('MED-005','Ibuprofen 400mg','medicine','tablet',0.80,2.50,8,50,'2026-09-01'),
('MED-006','ORS Sachet','medicine','sachet',3.00,8.00,120,30,'2027-01-01'),
('SUP-001','Syringe 3ml','supply','piece',2.00,5.00,400,100,NULL),
('SUP-002','Gauze Pad 4x4','supply','pack',10.00,20.00,90,40,NULL),
('SUP-003','Alcohol Swab','supply','box',25.00,45.00,5,20,NULL),
('SUP-004','Examination Gloves M','supply','box',80.00,120.00,60,15,NULL);

INSERT INTO stock_movements (product_id, type, quantity, reason)
SELECT id, 'in', stock_qty, 'initial stock' FROM products;

INSERT INTO services (name, price) VALUES
('General Consultation', 300.00),
('Follow-up Consultation', 200.00),
('Wound Dressing', 250.00),
('Injection Service', 150.00),
('Blood Pressure Check', 50.00),
('Blood Glucose Test', 100.00),
('Medical Certificate Issuance', 100.00),
('Ear Irrigation', 400.00);

INSERT INTO appointments (patient_id, doctor_id, date, start_time, end_time, status, reason) VALUES
(1, 1, CURDATE(), '09:00', '09:30', 'confirmed', 'Blood pressure follow-up'),
(2, 1, CURDATE(), '10:00', '10:30', 'scheduled', 'Fever and sore throat'),
(3, 2, CURDATE(), '10:30', '11:00', 'arrived', 'Diabetes check'),
(4, 2, CURDATE(), '13:00', '13:30', 'scheduled', 'Asthma review'),
(5, 3, CURDATE(), '14:00', '14:30', 'scheduled', 'Skin rash'),
(1, 1, DATE_ADD(CURDATE(), INTERVAL 1 DAY), '09:30', '10:00', 'scheduled', 'Lab result review'),
(2, 3, DATE_ADD(CURDATE(), INTERVAL 2 DAY), '11:00', '11:30', 'scheduled', 'Acne consultation'),
(3, 1, DATE_SUB(CURDATE(), INTERVAL 3 DAY), '09:00', '09:30', 'completed', 'Diabetes check'),
(4, 2, DATE_SUB(CURDATE(), INTERVAL 5 DAY), '15:00', '15:30', 'completed', 'Cough and cold'),
(5, 1, DATE_SUB(CURDATE(), INTERVAL 7 DAY), '16:00', '16:30', 'no_show', 'Annual checkup');

INSERT INTO visits (patient_id, doctor_id, visit_date, status, chief_complaint, diagnosis, icd10, treatment_plan, weight_kg, height_cm, temperature_c, pulse_bpm, bp_systolic, bp_diastolic, spo2) VALUES
(3, 1, DATE_SUB(NOW(), INTERVAL 3 DAY), 'completed', 'Routine diabetes follow-up', 'Type 2 diabetes mellitus, controlled', 'E11.9', 'Continue metformin, diet control, follow up 3 months', 72.5, 168.0, 36.6, 78, 132, 84, 98),
(4, 2, DATE_SUB(NOW(), INTERVAL 5 DAY), 'completed', 'Cough and runny nose 3 days', 'Acute upper respiratory infection', 'J06.9', 'Symptomatic treatment, rest, fluids', 22.0, 118.0, 37.8, 96, NULL, NULL, 99),
(1, 1, DATE_SUB(NOW(), INTERVAL 10 DAY), 'completed', 'Headache and dizziness', 'Essential hypertension', 'I10', 'Adjust amlodipine dose, low-salt diet', 80.2, 172.0, 36.5, 82, 148, 92, 97);

INSERT INTO prescriptions (visit_id, product_id, dosage, frequency, duration, quantity, instructions) VALUES
(2, 1, '250 mg', '3x daily', '3 days', 9, 'Take after meals'),
(2, 3, '5 mg', '1x daily at bedtime', '5 days', 5, NULL),
(3, 1, '500 mg', 'As needed for headache', '—', 10, 'Max 4 g per day');

INSERT INTO invoices (invoice_no, patient_id, visit_id, subtotal, discount, tax, total, payment_method, status, paid_at, created_at) VALUES
('INV-000001', 3, 1, 400.00, 0, 0, 400.00, 'cash', 'paid', DATE_SUB(NOW(), INTERVAL 3 DAY), DATE_SUB(NOW(), INTERVAL 3 DAY)),
('INV-000002', 4, 2, 345.00, 0, 0, 345.00, 'transfer', 'paid', DATE_SUB(NOW(), INTERVAL 5 DAY), DATE_SUB(NOW(), INTERVAL 5 DAY)),
('INV-000003', 1, 3, 520.00, 20.00, 0, 500.00, 'card', 'paid', DATE_SUB(NOW(), INTERVAL 10 DAY), DATE_SUB(NOW(), INTERVAL 10 DAY));

INSERT INTO invoice_items (invoice_id, item_type, product_id, service_id, description, quantity, unit_price, total) VALUES
(1, 'service', NULL, 1, 'General Consultation', 1, 300.00, 300.00),
(1, 'service', NULL, 6, 'Blood Glucose Test', 1, 100.00, 100.00),
(2, 'service', NULL, 1, 'General Consultation', 1, 300.00, 300.00),
(2, 'product', 1, NULL, 'Paracetamol 500mg', 9, 2.00, 18.00),
(2, 'product', 3, NULL, 'Cetirizine 10mg', 5, 3.00, 15.00),
(2, 'product', 6, NULL, 'ORS Sachet', 1, 8.00, 8.00),
(3, 'service', NULL, 1, 'General Consultation', 1, 300.00, 300.00),
(3, 'service', NULL, 5, 'Blood Pressure Check', 1, 50.00, 50.00),
(3, 'product', 1, NULL, 'Paracetamol 500mg', 10, 2.00, 20.00),
(3, 'service', NULL, 7, 'Medical Certificate Issuance', 1, 100.00, 100.00),
(3, 'product', 4, NULL, 'Omeprazole 20mg', 10, 4.00, 40.00),
(3, 'service', NULL, 4, 'Injection Service', 1, 150.00, 150.00);

INSERT INTO doc_templates (name, category, content) VALUES
('Medical Certificate', 'certificate',
'<div style="text-align:center"><h2>{{clinic_name}}</h2><p>{{clinic_address}} · Tel {{clinic_phone}}</p><h3 style="margin-top:24px">MEDICAL CERTIFICATE</h3></div>
<p>Date: {{date}}</p>
<p>This is to certify that <strong>{{patient_name}}</strong> (HN: {{patient_hn}}), born {{patient_birth_date}}, was examined at this clinic on {{date}}.</p>
<p>Diagnosis: <strong>{{diagnosis}}</strong></p>
<p>Recommendation: rest for ______ day(s) from ______ to ______.</p>
<br/><br/>
<p style="text-align:right">Signature: ______________________<br/>{{doctor_name}}<br/>Attending Physician</p>'),
('Referral Letter', 'referral',
'<div style="text-align:center"><h2>{{clinic_name}}</h2><p>{{clinic_address}} · Tel {{clinic_phone}}</p><h3 style="margin-top:24px">REFERRAL LETTER</h3></div>
<p>Date: {{date}}</p>
<p>To: ______________________</p>
<p>Referring patient <strong>{{patient_name}}</strong> (HN: {{patient_hn}}), age {{patient_age}}, {{patient_gender}}.</p>
<p>Diagnosis: {{diagnosis}}</p>
<p>Current treatment: {{treatment_plan}}</p>
<p>Reason for referral: ______________________</p>
<br/><br/>
<p style="text-align:right">{{doctor_name}}<br/>Referring Physician</p>'),
('Consent Form', 'consent',
'<div style="text-align:center"><h2>{{clinic_name}}</h2><h3 style="margin-top:24px">INFORMED CONSENT FORM</h3></div>
<p>Date: {{date}}</p>
<p>I, <strong>{{patient_name}}</strong> (HN: {{patient_hn}}), hereby consent to the procedure/treatment: ______________________</p>
<p>The nature, benefits, and risks of the procedure have been explained to me by {{doctor_name}}.</p>
<br/><br/>
<p>Patient signature: ______________________ &nbsp;&nbsp; Witness: ______________________</p>'),
('Prescription Note', 'prescription',
'<div style="text-align:center"><h2>{{clinic_name}}</h2><p>{{clinic_address}} · Tel {{clinic_phone}}</p><h3 style="margin-top:24px">PRESCRIPTION</h3></div>
<p>Date: {{date}} &nbsp;&nbsp; Patient: <strong>{{patient_name}}</strong> (HN: {{patient_hn}}) &nbsp;&nbsp; Age: {{patient_age}}</p>
<p>Diagnosis: {{diagnosis}}</p>
<p>℞</p>
<p>{{prescriptions}}</p>
<br/>
<p style="text-align:right">{{doctor_name}}</p>');
