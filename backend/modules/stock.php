<?php
// Stock module: resources "products" and "stock-movements".
// GET  /api/products?search=&category=&low=1&active=
// GET  /api/products/{id}            → product + last 30 movements
// POST /api/products                 → create (sku auto-generated when absent)
// PUT  /api/products/{id}
// DELETE /api/products/{id}          → on FK violation, set active=0 instead
// GET  /api/stock-movements?product_id=&limit=50
// POST /api/stock-movements          → transactional stock update, returns updated product

const STOCK_PRODUCT_COLS = [
    'sku', 'name', 'category', 'unit', 'cost_price', 'sell_price',
    'stock_qty', 'reorder_level', 'expiry_date', 'active',
];

function stock_generate_sku(string $category): string
{
    $prefixes = [
        'medicine'  => 'MED-',
        'supply'    => 'SUP-',
        'equipment' => 'EQP-',
        'other'     => 'OTH-',
    ];
    $prefix = $prefixes[$category] ?? 'OTH-';
    $row = q_one('SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM products');
    $n = (int) $row['next_id'];
    // Ensure uniqueness in case a generated sku already exists.
    do {
        $sku = $prefix . str_pad((string) $n, 3, '0', STR_PAD_LEFT);
        $exists = q_one('SELECT id FROM products WHERE sku = ?', [$sku]);
        $n++;
    } while ($exists !== null);
    return $sku;
}

function stock_get_product(int $id): ?array
{
    return q_one('SELECT * FROM products WHERE id = ?', [$id]);
}

function handle_request(string $method, string $resource, array $seg): void
{
    if ($resource === 'products') {
        // GET /api/products/{id}
        if ($method === 'GET' && isset($seg[0])) {
            $id = (int) $seg[0];
            $product = stock_get_product($id);
            if (!$product) json_error('Product not found', 404);
            $product['movements'] = q_all(
                'SELECT * FROM stock_movements WHERE product_id = ? ORDER BY created_at DESC, id DESC LIMIT 30',
                [$id]
            );
            json_ok($product);
        }

        // GET /api/products?search=&category=&low=1&active=
        if ($method === 'GET') {
            $where = [];
            $params = [];

            $active = $_GET['active'] ?? '1';
            if ($active !== 'all' && $active !== '') {
                $where[] = 'active = ?';
                $params[] = (int) $active;
            }
            if (($search = trim($_GET['search'] ?? '')) !== '') {
                $where[] = '(sku LIKE ? OR name LIKE ?)';
                $params[] = "%$search%";
                $params[] = "%$search%";
            }
            if (($category = $_GET['category'] ?? '') !== '') {
                $where[] = 'category = ?';
                $params[] = $category;
            }
            if (($_GET['low'] ?? '') === '1') {
                $where[] = 'stock_qty <= reorder_level';
            }

            $sql = 'SELECT * FROM products';
            if ($where) $sql .= ' WHERE ' . implode(' AND ', $where);
            $sql .= ' ORDER BY name';
            json_ok(q_all($sql, $params));
        }

        // POST /api/products
        if ($method === 'POST') {
            $data = input();
            require_fields($data, ['name']);
            if (!isset($data['sku']) || trim((string) $data['sku']) === '') {
                $data['sku'] = stock_generate_sku($data['category'] ?? 'medicine');
            }
            $id = insert_row('products', $data, STOCK_PRODUCT_COLS);
            json_ok(stock_get_product($id), 201);
        }

        // PUT /api/products/{id}
        if ($method === 'PUT' && isset($seg[0])) {
            $id = (int) $seg[0];
            if (!stock_get_product($id)) json_error('Product not found', 404);
            update_row('products', $id, input(), STOCK_PRODUCT_COLS);
            json_ok(stock_get_product($id));
        }

        // DELETE /api/products/{id}
        if ($method === 'DELETE' && isset($seg[0])) {
            $id = (int) $seg[0];
            if (!stock_get_product($id)) json_error('Product not found', 404);
            try {
                q_exec('DELETE FROM products WHERE id = ?', [$id]);
                json_ok(['deleted' => true]);
            } catch (PDOException $e) {
                if ($e->getCode() === '23000') {
                    // Referenced elsewhere → deactivate instead.
                    q_exec('UPDATE products SET active = 0 WHERE id = ?', [$id]);
                    json_ok(['deleted' => false, 'deactivated' => true]);
                }
                throw $e;
            }
        }
    }

    if ($resource === 'stock-movements') {
        // GET /api/stock-movements?product_id=&limit=50
        if ($method === 'GET') {
            $where = [];
            $params = [];
            if (($pid = $_GET['product_id'] ?? '') !== '') {
                $where[] = 'm.product_id = ?';
                $params[] = (int) $pid;
            }
            $limit = (int) ($_GET['limit'] ?? 50);
            if ($limit < 1) $limit = 50;
            if ($limit > 500) $limit = 500;

            $sql = 'SELECT m.*, p.name AS product_name, p.sku
                    FROM stock_movements m
                    JOIN products p ON p.id = m.product_id';
            if ($where) $sql .= ' WHERE ' . implode(' AND ', $where);
            $sql .= " ORDER BY m.created_at DESC, m.id DESC LIMIT $limit";
            json_ok(q_all($sql, $params));
        }

        // POST /api/stock-movements
        if ($method === 'POST') {
            $data = input();
            require_fields($data, ['product_id', 'type', 'quantity']);
            $productId = (int) $data['product_id'];
            $type = (string) $data['type'];
            $qty = (int) $data['quantity'];
            $reason = isset($data['reason']) && $data['reason'] !== '' ? (string) $data['reason'] : null;
            $reference = isset($data['reference']) && $data['reference'] !== '' ? (string) $data['reference'] : null;

            if (!in_array($type, ['in', 'out', 'adjustment'], true)) {
                json_error('Invalid movement type', 422);
            }

            $pdo = db();
            $pdo->beginTransaction();
            try {
                $st = $pdo->prepare('SELECT * FROM products WHERE id = ? FOR UPDATE');
                $st->execute([$productId]);
                $product = $st->fetch();
                if (!$product) {
                    $pdo->rollBack();
                    json_error('Product not found', 404);
                }
                $current = (int) $product['stock_qty'];

                if ($type === 'in') {
                    if ($qty <= 0) {
                        $pdo->rollBack();
                        json_error('Quantity must be greater than 0', 422);
                    }
                    $newQty = $current + $qty;
                    $storedQty = $qty;
                } elseif ($type === 'out') {
                    if ($qty <= 0) {
                        $pdo->rollBack();
                        json_error('Quantity must be greater than 0', 422);
                    }
                    if ($qty > $current) {
                        $pdo->rollBack();
                        json_error('Insufficient stock', 422);
                    }
                    $newQty = $current - $qty;
                    $storedQty = $qty;
                } else { // adjustment: quantity is the NEW ABSOLUTE stock level
                    if ($qty < 0) {
                        $pdo->rollBack();
                        json_error('New stock level must be 0 or more', 422);
                    }
                    $newQty = $qty;
                    $storedQty = $qty - $current; // delta
                }

                $pdo->prepare('INSERT INTO stock_movements (product_id, type, quantity, reason, reference) VALUES (?,?,?,?,?)')
                    ->execute([$productId, $type, $storedQty, $reason, $reference]);
                $pdo->prepare('UPDATE products SET stock_qty = ? WHERE id = ?')
                    ->execute([$newQty, $productId]);
                $pdo->commit();
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                throw $e;
            }

            json_ok(stock_get_product($productId), 201);
        }
    }
}
