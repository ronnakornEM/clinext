<?php
// POS module: resources "services", "invoices" and "payments".
//   services: GET /api/services?active=1 | POST | PUT /{id} | DELETE /{id}
//   invoices: GET /api/invoices?status=&from=&to=&patient_id=&search= | GET /{id}
//             GET /{id}/history (revisions + payments)
//             POST (create sale, deducts stock, logs 'created' revision,
//                   records a payment when status = 'paid')
//             PUT /{id} — {status:'paid'} pays remaining balance,
//                         {status:'cancelled'} restocks + logs revision,
//                         {action:'update', items, discount?, tax?, ...} full edit
//   payments: GET /api/payments?invoice_id= | POST {invoice_id, amount, method, note?}
//
// Invoices also support file attachments (images / documents) via the shared
// attachments sub-routes: /api/invoices/{id}/attachments[...]

require_once __DIR__ . '/../lib/attachments.php';

/** Rollback any open transaction then send a JSON error. */
function pos_fail(string $msg, int $code = 400): void
{
    if (db()->inTransaction()) db()->rollBack();
    json_error($msg, $code);
}

/** Fetch one invoice with patient join, paid_amount/balance + items, or null. */
function pos_invoice_full(int $id): ?array
{
    $inv = q_one(
        "SELECT i.*, CONCAT(p.first_name, ' ', p.last_name) AS patient_name, p.hn AS patient_hn,
                COALESCE(pm.s, 0) AS paid_amount, (i.total - COALESCE(pm.s, 0)) AS balance
         FROM invoices i
         LEFT JOIN patients p ON p.id = i.patient_id
         LEFT JOIN (SELECT invoice_id, SUM(amount) s FROM payments GROUP BY invoice_id) pm
                ON pm.invoice_id = i.id
         WHERE i.id = ?",
        [$id]
    );
    if (!$inv) return null;
    if ($inv['patient_id'] === null) {
        $inv['patient_name'] = null;
        $inv['patient_hn'] = null;
    }
    $inv['items'] = q_all('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id', [$id]);
    return $inv;
}

/** Append a row to the invoice_revisions audit log. */
function pos_log_revision(int $invoiceId, string $action, $snapshot, ?string $note = null): void
{
    q_exec(
        'INSERT INTO invoice_revisions (invoice_id, action, snapshot, note) VALUES (?,?,?,?)',
        [$invoiceId, $action,
         $snapshot === null ? null : json_encode($snapshot, JSON_UNESCAPED_UNICODE),
         $note]
    );
}

/** Total already paid on an invoice. */
function pos_paid_sum(int $invoiceId): float
{
    return (float) q_one(
        'SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE invoice_id = ?',
        [$invoiceId]
    )['s'];
}

/**
 * Inside an OPEN transaction: insert a payment row, re-derive invoice status
 * from the payments sum, and log a 'payment' revision.
 */
function pos_record_payment(array $inv, float $amount, string $method, ?string $note): void
{
    $invId = (int) $inv['id'];
    q_exec(
        'INSERT INTO payments (invoice_id, amount, method, note, paid_at) VALUES (?,?,?,?,NOW())',
        [$invId, $amount, $method, $note]
    );
    $paid = pos_paid_sum($invId);
    $total = (float) $inv['total'];
    if ($paid >= $total - 0.005) {
        // keep the first paid_at when it is already set
        q_exec("UPDATE invoices SET status = 'paid', paid_at = COALESCE(paid_at, NOW()) WHERE id = ?", [$invId]);
    } elseif ($paid > 0.005) {
        q_exec("UPDATE invoices SET status = 'partial' WHERE id = ?", [$invId]);
    }
    pos_log_revision($invId, 'payment',
        ['amount' => $amount, 'method' => $method, 'note' => $note],
        'Payment received');
}

function pos_handle_services(string $method, array $seg): void
{
    $id = isset($seg[0]) ? (int) $seg[0] : null;

    if ($method === 'GET' && $id === null) {
        if (($_GET['active'] ?? '') !== '') {
            json_ok(q_all('SELECT * FROM services WHERE active = ? ORDER BY name', [(int) $_GET['active']]));
        }
        json_ok(q_all('SELECT * FROM services ORDER BY name'));
    }

    if ($method === 'POST' && $id === null) {
        $data = input();
        require_fields($data, ['name', 'price']);
        if (!is_numeric($data['price']) || (float) $data['price'] < 0) {
            json_error('price must be a non-negative number', 422);
        }
        $newId = insert_row('services', $data, ['name', 'price', 'active']);
        json_ok(q_one('SELECT * FROM services WHERE id = ?', [$newId]), 201);
    }

    if ($method === 'PUT' && $id !== null) {
        $existing = q_one('SELECT * FROM services WHERE id = ?', [$id]);
        if (!$existing) json_error('Service not found', 404);
        $data = input();
        if (isset($data['price']) && (!is_numeric($data['price']) || (float) $data['price'] < 0)) {
            json_error('price must be a non-negative number', 422);
        }
        update_row('services', $id, $data, ['name', 'price', 'active']);
        json_ok(q_one('SELECT * FROM services WHERE id = ?', [$id]));
    }

    if ($method === 'DELETE' && $id !== null) {
        $existing = q_one('SELECT * FROM services WHERE id = ?', [$id]);
        if (!$existing) json_error('Service not found', 404);
        try {
            q_exec('DELETE FROM services WHERE id = ?', [$id]);
            json_ok(['deleted' => true]);
        } catch (PDOException $e) {
            if ($e->getCode() === '23000') {
                // referenced elsewhere → soft-delete instead
                q_exec('UPDATE services SET active = 0 WHERE id = ?', [$id]);
                json_ok(['deleted' => false, 'deactivated' => true]);
            }
            throw $e;
        }
    }
}

/**
 * Resolve raw item payloads into priced invoice lines using CURRENT prices.
 * Product rows are locked FOR UPDATE. When $checkStock is true each product
 * line's full quantity is verified against stock (used at creation time).
 * Returns [lines, subtotal, productQty(product_id => qty)].
 */
function pos_resolve_lines(array $items, bool $checkStock): array
{
    $lines = [];
    $subtotal = 0.0;
    $productQty = [];
    foreach ($items as $it) {
        $type = $it['item_type'] ?? '';
        $qty = (int) ($it['quantity'] ?? 1);
        if ($qty < 1) pos_fail('Item quantity must be at least 1', 422);

        if ($type === 'product') {
            $pid = (int) ($it['product_id'] ?? 0);
            $prod = q_one('SELECT id, name, sell_price, cost_price, stock_qty FROM products WHERE id = ? FOR UPDATE', [$pid]);
            if (!$prod) pos_fail("Product not found (id $pid)", 422);
            if ($checkStock && (int) $prod['stock_qty'] < $qty) {
                pos_fail('Insufficient stock for ' . $prod['name'], 422);
            }
            $price = (float) $prod['sell_price'];
            $lines[] = [
                'item_type' => 'product', 'product_id' => $pid, 'service_id' => null,
                'description' => $prod['name'], 'quantity' => $qty,
                'unit_price' => $price, 'unit_cost' => (float) $prod['cost_price'],
                'total' => round($price * $qty, 2),
            ];
            $productQty[$pid] = ($productQty[$pid] ?? 0) + $qty;
        } elseif ($type === 'service') {
            $sid = (int) ($it['service_id'] ?? 0);
            $svc = q_one('SELECT id, name, price FROM services WHERE id = ?', [$sid]);
            if (!$svc) pos_fail("Service not found (id $sid)", 422);
            $price = (float) $svc['price'];
            $lines[] = [
                'item_type' => 'service', 'product_id' => null, 'service_id' => $sid,
                'description' => $svc['name'], 'quantity' => $qty,
                'unit_price' => $price, 'unit_cost' => 0.0,
                'total' => round($price * $qty, 2),
            ];
        } else {
            pos_fail("item_type must be 'product' or 'service'", 422);
        }
        $subtotal += end($lines)['total'];
    }
    return [$lines, round($subtotal, 2), $productQty];
}

/** Insert invoice line rows (no stock side effects). */
function pos_insert_items(int $invId, array $lines): void
{
    foreach ($lines as $ln) {
        q_exec(
            'INSERT INTO invoice_items (invoice_id, item_type, product_id, service_id, description, quantity, unit_price, unit_cost, total)
             VALUES (?,?,?,?,?,?,?,?,?)',
            [$invId, $ln['item_type'], $ln['product_id'], $ln['service_id'],
             $ln['description'], $ln['quantity'], $ln['unit_price'], $ln['unit_cost'], $ln['total']]
        );
    }
}

/** PUT /api/invoices/{id} with {action:'update', ...} — full invoice edit. */
function pos_edit_invoice(int $id, array $inv, array $data): void
{
    if ($inv['status'] === 'cancelled') {
        json_error('Cancelled invoices cannot be edited', 422);
    }
    $items = $data['items'] ?? null;
    if (!is_array($items) || count($items) === 0) {
        json_error('Invoice must contain at least one item', 422);
    }

    $discount = array_key_exists('discount', $data) ? $data['discount'] : $inv['discount'];
    $tax = array_key_exists('tax', $data) ? $data['tax'] : $inv['tax'];
    if (!is_numeric($discount) || !is_numeric($tax)) {
        json_error('discount and tax must be numbers', 422);
    }
    $discount = round((float) $discount, 2);
    $tax = round((float) $tax, 2);

    $payMethod = $inv['payment_method'];
    if (isset($data['payment_method'])) {
        $payMethod = $data['payment_method'];
        if (!in_array($payMethod, ['cash', 'card', 'transfer', 'other'], true)) {
            json_error('Invalid payment_method', 422);
        }
    }

    $patientId = $inv['patient_id'] !== null ? (int) $inv['patient_id'] : null;
    if (array_key_exists('patient_id', $data)) {
        $patientId = !empty($data['patient_id']) ? (int) $data['patient_id'] : null;
        if ($patientId !== null && !q_one('SELECT id FROM patients WHERE id = ?', [$patientId])) {
            json_error('Patient not found', 422);
        }
    }

    $pdo = db();
    $pdo->beginTransaction();

    // Audit: snapshot the CURRENT invoice + items before rewriting anything.
    pos_log_revision($id, 'updated', pos_invoice_full($id), 'Invoice edited');

    // Old per-product quantities.
    $old = [];
    foreach (q_all(
        "SELECT product_id, SUM(quantity) AS qty FROM invoice_items
         WHERE invoice_id = ? AND item_type = 'product' GROUP BY product_id",
        [$id]
    ) as $r) {
        $old[(int) $r['product_id']] = (int) $r['qty'];
    }

    // Re-price new lines from current prices (stock checked per-delta below).
    [$lines, $subtotal, $newQty] = pos_resolve_lines($items, false);

    // Apply per-product stock deltas.
    $allPids = array_unique(array_merge(array_keys($old), array_keys($newQty)));
    foreach ($allPids as $pid) {
        $delta = ($newQty[$pid] ?? 0) - ($old[$pid] ?? 0);
        if ($delta > 0) {
            $prod = q_one('SELECT id, name, stock_qty FROM products WHERE id = ? FOR UPDATE', [$pid]);
            if (!$prod || (int) $prod['stock_qty'] < $delta) {
                pos_fail('Insufficient stock for ' . ($prod['name'] ?? "product #$pid"), 422);
            }
            q_exec('UPDATE products SET stock_qty = stock_qty - ? WHERE id = ?', [$delta, $pid]);
            q_exec(
                "INSERT INTO stock_movements (product_id, type, quantity, reason, reference)
                 VALUES (?, 'out', ?, 'invoice edit', ?)",
                [$pid, $delta, $inv['invoice_no']]
            );
        } elseif ($delta < 0) {
            q_exec('UPDATE products SET stock_qty = stock_qty + ? WHERE id = ?', [-$delta, $pid]);
            q_exec(
                "INSERT INTO stock_movements (product_id, type, quantity, reason, reference)
                 VALUES (?, 'in', ?, 'invoice edit', ?)",
                [$pid, -$delta, $inv['invoice_no']]
            );
        }
    }

    $total = round($subtotal - $discount + $tax, 2);

    $paid = pos_paid_sum($id);
    if ($total < $paid - 0.01) {
        pos_fail(sprintf(
            'New total (%.2f) cannot be less than the amount already paid (%.2f)', $total, $paid
        ), 422);
    }

    // Rewrite line items.
    q_exec('DELETE FROM invoice_items WHERE invoice_id = ?', [$id]);
    pos_insert_items($id, $lines);

    // Re-derive status from payments sum vs the new total.
    if ($total > 0 && $paid >= $total - 0.005) {
        $newSt = 'paid';
    } elseif ($paid > 0.005) {
        $newSt = 'partial';
    } else {
        $newSt = 'pending';
    }

    q_exec(
        'UPDATE invoices SET patient_id = ?, subtotal = ?, discount = ?, tax = ?, total = ?,
                payment_method = ?, status = ?,
                paid_at = ' . ($newSt === 'paid' ? 'COALESCE(paid_at, NOW())' : 'NULL') . '
         WHERE id = ?',
        [$patientId, $subtotal, $discount, $tax, $total, $payMethod, $newSt, $id]
    );

    $pdo->commit();
    json_ok(pos_invoice_full($id));
}

function pos_handle_invoices(string $method, array $seg): void
{
    $id = isset($seg[0]) ? (int) $seg[0] : null;

    // Attachment sub-routes: /api/invoices/{id}/attachments[...] (exits when matched).
    att_handle('invoice', 'invoices', $method, $seg,
        fn($iid) => q_one('SELECT id FROM invoices WHERE id = ?', [$iid]) !== null);

    if ($method === 'GET' && $id !== null && ($seg[1] ?? '') === 'history') {
        if (!q_one('SELECT id FROM invoices WHERE id = ?', [$id])) {
            json_error('Invoice not found', 404);
        }
        json_ok([
            'revisions' => q_all('SELECT * FROM invoice_revisions WHERE invoice_id = ? ORDER BY id', [$id]),
            'payments' => q_all('SELECT * FROM payments WHERE invoice_id = ? ORDER BY id', [$id]),
        ]);
    }

    if ($method === 'GET' && $id === null) {
        $where = [];
        $params = [];
        if (($_GET['status'] ?? '') !== '') {
            $where[] = 'i.status = ?';
            $params[] = $_GET['status']; // pending | partial | paid | cancelled
        }
        if (($_GET['from'] ?? '') !== '') {
            $where[] = 'DATE(i.created_at) >= ?';
            $params[] = $_GET['from'];
        }
        if (($_GET['to'] ?? '') !== '') {
            $where[] = 'DATE(i.created_at) <= ?';
            $params[] = $_GET['to'];
        }
        if (($_GET['patient_id'] ?? '') !== '') {
            $where[] = 'i.patient_id = ?';
            $params[] = (int) $_GET['patient_id'];
        }
        if (($_GET['search'] ?? '') !== '') {
            $s = '%' . $_GET['search'] . '%';
            $where[] = "(i.invoice_no LIKE ? OR CONCAT(p.first_name, ' ', p.last_name) LIKE ?)";
            $params[] = $s;
            $params[] = $s;
        }
        $sql = "SELECT i.*, CONCAT(p.first_name, ' ', p.last_name) AS patient_name, p.hn AS patient_hn,
                       COALESCE(pm.s, 0) AS paid_amount, (i.total - COALESCE(pm.s, 0)) AS balance
                FROM invoices i
                LEFT JOIN patients p ON p.id = i.patient_id
                LEFT JOIN (SELECT invoice_id, SUM(amount) s FROM payments GROUP BY invoice_id) pm
                       ON pm.invoice_id = i.id"
            . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
            . ' ORDER BY i.id DESC LIMIT 200';
        json_ok(q_all($sql, $params));
    }

    if ($method === 'GET' && $id !== null && !isset($seg[1])) {
        $inv = pos_invoice_full($id);
        if (!$inv) json_error('Invoice not found', 404);
        json_ok($inv);
    }

    if ($method === 'POST' && $id === null) {
        $data = input();
        $items = $data['items'] ?? null;
        if (!is_array($items) || count($items) === 0) {
            json_error('Invoice must contain at least one item', 422);
        }

        $status = $data['status'] ?? 'paid';
        if (!in_array($status, ['paid', 'pending'], true)) {
            json_error("status must be 'paid' or 'pending'", 422);
        }
        $method_pay = $data['payment_method'] ?? 'cash';
        if (!in_array($method_pay, ['cash', 'card', 'transfer', 'other'], true)) {
            json_error('Invalid payment_method', 422);
        }
        $discount = $data['discount'] ?? 0;
        $tax = $data['tax'] ?? 0;
        if (!is_numeric($discount) || !is_numeric($tax)) {
            json_error('discount and tax must be numbers', 422);
        }
        $discount = round((float) $discount, 2);
        $tax = round((float) $tax, 2);
        $patient_id = !empty($data['patient_id']) ? (int) $data['patient_id'] : null;
        $visit_id = !empty($data['visit_id']) ? (int) $data['visit_id'] : null;

        $pdo = db();
        $pdo->beginTransaction();

        // Resolve each item's current price/name, verify stock.
        [$lines, $subtotal] = pos_resolve_lines($items, true);
        $total = round($subtotal - $discount + $tax, 2);

        // Generate invoice number INV-000001 from MAX(id)+1
        $next = (int) (q_one('SELECT COALESCE(MAX(id), 0) + 1 AS n FROM invoices')['n']);
        $invoice_no = 'INV-' . str_pad((string) $next, 6, '0', STR_PAD_LEFT);

        q_exec(
            'INSERT INTO invoices (invoice_no, patient_id, visit_id, subtotal, discount, tax, total, payment_method, status, paid_at)
             VALUES (?,?,?,?,?,?,?,?,?,' . ($status === 'paid' ? 'NOW()' : 'NULL') . ')',
            [$invoice_no, $patient_id, $visit_id, $subtotal, $discount, $tax, $total, $method_pay, $status]
        );
        $invId = (int) $pdo->lastInsertId();

        pos_insert_items($invId, $lines);
        foreach ($lines as $ln) {
            if ($ln['item_type'] === 'product') {
                q_exec('UPDATE products SET stock_qty = stock_qty - ? WHERE id = ?', [$ln['quantity'], $ln['product_id']]);
                q_exec(
                    "INSERT INTO stock_movements (product_id, type, quantity, reason, reference)
                     VALUES (?, 'out', ?, 'sale', ?)",
                    [$ln['product_id'], $ln['quantity'], $invoice_no]
                );
            }
        }

        // Paid on the spot → record the full payment; 'pending' = pay later.
        if ($status === 'paid') {
            q_exec(
                'INSERT INTO payments (invoice_id, amount, method, paid_at) VALUES (?,?,?,NOW())',
                [$invId, $total, $method_pay]
            );
        }
        pos_log_revision($invId, 'created', pos_invoice_full($invId), 'Invoice created');

        $pdo->commit();
        json_ok(pos_invoice_full($invId), 201);
    }

    if ($method === 'PUT' && $id !== null) {
        $inv = q_one('SELECT * FROM invoices WHERE id = ?', [$id]);
        if (!$inv) json_error('Invoice not found', 404);

        $data = input();

        if (($data['action'] ?? '') === 'update') {
            pos_edit_invoice($id, $inv, $data); // exits
        }

        $newStatus = $data['status'] ?? '';

        if ($newStatus === 'paid') {
            if ($inv['status'] === 'cancelled') {
                json_error('Cancelled invoices cannot be marked paid', 422);
            }
            if ($inv['status'] === 'paid') {
                json_error('Invoice is already paid', 422);
            }
            $pdo = db();
            $pdo->beginTransaction();
            $balance = round((float) $inv['total'] - pos_paid_sum($id), 2);
            if ($balance > 0.005) {
                // Record a payment for the remaining balance (same logic as POST /payments).
                pos_record_payment($inv, $balance, $inv['payment_method'], null);
            } else {
                q_exec("UPDATE invoices SET status = 'paid', paid_at = COALESCE(paid_at, NOW()) WHERE id = ?", [$id]);
            }
            $pdo->commit();
            json_ok(pos_invoice_full($id));
        }

        if ($newStatus === 'cancelled') {
            if ($inv['status'] === 'cancelled') {
                json_error('Invoice is already cancelled', 422);
            }
            $pdo = db();
            $pdo->beginTransaction();
            $snapshot = pos_invoice_full($id); // prior invoice + items state
            $items = q_all("SELECT * FROM invoice_items WHERE invoice_id = ? AND item_type = 'product'", [$id]);
            foreach ($items as $it) {
                q_exec('UPDATE products SET stock_qty = stock_qty + ? WHERE id = ?', [(int) $it['quantity'], (int) $it['product_id']]);
                q_exec(
                    "INSERT INTO stock_movements (product_id, type, quantity, reason, reference)
                     VALUES (?, 'in', ?, 'cancelled', ?)",
                    [(int) $it['product_id'], (int) $it['quantity'], $inv['invoice_no']]
                );
            }
            q_exec("UPDATE invoices SET status = 'cancelled' WHERE id = ?", [$id]);
            pos_log_revision($id, 'cancelled', $snapshot, 'Invoice cancelled');
            $pdo->commit();
            json_ok(pos_invoice_full($id));
        }

        json_error("status must be 'paid' or 'cancelled', or send action 'update'", 422);
    }
}

function pos_handle_payments(string $method, array $seg): void
{
    if ($method === 'GET' && !isset($seg[0])) {
        if (($_GET['invoice_id'] ?? '') !== '') {
            json_ok(q_all('SELECT * FROM payments WHERE invoice_id = ? ORDER BY id', [(int) $_GET['invoice_id']]));
        }
        json_ok(q_all('SELECT * FROM payments ORDER BY id DESC LIMIT 200'));
    }

    if ($method === 'POST' && !isset($seg[0])) {
        $data = input();
        require_fields($data, ['invoice_id', 'amount']);

        $invId = (int) $data['invoice_id'];
        $inv = q_one('SELECT * FROM invoices WHERE id = ?', [$invId]);
        if (!$inv) json_error('Invoice not found', 404);
        if ($inv['status'] === 'cancelled') {
            json_error('Cannot record a payment on a cancelled invoice', 422);
        }
        if (!is_numeric($data['amount']) || (float) $data['amount'] <= 0) {
            json_error('amount must be a positive number', 422);
        }
        $amount = round((float) $data['amount'], 2);
        $payMethod = $data['method'] ?? 'cash';
        if (!in_array($payMethod, ['cash', 'card', 'transfer', 'other'], true)) {
            json_error('Invalid method', 422);
        }
        $note = isset($data['note']) && $data['note'] !== '' ? (string) $data['note'] : null;

        $pdo = db();
        $pdo->beginTransaction();
        $balance = (float) $inv['total'] - pos_paid_sum($invId);
        if ($amount > $balance + 0.01) {
            pos_fail(sprintf('Amount exceeds remaining balance (%.2f)', max(0, $balance)), 422);
        }
        pos_record_payment($inv, $amount, $payMethod, $note);
        $pdo->commit();
        json_ok(pos_invoice_full($invId), 201);
    }
}

function handle_request(string $method, string $resource, array $seg): void
{
    if ($resource === 'services') pos_handle_services($method, $seg);
    if ($resource === 'invoices') pos_handle_invoices($method, $seg);
    if ($resource === 'payments') pos_handle_payments($method, $seg);
}
