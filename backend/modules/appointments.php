<?php
// Appointments module: handles resources "doctors" and "appointments".
// doctors:      GET /api/doctors[?active=1], POST /api/doctors, PUT /api/doctors/{id}, DELETE /api/doctors/{id}
// appointments: GET /api/appointments[?date=|from=&to=|doctor_id=|patient_id=|status=],
//               GET /api/appointments/{id}, POST, PUT /{id}, DELETE /{id}

const APPT_STATUSES = ['scheduled', 'confirmed', 'arrived', 'completed', 'cancelled', 'no_show'];

const APPT_SELECT = "SELECT a.*,
    CONCAT(p.first_name, ' ', p.last_name) AS patient_name,
    p.hn AS patient_hn,
    d.name AS doctor_name,
    d.color AS doctor_color
  FROM appointments a
  JOIN patients p ON p.id = a.patient_id
  JOIN doctors d ON d.id = a.doctor_id";

/** True when the doctor has a non-cancelled appointment overlapping [$start,$end) on $date. */
function appointments_conflict(int $doctorId, string $date, string $start, string $end, ?int $excludeId = null): bool
{
    $sql = "SELECT id FROM appointments
            WHERE doctor_id = ? AND date = ? AND status <> 'cancelled'
              AND start_time < ? AND end_time > ?";
    $params = [$doctorId, $date, $end, $start];
    if ($excludeId !== null) {
        $sql .= ' AND id <> ?';
        $params[] = $excludeId;
    }
    return q_one($sql . ' LIMIT 1', $params) !== null;
}

/** 422 (instead of a raw FK 500) when a supplied patient_id/doctor_id does not exist. */
function appointments_check_refs(array $data): void
{
    if (isset($data['patient_id']) && !q_one('SELECT id FROM patients WHERE id = ?', [(int) $data['patient_id']])) {
        json_error('Patient not found', 422);
    }
    if (isset($data['doctor_id']) && !q_one('SELECT id FROM doctors WHERE id = ?', [(int) $data['doctor_id']])) {
        json_error('Doctor not found', 422);
    }
}

function appointments_get_one(int $id): array
{
    $row = q_one(APPT_SELECT . ' WHERE a.id = ?', [$id]);
    if (!$row) json_error('Appointment not found', 404);
    return $row;
}

function appointments_handle_doctors(string $method, array $seg): void
{
    $allowed = ['name', 'specialty', 'phone', 'email', 'color', 'active'];

    if ($method === 'GET' && !$seg) {
        $sql = 'SELECT * FROM doctors';
        $params = [];
        if (isset($_GET['active']) && $_GET['active'] !== '') {
            $sql .= ' WHERE active = ?';
            $params[] = (int) $_GET['active'];
        }
        json_ok(q_all($sql . ' ORDER BY name', $params));
    }

    if ($method === 'GET' && count($seg) === 1) {
        $row = q_one('SELECT * FROM doctors WHERE id = ?', [(int) $seg[0]]);
        if (!$row) json_error('Doctor not found', 404);
        json_ok($row);
    }

    if ($method === 'POST' && !$seg) {
        $data = input();
        require_fields($data, ['name']);
        $id = insert_row('doctors', $data, $allowed);
        json_ok(q_one('SELECT * FROM doctors WHERE id = ?', [$id]), 201);
    }

    if ($method === 'PUT' && count($seg) === 1) {
        $id = (int) $seg[0];
        if (!q_one('SELECT id FROM doctors WHERE id = ?', [$id])) json_error('Doctor not found', 404);
        update_row('doctors', $id, input(), $allowed);
        json_ok(q_one('SELECT * FROM doctors WHERE id = ?', [$id]));
    }

    if ($method === 'DELETE' && count($seg) === 1) {
        $id = (int) $seg[0];
        if (!q_one('SELECT id FROM doctors WHERE id = ?', [$id])) json_error('Doctor not found', 404);
        // The schema uses ON DELETE CASCADE, so a hard delete of a referenced doctor
        // would wipe their appointments/visits. Treat existing references as an
        // FK violation and soft-delete (active=0) instead.
        $referenced = q_one('SELECT id FROM appointments WHERE doctor_id = ? LIMIT 1', [$id])
            || q_one('SELECT id FROM visits WHERE doctor_id = ? LIMIT 1', [$id]);
        if ($referenced) {
            q_exec('UPDATE doctors SET active = 0 WHERE id = ?', [$id]);
            json_ok(['deleted' => false, 'deactivated' => true]);
        }
        try {
            q_exec('DELETE FROM doctors WHERE id = ?', [$id]);
            json_ok(['deleted' => true]);
        } catch (PDOException $e) {
            // FK violation (doctor referenced elsewhere) → soft-delete instead.
            if (($e->errorInfo[0] ?? '') === '23000') {
                q_exec('UPDATE doctors SET active = 0 WHERE id = ?', [$id]);
                json_ok(['deleted' => false, 'deactivated' => true]);
            }
            throw $e;
        }
    }
}

function appointments_handle_appointments(string $method, array $seg): void
{
    $allowed = ['patient_id', 'doctor_id', 'date', 'start_time', 'end_time', 'status', 'reason', 'notes'];

    if ($method === 'GET' && !$seg) {
        $where = [];
        $params = [];
        if (!empty($_GET['date'])) {
            $where[] = 'a.date = ?';
            $params[] = $_GET['date'];
        }
        if (!empty($_GET['from'])) {
            $where[] = 'a.date >= ?';
            $params[] = $_GET['from'];
        }
        if (!empty($_GET['to'])) {
            $where[] = 'a.date <= ?';
            $params[] = $_GET['to'];
        }
        if (!empty($_GET['doctor_id'])) {
            $where[] = 'a.doctor_id = ?';
            $params[] = (int) $_GET['doctor_id'];
        }
        if (!empty($_GET['patient_id'])) {
            $where[] = 'a.patient_id = ?';
            $params[] = (int) $_GET['patient_id'];
        }
        if (!empty($_GET['status'])) {
            $where[] = 'a.status = ?';
            $params[] = $_GET['status'];
        }
        $sql = APPT_SELECT
            . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
            . ' ORDER BY a.date, a.start_time';
        json_ok(q_all($sql, $params));
    }

    if ($method === 'GET' && count($seg) === 1) {
        json_ok(appointments_get_one((int) $seg[0]));
    }

    if ($method === 'POST' && !$seg) {
        $data = input();
        require_fields($data, ['patient_id', 'doctor_id', 'date', 'start_time', 'end_time']);
        appointments_check_refs($data);
        if (isset($data['status']) && !in_array($data['status'], APPT_STATUSES, true)) {
            json_error('Invalid status', 422);
        }
        if ($data['end_time'] <= $data['start_time']) {
            json_error('End time must be after start time', 422);
        }
        if (appointments_conflict((int) $data['doctor_id'], $data['date'], $data['start_time'], $data['end_time'])) {
            json_error('Time slot conflicts with an existing appointment', 422);
        }
        $id = insert_row('appointments', $data, $allowed);
        json_ok(appointments_get_one($id), 201);
    }

    if ($method === 'PUT' && count($seg) === 1) {
        $id = (int) $seg[0];
        $existing = q_one('SELECT * FROM appointments WHERE id = ?', [$id]);
        if (!$existing) json_error('Appointment not found', 404);
        $data = input();
        appointments_check_refs($data);
        if (isset($data['status']) && !in_array($data['status'], APPT_STATUSES, true)) {
            json_error('Invalid status', 422);
        }
        // Merge with existing values to evaluate the resulting schedule.
        $merged = array_merge($existing, array_intersect_key($data, array_flip($allowed)));
        if ($merged['end_time'] <= $merged['start_time']) {
            json_error('End time must be after start time', 422);
        }
        $timeChanged = $merged['doctor_id'] != $existing['doctor_id']
            || $merged['date'] != $existing['date']
            || substr($merged['start_time'], 0, 5) !== substr($existing['start_time'], 0, 5)
            || substr($merged['end_time'], 0, 5) !== substr($existing['end_time'], 0, 5);
        if ($timeChanged && ($merged['status'] ?? '') !== 'cancelled'
            && appointments_conflict((int) $merged['doctor_id'], $merged['date'], $merged['start_time'], $merged['end_time'], $id)) {
            json_error('Time slot conflicts with an existing appointment', 422);
        }
        update_row('appointments', $id, $data, $allowed);
        json_ok(appointments_get_one($id));
    }

    if ($method === 'DELETE' && count($seg) === 1) {
        $id = (int) $seg[0];
        if (!q_one('SELECT id FROM appointments WHERE id = ?', [$id])) json_error('Appointment not found', 404);
        q_exec('DELETE FROM appointments WHERE id = ?', [$id]);
        json_ok(['deleted' => true]);
    }
}

function handle_request(string $method, string $resource, array $seg): void
{
    if ($resource === 'doctors') appointments_handle_doctors($method, $seg);
    if ($resource === 'appointments') appointments_handle_appointments($method, $seg);
}
