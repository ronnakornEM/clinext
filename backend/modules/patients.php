<?php
// Patients module:
//   GET    /api/patients?search=        — list (search hn/first_name/last_name/phone)
//   GET    /api/patients/{id}           — single patient
//   GET    /api/patients/{id}/summary   — appointments/visits/invoices/documents history
//   POST   /api/patients                — create (auto HN)
//   PUT    /api/patients/{id}           — update
//   DELETE /api/patients/{id}           — delete

const PATIENTS_COLS = [
    'title', 'first_name', 'last_name', 'first_name_en', 'last_name_en',
    'citizen_id', 'gender', 'birth_date', 'phone', 'email',
    'address', 'soi', 'road', 'province', 'district', 'subdistrict',
    'blood_type', 'allergies', 'chronic_conditions', 'notes',
];

function patients_find(int $id): array
{
    $row = q_one('SELECT * FROM patients WHERE id = ?', [$id]);
    if (!$row) json_error('Patient not found', 404);
    return $row;
}

/** Normalize optional fields: turn '' into NULL for nullable columns. */
function patients_clean(array $data): array
{
    foreach (['title', 'first_name_en', 'last_name_en', 'citizen_id', 'birth_date', 'phone', 'email',
              'address', 'soi', 'road', 'province', 'district', 'subdistrict',
              'allergies', 'chronic_conditions', 'notes'] as $k) {
        if (array_key_exists($k, $data) && $data[$k] === '') $data[$k] = null;
    }
    return $data;
}

function handle_request(string $method, string $resource, array $seg): void
{
    if ($resource !== 'patients') return;

    // /api/patients
    if (count($seg) === 0) {
        if ($method === 'GET') {
            $search = trim($_GET['search'] ?? '');
            if ($search !== '') {
                $like = '%' . $search . '%';
                $rows = q_all(
                    'SELECT * FROM patients
                     WHERE hn LIKE ? OR first_name LIKE ? OR last_name LIKE ? OR phone LIKE ?
                        OR citizen_id LIKE ? OR first_name_en LIKE ? OR last_name_en LIKE ?
                     ORDER BY id DESC LIMIT 200',
                    [$like, $like, $like, $like, $like, $like, $like]
                );
            } else {
                $rows = q_all('SELECT * FROM patients ORDER BY id DESC LIMIT 200');
            }
            json_ok($rows);
        }
        if ($method === 'POST') {
            $data = patients_clean(input());
            require_fields($data, ['first_name', 'last_name']);
            $next = (int) (q_one('SELECT COALESCE(MAX(id), 0) + 1 AS n FROM patients')['n']);
            $data['hn'] = 'HN-' . str_pad((string) $next, 6, '0', STR_PAD_LEFT);
            $id = insert_row('patients', $data, array_merge(['hn'], PATIENTS_COLS));
            json_ok(patients_find($id), 201);
        }
        return;
    }

    if (!ctype_digit($seg[0])) return;
    $id = (int) $seg[0];

    // /api/patients/{id}/summary
    if (count($seg) === 2 && $seg[1] === 'summary' && $method === 'GET') {
        patients_find($id); // 404 if missing
        $appointments = q_all(
            'SELECT a.*, d.name AS doctor_name, d.color AS doctor_color
             FROM appointments a JOIN doctors d ON d.id = a.doctor_id
             WHERE a.patient_id = ?
             ORDER BY a.date DESC, a.start_time DESC LIMIT 20',
            [$id]
        );
        $visits = q_all(
            'SELECT v.*, d.name AS doctor_name
             FROM visits v JOIN doctors d ON d.id = v.doctor_id
             WHERE v.patient_id = ?
             ORDER BY v.visit_date DESC LIMIT 20',
            [$id]
        );
        $invoices = q_all(
            'SELECT * FROM invoices WHERE patient_id = ? ORDER BY id DESC LIMIT 20',
            [$id]
        );
        $documents = q_all(
            'SELECT doc.*, t.name AS template_name
             FROM documents doc LEFT JOIN doc_templates t ON t.id = doc.template_id
             WHERE doc.patient_id = ?
             ORDER BY doc.id DESC LIMIT 20',
            [$id]
        );
        json_ok([
            'appointments' => $appointments,
            'visits'       => $visits,
            'invoices'     => $invoices,
            'documents'    => $documents,
        ]);
    }

    // /api/patients/{id}
    if (count($seg) === 1) {
        if ($method === 'GET') {
            json_ok(patients_find($id));
        }
        if ($method === 'PUT') {
            patients_find($id);
            $data = patients_clean(input());
            update_row('patients', $id, $data, PATIENTS_COLS);
            json_ok(patients_find($id));
        }
        if ($method === 'DELETE') {
            patients_find($id);
            q_exec('DELETE FROM patients WHERE id = ?', [$id]);
            json_ok(true);
        }
    }
}
