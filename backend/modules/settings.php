<?php
// Settings module: GET /api/settings, PUT /api/settings

function handle_request(string $method, string $resource, array $seg): void
{
    if ($resource === 'settings') {
        if ($method === 'GET') {
            $rows = q_all('SELECT `key`, `value` FROM settings');
            $out = [];
            foreach ($rows as $r) $out[$r['key']] = $r['value'];
            json_ok($out);
        }
        if ($method === 'PUT' || $method === 'POST') {
            $data = input();
            foreach ($data as $k => $v) {
                q_exec('INSERT INTO settings (`key`,`value`) VALUES (?,?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)', [$k, $v]);
            }
            json_ok(true);
        }
    }
}
