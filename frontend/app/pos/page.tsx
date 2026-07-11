"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Minus,
  Package,
  Pencil,
  Plus,
  Printer,
  ReceiptText,
  ShoppingCart,
  Stethoscope,
  Trash2,
  X,
} from "lucide-react";
import { api, money } from "@/lib/api";
import type {
  Invoice,
  Patient,
  Prescription,
  Product,
  Service,
  Settings,
  Visit,
} from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  Modal,
  PageHeader,
  SearchInput,
  Select,
  Spinner,
} from "@/components/ui";
import Receipt from "./Receipt";

type VisitDetail = Visit & { prescriptions?: Prescription[] };

interface CartLine {
  key: string; // "product-1" | "service-2"
  item_type: "product" | "service";
  product_id?: number;
  service_id?: number;
  name: string;
  price: number;
  qty: number;
  stock?: number; // products only
}

export default function PosPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <PosScreen />
    </Suspense>
  );
}

function PosScreen() {
  const searchParams = useSearchParams();

  const [services, setServices] = useState<Service[] | null>(null);
  const [products, setProducts] = useState<Product[] | null>(null);
  const [settings, setSettings] = useState<Settings>({});
  const [loadError, setLoadError] = useState<string | null>(null);

  const [tab, setTab] = useState<"services" | "products">("services");
  const [search, setSearch] = useState("");

  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState("");
  const [payMethod, setPayMethod] = useState<Invoice["payment_method"]>("cash");
  const [cartError, setCartError] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);

  const [patient, setPatient] = useState<Patient | null>(null);
  const [visitId, setVisitId] = useState<number | null>(null);

  const [receipt, setReceipt] = useState<Invoice | null>(null);
  const [manageOpen, setManageOpen] = useState(false);

  const initDone = useRef(false);

  const loadCatalog = useCallback(async () => {
    const [svcs, prods] = await Promise.all([
      api.get<Service[]>("/services?active=1"),
      api.get<Product[]>("/products"),
    ]);
    setServices(svcs);
    const activeProds = prods.filter((p) => p.active === 1);
    setProducts(activeProds);
    return activeProds;
  }, []);

  // Initial load: catalog, settings, optional ?patient= / ?visit= prefill.
  useEffect(() => {
    if (initDone.current) return;
    initDone.current = true;
    (async () => {
      try {
        setLoadError(null);
        const [prods] = await Promise.all([
          loadCatalog(),
          api.get<Settings>("/settings").then(setSettings).catch(() => {}),
        ]);

        const pid = searchParams.get("patient");
        const vid = searchParams.get("visit");

        if (vid) {
          const visit = await api.get<VisitDetail>(`/visits/${vid}`);
          setVisitId(Number(vid));
          const targetPatient = visit.patient_id ?? (pid ? Number(pid) : null);
          if (targetPatient) {
            try {
              setPatient(await api.get<Patient>(`/patients/${targetPatient}`));
            } catch {
              /* patient lookup is best-effort */
            }
          }
          // Prefill cart with the visit's prescriptions as product lines.
          const lines: CartLine[] = [];
          for (const rx of visit.prescriptions ?? []) {
            const prod = prods.find((p) => p.id === rx.product_id);
            if (!prod) continue;
            const existing = lines.find((l) => l.key === `product-${prod.id}`);
            if (existing) {
              existing.qty += rx.quantity;
            } else {
              lines.push({
                key: `product-${prod.id}`,
                item_type: "product",
                product_id: prod.id,
                name: prod.name,
                price: Number(prod.sell_price),
                qty: rx.quantity,
                stock: prod.stock_qty,
              });
            }
          }
          setCart(lines);
        } else if (pid) {
          try {
            setPatient(await api.get<Patient>(`/patients/${pid}`));
          } catch {
            /* best-effort */
          }
        }
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : "Failed to load catalog");
        setServices([]);
        setProducts([]);
      }
    })();
  }, [searchParams, loadCatalog]);

  /* ---------- cart ---------- */

  function addService(s: Service) {
    setCartError(null);
    setCart((c) => {
      const key = `service-${s.id}`;
      const found = c.find((l) => l.key === key);
      if (found) return c.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l));
      return [
        ...c,
        { key, item_type: "service", service_id: s.id, name: s.name, price: Number(s.price), qty: 1 },
      ];
    });
  }

  function addProduct(p: Product) {
    if (p.stock_qty <= 0) return;
    setCartError(null);
    setCart((c) => {
      const key = `product-${p.id}`;
      const found = c.find((l) => l.key === key);
      if (found) return c.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l));
      return [
        ...c,
        {
          key,
          item_type: "product",
          product_id: p.id,
          name: p.name,
          price: Number(p.sell_price),
          qty: 1,
          stock: p.stock_qty,
        },
      ];
    });
  }

  function changeQty(key: string, delta: number) {
    setCart((c) =>
      c.map((l) => (l.key === key ? { ...l, qty: Math.max(1, l.qty + delta) } : l))
    );
  }

  function removeLine(key: string) {
    setCart((c) => c.filter((l) => l.key !== key));
  }

  const subtotal = cart.reduce((sum, l) => sum + l.price * l.qty, 0);
  const discountNum = Math.max(0, Number(discount) || 0);
  const total = Math.max(0, subtotal - discountNum);

  async function submit(status: "paid" | "pending") {
    if (cart.length === 0) return;
    setPosting(true);
    setCartError(null);
    try {
      const inv = await api.post<Invoice>("/invoices", {
        patient_id: patient?.id ?? null,
        visit_id: visitId,
        discount: discountNum,
        tax: 0,
        payment_method: payMethod,
        status,
        items: cart.map((l) => ({
          item_type: l.item_type,
          product_id: l.product_id,
          service_id: l.service_id,
          quantity: l.qty,
        })),
      });
      setReceipt(inv);
      // Stock changed — refresh product cards.
      loadCatalog().catch(() => {});
    } catch (e) {
      setCartError(e instanceof Error ? e.message : "Failed to create invoice");
    } finally {
      setPosting(false);
    }
  }

  function newSale() {
    setReceipt(null);
    setCart([]);
    setDiscount("");
    setPayMethod("cash");
    setPatient(null);
    setVisitId(null);
    setCartError(null);
  }

  /* ---------- catalog filtering ---------- */

  const q = search.trim().toLowerCase();
  const shownServices = useMemo(
    () => (services ?? []).filter((s) => !q || s.name.toLowerCase().includes(q)),
    [services, q]
  );
  const shownProducts = useMemo(
    () =>
      (products ?? []).filter(
        (p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
      ),
    [products, q]
  );

  const loading = services === null || products === null;

  return (
    <div>
      <PageHeader
        title="Point of Sale"
        subtitle="Charge services and products"
        actions={
          <Link
            href="/pos/invoices"
            className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:border-primary hover:text-primary-dark"
          >
            <ReceiptText className="h-4 w-4" /> Invoice history
          </Link>
        }
      />

      {loadError && <ErrorBanner message={loadError} onDismiss={() => setLoadError(null)} />}

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        {/* LEFT: catalog */}
        <div>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="flex rounded-xl border border-gray-200 bg-white p-1">
              {(["services", "products"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-sm font-medium capitalize transition-colors ${
                    tab === t ? "bg-primary text-white" : "text-gray-600 hover:text-primary-dark"
                  }`}
                >
                  {t === "services" ? (
                    <Stethoscope className="h-4 w-4" />
                  ) : (
                    <Package className="h-4 w-4" />
                  )}
                  {t}
                </button>
              ))}
            </div>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={tab === "services" ? "Search services…" : "Search products…"}
              className="min-w-52 flex-1"
            />
            {tab === "services" && (
              <button
                onClick={() => setManageOpen(true)}
                className="text-sm text-primary-dark underline-offset-2 hover:underline"
              >
                Manage services
              </button>
            )}
          </div>

          {loading ? (
            <Spinner />
          ) : tab === "services" ? (
            shownServices.length === 0 ? (
              <EmptyState
                icon={Stethoscope}
                title="No services found"
                hint={q ? "Try a different search." : "Add services via Manage services."}
              />
            ) : (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                {shownServices.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => addService(s)}
                    className="rounded-2xl border border-gray-100 bg-white p-4 text-left shadow-sm transition-all hover:border-primary hover:shadow-md"
                  >
                    <p className="line-clamp-2 text-sm font-medium text-gray-800">{s.name}</p>
                    <p className="mt-2 text-sm font-semibold text-primary-dark">
                      ฿{money(s.price)}
                    </p>
                  </button>
                ))}
              </div>
            )
          ) : shownProducts.length === 0 ? (
            <EmptyState
              icon={Package}
              title="No products found"
              hint={q ? "Try a different search." : "Products are managed in Stock."}
            />
          ) : (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
              {shownProducts.map((p) => {
                const out = p.stock_qty <= 0;
                return (
                  <button
                    key={p.id}
                    onClick={() => addProduct(p)}
                    disabled={out}
                    className={`rounded-2xl border border-gray-100 bg-white p-4 text-left shadow-sm transition-all ${
                      out
                        ? "cursor-not-allowed opacity-45"
                        : "hover:border-primary hover:shadow-md"
                    }`}
                  >
                    <p className="line-clamp-2 text-sm font-medium text-gray-800">{p.name}</p>
                    <div className="mt-2 flex items-center justify-between">
                      <p className="text-sm font-semibold text-primary-dark">
                        ฿{money(p.sell_price)}
                      </p>
                      <span
                        className={`text-xs ${out ? "font-medium text-red-500" : "text-gray-400"}`}
                      >
                        {out ? "Out of stock" : `${p.stock_qty} in stock`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT: cart */}
        <div>
          <Card className="sticky top-6">
            <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-gray-800">
              <ShoppingCart className="h-5 w-5 text-primary-dark" /> Current sale
              {visitId && <Badge tone="blue">Visit #{visitId}</Badge>}
            </h2>

            <PatientPicker patient={patient} onSelect={setPatient} onClear={() => setPatient(null)} />

            {cartError && (
              <div className="mt-3">
                <ErrorBanner message={cartError} onDismiss={() => setCartError(null)} />
              </div>
            )}

            <div className="mt-3 space-y-2">
              {cart.length === 0 ? (
                <p className="rounded-xl border border-dashed border-gray-200 py-6 text-center text-sm text-gray-400">
                  Tap items to add them to the sale
                </p>
              ) : (
                cart.map((l) => (
                  <div
                    key={l.key}
                    className="flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-800">{l.name}</p>
                      <p className="text-xs text-gray-400">฿{money(l.price)} each</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => changeQty(l.key, -1)}
                        disabled={l.qty <= 1}
                        className="rounded-lg border border-gray-200 bg-white p-1 text-gray-500 hover:text-primary-dark disabled:opacity-40"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-7 text-center text-sm font-medium text-gray-700">
                        {l.qty}
                      </span>
                      <button
                        onClick={() => changeQty(l.key, 1)}
                        className="rounded-lg border border-gray-200 bg-white p-1 text-gray-500 hover:text-primary-dark"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <span className="w-16 text-right text-sm font-medium text-gray-800">
                      {money(l.price * l.qty)}
                    </span>
                    <button
                      onClick={() => removeLine(l.key)}
                      className="rounded-lg p-1 text-gray-300 hover:bg-red-50 hover:text-red-500"
                      aria-label="Remove item"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <Field label="Discount (฿)">
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  placeholder="0.00"
                />
              </Field>
              <Field label="Payment method">
                <Select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as Invoice["payment_method"])}
                >
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="transfer">Transfer</option>
                  <option value="other">Other</option>
                </Select>
              </Field>
            </div>

            <div className="mt-4 space-y-1 border-t border-gray-100 pt-3 text-sm">
              <div className="flex justify-between text-gray-600">
                <span>Subtotal</span>
                <span>{money(subtotal)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Discount</span>
                <span>-{money(discountNum)}</span>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-base font-semibold text-gray-800">TOTAL</span>
                <span className="text-2xl font-bold text-primary-dark">฿{money(total)}</span>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <Button
                className="w-full py-3 text-base"
                disabled={cart.length === 0}
                loading={posting}
                onClick={() => submit("paid")}
              >
                Charge ฿{money(total)}
              </Button>
              <Button
                variant="secondary"
                className="w-full"
                disabled={cart.length === 0 || posting}
                onClick={() => submit("pending")}
              >
                Pay Later
              </Button>
              <p className="text-center text-xs text-gray-400">
                บันทึกเป็นค้างชำระ — collect payment later
              </p>
            </div>
          </Card>
        </div>
      </div>

      {/* Success / receipt modal */}
      <Modal
        open={receipt !== null}
        onClose={newSale}
        title={receipt?.status === "pending" ? "Invoice saved as pending" : "Payment complete"}
      >
        {receipt && (
          <div>
            <div className="rounded-xl border border-gray-100 p-4">
              <Receipt invoice={receipt} settings={settings} />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => window.print()}>
                <Printer className="h-4 w-4" /> Print
              </Button>
              <Button onClick={newSale}>New Sale</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Hidden copy for printing (Modal itself is .no-print) */}
      {receipt && (
        <div className="print-area hidden print:block">
          <Receipt invoice={receipt} settings={settings} />
        </div>
      )}

      <ServicesManager
        open={manageOpen}
        onClose={() => setManageOpen(false)}
        onChanged={() => loadCatalog().catch(() => {})}
      />
    </div>
  );
}

/* ---------- patient picker ---------- */

function PatientPicker({
  patient,
  onSelect,
  onClear,
}: {
  patient: Patient | null;
  onSelect: (p: Patient) => void;
  onClear: () => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Patient[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const q = query.trim();
    const t = setTimeout(async () => {
      if (!q) {
        setResults([]);
        setOpen(false);
        return;
      }
      try {
        setSearching(true);
        const data = await api.get<Patient[]>(`/patients?search=${encodeURIComponent(q)}`);
        setResults(data.slice(0, 8));
        setOpen(true);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [query]);

  if (patient) {
    return (
      <div className="flex items-center justify-between rounded-xl bg-primary-mist px-3 py-2">
        <div>
          <p className="text-sm font-medium text-gray-800">
            {patient.first_name} {patient.last_name}
          </p>
          <p className="text-xs text-gray-500">{patient.hn}</p>
        </div>
        <button
          onClick={onClear}
          className="rounded-lg p-1 text-gray-400 hover:bg-white hover:text-gray-600"
          aria-label="Clear patient"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder="Patient (optional) — search name or HN…"
      />
      {open && (
        <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-gray-100 bg-white shadow-lg">
          {searching ? (
            <p className="px-3 py-2 text-sm text-gray-400">Searching…</p>
          ) : results.length === 0 ? (
            <p className="px-3 py-2 text-sm text-gray-400">No patients found</p>
          ) : (
            results.map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  onSelect(p);
                  setQuery("");
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-primary-mist"
              >
                <span className="font-medium text-gray-800">
                  {p.first_name} {p.last_name}
                </span>
                <span className="text-xs text-gray-400">{p.hn}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- services CRUD modal ---------- */

function ServicesManager({
  open,
  onClose,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  // The Modal unmounts its children while closed, so the manager body below is
  // remounted (fresh list + empty form) each time the modal opens.
  return (
    <Modal open={open} onClose={onClose} title="Manage services" wide>
      <ServicesManagerBody onChanged={onChanged} />
    </Modal>
  );
}

function ServicesManagerBody({ onChanged }: { onChanged: () => void }) {
  const [list, setList] = useState<Service[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Service | null>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(
    () =>
      api
        .get<Service[]>("/services")
        .then((rows) => {
          setList(rows);
          setError(null);
        })
        .catch((e: unknown) => {
          setError(e instanceof Error ? e.message : "Failed to load services");
          setList([]);
        }),
    [],
  );

  useEffect(() => {
    load();
  }, [load]);

  async function save() {
    if (!name.trim() || price === "") {
      setError("Name and price are required");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await api.put(`/services/${editing.id}`, { name: name.trim(), price: Number(price) });
      } else {
        await api.post("/services", { name: name.trim(), price: Number(price) });
      }
      setEditing(null);
      setName("");
      setPrice("");
      await load();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save service");
    } finally {
      setSaving(false);
    }
  }

  async function remove(s: Service) {
    if (!window.confirm(`Delete service "${s.name}"?`)) return;
    try {
      setError(null);
      await api.del(`/services/${s.id}`);
      await load();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete service");
    }
  }

  return (
    <>
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      <div className="mb-4 flex items-end gap-2">
        <Field label={editing ? `Editing: ${editing.name}` : "Service name"} className="flex-1">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Consultation" />
        </Field>
        <Field label="Price (฿)" className="w-32">
          <Input
            type="number"
            min={0}
            step="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="0.00"
          />
        </Field>
        <Button onClick={save} loading={saving}>
          {editing ? "Save" : "Add"}
        </Button>
        {editing && (
          <Button
            variant="ghost"
            onClick={() => {
              setEditing(null);
              setName("");
              setPrice("");
            }}
          >
            Cancel
          </Button>
        )}
      </div>

      {list === null ? (
        <Spinner />
      ) : list.length === 0 ? (
        <EmptyState icon={Stethoscope} title="No services yet" hint="Add your first service above." />
      ) : (
        <div className="max-h-80 space-y-1 overflow-y-auto">
          {list.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-gray-50"
            >
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-gray-800">{s.name}</span>
                {s.active === 0 && <Badge tone="gray">inactive</Badge>}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm text-gray-600">฿{money(s.price)}</span>
                <button
                  onClick={() => {
                    setEditing(s);
                    setName(s.name);
                    setPrice(String(Number(s.price)));
                  }}
                  className="rounded-lg p-1 text-gray-400 hover:bg-primary-mist hover:text-primary-dark"
                  aria-label="Edit service"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  onClick={() => remove(s)}
                  className="rounded-lg p-1 text-gray-400 hover:bg-red-50 hover:text-red-500"
                  aria-label="Delete service"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
