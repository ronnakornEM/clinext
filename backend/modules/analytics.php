<?php
// Analytics module: GET /api/analytics/dashboard
// Read-only business analytics aggregations for the dashboard home page.

function handle_request(string $method, string $resource, array $seg): void
{
    if ($resource === 'analytics' && $method === 'GET' && ($seg[0] ?? '') === 'dashboard' && count($seg) === 1) {
        analytics_dashboard();
    }
}

/** Condition fragment for "this invoice was paid" (revenue only counts paid invoices). */
function analytics_paid_date_expr(): string
{
    // paid_at is authoritative; fall back to created_at for older rows missing it.
    return "COALESCE(i.paid_at, i.created_at)";
}

function analytics_dashboard(): void
{
    $paidDate = analytics_paid_date_expr();
    $monthCond = "DATE_FORMAT($paidDate, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')";

    // ---------- today ----------
    $t = q_one("SELECT
        (SELECT COUNT(*) FROM appointments WHERE `date` = CURDATE()) AS appointments,
        (SELECT COUNT(*) FROM appointments WHERE `date` = CURDATE() AND status = 'completed') AS completed_appointments,
        (SELECT COALESCE(SUM(i.total), 0) FROM invoices i
            WHERE i.status = 'paid' AND DATE($paidDate) = CURDATE()) AS revenue,
        (SELECT COUNT(*) FROM patients WHERE DATE(created_at) = CURDATE()) AS new_patients");
    $today = [
        'appointments'           => (int) $t['appointments'],
        'completed_appointments' => (int) $t['completed_appointments'],
        'revenue'                => (float) $t['revenue'],
        'new_patients'           => (int) $t['new_patients'],
    ];

    // ---------- month ----------
    $m = q_one("SELECT COALESCE(SUM(i.total), 0) AS revenue, COUNT(*) AS invoice_count
        FROM invoices i WHERE i.status = 'paid' AND $monthCond");
    $seen = q_one("SELECT COUNT(DISTINCT patient_id) AS c FROM visits
        WHERE DATE_FORMAT(visit_date, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')");
    $invoiceCount = (int) $m['invoice_count'];
    $monthRevenue = (float) $m['revenue'];
    $month = [
        'revenue'       => $monthRevenue,
        'invoice_count' => $invoiceCount,
        'avg_invoice'   => $invoiceCount > 0 ? round($monthRevenue / $invoiceCount, 2) : 0,
        'patients_seen' => (int) $seen['c'],
    ];

    // ---------- revenue_by_day: last 30 days, zero-filled series built in PHP ----------
    $rows = q_all("SELECT DATE($paidDate) AS d, COALESCE(SUM(i.total), 0) AS r
        FROM invoices i
        WHERE i.status = 'paid' AND DATE($paidDate) >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)
        GROUP BY DATE($paidDate)");
    $byDay = [];
    foreach ($rows as $r) $byDay[$r['d']] = (float) $r['r'];
    $revenueByDay = [];
    for ($i = 29; $i >= 0; $i--) {
        $d = date('Y-m-d', strtotime("-$i days"));
        $revenueByDay[] = ['date' => $d, 'revenue' => $byDay[$d] ?? 0];
    }

    // ---------- appointments_by_status: current month ----------
    $apptStatus = array_map(
        fn($r) => ['status' => $r['status'], 'count' => (int) $r['count']],
        q_all("SELECT status, COUNT(*) AS count FROM appointments
            WHERE DATE_FORMAT(`date`, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')
            GROUP BY status ORDER BY count DESC")
    );

    // ---------- top services / products this month (paid invoices only) ----------
    $topItems = function (string $type) use ($monthCond): array {
        return array_map(
            fn($r) => ['name' => $r['name'], 'qty' => (int) $r['qty'], 'revenue' => (float) $r['revenue']],
            q_all("SELECT ii.description AS name, COALESCE(SUM(ii.quantity), 0) AS qty,
                    COALESCE(SUM(ii.total), 0) AS revenue
                FROM invoice_items ii
                JOIN invoices i ON i.id = ii.invoice_id
                WHERE i.status = 'paid' AND ii.item_type = ? AND $monthCond
                GROUP BY ii.description
                ORDER BY revenue DESC
                LIMIT 5", [$type])
        );
    };
    $topServices = $topItems('service');
    $topProducts = $topItems('product');

    // ---------- revenue_by_method this month ----------
    $revenueByMethod = array_map(
        fn($r) => ['method' => $r['method'], 'revenue' => (float) $r['revenue']],
        q_all("SELECT i.payment_method AS method, COALESCE(SUM(i.total), 0) AS revenue
            FROM invoices i WHERE i.status = 'paid' AND $monthCond
            GROUP BY i.payment_method ORDER BY revenue DESC")
    );

    // ---------- low stock ----------
    $lowStock = array_map(
        fn($r) => [
            'id'            => (int) $r['id'],
            'name'          => $r['name'],
            'stock_qty'     => (int) $r['stock_qty'],
            'reorder_level' => (int) $r['reorder_level'],
            'unit'          => $r['unit'],
        ],
        q_all("SELECT id, name, stock_qty, reorder_level, unit FROM products
            WHERE stock_qty <= reorder_level AND active = 1
            ORDER BY stock_qty LIMIT 8")
    );
    $lowStockCount = (int) q_one("SELECT COUNT(*) AS c FROM products
        WHERE stock_qty <= reorder_level AND active = 1")['c'];

    // ---------- expiring products (within 90 days) ----------
    $expiringCount = (int) q_one("SELECT COUNT(*) AS c FROM products
        WHERE active = 1 AND expiry_date IS NOT NULL
          AND expiry_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 90 DAY)")['c'];

    // ---------- upcoming appointments today ----------
    $upcoming = array_map(
        fn($r) => [
            'id'           => (int) $r['id'],
            'date'         => $r['date'],
            'start_time'   => $r['start_time'],
            'end_time'     => $r['end_time'],
            'status'       => $r['status'],
            'reason'       => $r['reason'],
            'patient_name' => $r['patient_name'],
            'patient_hn'   => $r['patient_hn'],
            'doctor_name'  => $r['doctor_name'],
            'doctor_color' => $r['doctor_color'],
        ],
        q_all("SELECT a.id, a.date, a.start_time, a.end_time, a.status, a.reason,
                CONCAT(p.first_name, ' ', p.last_name) AS patient_name, p.hn AS patient_hn,
                d.name AS doctor_name, d.color AS doctor_color
            FROM appointments a
            JOIN patients p ON p.id = a.patient_id
            JOIN doctors d ON d.id = a.doctor_id
            WHERE a.date = CURDATE() AND a.start_time >= CURTIME()
              AND a.status NOT IN ('cancelled', 'completed', 'no_show')
            ORDER BY a.start_time
            LIMIT 6")
    );

    json_ok([
        'today'                  => $today,
        'month'                  => $month,
        'revenue_by_day'         => $revenueByDay,
        'appointments_by_status' => $apptStatus,
        'top_services'           => $topServices,
        'top_products'           => $topProducts,
        'revenue_by_method'      => $revenueByMethod,
        'low_stock'              => $lowStock,
        'low_stock_count'        => $lowStockCount,
        'expiring_count'         => $expiringCount,
        'upcoming_today'         => $upcoming,
    ]);
}
