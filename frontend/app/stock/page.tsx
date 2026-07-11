"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Package,
  AlertTriangle,
  CalendarClock,
  Wallet,
  Plus,
  PackagePlus,
  PackageMinus,
  SlidersHorizontal,
  History,
  Pencil,
  Boxes,
} from "lucide-react";
import { api, money, fmtDate, fmtDateTime } from "@/lib/api";
import type { Product, StockMovement } from "@/lib/types";
import {
  Button,
  PageHeader,
  StatCard,
  Field,
  Input,
  Select,
  SearchInput,
  Badge,
  Table,
  Tr,
  Td,
  Modal,
  Spinner,
  EmptyState,
  ErrorBanner,
} from "@/components/ui";

const CATEGORIES = ["medicine", "supply", "equipment", "other"] as const;

const categoryTone: Record<Product["category"], "green" | "blue" | "purple" | "gray"> = {
  medicine: "green",
  supply: "blue",
  equipment: "purple",
  other: "gray",
};

type MovementMode = "in" | "out" | "adjustment";

const movementConfig: Record<
  MovementMode,
  { title: string; qtyLabel: string; defaultReason: string; showReference: boolean }
> = {
  in: { title: "Receive stock", qtyLabel: "Quantity received", defaultReason: "purchase", showReference: true },
  out: { title: "Dispense stock", qtyLabel: "Quantity dispensed", defaultReason: "internal use", showReference: false },
  adjustment: { title: "Adjust stock", qtyLabel: "New counted quantity", defaultReason: "stock count", showReference: false },
};

/** Days from today until date d (negative = past). */
function daysUntil(d: string): number {
  const target = new Date(`${d}T00:00:00`);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / 86400000);
}

interface ProductForm {
  sku: string;
  name: string;
  category: Product["category"];
  unit: string;
  cost_price: string;
  sell_price: string;
  stock_qty: string;
  reorder_level: string;
  expiry_date: string;
}

const emptyForm: ProductForm = {
  sku: "",
  name: "",
  category: "medicine",
  unit: "unit",
  cost_price: "0",
  sell_price: "0",
  stock_qty: "0",
  reorder_level: "10",
  expiry_date: "",
};

export default function StockPage() {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // toolbar filters
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [lowOnly, setLowOnly] = useState(false);

  // product form modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductForm>(emptyForm);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  // movement modal
  const [moveMode, setMoveMode] = useState<MovementMode | null>(null);
  const [moveProduct, setMoveProduct] = useState<Product | null>(null);
  const [moveQty, setMoveQty] = useState("");
  const [moveReason, setMoveReason] = useState("");
  const [moveRef, setMoveRef] = useState("");
  const [moveError, setMoveError] = useState("");
  const [moving, setMoving] = useState(false);

  // history modal
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);
  const [history, setHistory] = useState<StockMovement[] | null>(null);
  const [historyError, setHistoryError] = useState("");

  const fetchProducts = useCallback(async () => {
    setError("");
    try {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (category) params.set("category", category);
      if (lowOnly) params.set("low", "1");
      const qs = params.toString();
      const [list, all] = await Promise.all([
        api.get<Product[]>(`/products${qs ? `?${qs}` : ""}`),
        api.get<Product[]>("/products"),
      ]);
      setProducts(list);
      setAllProducts(all);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load products");
    } finally {
      setLoading(false);
    }
  }, [search, category, lowOnly]);

  useEffect(() => {
    const t = setTimeout(fetchProducts, search ? 300 : 0);
    return () => clearTimeout(t);
  }, [fetchProducts, search]);

  // ---- stats (over all active products) ----
  const lowCount = allProducts.filter((p) => p.stock_qty <= p.reorder_level).length;
  const expiringCount = allProducts.filter(
    (p) => p.expiry_date && daysUntil(p.expiry_date) <= 90
  ).length;
  const stockValue = allProducts.reduce(
    (sum, p) => sum + p.stock_qty * Number(p.cost_price),
    0
  );

  // ---- product form ----
  function openNew() {
    setEditing(null);
    setForm(emptyForm);
    setFormError("");
    setFormOpen(true);
  }

  function openEdit(p: Product) {
    setEditing(p);
    setForm({
      sku: p.sku,
      name: p.name,
      category: p.category,
      unit: p.unit,
      cost_price: String(p.cost_price),
      sell_price: String(p.sell_price),
      stock_qty: String(p.stock_qty),
      reorder_level: String(p.reorder_level),
      expiry_date: p.expiry_date ?? "",
    });
    setFormError("");
    setFormOpen(true);
  }

  async function saveProduct() {
    if (!form.name.trim()) {
      setFormError("Name is required");
      return;
    }
    setSaving(true);
    setFormError("");
    const payload: Record<string, unknown> = {
      name: form.name.trim(),
      category: form.category,
      unit: form.unit || "unit",
      cost_price: Number(form.cost_price) || 0,
      sell_price: Number(form.sell_price) || 0,
      stock_qty: Number(form.stock_qty) || 0,
      reorder_level: Number(form.reorder_level) || 0,
      expiry_date: form.expiry_date || null,
    };
    if (form.sku.trim()) payload.sku = form.sku.trim();
    try {
      if (editing) {
        await api.put(`/products/${editing.id}`, payload);
      } else {
        await api.post("/products", payload);
      }
      setFormOpen(false);
      await fetchProducts();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Failed to save product");
    } finally {
      setSaving(false);
    }
  }

  async function deleteProduct() {
    if (!editing) return;
    setSaving(true);
    setFormError("");
    try {
      await api.del(`/products/${editing.id}`);
      setFormOpen(false);
      await fetchProducts();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Failed to delete product");
    } finally {
      setSaving(false);
    }
  }

  // ---- movements ----
  function openMovement(p: Product, mode: MovementMode) {
    setMoveProduct(p);
    setMoveMode(mode);
    setMoveQty(mode === "adjustment" ? String(p.stock_qty) : "");
    setMoveReason(movementConfig[mode].defaultReason);
    setMoveRef("");
    setMoveError("");
  }

  async function saveMovement() {
    if (!moveProduct || !moveMode) return;
    setMoving(true);
    setMoveError("");
    try {
      await api.post("/stock-movements", {
        product_id: moveProduct.id,
        type: moveMode,
        quantity: Number(moveQty),
        reason: moveReason || undefined,
        reference: moveRef || undefined,
      });
      setMoveMode(null);
      setMoveProduct(null);
      await fetchProducts();
    } catch (e) {
      setMoveError(e instanceof Error ? e.message : "Failed to record movement");
    } finally {
      setMoving(false);
    }
  }

  // ---- history ----
  async function openHistory(p: Product) {
    setHistoryProduct(p);
    setHistory(null);
    setHistoryError("");
    try {
      const rows = await api.get<StockMovement[]>(`/stock-movements?product_id=${p.id}&limit=50`);
      setHistory(rows);
    } catch (e) {
      setHistoryError(e instanceof Error ? e.message : "Failed to load history");
    }
  }

  // ---- render helpers ----
  function expiryCell(p: Product) {
    if (!p.expiry_date) return <span className="text-gray-400">—</span>;
    const days = daysUntil(p.expiry_date);
    if (days < 0) return <Badge tone="red">{fmtDate(p.expiry_date)} — expired</Badge>;
    if (days <= 90) return <Badge tone="amber">{fmtDate(p.expiry_date)}</Badge>;
    return <span>{fmtDate(p.expiry_date)}</span>;
  }

  const iconBtn =
    "rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-primary-mist hover:text-primary-dark cursor-pointer";

  return (
    <div>
      <PageHeader
        title="Stock"
        subtitle="Products, inventory levels and movements"
        actions={
          <Button onClick={openNew}>
            <Plus className="h-4 w-4" /> New Product
          </Button>
        }
      />

      {/* Stats */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total products" value={allProducts.length} icon={Package} />
        <StatCard
          label="Low stock"
          value={<span className={lowCount > 0 ? "text-red-600" : ""}>{lowCount}</span>}
          hint="at or below reorder level"
          icon={AlertTriangle}
        />
        <StatCard
          label="Expiring ≤ 90 days"
          value={expiringCount}
          hint="includes expired items"
          icon={CalendarClock}
        />
        <StatCard label="Stock value" value={money(stockValue)} hint="at cost price" icon={Wallet} />
      </div>

      {/* Toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search SKU or name…"
          className="w-64"
        />
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="!w-44">
          <option value="">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c.charAt(0).toUpperCase() + c.slice(1)}
            </option>
          ))}
        </Select>
        <Button
          variant={lowOnly ? "primary" : "secondary"}
          onClick={() => setLowOnly((v) => !v)}
          title="Show only products at or below their reorder level"
        >
          <AlertTriangle className="h-4 w-4" /> Low stock only
        </Button>
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError("")} />}

      {loading || products === null ? (
        <Spinner />
      ) : products.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="No products found"
          hint={search || category || lowOnly ? "Try changing the filters." : "Add your first product to get started."}
          action={
            !search && !category && !lowOnly ? (
              <Button onClick={openNew}>
                <Plus className="h-4 w-4" /> New Product
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Table headers={["SKU", "Name", "Category", "Stock", "Unit", "Sell price", "Expiry", "Actions"]}>
          {products.map((p) => (
            <Tr key={p.id}>
              <Td className="font-mono text-xs">{p.sku}</Td>
              <Td className="font-medium">
                {p.name}
                {p.active === 0 && (
                  <span className="ml-2">
                    <Badge tone="gray">inactive</Badge>
                  </span>
                )}
              </Td>
              <Td>
                <Badge tone={categoryTone[p.category]}>{p.category}</Badge>
              </Td>
              <Td>
                {p.stock_qty <= p.reorder_level ? (
                  <Badge tone="red">
                    {p.stock_qty} {p.unit} — low
                  </Badge>
                ) : (
                  <span>{p.stock_qty}</span>
                )}
              </Td>
              <Td>{p.unit}</Td>
              <Td>{money(p.sell_price)}</Td>
              <Td>{expiryCell(p)}</Td>
              <Td>
                <div className="flex items-center gap-1">
                  <button title="Receive stock" className={iconBtn} onClick={() => openMovement(p, "in")}>
                    <PackagePlus className="h-4 w-4" />
                  </button>
                  <button title="Dispense stock" className={iconBtn} onClick={() => openMovement(p, "out")}>
                    <PackageMinus className="h-4 w-4" />
                  </button>
                  <button title="Adjust stock count" className={iconBtn} onClick={() => openMovement(p, "adjustment")}>
                    <SlidersHorizontal className="h-4 w-4" />
                  </button>
                  <button title="Movement history" className={iconBtn} onClick={() => openHistory(p)}>
                    <History className="h-4 w-4" />
                  </button>
                  <button title="Edit product" className={iconBtn} onClick={() => openEdit(p)}>
                    <Pencil className="h-4 w-4" />
                  </button>
                </div>
              </Td>
            </Tr>
          ))}
        </Table>
      )}

      {/* Product form modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit ${editing.name}` : "New Product"}
        wide
      >
        {formError && <ErrorBanner message={formError} onDismiss={() => setFormError("")} />}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Name" required className="sm:col-span-2">
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Paracetamol 500mg"
            />
          </Field>
          <Field label="SKU">
            <Input
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
              placeholder="auto"
            />
          </Field>
          <Field label="Category">
            <Select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as Product["category"] })}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c.charAt(0).toUpperCase() + c.slice(1)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Unit">
            <Input
              value={form.unit}
              onChange={(e) => setForm({ ...form, unit: e.target.value })}
              placeholder="tablet, bottle, box…"
            />
          </Field>
          <Field label="Expiry date">
            <Input
              type="date"
              value={form.expiry_date}
              onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
            />
          </Field>
          <Field label="Cost price">
            <Input
              type="number"
              min={0}
              step="0.01"
              value={form.cost_price}
              onChange={(e) => setForm({ ...form, cost_price: e.target.value })}
            />
          </Field>
          <Field label="Sell price">
            <Input
              type="number"
              min={0}
              step="0.01"
              value={form.sell_price}
              onChange={(e) => setForm({ ...form, sell_price: e.target.value })}
            />
          </Field>
          <Field label={editing ? "Stock quantity" : "Initial stock"}>
            <Input
              type="number"
              min={0}
              value={form.stock_qty}
              onChange={(e) => setForm({ ...form, stock_qty: e.target.value })}
            />
          </Field>
          <Field label="Reorder level">
            <Input
              type="number"
              min={0}
              value={form.reorder_level}
              onChange={(e) => setForm({ ...form, reorder_level: e.target.value })}
            />
          </Field>
        </div>
        <div className="mt-6 flex items-center justify-between">
          <div>
            {editing && (
              <Button variant="danger" onClick={deleteProduct} disabled={saving}>
                Delete
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button onClick={saveProduct} loading={saving}>
              {editing ? "Save changes" : "Create product"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Movement modal */}
      <Modal
        open={moveMode !== null && moveProduct !== null}
        onClose={() => setMoveMode(null)}
        title={moveMode && moveProduct ? `${movementConfig[moveMode].title} — ${moveProduct.name}` : ""}
      >
        {moveMode && moveProduct && (
          <>
            {moveError && <ErrorBanner message={moveError} onDismiss={() => setMoveError("")} />}
            <p className="mb-4 text-sm text-gray-500">
              Current stock:{" "}
              <span className="font-medium text-gray-700">
                {moveProduct.stock_qty} {moveProduct.unit}
              </span>
            </p>
            <div className="grid gap-4">
              <Field label={movementConfig[moveMode].qtyLabel} required>
                <Input
                  type="number"
                  min={moveMode === "adjustment" ? 0 : 1}
                  value={moveQty}
                  onChange={(e) => setMoveQty(e.target.value)}
                  autoFocus
                />
              </Field>
              <Field label="Reason">
                <Input value={moveReason} onChange={(e) => setMoveReason(e.target.value)} />
              </Field>
              {movementConfig[moveMode].showReference && (
                <Field label="Reference">
                  <Input
                    value={moveRef}
                    onChange={(e) => setMoveRef(e.target.value)}
                    placeholder="e.g. PO number, invoice no"
                  />
                </Field>
              )}
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setMoveMode(null)}>
                Cancel
              </Button>
              <Button onClick={saveMovement} loading={moving} disabled={moveQty === ""}>
                Save
              </Button>
            </div>
          </>
        )}
      </Modal>

      {/* History modal */}
      <Modal
        open={historyProduct !== null}
        onClose={() => setHistoryProduct(null)}
        title={historyProduct ? `Movement history — ${historyProduct.name}` : ""}
        wide
      >
        {historyError && <ErrorBanner message={historyError} onDismiss={() => setHistoryError("")} />}
        {historyProduct && !historyError && (
          history === null ? (
            <Spinner />
          ) : history.length === 0 ? (
            <EmptyState icon={History} title="No movements yet" hint="Stock movements will appear here." />
          ) : (
            <Table headers={["Date", "Type", "Qty", "Reason", "Reference"]}>
              {history.map((m) => (
                <Tr key={m.id}>
                  <Td className="whitespace-nowrap">{fmtDateTime(m.created_at)}</Td>
                  <Td>
                    <Badge tone={m.type === "in" ? "green" : m.type === "out" ? "red" : "blue"}>
                      {m.type}
                    </Badge>
                  </Td>
                  <Td
                    className={
                      m.type === "in" || (m.type === "adjustment" && m.quantity >= 0)
                        ? "font-medium text-emerald-600"
                        : "font-medium text-red-600"
                    }
                  >
                    {m.type === "out" ? `-${m.quantity}` : m.quantity >= 0 ? `+${m.quantity}` : `${m.quantity}`}
                  </Td>
                  <Td>{m.reason ?? "—"}</Td>
                  <Td>{m.reference ?? "—"}</Td>
                </Tr>
              ))}
            </Table>
          )
        )}
        <div className="mt-6 flex justify-end">
          <Button variant="secondary" onClick={() => setHistoryProduct(null)}>
            Close
          </Button>
        </div>
      </Modal>
    </div>
  );
}
