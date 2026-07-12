<?php
// Accounting module: resources "expenses" and "accounting" (read-only reports).
//
// Expenses CRUD:
//   GET    /api/expenses?from=&to=&category=&search=
//   POST   /api/expenses                 (require date, amount)
//   PUT    /api/expenses/{id}
//   DELETE /api/expenses/{id}
//
// Reports (GET only):
//   GET /api/accounting/summary?from=&to=
//   GET /api/accounting/daily?from=&to=
//   GET /api/accounting/monthly?year=YYYY   (CE year, default current)
//   GET /api/accounting/items?from=&to=     (per-item cost / revenue / profit)
//   GET /api/accounting/receivables
//
// Income is payment-based: SUM(payments.amount) — NOT invoice-status-based.
// This module reads invoices/payments read-only; it only writes the expenses table.
//
// Expenses also support file attachments (images / documents) via the shared
// attachments sub-routes: /api/expenses/{id}/attachments[...]

require_once __DIR__ . '/../lib/attachments.php';

const ACCOUNTING_EXPENSE_COLS = [
    'date', 'category', 'description', 'amount', 'payment_method', 'reference',
];

const ACCOUNTING_METHODS = ['cash', 'card', 'transfer', 'other'];

function accounting_get_expense(int $id): ?array
{
    return q_one('SELECT * FROM expenses WHERE id = ?', [$id]);
}

/** Validate a YYYY-MM-DD date string. */
function accounting_valid_date(string $d): bool
{
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $d, $m)) return false;
    return checkdate((int) $m[2], (int) $m[3], (int) $m[1]);
}

/**
 * Resolve ?from=&to= into a validated [from, to] pair.
 * Defaults to the current month when absent. 422 on bad input.
 */
function accounting_range(): array
{
    $from = trim($_GET['from'] ?? '');
    $to   = trim($_GET['to'] ?? '');
    if ($from === '') $from = date('Y-m-01');
    if ($to === '')   $to = date('Y-m-d');
    if (!accounting_valid_date($from)) json_error('Invalid "from" date (expected YYYY-MM-DD)', 422);
    if (!accounting_valid_date($to))   json_error('Invalid "to" date (expected YYYY-MM-DD)', 422);
    if ($from > $to) json_error('"from" date must not be after "to" date', 422);
    return [$from, $to];
}

/** Validate expense payload pieces shared by POST/PUT. 422 on problems. */
function accounting_validate_expense(array $data, bool $creating): void
{
    if ($creating || array_key_exists('date', $data)) {
        if (!is_string($data['date'] ?? null) || !accounting_valid_date($data['date'])) {
            json_error('Invalid date (expected YYYY-MM-DD)', 422);
        }
    }
    if ($creating || array_key_exists('amount', $data)) {
        if (!is_numeric($data['amount'] ?? null) || (float) $data['amount'] <= 0) {
            json_error('Amount must be a number greater than 0', 422);
        }
    }
    if (isset($data['payment_method']) && $data['payment_method'] !== ''
        && !in_array($data['payment_method'], ACCOUNTING_METHODS, true)) {
        json_error('Invalid payment method', 422);
    }
}

function handle_request(string $method, string $resource, array $seg): void
{
    if ($resource === 'expenses') {
        // Attachment sub-routes: /api/expenses/{id}/attachments[...] (exits when matched).
        att_handle('expense', 'expenses', $method, $seg, fn($id) => accounting_get_expense($id) !== null);

        // GET /api/expenses?from=&to=&category=&search=
        if ($method === 'GET' && !isset($seg[0])) {
            $where = [];
            $params = [];
            if (($from = trim($_GET['from'] ?? '')) !== '') {
                if (!accounting_valid_date($from)) json_error('Invalid "from" date (expected YYYY-MM-DD)', 422);
                $where[] = '`date` >= ?';
                $params[] = $from;
            }
            if (($to = trim($_GET['to'] ?? '')) !== '') {
                if (!accounting_valid_date($to)) json_error('Invalid "to" date (expected YYYY-MM-DD)', 422);
                $where[] = '`date` <= ?';
                $params[] = $to;
            }
            if (($category = trim($_GET['category'] ?? '')) !== '') {
                $where[] = 'category = ?';
                $params[] = $category;
            }
            if (($search = trim($_GET['search'] ?? '')) !== '') {
                $where[] = '(description LIKE ? OR reference LIKE ?)';
                $params[] = "%$search%";
                $params[] = "%$search%";
            }
            $sql = 'SELECT expenses.*,
                       (SELECT COUNT(*) FROM attachments a
                        WHERE a.entity_type = \'expense\' AND a.entity_id = expenses.id) AS attachment_count
                    FROM expenses';
            if ($where) $sql .= ' WHERE ' . implode(' AND ', $where);
            $sql .= ' ORDER BY `date` DESC, id DESC LIMIT 500';
            json_ok(q_all($sql, $params));
        }

        // POST /api/expenses
        if ($method === 'POST' && !isset($seg[0])) {
            $data = input();
            require_fields($data, ['date', 'amount']);
            accounting_validate_expense($data, true);
            $id = insert_row('expenses', $data, ACCOUNTING_EXPENSE_COLS);
            json_ok(accounting_get_expense($id), 201);
        }

        // PUT /api/expenses/{id}
        if ($method === 'PUT' && isset($seg[0])) {
            $id = (int) $seg[0];
            if (!accounting_get_expense($id)) json_error('Expense not found', 404);
            $data = input();
            accounting_validate_expense($data, false);
            update_row('expenses', $id, $data, ACCOUNTING_EXPENSE_COLS);
            json_ok(accounting_get_expense($id));
        }

        // DELETE /api/expenses/{id}
        if ($method === 'DELETE' && isset($seg[0])) {
            $id = (int) $seg[0];
            if (!accounting_get_expense($id)) json_error('Expense not found', 404);
            att_delete_for('expense', $id);
            q_exec('DELETE FROM expenses WHERE id = ?', [$id]);
            json_ok(['deleted' => true]);
        }
    }

    if ($resource === 'accounting' && $method === 'GET' && count($seg) === 1) {
        switch ($seg[0]) {
            case 'summary':     accounting_summary();
            case 'daily':       accounting_daily();
            case 'monthly':     accounting_monthly();
            case 'items':       accounting_items();
            case 'receivables': accounting_receivables();
        }
    }
}

/* ---------------- Reports ---------------- */

function accounting_summary(): void
{
    [$from, $to] = accounting_range();
    $range = [$from, $to];

    $income = (float) q_one(
        'SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE DATE(paid_at) BETWEEN ? AND ?',
        $range
    )['s'];

    $invoiced = (float) q_one(
        "SELECT COALESCE(SUM(total), 0) AS s FROM invoices
         WHERE status <> 'cancelled' AND DATE(created_at) BETWEEN ? AND ?",
        $range
    )['s'];

    $expenses = (float) q_one(
        'SELECT COALESCE(SUM(amount), 0) AS s FROM expenses WHERE `date` BETWEEN ? AND ?',
        $range
    )['s'];

    // Outstanding AR: over ALL pending/partial invoices (not range-bound).
    $outstanding = (float) q_one(
        "SELECT COALESCE(SUM(i.total - COALESCE(p.paid, 0)), 0) AS s
         FROM invoices i
         LEFT JOIN (SELECT invoice_id, SUM(amount) AS paid FROM payments GROUP BY invoice_id) p
           ON p.invoice_id = i.id
         WHERE i.status IN ('pending', 'partial')"
    )['s'];

    $incomeByMethod = array_map(
        fn($r) => ['method' => $r['method'], 'amount' => (float) $r['amount']],
        q_all(
            'SELECT method, COALESCE(SUM(amount), 0) AS amount FROM payments
             WHERE DATE(paid_at) BETWEEN ? AND ?
             GROUP BY method ORDER BY amount DESC',
            $range
        )
    );

    $expensesByCategory = array_map(
        fn($r) => ['category' => $r['category'], 'amount' => (float) $r['amount']],
        q_all(
            'SELECT category, COALESCE(SUM(amount), 0) AS amount FROM expenses
             WHERE `date` BETWEEN ? AND ?
             GROUP BY category ORDER BY amount DESC',
            $range
        )
    );

    $paymentCount = (int) q_one(
        'SELECT COUNT(*) AS c FROM payments WHERE DATE(paid_at) BETWEEN ? AND ?', $range
    )['c'];
    $expenseCount = (int) q_one(
        'SELECT COUNT(*) AS c FROM expenses WHERE `date` BETWEEN ? AND ?', $range
    )['c'];

    json_ok([
        'income'               => $income,
        'invoiced'             => $invoiced,
        'expenses'             => $expenses,
        'net'                  => round($income - $expenses, 2),
        'outstanding'          => $outstanding,
        'income_by_method'     => $incomeByMethod,
        'expenses_by_category' => $expensesByCategory,
        'payment_count'        => $paymentCount,
        'expense_count'        => $expenseCount,
    ]);
}

function accounting_daily(): void
{
    [$from, $to] = accounting_range();

    $days = (int) ((strtotime($to) - strtotime($from)) / 86400) + 1;
    if ($days > 731) json_error('Date range too large (max 2 years)', 422);

    $incomeRows = q_all(
        'SELECT DATE(paid_at) AS d, COALESCE(SUM(amount), 0) AS s FROM payments
         WHERE DATE(paid_at) BETWEEN ? AND ? GROUP BY DATE(paid_at)',
        [$from, $to]
    );
    $expenseRows = q_all(
        'SELECT `date` AS d, COALESCE(SUM(amount), 0) AS s FROM expenses
         WHERE `date` BETWEEN ? AND ? GROUP BY `date`',
        [$from, $to]
    );
    $incomeByDay = [];
    foreach ($incomeRows as $r) $incomeByDay[$r['d']] = (float) $r['s'];
    $expenseByDay = [];
    foreach ($expenseRows as $r) $expenseByDay[$r['d']] = (float) $r['s'];

    // Zero-filled day series built in PHP (same approach as analytics).
    $series = [];
    $ts = strtotime($from);
    for ($i = 0; $i < $days; $i++) {
        $d = date('Y-m-d', $ts + $i * 86400);
        $income = $incomeByDay[$d] ?? 0.0;
        $expense = $expenseByDay[$d] ?? 0.0;
        $series[] = [
            'date'    => $d,
            'income'  => $income,
            'expense' => $expense,
            'net'     => round($income - $expense, 2),
        ];
    }
    json_ok($series);
}

function accounting_monthly(): void
{
    $year = (int) ($_GET['year'] ?? date('Y'));
    if ($year < 2000 || $year > 2100) json_error('Invalid year', 422);

    $incomeRows = q_all(
        'SELECT MONTH(paid_at) AS m, COALESCE(SUM(amount), 0) AS s FROM payments
         WHERE YEAR(paid_at) = ? GROUP BY MONTH(paid_at)',
        [$year]
    );
    $expenseRows = q_all(
        'SELECT MONTH(`date`) AS m, COALESCE(SUM(amount), 0) AS s FROM expenses
         WHERE YEAR(`date`) = ? GROUP BY MONTH(`date`)',
        [$year]
    );
    $incomeByMonth = [];
    foreach ($incomeRows as $r) $incomeByMonth[(int) $r['m']] = (float) $r['s'];
    $expenseByMonth = [];
    foreach ($expenseRows as $r) $expenseByMonth[(int) $r['m']] = (float) $r['s'];

    $rows = [];
    for ($m = 1; $m <= 12; $m++) {
        $income = $incomeByMonth[$m] ?? 0.0;
        $expense = $expenseByMonth[$m] ?? 0.0;
        $rows[] = [
            'month'   => $m,
            'income'  => $income,
            'expense' => $expense,
            'net'     => round($income - $expense, 2),
        ];
    }
    json_ok($rows);
}

/**
 * Item profitability: per sold item (grouped by name+type) over non-cancelled
 * invoices created in the range — quantity, revenue, cost (from the unit_cost
 * snapshot taken at sale time), profit and margin, plus grand totals.
 */
function accounting_items(): void
{
    [$from, $to] = accounting_range();

    $rows = q_all(
        "SELECT ii.item_type, ii.description AS name,
                SUM(ii.quantity) AS qty,
                COALESCE(SUM(ii.total), 0) AS revenue,
                COALESCE(SUM(ii.unit_cost * ii.quantity), 0) AS cost
         FROM invoice_items ii
         JOIN invoices i ON i.id = ii.invoice_id
         WHERE i.status <> 'cancelled' AND DATE(i.created_at) BETWEEN ? AND ?
         GROUP BY ii.item_type, ii.description
         ORDER BY (COALESCE(SUM(ii.total), 0) - COALESCE(SUM(ii.unit_cost * ii.quantity), 0)) DESC",
        [$from, $to]
    );

    $items = [];
    $totRevenue = 0.0;
    $totCost = 0.0;
    foreach ($rows as $r) {
        $revenue = (float) $r['revenue'];
        $cost = (float) $r['cost'];
        $profit = round($revenue - $cost, 2);
        $items[] = [
            'item_type' => $r['item_type'],
            'name'      => $r['name'],
            'qty'       => (int) $r['qty'],
            'revenue'   => $revenue,
            'cost'      => $cost,
            'profit'    => $profit,
            'margin'    => $revenue > 0 ? round($profit / $revenue * 100, 1) : 0.0,
        ];
        $totRevenue += $revenue;
        $totCost += $cost;
    }

    $totProfit = round($totRevenue - $totCost, 2);
    json_ok([
        'items'  => $items,
        'totals' => [
            'revenue' => round($totRevenue, 2),
            'cost'    => round($totCost, 2),
            'profit'  => $totProfit,
            'margin'  => $totRevenue > 0 ? round($totProfit / $totRevenue * 100, 1) : 0.0,
        ],
    ]);
}

function accounting_receivables(): void
{
    $rows = q_all(
        "SELECT i.id, i.invoice_no, i.created_at,
                CONCAT(pt.first_name, ' ', pt.last_name) AS patient_name, pt.hn AS patient_hn,
                i.total, COALESCE(p.paid, 0) AS paid_amount,
                (i.total - COALESCE(p.paid, 0)) AS balance,
                DATEDIFF(CURDATE(), i.created_at) AS days_outstanding
         FROM invoices i
         LEFT JOIN patients pt ON pt.id = i.patient_id
         LEFT JOIN (SELECT invoice_id, SUM(amount) AS paid FROM payments GROUP BY invoice_id) p
           ON p.invoice_id = i.id
         WHERE i.status IN ('pending', 'partial') AND (i.total - COALESCE(p.paid, 0)) > 0
         ORDER BY i.created_at"
    );
    json_ok(array_map(fn($r) => [
        'id'               => (int) $r['id'],
        'invoice_no'       => $r['invoice_no'],
        'created_at'       => $r['created_at'],
        'patient_name'     => $r['patient_name'],
        'patient_hn'       => $r['patient_hn'],
        'total'            => (float) $r['total'],
        'paid_amount'      => (float) $r['paid_amount'],
        'balance'          => (float) $r['balance'],
        'days_outstanding' => (int) $r['days_outstanding'],
    ], $rows));
}
