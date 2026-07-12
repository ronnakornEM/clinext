<?php
// Shared file-attachment logic for polymorphic `attachments` rows.
// Used by the accounting module (expenses) and the POS module (invoices).
//
// Sub-routes handled (mounted under an owning resource, e.g. /api/expenses/5):
//   GET    /{id}/attachments                    → list metadata (no file data)
//   POST   /{id}/attachments                    → upload {filename, data(dataURL)}
//   GET    /{id}/attachments/{attId}            → one row incl. data URL
//   GET    /{id}/attachments/{attId}/download   → stream the raw bytes
//   DELETE /{id}/attachments/{attId}            → delete
//
// Files are stored as a base64 data URL in the `data` column (no filesystem
// writes), consistent with how settings.clinic_logo is stored.

const ATT_MAX_BYTES = 8 * 1024 * 1024; // 8 MB per file (decoded)

// Allowed upload MIME types → canonical download file extension.
const ATT_ALLOWED_MIME = [
    'image/png'  => 'png',
    'image/jpeg' => 'jpg',
    'image/gif'  => 'gif',
    'image/webp' => 'webp',
    'image/heic' => 'heic',
    'application/pdf' => 'pdf',
    'application/msword' => 'doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'docx',
    'application/vnd.ms-excel' => 'xls',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' => 'xlsx',
    'text/csv'   => 'csv',
    'text/plain' => 'txt',
];

/** Public metadata for one attachment row (+ a browser-usable download path). */
function att_public(array $row, string $resource): array
{
    return [
        'id'            => (int) $row['id'],
        'filename'      => $row['filename'],
        'mime_type'     => $row['mime_type'],
        'size_bytes'    => (int) $row['size_bytes'],
        'created_at'    => $row['created_at'],
        'is_image'      => str_starts_with($row['mime_type'], 'image/'),
        // path relative to /api — the frontend prefixes its API base URL.
        'download_path' => "/$resource/{$row['entity_id']}/attachments/{$row['id']}/download",
    ];
}

/** List attachments (metadata only) for one entity. */
function att_list(string $entityType, int $entityId, string $resource): array
{
    $rows = q_all(
        'SELECT id, entity_id, filename, mime_type, size_bytes, created_at
         FROM attachments WHERE entity_type = ? AND entity_id = ? ORDER BY id',
        [$entityType, $entityId]
    );
    return array_map(fn($r) => att_public($r, $resource), $rows);
}

/**
 * Validate the upload payload and insert a row. Sends a 422 JSON error and
 * exits on any problem. Returns the new attachment's public metadata.
 */
function att_create(string $entityType, int $entityId, array $data, string $resource): array
{
    $filename = trim((string) ($data['filename'] ?? ''));
    if ($filename === '') json_error('filename is required', 422);
    if (mb_strlen($filename) > 255) $filename = mb_substr($filename, 0, 255);

    $raw = (string) ($data['data'] ?? '');
    if ($raw === '') json_error('file data is required', 422);

    // Accept a full data URL (data:<mime>;base64,<payload>) or a bare mime+base64.
    if (!preg_match('#^data:([\w.+/-]+);base64,(.+)$#s', $raw, $m)) {
        json_error('file data must be a base64 data URL', 422);
    }
    $mime = strtolower($m[1]);
    if (!isset(ATT_ALLOWED_MIME[$mime])) {
        json_error('Unsupported file type: ' . $mime . '. Allowed: images, PDF, Word, Excel, CSV, text.', 422);
    }

    $binary = base64_decode($m[2], true);
    if ($binary === false) json_error('file data is not valid base64', 422);
    $size = strlen($binary);
    if ($size === 0) json_error('file is empty', 422);
    if ($size > ATT_MAX_BYTES) {
        json_error('File too large (max ' . (int) (ATT_MAX_BYTES / 1024 / 1024) . ' MB)', 422);
    }

    // Re-encode canonically so what we store is exactly what we validated.
    $dataUrl = 'data:' . $mime . ';base64,' . base64_encode($binary);

    q_exec(
        'INSERT INTO attachments (entity_type, entity_id, filename, mime_type, size_bytes, data)
         VALUES (?,?,?,?,?,?)',
        [$entityType, $entityId, $filename, $mime, $size, $dataUrl]
    );
    $id = (int) db()->lastInsertId();
    $row = q_one('SELECT id, entity_id, filename, mime_type, size_bytes, created_at FROM attachments WHERE id = ?', [$id]);
    return att_public($row, $resource);
}

/** Stream one attachment's raw bytes with the right headers, then exit. */
function att_download(array $row): void
{
    if (!preg_match('#^data:([\w.+/-]+);base64,(.+)$#s', $row['data'], $m)) {
        json_error('Attachment is corrupt', 500);
    }
    $binary = base64_decode($m[2], true);
    if ($binary === false) json_error('Attachment is corrupt', 500);

    // Override the JSON content-type set by the front controller.
    header('Content-Type: ' . $row['mime_type']);
    header('Content-Length: ' . strlen($binary));
    header('Content-Disposition: inline; filename="' . str_replace('"', '', $row['filename']) . '"');
    header('X-Content-Type-Options: nosniff');
    echo $binary;
    exit;
}

/** Delete every attachment for an entity (used when the parent is deleted). */
function att_delete_for(string $entityType, int $entityId): void
{
    q_exec('DELETE FROM attachments WHERE entity_type = ? AND entity_id = ?', [$entityType, $entityId]);
}

/**
 * Shared sub-router. Call from a module's resource branch. Acts only when the
 * path is /{id}/attachments[...]; otherwise returns so normal handling runs.
 * Any handled request responds via json_ok / att_download / json_error and exits.
 *
 * @param string   $entityType  'invoice' | 'expense'
 * @param string   $resource    the URL resource ('invoices' | 'expenses')
 * @param callable $exists      fn(int $id): bool — does the parent entity exist?
 */
function att_handle(string $entityType, string $resource, string $method, array $seg, callable $exists): void
{
    if (($seg[1] ?? '') !== 'attachments') return;

    $entityId = (int) ($seg[0] ?? 0);
    if (!$exists($entityId)) {
        json_error(ucfirst($entityType) . ' not found', 404);
    }

    // Collection: /{id}/attachments
    if (!isset($seg[2])) {
        if ($method === 'GET') {
            json_ok(att_list($entityType, $entityId, $resource));
        }
        if ($method === 'POST') {
            json_ok(att_create($entityType, $entityId, input(), $resource), 201);
        }
        json_error('Method not allowed on attachments', 405);
    }

    // Member: /{id}/attachments/{attId}[/download]
    $attId = (int) $seg[2];
    $row = q_one('SELECT * FROM attachments WHERE id = ? AND entity_type = ? AND entity_id = ?',
        [$attId, $entityType, $entityId]);
    if (!$row) json_error('Attachment not found', 404);

    if (($seg[3] ?? '') === 'download') {
        if ($method !== 'GET') json_error('Method not allowed', 405);
        att_download($row); // exits
    }

    if (isset($seg[3])) json_error('Not found', 404);

    if ($method === 'GET') {
        $out = att_public($row, $resource);
        $out['data'] = $row['data']; // full data URL for inline use
        json_ok($out);
    }
    if ($method === 'DELETE') {
        q_exec('DELETE FROM attachments WHERE id = ?', [$attId]);
        json_ok(['deleted' => true]);
    }
    json_error('Method not allowed on attachment', 405);
}
