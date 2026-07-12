"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban,
  CheckCircle2,
  CircleDollarSign,
  FilePlus2,
  History,
  Minus,
  Pencil,
  Plus,
  Printer,
  ReceiptText,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { api, fmtDateTime, money } from "@/lib/api";
import type {
  Invoice,
  InvoiceRevision,
  InvoiceStatus,
  Payment,
  Product,
  Service,
  Settings,
} from "@/lib/types";
import {
  Badge,
  type BadgeTone,
  Button,
  ErrorBanner,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  SearchInput,
  Select,
  Spinner,
  Table,
  Td,
  Tr,
} from "@/components/ui";
import Receipt from "../Receipt";
import AttachmentSection from "@/components/AttachmentSection";

const statusTone: Record<InvoiceStatus, BadgeTone> = {
  paid: "green",
  partial: "blue",
  pending: "amber",
  cancelled: "red",
};

const PAY_METHODS: Invoice["payment_method"][] = ["cash", "card", "transfer", "other"];

export default function InvoicesPage() {
  const [invoices, setInvoices] = useState<Invoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>({});

  const [status, setStatus] = useState("");
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");

  const [detail, setDetail] = useState<Invoice | null>(null);
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const [payFormOpen, setPayFormOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const params = new URLSearchParams();
      if (status && !unpaidOnly) params.set("status", status);
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      if (search.trim()) params.set("search", search.trim());
      const rows = await api.get<Invoice[]>(`/invoices?${params.toString()}`);
      setInvoices(
        unpaidOnly ? rows.filter((r) => r.status === "pending" || r.status === "partial") : rows
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load invoices");
      setInvoices([]);
    }
  }, [status, unpaidOnly, from, to, search]);

  useEffect(() => {
    const t = setTimeout(load, search ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  useEffect(() => {
    api.get<Settings>("/settings").then(setSettings).catch(() => {});
  }, []);

  const refreshDetail = useCallback(
    async (id: number) => {
      const [inv, pays] = await Promise.all([
        api.get<Invoice>(`/invoices/${id}`),
        api.get<Payment[]>(`/payments?invoice_id=${id}`).catch(() => [] as Payment[]),
      ]);
      setDetail(inv);
      setPayments(pays);
      await load();
    },
    [load]
  );

  async function openDetail(id: number) {
    setDetailOpen(true);
    setDetail(null);
    setPayments(null);
    setActionError(null);
    setPayFormOpen(false);
    setDetailLoading(true);
    try {
      const [inv, pays] = await Promise.all([
        api.get<Invoice>(`/invoices/${id}`),
        api.get<Payment[]>(`/payments?invoice_id=${id}`).catch(() => [] as Payment[]),
      ]);
      setDetail(inv);
      setPayments(pays);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Failed to load invoice");
    } finally {
      setDetailLoading(false);
    }
  }

  async function updateStatus(id: number, newStatus: "paid" | "cancelled") {
    if (
      newStatus === "cancelled" &&
      !window.confirm("Cancel this invoice? Stock for product items will be restored.")
    ) {
      return;
    }
    setActing(true);
    setActionError(null);
    try {
      const updated = await api.put<Invoice>(`/invoices/${id}`, { status: newStatus });
      setDetail(updated);
      setPayments(await api.get<Payment[]>(`/payments?invoice_id=${id}`).catch(() => []));
      await load();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Failed to update invoice");
    } finally {
      setActing(false);
    }
  }

  const detailBalance = detail ? Number(detail.balance ?? 0) : 0;

  return (
    <div>
      <PageHeader title="Invoices" subtitle="Billing history, payments and receipts" />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Status" className="w-40">
          <Select
            value={unpaidOnly ? "" : status}
            onChange={(e) => {
              setStatus(e.target.value);
              setUnpaidOnly(false);
            }}
          >
            <option value="">All statuses</option>
            <option value="paid">Paid</option>
            <option value="partial">Partial</option>
            <option value="pending">Pending</option>
            <option value="cancelled">Cancelled</option>
          </Select>
        </Field>
        <button
          onClick={() => {
            setUnpaidOnly((u) => !u);
            setStatus("");
          }}
          className={`mb-0.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
            unpaidOnly
              ? "border-primary bg-primary-mist text-primary-dark"
              : "border-gray-200 bg-white text-gray-600 hover:border-primary hover:text-primary-dark"
          }`}
        >
          Unpaid only
        </button>
        <Field label="From" className="w-40">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="To" className="w-40">
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search invoice no. or patient…"
          className="min-w-60 flex-1"
        />
      </div>

      {invoices === null ? (
        <Spinner />
      ) : invoices.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title="No invoices found"
          hint="Adjust the filters or make a sale at the POS."
        />
      ) : (
        <Table
          headers={["Invoice", "Date", "Patient", "Total", "Paid", "Balance", "Method", "Status"]}
        >
          {invoices.map((inv) => {
            const bal = Number(inv.balance ?? 0);
            return (
              <Tr key={inv.id} onClick={() => openDetail(inv.id)}>
                <Td className="font-medium text-gray-800">{inv.invoice_no}</Td>
                <Td>{fmtDateTime(inv.created_at)}</Td>
                <Td>
                  {inv.patient_name ? (
                    <span>
                      {inv.patient_name}
                      {inv.patient_hn && (
                        <span className="ml-1.5 text-xs text-gray-400">{inv.patient_hn}</span>
                      )}
                    </span>
                  ) : (
                    <span className="text-gray-400">Walk-in</span>
                  )}
                </Td>
                <Td className="font-medium">฿{money(inv.total)}</Td>
                <Td>{money(inv.paid_amount ?? 0)}</Td>
                <Td>
                  {inv.status === "cancelled" ? (
                    <span className="text-gray-400">—</span>
                  ) : (
                    <span className={bal > 0 ? "font-semibold text-red-600" : "text-gray-500"}>
                      {money(bal)}
                    </span>
                  )}
                </Td>
                <Td className="capitalize">{inv.payment_method}</Td>
                <Td>
                  <Badge tone={statusTone[inv.status]}>{inv.status}</Badge>
                </Td>
              </Tr>
            );
          })}
        </Table>
      )}

      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detail ? `Invoice ${detail.invoice_no}` : "Invoice"}
        wide
      >
        {actionError && <ErrorBanner message={actionError} onDismiss={() => setActionError(null)} />}
        {detailLoading ? (
          <Spinner />
        ) : detail ? (
          <div>
            <div className="mb-3 flex items-center gap-2">
              <Badge tone={statusTone[detail.status]}>{detail.status}</Badge>
              {detail.paid_at && (
                <span className="text-xs text-gray-400">Paid {fmtDateTime(detail.paid_at)}</span>
              )}
            </div>
            <div className="rounded-xl border border-gray-100 p-4">
              <Receipt invoice={detail} settings={settings} />
            </div>

            {/* Payments */}
            <div className="mt-4 rounded-xl border border-gray-100 p-4">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gray-700">Payments</h3>
                {detail.status !== "cancelled" && detailBalance > 0 && !payFormOpen && (
                  <Button variant="secondary" onClick={() => setPayFormOpen(true)}>
                    <CircleDollarSign className="h-4 w-4" /> Record Payment
                  </Button>
                )}
              </div>
              {payments === null ? (
                <Spinner className="py-4" />
              ) : payments.length === 0 ? (
                <p className="text-sm text-gray-400">No payments recorded yet.</p>
              ) : (
                <div className="space-y-1">
                  {payments.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2 text-sm"
                    >
                      <span className="text-gray-500">{fmtDateTime(p.paid_at)}</span>
                      <span className="font-medium text-gray-800">฿{money(p.amount)}</span>
                      <span className="capitalize text-gray-500">{p.method}</span>
                      <span className="min-w-24 flex-1 text-right text-xs text-gray-400">
                        {p.note ?? ""}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {payFormOpen && (
                <RecordPaymentForm
                  invoice={detail}
                  onDone={async () => {
                    setPayFormOpen(false);
                    await refreshDetail(detail.id);
                  }}
                  onCancel={() => setPayFormOpen(false)}
                  onError={setActionError}
                />
              )}
            </div>

            {/* Attachments (scans, receipts, referrals…) */}
            <div className="mt-4 rounded-xl border border-gray-100 p-4">
              <AttachmentSection entity="invoices" id={detail.id} />
            </div>

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => window.print()}>
                <Printer className="h-4 w-4" /> Print receipt
              </Button>
              <Button variant="secondary" onClick={() => setHistoryOpen(true)}>
                <History className="h-4 w-4" /> History
              </Button>
              {detail.status !== "cancelled" && (
                <Button variant="secondary" disabled={acting} onClick={() => setEditOpen(true)}>
                  <Pencil className="h-4 w-4" /> Edit Invoice
                </Button>
              )}
              {detail.status !== "cancelled" && detail.status !== "paid" && (
                <Button loading={acting} onClick={() => updateStatus(detail.id, "paid")}>
                  <CheckCircle2 className="h-4 w-4" /> Mark paid
                </Button>
              )}
              {detail.status !== "cancelled" && (
                <Button
                  variant="danger"
                  disabled={acting}
                  onClick={() => updateStatus(detail.id, "cancelled")}
                >
                  <Ban className="h-4 w-4" /> Cancel invoice
                </Button>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      {detail && (
        <EditInvoiceModal
          open={editOpen}
          onClose={() => setEditOpen(false)}
          invoice={detail}
          onSaved={async () => {
            setEditOpen(false);
            await refreshDetail(detail.id);
          }}
        />
      )}

      {detail && (
        <Modal open={historyOpen} onClose={() => setHistoryOpen(false)} title={`History — ${detail.invoice_no}`}>
          <HistoryTimeline invoiceId={detail.id} />
        </Modal>
      )}

      {/* Hidden copy for printing (Modal itself is .no-print) */}
      {detailOpen && detail && (
        <div className="print-area hidden print:block">
          <Receipt invoice={detail} settings={settings} />
        </div>
      )}
    </div>
  );
}

/* ---------- record payment form ---------- */

function RecordPaymentForm({
  invoice,
  onDone,
  onCancel,
  onError,
}: {
  invoice: Invoice;
  onDone: () => Promise<void> | void;
  onCancel: () => void;
  onError: (msg: string) => void;
}) {
  const balance = Number(invoice.balance ?? 0);
  const [amount, setAmount] = useState(balance.toFixed(2));
  const [method, setMethod] = useState<Invoice["payment_method"]>("cash");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await api.post("/payments", {
        invoice_id: invoice.id,
        amount: Number(amount),
        method,
        note: note.trim() || undefined,
      });
      await onDone();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Failed to record payment");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-3 rounded-xl bg-primary-mist/50 p-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Field label="Amount (฿)">
          <Input
            type="number"
            min={0}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <Field label="Method">
          <Select
            value={method}
            onChange={(e) => setMethod(e.target.value as Invoice["payment_method"])}
          >
            {PAY_METHODS.map((m) => (
              <option key={m} value={m} className="capitalize">
                {m.charAt(0).toUpperCase() + m.slice(1)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Note">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
        </Field>
      </div>
      <p className="mt-1 text-xs text-gray-500">Remaining balance: ฿{money(balance)}</p>
      <div className="mt-2 flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button loading={saving} onClick={save} disabled={!amount || Number(amount) <= 0}>
          Save payment
        </Button>
      </div>
    </div>
  );
}

/* ---------- invoice editor ---------- */

interface EditLine {
  key: string; // "product-1" | "service-2"
  item_type: "product" | "service";
  product_id?: number;
  service_id?: number;
  name: string;
  price: number; // current catalog price (fallback: existing unit price)
  qty: number;
}

function EditInvoiceModal({
  open,
  onClose,
  invoice,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  invoice: Invoice;
  onSaved: () => Promise<void> | void;
}) {
  // Modal unmounts children while closed → editor state resets on each open.
  return (
    <Modal open={open} onClose={onClose} title={`Edit invoice ${invoice.invoice_no}`} wide>
      <EditInvoiceBody invoice={invoice} onSaved={onSaved} onCancel={onClose} />
    </Modal>
  );
}

function EditInvoiceBody({
  invoice,
  onSaved,
  onCancel,
}: {
  invoice: Invoice;
  onSaved: () => Promise<void> | void;
  onCancel: () => void;
}) {
  const [services, setServices] = useState<Service[] | null>(null);
  const [products, setProducts] = useState<Product[] | null>(null);
  const [lines, setLines] = useState<EditLine[]>([]);
  const [discount, setDiscount] = useState(String(Number(invoice.discount)));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        setError(null);
        const [svcs, prods] = await Promise.all([
          api.get<Service[]>("/services?active=1"),
          api.get<Product[]>("/products"),
        ]);
        setServices(svcs);
        setProducts(prods);
        // Build editable lines from the invoice items, priced at CURRENT prices
        // (the backend re-prices on save anyway).
        const init: EditLine[] = [];
        for (const it of invoice.items ?? []) {
          const key = `${it.item_type}-${it.product_id ?? it.service_id}`;
          const existing = init.find((l) => l.key === key);
          if (existing) {
            existing.qty += it.quantity;
            continue;
          }
          let price = Number(it.unit_price);
          let name = it.description;
          if (it.item_type === "product" && it.product_id) {
            const p = prods.find((x) => x.id === it.product_id);
            if (p) {
              price = Number(p.sell_price);
              name = p.name;
            }
          } else if (it.item_type === "service" && it.service_id) {
            const s = svcs.find((x) => x.id === it.service_id);
            if (s) {
              price = Number(s.price);
              name = s.name;
            }
          }
          init.push({
            key,
            item_type: it.item_type,
            product_id: it.product_id ?? undefined,
            service_id: it.service_id ?? undefined,
            name,
            price,
            qty: it.quantity,
          });
        }
        setLines(init);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load catalog");
        setServices([]);
        setProducts([]);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoice.id]);

  function addService(id: number) {
    const s = (services ?? []).find((x) => x.id === id);
    if (!s) return;
    setLines((ls) => {
      const key = `service-${s.id}`;
      const found = ls.find((l) => l.key === key);
      if (found) return ls.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l));
      return [
        ...ls,
        { key, item_type: "service", service_id: s.id, name: s.name, price: Number(s.price), qty: 1 },
      ];
    });
  }

  function addProduct(id: number) {
    const p = (products ?? []).find((x) => x.id === id);
    if (!p) return;
    setLines((ls) => {
      const key = `product-${p.id}`;
      const found = ls.find((l) => l.key === key);
      if (found) return ls.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l));
      return [
        ...ls,
        {
          key,
          item_type: "product",
          product_id: p.id,
          name: p.name,
          price: Number(p.sell_price),
          qty: 1,
        },
      ];
    });
  }

  const subtotal = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
  const discountNum = Math.max(0, Number(discount) || 0);
  const tax = Number(invoice.tax);
  const total = subtotal - discountNum + tax;
  const paid = Number(invoice.paid_amount ?? 0);

  const canSave = lines.length > 0 && !saving;

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await api.put<Invoice>(`/invoices/${invoice.id}`, {
        action: "update",
        items: lines.map((l) => ({
          item_type: l.item_type,
          product_id: l.product_id,
          service_id: l.service_id,
          quantity: l.qty,
        })),
        discount: discountNum,
        tax,
      });
      await onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save invoice");
    } finally {
      setSaving(false);
    }
  }

  if (services === null || products === null) return <Spinner />;

  return (
    <div>
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {paid > 0 && (
        <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700">
          This invoice already has payments of ฿{money(paid)} — the new total cannot go below the
          amount already paid.
        </p>
      )}

      <div className="space-y-2">
        {lines.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-200 py-6 text-center text-sm text-gray-400">
            No items — add a service or product below
          </p>
        ) : (
          lines.map((l) => (
            <div key={l.key} className="flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-gray-800">{l.name}</p>
                <p className="text-xs text-gray-400">
                  ฿{money(l.price)} each · {l.item_type}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() =>
                    setLines((ls) =>
                      ls.map((x) => (x.key === l.key ? { ...x, qty: Math.max(1, x.qty - 1) } : x))
                    )
                  }
                  disabled={l.qty <= 1}
                  className="rounded-lg border border-gray-200 bg-white p-1 text-gray-500 hover:text-primary-dark disabled:opacity-40"
                  aria-label="Decrease quantity"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-7 text-center text-sm font-medium text-gray-700">{l.qty}</span>
                <button
                  onClick={() =>
                    setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, qty: x.qty + 1 } : x)))
                  }
                  className="rounded-lg border border-gray-200 bg-white p-1 text-gray-500 hover:text-primary-dark"
                  aria-label="Increase quantity"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <span className="w-20 text-right text-sm font-medium text-gray-800">
                {money(l.price * l.qty)}
              </span>
              <button
                onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                className="rounded-lg p-1 text-gray-300 hover:bg-red-50 hover:text-red-500"
                aria-label="Remove item"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Add service">
          <Select value="" onChange={(e) => e.target.value && addService(Number(e.target.value))}>
            <option value="">Select a service…</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} — ฿{money(s.price)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Add product">
          <Select value="" onChange={(e) => e.target.value && addProduct(Number(e.target.value))}>
            <option value="">Select a product…</option>
            {products
              .filter((p) => p.active === 1)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — ฿{money(p.sell_price)} ({p.stock_qty} in stock)
                </option>
              ))}
          </Select>
        </Field>
      </div>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-4 border-t border-gray-100 pt-4">
        <Field label="Discount (฿)" className="w-36">
          <Input
            type="number"
            min={0}
            step="0.01"
            value={discount}
            onChange={(e) => setDiscount(e.target.value)}
            placeholder="0.00"
          />
        </Field>
        <div className="space-y-0.5 text-right text-sm">
          <p className="text-gray-500">Subtotal: {money(subtotal)}</p>
          {tax !== 0 && <p className="text-gray-500">Tax: {money(tax)}</p>}
          <p className="text-gray-500">Discount: -{money(discountNum)}</p>
          <p className="text-lg font-semibold text-gray-800">
            New total: <span className="text-primary-dark">฿{money(total)}</span>
          </p>
          {paid > 0 && total < paid && (
            <p className="text-xs font-medium text-red-600">
              Total is below the ฿{money(paid)} already paid
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button loading={saving} onClick={save} disabled={!canSave}>
          Save changes
        </Button>
      </div>
    </div>
  );
}

/* ---------- history timeline ---------- */

interface TimelineEntry {
  key: string;
  when: string;
  icon: LucideIcon;
  tone: string; // icon color classes
  label: string;
  detail?: string;
  note?: string | null;
}

function HistoryTimeline({ invoiceId }: { invoiceId: number }) {
  const [data, setData] = useState<{ revisions: InvoiceRevision[]; payments: Payment[] } | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ revisions: InvoiceRevision[]; payments: Payment[] }>(`/invoices/${invoiceId}/history`)
      .then(setData)
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : "Failed to load history")
      );
  }, [invoiceId]);

  const entries = useMemo<TimelineEntry[]>(() => {
    if (!data) return [];
    const out: TimelineEntry[] = [];

    for (const r of data.revisions) {
      // 'payment' revisions are skipped: every payment (including backfilled
      // ones without a revision) is rendered from the payments rows below.
      if (r.action === "payment") continue;
      let snapshot: Record<string, unknown> | null = null;
      if (r.snapshot) {
        try {
          snapshot = JSON.parse(r.snapshot) as Record<string, unknown>;
        } catch {
          snapshot = null;
        }
      }
      const base = { key: `rev-${r.id}`, when: r.created_at, note: r.note };
      if (r.action === "created") {
        out.push({ ...base, icon: FilePlus2, tone: "bg-primary-mist text-primary-dark", label: "Created" });
      } else if (r.action === "updated") {
        const prior = snapshot && "total" in snapshot ? Number(snapshot.total) : null;
        out.push({
          ...base,
          icon: Pencil,
          tone: "bg-blue-50 text-blue-600",
          label: "Updated",
          detail: prior !== null && !isNaN(prior) ? `total was ฿${money(prior)}` : undefined,
        });
      } else if (r.action === "paid") {
        out.push({ ...base, icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-600", label: "Marked paid" });
      } else if (r.action === "cancelled") {
        out.push({ ...base, icon: Ban, tone: "bg-red-50 text-red-500", label: "Cancelled" });
      }
    }

    for (const p of data.payments) {
      out.push({
        key: `pay-${p.id}`,
        when: p.created_at ?? p.paid_at,
        icon: CircleDollarSign,
        tone: "bg-emerald-50 text-emerald-600",
        label: `Payment ฿${money(p.amount)}`,
        detail: p.method,
        note: p.note,
      });
    }

    out.sort((a, b) => (a.when < b.when ? -1 : a.when > b.when ? 1 : 0));
    return out;
  }, [data]);

  if (error) return <ErrorBanner message={error} />;
  if (!data) return <Spinner />;
  if (entries.length === 0)
    return <EmptyState icon={History} title="No history" hint="No changes recorded yet." />;

  return (
    <div className="space-y-3">
      {entries.map((e) => (
        <div key={e.key} className="flex items-start gap-3">
          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${e.tone}`}>
            <e.icon className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1 pt-0.5">
            <p className="text-sm font-medium text-gray-800">
              {e.label}
              {e.detail && (
                <span className="ml-2 font-normal capitalize text-gray-500">{e.detail}</span>
              )}
            </p>
            <p className="text-xs text-gray-400">
              {fmtDateTime(e.when)}
              {e.note && <span className="ml-2 text-gray-500">{e.note}</span>}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}
