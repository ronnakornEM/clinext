"use client";

// Reports tab: date-range presets, summary stat cards, daily income/expense
// chart, breakdown lists and a printable A4 report.

import { useEffect, useState } from "react";
import {
  Banknote,
  ReceiptText,
  TrendingUp,
  TrendingDown,
  Hourglass,
  Printer,
  CreditCard,
  Tags,
  PackageSearch,
} from "lucide-react";
import {
  ComposedChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { api, money, fmtDate, todayStr } from "@/lib/api";
import type { Settings } from "@/lib/types";
import { Badge, Button, Card, StatCard, Field, Input, Spinner, EmptyState, ErrorBanner, Table, Tr, Td } from "@/components/ui";

/* ---------- payload types ---------- */

interface AcctSummary {
  income: number;
  invoiced: number;
  expenses: number;
  net: number;
  outstanding: number;
  income_by_method: { method: string; amount: number }[];
  expenses_by_category: { category: string; amount: number }[];
  payment_count: number;
  expense_count: number;
}

interface DailyRow {
  date: string;
  income: number;
  expense: number;
  net: number;
}

interface ItemRow {
  item_type: "product" | "service";
  name: string;
  qty: number;
  revenue: number;
  cost: number;
  profit: number;
  margin: number;
}

interface ItemsPayload {
  items: ItemRow[];
  totals: { revenue: number; cost: number; profit: number; margin: number };
}

/* ---------- date presets ---------- */

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type PresetKey = "today" | "week" | "month" | "last_month" | "year" | "custom";

function presetRange(key: PresetKey): { from: string; to: string } {
  const now = new Date();
  const today = todayStr();
  switch (key) {
    case "today":
      return { from: today, to: today };
    case "week": {
      const monday = new Date(now);
      monday.setDate(now.getDate() - ((now.getDay() + 6) % 7)); // back to Monday
      return { from: iso(monday), to: today };
    }
    case "month":
      return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: today };
    case "last_month":
      return {
        from: iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
        to: iso(new Date(now.getFullYear(), now.getMonth(), 0)),
      };
    case "year":
      return { from: iso(new Date(now.getFullYear(), 0, 1)), to: today };
    default:
      return { from: today, to: today };
  }
}

const PRESETS: { key: PresetKey; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
  { key: "last_month", label: "Last month" },
  { key: "year", label: "This year" },
];

const tooltipStyle = {
  backgroundColor: "#ffffff",
  border: "1px solid #e5e7eb",
  borderRadius: "12px",
  boxShadow: "0 4px 12px rgba(0,0,0,0.06)",
  fontSize: "12px",
  color: "#374151",
};

/* ---------- breakdown bar list (dashboard-style proportional bars) ---------- */

function BreakdownList({
  items,
  barColor,
  emptyTitle,
}: {
  items: { label: string; amount: number }[];
  barColor: string;
  emptyTitle: string;
}) {
  if (items.length === 0) {
    return <EmptyState icon={Tags} title={emptyTitle} hint="Nothing recorded in this period." />;
  }
  const max = Math.max(...items.map((i) => i.amount), 1);
  return (
    <div className="space-y-3">
      {items.map((it) => (
        <div key={it.label}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate font-medium capitalize text-gray-700">{it.label}</span>
            <span className="shrink-0 text-xs font-medium text-gray-600">฿{money(it.amount)}</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.max((it.amount / max) * 100, 3)}%`,
                backgroundColor: barColor,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------- printable report (black on white, A4) ---------- */

const printTh: React.CSSProperties = {
  border: "1px solid #000",
  padding: "4px 8px",
  textAlign: "left",
  fontWeight: 600,
};
const printTd: React.CSSProperties = { border: "1px solid #000", padding: "4px 8px" };
const printTdRight: React.CSSProperties = { ...printTd, textAlign: "right" };

function PrintReport({
  settings,
  from,
  to,
  summary,
  daily,
  items,
}: {
  settings: Settings;
  from: string;
  to: string;
  summary: AcctSummary;
  daily: DailyRow[];
  items: ItemsPayload | null;
}) {
  const activeDays = daily.filter((d) => d.income !== 0 || d.expense !== 0);
  return (
    <div style={{ color: "#000", fontFamily: "sans-serif", fontSize: "12px" }}>
      <div style={{ textAlign: "center", marginBottom: "12px" }}>
        <div style={{ fontSize: "18px", fontWeight: 700 }}>{settings.clinic_name ?? "Clinic"}</div>
        {settings.clinic_address && <div>{settings.clinic_address}</div>}
        {settings.clinic_phone && <div>Tel. {settings.clinic_phone}</div>}
      </div>

      <div style={{ fontSize: "15px", fontWeight: 700, borderBottom: "2px solid #000", paddingBottom: "4px", marginBottom: "8px" }}>
        Financial Report — {fmtDate(from)} to {fmtDate(to)}
      </div>

      <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "14px" }}>
        <tbody>
          <tr>
            <td style={printTd}>Income (payments received)</td>
            <td style={printTdRight}>฿{money(summary.income)}</td>
            <td style={printTd}>Payments recorded</td>
            <td style={printTdRight}>{summary.payment_count}</td>
          </tr>
          <tr>
            <td style={printTd}>Invoiced in period</td>
            <td style={printTdRight}>฿{money(summary.invoiced)}</td>
            <td style={printTd}>Expenses recorded</td>
            <td style={printTdRight}>{summary.expense_count}</td>
          </tr>
          <tr>
            <td style={printTd}>Expenses</td>
            <td style={printTdRight}>฿{money(summary.expenses)}</td>
            <td style={printTd}>Outstanding receivables (all time)</td>
            <td style={printTdRight}>฿{money(summary.outstanding)}</td>
          </tr>
          <tr>
            <td style={{ ...printTd, fontWeight: 700 }}>Net (income − expenses)</td>
            <td style={{ ...printTdRight, fontWeight: 700 }}>฿{money(summary.net)}</td>
            <td style={printTd} />
            <td style={printTd} />
          </tr>
        </tbody>
      </table>

      <div style={{ fontWeight: 700, marginBottom: "4px" }}>Daily breakdown</div>
      <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "14px" }}>
        <thead>
          <tr>
            <th style={printTh}>Date</th>
            <th style={{ ...printTh, textAlign: "right" }}>Income</th>
            <th style={{ ...printTh, textAlign: "right" }}>Expenses</th>
            <th style={{ ...printTh, textAlign: "right" }}>Net</th>
          </tr>
        </thead>
        <tbody>
          {activeDays.length === 0 ? (
            <tr>
              <td style={printTd} colSpan={4}>
                No activity in this period.
              </td>
            </tr>
          ) : (
            activeDays.map((d) => (
              <tr key={d.date}>
                <td style={printTd}>{fmtDate(d.date)}</td>
                <td style={printTdRight}>{money(d.income)}</td>
                <td style={printTdRight}>{money(d.expense)}</td>
                <td style={printTdRight}>{money(d.net)}</td>
              </tr>
            ))
          )}
          <tr>
            <td style={{ ...printTd, fontWeight: 700 }}>Total</td>
            <td style={{ ...printTdRight, fontWeight: 700 }}>{money(summary.income)}</td>
            <td style={{ ...printTdRight, fontWeight: 700 }}>{money(summary.expenses)}</td>
            <td style={{ ...printTdRight, fontWeight: 700 }}>{money(summary.net)}</td>
          </tr>
        </tbody>
      </table>

      {items && items.items.length > 0 && (
        <>
          <div style={{ fontWeight: 700, marginBottom: "4px" }}>
            Item profitability (by invoice date, excl. cancelled)
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "14px" }}>
            <thead>
              <tr>
                <th style={printTh}>Item</th>
                <th style={printTh}>Type</th>
                <th style={{ ...printTh, textAlign: "right" }}>Qty</th>
                <th style={{ ...printTh, textAlign: "right" }}>Revenue</th>
                <th style={{ ...printTh, textAlign: "right" }}>Cost</th>
                <th style={{ ...printTh, textAlign: "right" }}>Profit</th>
                <th style={{ ...printTh, textAlign: "right" }}>Margin</th>
              </tr>
            </thead>
            <tbody>
              {items.items.map((it) => (
                <tr key={`${it.item_type}-${it.name}`}>
                  <td style={printTd}>{it.name}</td>
                  <td style={printTd}>{it.item_type}</td>
                  <td style={printTdRight}>{it.qty}</td>
                  <td style={printTdRight}>{money(it.revenue)}</td>
                  <td style={printTdRight}>{money(it.cost)}</td>
                  <td style={printTdRight}>{money(it.profit)}</td>
                  <td style={printTdRight}>{it.margin}%</td>
                </tr>
              ))}
              <tr>
                <td style={{ ...printTd, fontWeight: 700 }} colSpan={3}>
                  Total (gross profit)
                </td>
                <td style={{ ...printTdRight, fontWeight: 700 }}>{money(items.totals.revenue)}</td>
                <td style={{ ...printTdRight, fontWeight: 700 }}>{money(items.totals.cost)}</td>
                <td style={{ ...printTdRight, fontWeight: 700 }}>{money(items.totals.profit)}</td>
                <td style={{ ...printTdRight, fontWeight: 700 }}>{items.totals.margin}%</td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      <div style={{ display: "flex", gap: "24px" }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700, marginBottom: "4px" }}>Income by payment method</div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <tbody>
              {summary.income_by_method.length === 0 ? (
                <tr>
                  <td style={printTd}>—</td>
                </tr>
              ) : (
                summary.income_by_method.map((m) => (
                  <tr key={m.method}>
                    <td style={{ ...printTd, textTransform: "capitalize" }}>{m.method}</td>
                    <td style={printTdRight}>฿{money(m.amount)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700, marginBottom: "4px" }}>Expenses by category</div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <tbody>
              {summary.expenses_by_category.length === 0 ? (
                <tr>
                  <td style={printTd}>—</td>
                </tr>
              ) : (
                summary.expenses_by_category.map((c) => (
                  <tr key={c.category}>
                    <td style={{ ...printTd, textTransform: "capitalize" }}>{c.category}</td>
                    <td style={printTdRight}>฿{money(c.amount)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ marginTop: "16px", fontSize: "10px", color: "#000" }}>
        Printed {fmtDate(todayStr())} · Income is based on payments received in the period.
      </div>
    </div>
  );
}

/* ---------- tab ---------- */

export default function ReportsTab() {
  const initial = presetRange("month");
  const [preset, setPreset] = useState<PresetKey>("month");
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);

  const [summary, setSummary] = useState<AcctSummary | null>(null);
  const [daily, setDaily] = useState<DailyRow[]>([]);
  const [items, setItems] = useState<ItemsPayload | null>(null);
  const [loadedRange, setLoadedRange] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>({});

  // Loading is derived: we are loading until the currently selected range has
  // finished fetching (avoids a synchronous setState inside the effect).
  const loading = loadedRange !== `${from}|${to}`;

  useEffect(() => {
    if (!from || !to) return;
    const range = `${from}|${to}`;
    let cancelled = false;
    Promise.all([
      api.get<AcctSummary>(`/accounting/summary?from=${from}&to=${to}`),
      api.get<DailyRow[]>(`/accounting/daily?from=${from}&to=${to}`),
      api.get<ItemsPayload>(`/accounting/items?from=${from}&to=${to}`),
    ])
      .then(([s, d, it]) => {
        if (cancelled) return;
        setSummary(s);
        setDaily(d);
        setItems(it);
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load report");
      })
      .finally(() => {
        if (!cancelled) setLoadedRange(range);
      });
    return () => {
      cancelled = true;
    };
  }, [from, to]);

  useEffect(() => {
    api.get<Settings>("/settings").then(setSettings).catch(() => {});
  }, []);

  function applyPreset(key: PresetKey) {
    setPreset(key);
    const r = presetRange(key);
    setFrom(r.from);
    setTo(r.to);
  }

  return (
    <div className="space-y-5">
      {/* Range picker */}
      <div className="no-print flex flex-wrap items-end gap-3">
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.key}
              onClick={() => applyPreset(p.key)}
              className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                preset === p.key
                  ? "border-primary bg-primary text-white"
                  : "border-gray-200 bg-white text-gray-600 hover:border-primary hover:text-primary-dark"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <Field label="From" className="w-40">
          <Input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPreset("custom");
            }}
          />
        </Field>
        <Field label="To" className="w-40">
          <Input
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPreset("custom");
            }}
          />
        </Field>
        <Button
          variant="secondary"
          onClick={() => window.print()}
          disabled={!summary}
          className="ml-auto"
        >
          <Printer className="h-4 w-4" /> Print Report
        </Button>
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {loading ? (
        <Spinner />
      ) : !summary ? (
        <EmptyState icon={Banknote} title="Report unavailable" hint="Could not load accounting data." />
      ) : (
        <>
          {/* Stat cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Income"
              value={`฿${money(summary.income)}`}
              hint={`${summary.payment_count} payments · invoiced ฿${money(summary.invoiced)}`}
              icon={Banknote}
            />
            <StatCard
              label="Expenses"
              value={`฿${money(summary.expenses)}`}
              hint={`${summary.expense_count} expenses recorded`}
              icon={ReceiptText}
            />
            <StatCard
              label="Net"
              value={
                <span className={summary.net >= 0 ? "text-emerald-600" : "text-red-600"}>
                  ฿{money(summary.net)}
                </span>
              }
              hint="income − expenses"
              icon={summary.net >= 0 ? TrendingUp : TrendingDown}
            />
            <StatCard
              label="Outstanding AR"
              value={`฿${money(summary.outstanding)}`}
              hint="unpaid balances (all time)"
              icon={Hourglass}
            />
          </div>

          {/* Daily chart */}
          <Card>
            <h2 className="mb-4 font-semibold text-gray-800">
              Income vs expenses — {fmtDate(from)} to {fmtDate(to)}
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={daily} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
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
                    formatter={(v, name) => [`฿${money(v as number)}`, name === "income" ? "Income" : "Expenses"]}
                    labelFormatter={(l) => fmtDate(String(l))}
                  />
                  <Bar dataKey="income" name="income" fill="#10b981" radius={[3, 3, 0, 0]} maxBarSize={26} />
                  <Bar dataKey="expense" name="expense" fill="#fca5a5" radius={[3, 3, 0, 0]} maxBarSize={26} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Breakdowns */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card>
              <h2 className="mb-4 flex items-center gap-2 font-semibold text-gray-800">
                <CreditCard className="h-4 w-4 text-primary" />
                Income by payment method
              </h2>
              <BreakdownList
                items={summary.income_by_method.map((m) => ({ label: m.method, amount: m.amount }))}
                barColor="#10b981"
                emptyTitle="No payments in this period"
              />
            </Card>
            <Card>
              <h2 className="mb-4 flex items-center gap-2 font-semibold text-gray-800">
                <Tags className="h-4 w-4 text-primary" />
                Expenses by category
              </h2>
              <BreakdownList
                items={summary.expenses_by_category.map((c) => ({ label: c.category, amount: c.amount }))}
                barColor="#fca5a5"
                emptyTitle="No expenses in this period"
              />
            </Card>
          </div>

          {/* Item profitability */}
          <Card>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-semibold text-gray-800">
                <PackageSearch className="h-4 w-4 text-primary" />
                Item profitability
              </h2>
              {items && items.items.length > 0 && (
                <span className="text-sm text-gray-500">
                  Gross profit{" "}
                  <span className={`font-semibold ${items.totals.profit >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                    ฿{money(items.totals.profit)}
                  </span>{" "}
                  · margin {items.totals.margin}%
                </span>
              )}
            </div>
            {!items || items.items.length === 0 ? (
              <EmptyState
                icon={PackageSearch}
                title="No items sold in this period"
                hint="Profit per item appears here once invoices exist in the selected range."
              />
            ) : (
              <Table
                headers={[
                  "Item",
                  "Type",
                  <span key="q" className="block text-right">Qty</span>,
                  <span key="r" className="block text-right">Revenue</span>,
                  <span key="c" className="block text-right">Cost</span>,
                  <span key="p" className="block text-right">Profit</span>,
                  <span key="m" className="block text-right">Margin</span>,
                ]}
              >
                {items.items.map((it) => (
                  <Tr key={`${it.item_type}-${it.name}`}>
                    <Td className="font-medium">{it.name}</Td>
                    <Td>
                      <Badge tone={it.item_type === "product" ? "blue" : "green"}>{it.item_type}</Badge>
                    </Td>
                    <Td className="text-right">{it.qty}</Td>
                    <Td className="text-right">฿{money(it.revenue)}</Td>
                    <Td className="text-right text-gray-500">฿{money(it.cost)}</Td>
                    <Td className={`text-right font-semibold ${it.profit >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                      ฿{money(it.profit)}
                    </Td>
                    <Td className="text-right text-gray-500">{it.margin}%</Td>
                  </Tr>
                ))}
                <Tr className="bg-primary-mist/50">
                  <Td className="font-semibold text-gray-800">Total</Td>
                  <Td />
                  <Td />
                  <Td className="text-right font-semibold">฿{money(items.totals.revenue)}</Td>
                  <Td className="text-right font-semibold text-gray-600">฿{money(items.totals.cost)}</Td>
                  <Td className={`text-right font-bold ${items.totals.profit >= 0 ? "text-emerald-700" : "text-red-600"}`}>
                    ฿{money(items.totals.profit)}
                  </Td>
                  <Td className="text-right font-semibold text-gray-600">{items.totals.margin}%</Td>
                </Tr>
              </Table>
            )}
            <p className="mt-3 text-xs text-gray-400">
              By invoice date, excludes cancelled invoices. Cost uses the product cost recorded at sale time; services have no cost.
            </p>
          </Card>

          {/* Hidden printable copy (outside any Modal) */}
          <div className="print-area hidden print:block">
            <PrintReport settings={settings} from={from} to={to} summary={summary} daily={daily} items={items} />
          </div>
        </>
      )}
    </div>
  );
}
