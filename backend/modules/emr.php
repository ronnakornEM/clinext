<?php
// EMR module: visits + prescriptions + ICD-10 / diagnosis catalogs
// Resources:
//   GET    /api/visits?patient_id=&doctor_id=&status=&search=
//   GET    /api/visits/last-vitals?patient_id=&exclude=   (latest weight/height of a patient)
//   GET    /api/visits/{id}            (includes "prescriptions" array)
//   POST   /api/visits
//   PUT    /api/visits/{id}
//   DELETE /api/visits/{id}
//   GET    /api/prescriptions?visit_id=
//   POST   /api/prescriptions
//   PUT    /api/prescriptions/{id}
//   DELETE /api/prescriptions/{id}
//   GET    /api/icd10?search=          (match code OR description)
//   POST   /api/icd10                  {code, description?} — insert-or-return-existing
//   GET    /api/diagnoses?search=      (match name)
//   POST   /api/diagnoses              {name, icd10?} — insert-or-return-existing

const EMR_VISIT_CLINICAL_COLS = [
    'visit_date', 'status',
    'chief_complaint', 'present_illness', 'physical_exam',
    'diagnosis', 'icd10', 'treatment_plan', 'notes',
    'weight_kg', 'height_cm', 'temperature_c', 'pulse_bpm',
    'resp_rate', 'bp_systolic', 'bp_diastolic', 'spo2',
];

const EMR_RX_COLS = ['visit_id', 'product_id', 'dosage', 'frequency', 'duration', 'quantity', 'instructions'];

/** Convert empty strings to NULL so numeric/nullable columns accept them. */
function emr_nulls(array $data): array
{
    foreach ($data as $k => $v) {
        if ($v === '') $data[$k] = null;
    }
    return $data;
}

function emr_visit_joins(): string
{
    return "SELECT v.*,
              CONCAT(p.first_name, ' ', p.last_name) AS patient_name,
              p.hn AS patient_hn,
              d.name AS doctor_name
            FROM visits v
            JOIN patients p ON p.id = v.patient_id
            JOIN doctors d ON d.id = v.doctor_id";
}

function emr_get_visit(int $id): ?array
{
    return q_one(emr_visit_joins() . ' WHERE v.id = ?', [$id]);
}

function emr_visit_prescriptions(int $visitId): array
{
    return q_all(
        'SELECT pr.*, prod.name AS product_name, prod.unit
         FROM prescriptions pr
         JOIN products prod ON prod.id = pr.product_id
         WHERE pr.visit_id = ?
         ORDER BY pr.id',
        [$visitId]
    );
}

function emr_handle_visits(string $method, array $seg): void
{
    $id = isset($seg[0]) && ctype_digit($seg[0]) ? (int) $seg[0] : null;

    // GET /api/visits/last-vitals?patient_id=&exclude= → latest visit of the
    // patient (excluding the given visit) that recorded weight or height.
    if ($method === 'GET' && ($seg[0] ?? null) === 'last-vitals') {
        if (empty($_GET['patient_id'])) json_error('Missing required parameter: patient_id', 422);
        $params = [(int) $_GET['patient_id']];
        $exclude = '';
        if (!empty($_GET['exclude'])) {
            $exclude = ' AND id <> ?';
            $params[] = (int) $_GET['exclude'];
        }
        $row = q_one(
            "SELECT weight_kg, height_cm, visit_date
             FROM visits
             WHERE patient_id = ?$exclude
               AND (weight_kg IS NOT NULL OR height_cm IS NOT NULL)
             ORDER BY visit_date DESC, id DESC
             LIMIT 1",
            $params
        );
        json_ok($row);
    }

    if ($method === 'GET' && $id === null) {
        $where  = [];
        $params = [];
        if (!empty($_GET['patient_id'])) {
            $where[] = 'v.patient_id = ?';
            $params[] = (int) $_GET['patient_id'];
        }
        if (!empty($_GET['doctor_id'])) {
            $where[] = 'v.doctor_id = ?';
            $params[] = (int) $_GET['doctor_id'];
        }
        if (!empty($_GET['status'])) {
            $where[] = 'v.status = ?';
            $params[] = $_GET['status'];
        }
        if (!empty($_GET['search'])) {
            $like = '%' . $_GET['search'] . '%';
            $where[] = "(CONCAT(p.first_name, ' ', p.last_name) LIKE ? OR p.hn LIKE ? OR v.diagnosis LIKE ? OR v.chief_complaint LIKE ?)";
            array_push($params, $like, $like, $like, $like);
        }
        $sql = emr_visit_joins()
            . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
            . ' ORDER BY v.visit_date DESC LIMIT 200';
        json_ok(q_all($sql, $params));
    }

    if ($method === 'GET' && $id !== null) {
        $visit = emr_get_visit($id);
        if (!$visit) json_error('Visit not found', 404);
        $visit['prescriptions'] = emr_visit_prescriptions($id);
        json_ok($visit);
    }

    if ($method === 'POST' && $id === null) {
        $data = emr_nulls(input());
        require_fields($data, ['patient_id', 'doctor_id']);
        if (empty($data['visit_date'])) $data['visit_date'] = q_one('SELECT NOW() AS now_ts')['now_ts'];
        $allowed = array_merge(['patient_id', 'doctor_id', 'appointment_id'], EMR_VISIT_CLINICAL_COLS);
        $newId = insert_row('visits', $data, $allowed);
        if (!empty($data['appointment_id'])) {
            q_exec("UPDATE appointments SET status = 'arrived' WHERE id = ?", [(int) $data['appointment_id']]);
        }
        json_ok(emr_get_visit($newId), 201);
    }

    if ($method === 'PUT' && $id !== null) {
        $existing = q_one('SELECT * FROM visits WHERE id = ?', [$id]);
        if (!$existing) json_error('Visit not found', 404);
        $data = emr_nulls(input());
        update_row('visits', $id, $data, EMR_VISIT_CLINICAL_COLS);
        if (($data['status'] ?? null) === 'completed' && !empty($existing['appointment_id'])) {
            q_exec("UPDATE appointments SET status = 'completed' WHERE id = ?", [(int) $existing['appointment_id']]);
        }
        json_ok(emr_get_visit($id));
    }

    if ($method === 'DELETE' && $id !== null) {
        $deleted = q_exec('DELETE FROM visits WHERE id = ?', [$id]);
        if ($deleted === 0) json_error('Visit not found', 404);
        json_ok(true);
    }
}

function emr_handle_prescriptions(string $method, array $seg): void
{
    $id = isset($seg[0]) && ctype_digit($seg[0]) ? (int) $seg[0] : null;

    if ($method === 'GET' && $id === null) {
        $where  = '';
        $params = [];
        if (!empty($_GET['visit_id'])) {
            $where = 'WHERE pr.visit_id = ?';
            $params[] = (int) $_GET['visit_id'];
        }
        json_ok(q_all(
            "SELECT pr.*, prod.name AS product_name, prod.unit
             FROM prescriptions pr
             JOIN products prod ON prod.id = pr.product_id
             $where
             ORDER BY pr.id",
            $params
        ));
    }

    if ($method === 'POST' && $id === null) {
        $data = emr_nulls(input());
        require_fields($data, ['visit_id', 'product_id', 'quantity']);
        $newId = insert_row('prescriptions', $data, EMR_RX_COLS);
        $row = q_one(
            'SELECT pr.*, prod.name AS product_name, prod.unit
             FROM prescriptions pr JOIN products prod ON prod.id = pr.product_id
             WHERE pr.id = ?',
            [$newId]
        );
        json_ok($row, 201);
    }

    if ($method === 'PUT' && $id !== null) {
        $existing = q_one('SELECT id FROM prescriptions WHERE id = ?', [$id]);
        if (!$existing) json_error('Prescription not found', 404);
        $data = emr_nulls(input());
        update_row('prescriptions', $id, $data, ['product_id', 'dosage', 'frequency', 'duration', 'quantity', 'instructions']);
        $row = q_one(
            'SELECT pr.*, prod.name AS product_name, prod.unit
             FROM prescriptions pr JOIN products prod ON prod.id = pr.product_id
             WHERE pr.id = ?',
            [$id]
        );
        json_ok($row);
    }

    if ($method === 'DELETE' && $id !== null) {
        $deleted = q_exec('DELETE FROM prescriptions WHERE id = ?', [$id]);
        if ($deleted === 0) json_error('Prescription not found', 404);
        json_ok(true);
    }
}

function emr_handle_icd10(string $method, array $seg): void
{
    if ($method === 'GET' && !$seg) {
        $where  = '';
        $params = [];
        if (!empty($_GET['search'])) {
            $like = '%' . $_GET['search'] . '%';
            $where = 'WHERE (code LIKE ? OR description LIKE ?)';
            $params = [$like, $like];
        }
        json_ok(q_all("SELECT * FROM icd10_codes $where ORDER BY is_custom, code LIMIT 20", $params));
    }

    if ($method === 'POST' && !$seg) {
        $data = input();
        require_fields($data, ['code']);
        $code = trim((string) $data['code']);
        if ($code === '') json_error('Missing required field: code', 422);

        $existing = q_one('SELECT * FROM icd10_codes WHERE code = ?', [$code]);
        if ($existing) json_ok($existing);

        $description = trim((string) ($data['description'] ?? ''));
        if ($description === '') $description = $code;
        q_exec(
            'INSERT IGNORE INTO icd10_codes (code, description, is_custom) VALUES (?, ?, 1)',
            [$code, $description]
        );
        json_ok(q_one('SELECT * FROM icd10_codes WHERE code = ?', [$code]), 201);
    }
}

function emr_handle_diagnoses(string $method, array $seg): void
{
    if ($method === 'GET' && !$seg) {
        $where  = '';
        $params = [];
        if (!empty($_GET['search'])) {
            $where = 'WHERE name LIKE ?';
            $params = ['%' . $_GET['search'] . '%'];
        }
        json_ok(q_all("SELECT * FROM diagnoses $where ORDER BY name LIMIT 20", $params));
    }

    if ($method === 'POST' && !$seg) {
        $data = input();
        require_fields($data, ['name']);
        $name = trim((string) $data['name']);
        if ($name === '') json_error('Missing required field: name', 422);
        $icd10 = trim((string) ($data['icd10'] ?? ''));

        $existing = q_one('SELECT * FROM diagnoses WHERE name = ?', [$name]);
        if ($existing) {
            // Backfill the ICD-10 code if provided and the row had none.
            if ($icd10 !== '' && ($existing['icd10'] === null || $existing['icd10'] === '')) {
                q_exec('UPDATE diagnoses SET icd10 = ? WHERE id = ?', [$icd10, (int) $existing['id']]);
                $existing = q_one('SELECT * FROM diagnoses WHERE id = ?', [(int) $existing['id']]);
            }
            json_ok($existing);
        }

        q_exec(
            'INSERT IGNORE INTO diagnoses (name, icd10) VALUES (?, ?)',
            [$name, $icd10 !== '' ? $icd10 : null]
        );
        json_ok(q_one('SELECT * FROM diagnoses WHERE name = ?', [$name]), 201);
    }
}

function handle_request(string $method, string $resource, array $seg): void
{
    if ($resource === 'visits') emr_handle_visits($method, $seg);
    if ($resource === 'prescriptions') emr_handle_prescriptions($method, $seg);
    if ($resource === 'icd10') emr_handle_icd10($method, $seg);
    if ($resource === 'diagnoses') emr_handle_diagnoses($method, $seg);
}
