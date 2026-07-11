<?php
// Shared helpers: DB connection, JSON responses, input parsing.

function db(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        $cfg = require __DIR__ . '/../config.php';
        $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
            $cfg['db_host'], $cfg['db_port'], $cfg['db_name']);
        $pdo = new PDO($dsn, $cfg['db_user'], $cfg['db_pass'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    }
    return $pdo;
}

/** Send a JSON success response and exit. */
function json_ok($data = null, int $code = 200): void
{
    http_response_code($code);
    echo json_encode(['ok' => true, 'data' => $data], JSON_UNESCAPED_UNICODE);
    exit;
}

/** Send a JSON error response and exit. */
function json_error(string $message, int $code = 400): void
{
    http_response_code($code);
    echo json_encode(['ok' => false, 'error' => $message], JSON_UNESCAPED_UNICODE);
    exit;
}

/** Parsed JSON request body as assoc array. */
function input(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === '' || $raw === false) return [];
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

/** Require given keys in payload; returns them. */
function require_fields(array $data, array $keys): void
{
    foreach ($keys as $k) {
        if (!isset($data[$k]) || $data[$k] === '') {
            json_error("Missing required field: $k", 422);
        }
    }
}

/** Fetch all rows for a query. */
function q_all(string $sql, array $params = []): array
{
    $st = db()->prepare($sql);
    $st->execute($params);
    return $st->fetchAll();
}

/** Fetch a single row or null. */
function q_one(string $sql, array $params = []): ?array
{
    $st = db()->prepare($sql);
    $st->execute($params);
    $row = $st->fetch();
    return $row === false ? null : $row;
}

/** Execute a statement; returns affected row count. */
function q_exec(string $sql, array $params = []): int
{
    $st = db()->prepare($sql);
    $st->execute($params);
    return $st->rowCount();
}

/** Insert helper: table + assoc data → new id. Only allows whitelisted columns. */
function insert_row(string $table, array $data, array $allowed): int
{
    $cols = array_intersect_key($data, array_flip($allowed));
    if (!$cols) json_error('No valid fields provided', 422);
    $names = array_keys($cols);
    $sql = "INSERT INTO `$table` (`" . implode('`,`', $names) . "`) VALUES ("
        . implode(',', array_fill(0, count($names), '?')) . ")";
    q_exec($sql, array_values($cols));
    return (int) db()->lastInsertId();
}

/** Update helper: table + assoc data (whitelisted) by id. */
function update_row(string $table, int $id, array $data, array $allowed): void
{
    $cols = array_intersect_key($data, array_flip($allowed));
    if (!$cols) json_error('No valid fields provided', 422);
    $sets = implode(', ', array_map(fn($c) => "`$c` = ?", array_keys($cols)));
    q_exec("UPDATE `$table` SET $sets WHERE id = ?", [...array_values($cols), $id]);
}
