<?php
// Front controller for the Clinic API.
// Run with:  php -S localhost:8080 -t backend/public backend/public/index.php
// URLs:      /api/<resource>[/<id>][/<action>]
// Each resource maps to a module file that defines handle_request(string $method, array $segments): void

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

require __DIR__ . '/../lib/helpers.php';

// resource → module file (module files live in backend/modules/)
const ROUTES = [
    'patients'        => 'patients.php',
    'doctors'         => 'appointments.php',
    'appointments'    => 'appointments.php',
    'visits'          => 'emr.php',
    'prescriptions'   => 'emr.php',
    'icd10'           => 'emr.php',
    'diagnoses'       => 'emr.php',
    'products'        => 'stock.php',
    'stock-movements' => 'stock.php',
    'services'        => 'pos.php',
    'invoices'        => 'pos.php',
    'payments'        => 'pos.php',
    'expenses'        => 'accounting.php',
    'accounting'      => 'accounting.php',
    'templates'       => 'documents.php',
    'documents'       => 'documents.php',
    'analytics'       => 'analytics.php',
    'settings'        => 'settings.php',
];

$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$segments = array_values(array_filter(explode('/', $path), fn($s) => $s !== ''));

if (($segments[0] ?? '') !== 'api' || !isset($segments[1])) {
    json_error('Not found. Use /api/<resource>', 404);
}

$resource = $segments[1];
$rest = array_slice($segments, 2); // e.g. [id] or [id, action]

if (!isset(ROUTES[$resource])) {
    json_error("Unknown resource: $resource", 404);
}

$moduleFile = __DIR__ . '/../modules/' . ROUTES[$resource];
if (!file_exists($moduleFile)) {
    json_error("Module not implemented yet: $resource", 501);
}

try {
    require $moduleFile;
    // Each module defines: handle_request(string $method, string $resource, array $segments): void
    handle_request($_SERVER['REQUEST_METHOD'], $resource, $rest);
    json_error('Route not handled', 404);
} catch (PDOException $e) {
    json_error('Database error: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
    json_error('Server error: ' . $e->getMessage(), 500);
}
