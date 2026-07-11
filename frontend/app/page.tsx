"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Sun,
  Sunset,
  Moon,
  CalendarClock,
  Banknote,
  TrendingUp,
  UserPlus,
  PackageOpen,
  Stethoscope,
  CreditCard,
  Boxes,
  ArrowRight,
  Pill,
} from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import { api, money, fmtDate, fmtTime } from "@/lib/api";
import { Card, StatCard, Badge, Spinner, EmptyState, ErrorBanner, type BadgeTone } from "@/components/ui";
import type { AppointmentStatus } from "@/lib/types";

/* ---------- payload types (GET /api/analytics/dashboard) ---------- */

interface TopItem {
  name: string;
  qty: number;
  revenue: number;
}

interface DashboardData {
  today: {
    appointments: number;
    completed_appointments: number;
    revenue: number;
    new_patients: number;
  };
  month: {
    revenue: number;
    invoice_count: number;
    avg_invoice: number;
    patients_seen: number;
  };
  revenue_by_day: { date: string; revenue: number }[];
  appointments_by_status: { status: AppointmentStatus; count: number }[];
  top_services: TopItem[];
  top_products: TopItem[];
  revenue_by_method: { method: string; revenue: number }[];
  low_stock: { id: number; name: string; stock_qty: number; reorder_level: number; unit: string }[];
  low_stock_count: number;
  expiring_count: number;
  upcoming_today: {
    id: number;
    date: string;
    start_time: string;
    end_time: string;
    status: AppointmentStatus;
    reason: string | null;
    patient_name: string;
    patient_hn: string;
    doctor_name: string;
    doctor_color: string;
  }[];
}

/* ---------- helpers ---------- */

const PIE_COLORS = ["#10b981", "#34d399", "#6ee7b7", "#a7f3d0", "#d1fae5", "#ecfdf5"];

const STATUS_TONE: Record<AppointmentStatus, BadgeTone> = {
  scheduled: "gray",
  confirmed: "blue",
  arrived: "purple",
  completed: "green",
  cancelled: "red",
  no_show: "amber",
};

const tooltipStyle = {
  backgroundColor: "#ffffff",
  border: "1px solid #e5e7eb",
  borderRadius: "12px",
  boxShadow: "0 4px 12px rgba(0,0,0,0.06)",
  fontSize: "12px",
  color: "#374151",
};

function prettyStatus(s: string): string {
  return s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

function greetingParts(): { text: string; Icon: typeof Sun } {
  const h = new Date().getHours();
  if (h < 12) return { text: "Good morning", Icon: Sun };
  if (h < 17) return { text: "Good afternoon", Icon: Sunset };
  return { text: "Good evening", Icon: Moon };
}

/** Horizontal proportional bar list (name · qty · money revenue). */
function BarList({ items, emptyTitle }: { items: TopItem[]; emptyTitle: string }) {
  if (items.length === 0) {
    return <EmptyState icon={Stethoscope} title={emptyTitle} hint="No paid invoices yet this month." />;
  }
  const max = Math.max(...items.map((i) => i.revenue), 1);
  return (
    <div className="space-y-3">
      {items.map((it) => (
        <div key={it.name}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate font-medium text-gray-700">{it.name}</span>
            <span className="shrink-0 text-xs text-gray-400">
              ×{it.qty} · <span className="font-medium text-gray-600">฿{money(it.revenue)}</span>
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-primary-mist">
            <div
              className="h-full rounded-full bg-primary-soft"
              style={{ width: `${Math.max((it.revenue / max) * 100, 3)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------- page ---------- */

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      api
        .get<DashboardData>("/analytics/dashboard")
        .then((d) => {
          setData(d);
          setError(null);
        })
        .catch((e: unknown) =>
          setError(e instanceof Error ? e.message : "Failed to load dashboard"),
        )
        .finally(() => setLoading(false)),
    [],
  );

  useEffect(() => {
    load();
  }, [load]);

  const { text: greeting, Icon: GreetIcon } = greetingParts();
  const longDate = new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div>
      {/* Header */}
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-2xl font-semibold text-gray-800">
          {greeting}
          <GreetIcon className="h-6 w-6 text-amber-400" />
        </h1>
        <p className="mt-1 text-sm text-gray-500">{longDate}</p>
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {loading ? (
        <Spinner />
      ) : !data ? (
        <EmptyState icon={TrendingUp} title="Dashboard unavailable" hint="Could not load analytics data." />
      ) : (
        <div className="space-y-5">
          {/* Stat cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard
              label="Today's Appointments"
              value={data.today.appointments}
              hint={`${data.today.completed_appointments} completed`}
              icon={CalendarClock}
            />
            <StatCard
              label="Revenue Today"
              value={`฿${money(data.today.revenue)}`}
              hint="paid invoices"
              icon={Banknote}
            />
            <StatCard
              label="Revenue This Month"
              value={`฿${money(data.month.revenue)}`}
              hint={`${data.month.invoice_count} invoices · avg ฿${money(data.month.avg_invoice)}`}
              icon={TrendingUp}
            />
            <StatCard
              label="New Patients Today"
              value={data.today.new_patients}
              hint={`${data.month.patients_seen} patients seen this month`}
              icon={UserPlus}
            />
            <Link href="/stock" className="block">
              <StatCard
                label="Low Stock"
                value={
                  <span className={data.low_stock_count > 0 ? "text-red-600" : undefined}>
                    {data.low_stock_count}
                  </span>
                }
                hint={`${data.expiring_count} expiring within 90 days`}
                icon={PackageOpen}
              />
            </Link>
          </div>

          {/* Revenue chart + status donut */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <h2 className="mb-4 font-semibold text-gray-800">Revenue — last 30 days</h2>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.revenue_by_day} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(d) => fmtDate(String(d))}
                      tick={{ fontSize: 11, fill: "#9ca3af" }}
                      minTickGap={45}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#9ca3af" }}
                      tickFormatter={(v) => Number(v).toLocaleString()}
                      axisLine={false}
                      tickLine={false}
                      width={55}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(v) => [`฿${money(v as number)}`, "Revenue"]}
                      labelFormatter={(l) => fmtDate(String(l))}
                    />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      stroke="#10b981"
                      strokeWidth={2}
                      fill="url(#revGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card>
              <h2 className="mb-4 font-semibold text-gray-800">Appointments by status</h2>
              {data.appointments_by_status.length === 0 ? (
                <EmptyState icon={CalendarClock} title="No appointments this month" />
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.appointments_by_status.map((s) => ({
                          ...s,
                          label: prettyStatus(s.status),
                        }))}
                        dataKey="count"
                        nameKey="label"
                        innerRadius="55%"
                        outerRadius="80%"
                        paddingAngle={3}
                        strokeWidth={0}
                      >
                        {data.appointments_by_status.map((s, i) => (
                          <Cell key={s.status} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend
                        iconType="circle"
                        iconSize={8}
                        wrapperStyle={{ fontSize: "12px", color: "#6b7280" }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          </div>

          {/* Top services / top products / payment methods */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <Card>
              <h2 className="mb-4 font-semibold text-gray-800">Top services this month</h2>
              <BarList items={data.top_services} emptyTitle="No services billed" />
            </Card>

            <Card>
              <h2 className="mb-4 flex items-center gap-2 font-semibold text-gray-800">
                <Pill className="h-4 w-4 text-primary" />
                Top products this month
              </h2>
              <BarList items={data.top_products} emptyTitle="No products sold" />
            </Card>

            <Card>
              <h2 className="mb-4 flex items-center gap-2 font-semibold text-gray-800">
                <CreditCard className="h-4 w-4 text-primary" />
                Payment methods
              </h2>
              {data.revenue_by_method.length === 0 ? (
                <EmptyState icon={CreditCard} title="No payments this month" />
              ) : (
                <div className="space-y-2">
                  {data.revenue_by_method.map((m) => (
                    <div
                      key={m.method}
                      className="flex items-center justify-between rounded-xl bg-primary-mist/50 px-4 py-2.5"
                    >
                      <span className="text-sm font-medium capitalize text-gray-700">{m.method}</span>
                      <span className="text-sm font-semibold text-primary-dark">฿{money(m.revenue)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Bottom row: upcoming appointments + low stock */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-semibold text-gray-800">Today&apos;s upcoming appointments</h2>
                <Link
                  href="/appointments"
                  className="inline-flex items-center gap-1 text-sm font-medium text-primary-dark hover:underline"
                >
                  View all <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              {data.upcoming_today.length === 0 ? (
                <EmptyState
                  icon={CalendarClock}
                  title="No more appointments today"
                  hint="Everything on today's schedule is done."
                />
              ) : (
                <div className="divide-y divide-gray-50">
                  {data.upcoming_today.map((a) => (
                    <div key={a.id} className="flex items-center gap-4 py-2.5">
                      <span className="w-12 shrink-0 text-sm font-semibold text-primary-dark">
                        {fmtTime(a.start_time)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-gray-700">{a.patient_name}</p>
                        <p className="truncate text-xs text-gray-400">
                          {a.doctor_name}
                          {a.reason ? ` · ${a.reason}` : ""}
                        </p>
                      </div>
                      <Badge tone={STATUS_TONE[a.status]}>{prettyStatus(a.status)}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-semibold text-gray-800">Low stock alerts</h2>
                <Link
                  href="/stock"
                  className="inline-flex items-center gap-1 text-sm font-medium text-primary-dark hover:underline"
                >
                  Manage stock <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              {data.low_stock.length === 0 ? (
                <EmptyState icon={Boxes} title="Stock levels look good" hint="No products at or below reorder level." />
              ) : (
                <div className="divide-y divide-gray-50">
                  {data.low_stock.map((p) => (
                    <div key={p.id} className="flex items-center gap-4 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-gray-700">{p.name}</p>
                        <p className="text-xs text-gray-400">
                          {p.stock_qty} {p.unit} left · reorder at {p.reorder_level}
                        </p>
                      </div>
                      <Badge tone="red">
                        {p.stock_qty}/{p.reorder_level}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
