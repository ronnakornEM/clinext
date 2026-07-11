<?php
// Documents module: resources "templates" (doc_templates) and "documents".
//
// templates:
//   GET    /api/templates                 — list ORDER BY name
//   GET    /api/templates/{id}            — single template
//   GET    /api/templates/{id}/render     — render with ?patient_id=&visit_id=&prescription_id=
//   POST   /api/templates                 — create (require name, content)
//   PUT    /api/templates/{id}            — update
//   DELETE /api/templates/{id}            — delete
//
// documents:
//   GET    /api/documents?patient_id=&visit_id=&search=  — list with joins, LIMIT 200
//   GET    /api/documents/{id}            — single with joins
//   POST   /api/documents                 — create (require title, content); assigns doc_no
//   PUT    /api/documents/{id}            — update title/content
//   DELETE /api/documents/{id}            — delete

function handle_request(string $method, string $resource, array $seg): void
{
    if ($resource === 'templates') {
        documents_handle_templates($method, $seg);
    } elseif ($resource === 'documents') {
        documents_handle_documents($method, $seg);
    }
}

/* ---------------- doc numbers ---------------- */

/** Map a template category to a document-number prefix. */
function documents_prefix_for(?string $category): string
{
    return match ($category) {
        'certificate'  => 'MC',
        'referral'     => 'RF',
        'consent'      => 'CS',
        'prescription' => 'RX',
        'label'        => 'LB',
        default        => 'DOC',
    };
}

/** Format a document number, e.g. MC-25690001. */
function documents_format_no(string $prefix, int $year, int $no): string
{
    return $prefix . '-' . $year . str_pad((string) $no, 4, '0', STR_PAD_LEFT);
}

/** Current Buddhist Era year (CE + 543). */
function documents_be_year(): int
{
    return (int) date('Y') + 543;
}

/* ---------------- templates ---------------- */

function documents_handle_templates(string $method, array $seg): void
{
    if ($method === 'GET' && count($seg) === 0) {
        json_ok(q_all('SELECT * FROM doc_templates ORDER BY name'));
    }

    if ($method === 'POST' && count($seg) === 0) {
        $data = input();
        require_fields($data, ['name', 'content']);
        $id = insert_row('doc_templates', $data, ['name', 'category', 'content']);
        json_ok(q_one('SELECT * FROM doc_templates WHERE id = ?', [$id]), 201);
    }

    if (count($seg) >= 1 && ctype_digit($seg[0])) {
        $id = (int) $seg[0];

        if ($method === 'GET' && count($seg) === 2 && $seg[1] === 'render') {
            documents_render_template($id);
        }

        if (count($seg) === 1) {
            if ($method === 'GET') {
                $row = q_one('SELECT * FROM doc_templates WHERE id = ?', [$id]);
                if (!$row) json_error('Template not found', 404);
                json_ok($row);
            }
            if ($method === 'PUT') {
                if (!q_one('SELECT id FROM doc_templates WHERE id = ?', [$id])) {
                    json_error('Template not found', 404);
                }
                update_row('doc_templates', $id, input(), ['name', 'category', 'content']);
                json_ok(q_one('SELECT * FROM doc_templates WHERE id = ?', [$id]));
            }
            if ($method === 'DELETE') {
                $n = q_exec('DELETE FROM doc_templates WHERE id = ?', [$id]);
                if ($n === 0) json_error('Template not found', 404);
                json_ok(true);
            }
        }
    }
}

/** Trim trailing zeros from a decimal string ("72.50" → "72.5", "36.0" → "36"). */
function documents_trim_num($v): ?string
{
    if ($v === null || $v === '') return null;
    $s = (string) $v;
    if (str_contains($s, '.')) {
        $s = rtrim(rtrim($s, '0'), '.');
    }
    return $s;
}

/** GET /api/templates/{id}/render?patient_id=&visit_id=&prescription_id= */
function documents_render_template(int $id): void
{
    $tpl = q_one('SELECT * FROM doc_templates WHERE id = ?', [$id]);
    if (!$tpl) json_error('Template not found', 404);

    $patientId = isset($_GET['patient_id']) && ctype_digit((string) $_GET['patient_id'])
        ? (int) $_GET['patient_id'] : null;
    $visitId = isset($_GET['visit_id']) && ctype_digit((string) $_GET['visit_id'])
        ? (int) $_GET['visit_id'] : null;
    $prescriptionId = isset($_GET['prescription_id']) && ctype_digit((string) $_GET['prescription_id'])
        ? (int) $_GET['prescription_id'] : null;

    // Clinic settings
    $settings = [];
    foreach (q_all('SELECT `key`, `value` FROM settings') as $r) {
        $settings[$r['key']] = $r['value'];
    }

    $vals = [
        'clinic_name'    => $settings['clinic_name'] ?? null,
        'clinic_address' => $settings['clinic_address'] ?? null,
        'clinic_phone'   => $settings['clinic_phone'] ?? null,
        'date'           => date('j F Y'), // e.g. "11 July 2026"
    ];

    // {{clinic_logo}} — inline <img> when a logo is configured, else empty string.
    $logo = $settings['clinic_logo'] ?? '';
    $vals['clinic_logo'] = $logo !== ''
        ? '<img src="' . htmlspecialchars($logo, ENT_QUOTES, 'UTF-8') . '" style="height:32px;object-fit:contain"/>'
        : '';

    // {{doc_number}} — PREVIEW of the next number for this template's prefix.
    // The real number is assigned (and the sequence incremented) at save time.
    $prefix = documents_prefix_for($tpl['category']);
    $year = documents_be_year();
    $seq = q_one('SELECT next_no FROM doc_sequences WHERE prefix = ? AND seq_year = ?', [$prefix, $year]);
    $vals['doc_number'] = documents_format_no($prefix, $year, $seq ? (int) $seq['next_no'] : 1);

    // Medication-label context: resolve prescription → visit, product.
    if ($prescriptionId !== null) {
        $rx = q_one(
            'SELECT pr.*, p.name AS product_name, p.unit AS product_unit, p.warning AS product_warning
             FROM prescriptions pr
             JOIN products p ON p.id = pr.product_id
             WHERE pr.id = ?',
            [$prescriptionId]
        );
        if (!$rx) json_error('Prescription not found', 404);

        $vals['medication_name'] = $rx['product_name'];
        $instr = array_filter(
            [$rx['dosage'], $rx['frequency'], $rx['duration'], $rx['instructions']],
            fn($x) => $x !== null && trim((string) $x) !== ''
        );
        $vals['instruction'] = $instr ? implode(' ', $instr) : null;
        $vals['amount'] = $rx['quantity'] . ' ' . $rx['product_unit'];
        $vals['warning'] = ($rx['product_warning'] !== null && $rx['product_warning'] !== '')
            ? $rx['product_warning'] : '—';

        // Standard placeholders resolve from the prescription's visit.
        $visitId = (int) $rx['visit_id'];
    }

    if ($visitId !== null) {
        $v = q_one(
            'SELECT v.*, d.name AS doctor_name
             FROM visits v LEFT JOIN doctors d ON d.id = v.doctor_id
             WHERE v.id = ?',
            [$visitId]
        );
        if ($v) {
            if ($patientId === null) $patientId = (int) $v['patient_id'];

            $vals['doctor_name']    = $v['doctor_name'];
            $vals['diagnosis']      = $v['diagnosis'];
            $vals['icd10']          = $v['icd10'];
            $vals['treatment_plan'] = $v['treatment_plan'];

            // Vitals
            $weight = documents_trim_num($v['weight_kg']);
            $height = documents_trim_num($v['height_cm']);
            $vals['weight']      = $weight;
            $vals['height']      = $height;
            $vals['temperature'] = documents_trim_num($v['temperature_c']);
            $vals['pulse']       = $v['pulse_bpm'] !== null ? (string) $v['pulse_bpm'] : null;
            $vals['resp_rate']   = $v['resp_rate'] !== null ? (string) $v['resp_rate'] : null;
            $vals['spo2']        = $v['spo2'] !== null ? (string) $v['spo2'] : null;
            if ($v['bp_systolic'] !== null && $v['bp_diastolic'] !== null) {
                $vals['bp'] = $v['bp_systolic'] . '/' . $v['bp_diastolic'] . ' mmHg';
            }
            if ($weight !== null && $height !== null && (float) $height > 0) {
                $m = (float) $height / 100;
                $vals['bmi'] = documents_trim_num(number_format((float) $weight / ($m * $m), 1, '.', ''));
            }

            $rxRows = q_all(
                'SELECT pr.dosage, pr.frequency, pr.duration, pr.quantity,
                        p.name AS product_name, p.unit
                 FROM prescriptions pr
                 JOIN products p ON p.id = pr.product_id
                 WHERE pr.visit_id = ?
                 ORDER BY pr.id',
                [$visitId]
            );
            if ($rxRows) {
                $items = '';
                foreach ($rxRows as $r) {
                    $parts = array_filter([$r['dosage'], $r['frequency'], $r['duration']],
                        fn($x) => $x !== null && $x !== '');
                    $line = $r['product_name'];
                    if ($parts) $line .= ' — ' . implode(', ', $parts);
                    $line .= ' ×' . $r['quantity'] . ' ' . $r['unit'];
                    $items .= '<li>' . htmlspecialchars($line, ENT_QUOTES, 'UTF-8') . '</li>';
                }
                $vals['prescriptions'] = '<ul>' . $items . '</ul>';
            }
        }
    }

    $patientName = null;
    if ($patientId !== null) {
        $p = q_one('SELECT * FROM patients WHERE id = ?', [$patientId]);
        if ($p) {
            $patientName = trim($p['first_name'] . ' ' . $p['last_name']);
            $vals['patient_name']   = $patientName;
            $vals['patient_hn']     = $p['hn'];
            $vals['patient_gender'] = $p['gender'];
            if (!empty($p['birth_date'])) {
                $birth = new DateTime($p['birth_date']);
                $vals['patient_birth_date'] = $birth->format('j F Y');
                $vals['patient_age'] = (string) $birth->diff(new DateTime('today'))->y;
            }
        }
    }

    $content = preg_replace_callback(
        '/\{\{(\w+)\}\}/',
        function (array $m) use ($vals): string {
            $v = $vals[$m[1]] ?? null;
            // clinic_logo may legitimately be an empty string
            if ($m[1] === 'clinic_logo') return (string) ($v ?? '');
            return ($v === null || $v === '') ? '______' : (string) $v;
        },
        $tpl['content']
    );

    json_ok([
        'title'   => $tpl['name'] . ' - ' . ($patientName ?? 'Untitled'),
        'content' => $content,
    ]);
}

/* ---------------- documents ---------------- */

const DOCUMENTS_SELECT = "
    SELECT d.*,
           CONCAT(p.first_name, ' ', p.last_name) AS patient_name,
           p.hn AS patient_hn,
           t.name AS template_name
    FROM documents d
    LEFT JOIN patients p ON p.id = d.patient_id
    LEFT JOIN doc_templates t ON t.id = d.template_id
";

function documents_handle_documents(string $method, array $seg): void
{
    if ($method === 'GET' && count($seg) === 0) {
        $where = [];
        $params = [];
        if (isset($_GET['patient_id']) && ctype_digit((string) $_GET['patient_id'])) {
            $where[] = 'd.patient_id = ?';
            $params[] = (int) $_GET['patient_id'];
        }
        if (isset($_GET['visit_id']) && ctype_digit((string) $_GET['visit_id'])) {
            $where[] = 'd.visit_id = ?';
            $params[] = (int) $_GET['visit_id'];
        }
        if (isset($_GET['search']) && $_GET['search'] !== '') {
            $where[] = "(d.title LIKE ? OR CONCAT(p.first_name, ' ', p.last_name) LIKE ?)";
            $like = '%' . $_GET['search'] . '%';
            $params[] = $like;
            $params[] = $like;
        }
        $sql = DOCUMENTS_SELECT
            . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
            . ' ORDER BY d.id DESC LIMIT 200';
        json_ok(q_all($sql, $params));
    }

    if ($method === 'POST' && count($seg) === 0) {
        $data = input();
        require_fields($data, ['title', 'content']);

        // Prefix comes from the template's category (DOC when no/unknown template).
        $prefix = 'DOC';
        if (!empty($data['template_id']) && ctype_digit((string) $data['template_id'])) {
            $tpl = q_one('SELECT category FROM doc_templates WHERE id = ?', [(int) $data['template_id']]);
            if ($tpl) $prefix = documents_prefix_for($tpl['category']);
        }
        $year = documents_be_year();

        $pdo = db();
        $pdo->beginTransaction();
        try {
            $seq = q_one(
                'SELECT next_no FROM doc_sequences WHERE prefix = ? AND seq_year = ? FOR UPDATE',
                [$prefix, $year]
            );
            if ($seq) {
                $no = (int) $seq['next_no'];
                q_exec('UPDATE doc_sequences SET next_no = next_no + 1 WHERE prefix = ? AND seq_year = ?',
                    [$prefix, $year]);
            } else {
                $no = 1;
                q_exec('INSERT INTO doc_sequences (prefix, seq_year, next_no) VALUES (?, ?, 2)',
                    [$prefix, $year]);
            }
            $docNo = documents_format_no($prefix, $year, $no);

            $data['doc_no'] = $docNo;
            // Any {{doc_number}} still in the posted content becomes the real number.
            $data['content'] = str_replace('{{doc_number}}', $docNo, (string) $data['content']);

            $id = insert_row('documents', $data,
                ['doc_no', 'template_id', 'patient_id', 'visit_id', 'title', 'content']);
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $e;
        }
        json_ok(q_one(DOCUMENTS_SELECT . ' WHERE d.id = ?', [$id]), 201);
    }

    if (count($seg) === 1 && ctype_digit($seg[0])) {
        $id = (int) $seg[0];

        if ($method === 'GET') {
            $row = q_one(DOCUMENTS_SELECT . ' WHERE d.id = ?', [$id]);
            if (!$row) json_error('Document not found', 404);
            json_ok($row);
        }
        if ($method === 'PUT') {
            if (!q_one('SELECT id FROM documents WHERE id = ?', [$id])) {
                json_error('Document not found', 404);
            }
            update_row('documents', $id, input(), ['title', 'content']);
            json_ok(q_one(DOCUMENTS_SELECT . ' WHERE d.id = ?', [$id]));
        }
        if ($method === 'DELETE') {
            $n = q_exec('DELETE FROM documents WHERE id = ?', [$id]);
            if ($n === 0) json_error('Document not found', 404);
            json_ok(true);
        }
    }
}
