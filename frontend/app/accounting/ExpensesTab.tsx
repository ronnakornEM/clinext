"use client";

// Expenses tab: filterable expense list with add/edit/delete.

import { useCallback, useEffect, useState } from "react";
import { Paperclip, Pencil, Plus, ReceiptText, Trash2 } from "lucide-react";
import { api, money, fmtDate, todayStr } from "@/lib/api";
import type { Expense } from "@/lib/types";
import AttachmentSection from "@/components/AttachmentSection";
import {
  Badge,
  type BadgeTone,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  Modal,
  SearchInput,
  Select,
  Spinner,
  Table,
  Td,
  Tr,
} from "@/components/ui";

const CATEGORY_SUGGESTIONS = [
  "rent",
  "salaries",
  "medicine purchase",
  "supplies",
  "utilities",
  "equipment",
  "other",
];

const CATEGORY_TONES: Record<string, BadgeTone> = {
  rent: "purple",
  salaries: "blue",
  "medicine purchase": "green",
  supplies: "amber",
  utilities: "blue",
  equipment: "gray",
  other: "gray",
};

const METHODS = ["cash", "card", "transfer", "other"] as const;

interface ExpenseForm {
  date: string;
  category: string;
  description: string;
  amount: string;
  payment_method: string;
  reference: string;
}

function emptyForm(): ExpenseForm {
  return {
    date: todayStr(),
    category: "",
    description: "",
    amount: "",
    payment_method: "cash",
    reference: "",
  };
}

function monthRange(): { from: string; to: string } {
  const now = new Date();
  const from = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  return { from, to: todayStr() };
}

export default function ExpensesTab() {
  const initial = monthRange();
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [knownCats, setKnownCats] = useState<string[]>(CATEGORY_SUGGESTIONS);

  const [expenses, setExpenses] = useState<Expense[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [attachExpense, setAttachExpense] = useState<Expense | null>(null);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [form, setForm] = useState<ExpenseForm>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      if (category) params.set("category", category);
      if (search.trim()) params.set("search", search.trim());
      const rows = await api.get<Expense[]>(`/expenses?${params.toString()}`);
      setExpenses(rows);
      setError(null);
      setKnownCats((prev) => {
        const merged = new Set(prev);
        rows.forEach((r) => merged.add(r.category));
        return Array.from(merged);
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load expenses");
      setExpenses([]);
    }
  }, [from, to, category, search]);

  useEffect(() => {
    const t = setTimeout(load, search ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  function openAdd() {
    setEditing(null);
    setForm(emptyForm());
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(exp: Expense) {
    setEditing(exp);
    setForm({
      date: exp.date,
      category: exp.category,
      description: exp.description ?? "",
      amount: String(exp.amount),
      payment_method: exp.payment_method,
      reference: exp.reference ?? "",
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function save() {
    if (!form.date) {
      setFormError("Date is required");
      return;
    }
    if (!form.amount || isNaN(Number(form.amount)) || Number(form.amount) <= 0) {
      setFormError("Amount must be greater than 0");
      return;
    }
    setSaving(true);
    setFormError(null);
    const payload = {
      date: form.date,
      category: form.category.trim() || "other",
      description: form.description.trim() || null,
      amount: Number(form.amount),
      payment_method: form.payment_method,
      reference: form.reference.trim() || null,
    };
    try {
      if (editing) {
        await api.put(`/expenses/${editing.id}`, payload);
      } else {
        await api.post("/expenses", payload);
      }
      setModalOpen(false);
      await load();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Failed to save expense");
    } finally {
      setSaving(false);
    }
  }

  async function remove(exp: Expense) {
    if (!window.confirm(`Delete this expense (฿${money(exp.amount)}${exp.description ? ` — ${exp.description}` : ""})?`)) {
      return;
    }
    try {
      await api.del(`/expenses/${exp.id}`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete expense");
    }
  }

  const total = (expenses ?? []).reduce((s, e) => s + Number(e.amount), 0);

  return (
    <div>
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {/* Toolbar */}
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="From" className="w-40">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="To" className="w-40">
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Field label="Category" className="w-44">
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {knownCats.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </Field>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search description or reference…"
          className="min-w-56 flex-1"
        />
        <Button onClick={openAdd}>
          <Plus className="h-4 w-4" /> Add Expense
        </Button>
      </div>

      {expenses === null ? (
        <Spinner />
      ) : expenses.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title="No expenses found"
          hint="Adjust the filters or record a new expense."
          action={
            <Button onClick={openAdd}>
              <Plus className="h-4 w-4" /> Add Expense
            </Button>
          }
        />
      ) : (
        <>
          <Table headers={["Date", "Category", "Description", "Reference", "Method", "Amount", ""]}>
            {expenses.map((exp) => (
              <Tr key={exp.id}>
                <Td className="whitespace-nowrap">{fmtDate(exp.date)}</Td>
                <Td>
                  <Badge tone={CATEGORY_TONES[exp.category] ?? "gray"}>{exp.category}</Badge>
                </Td>
                <Td>{exp.description || <span className="text-gray-400">—</span>}</Td>
                <Td>{exp.reference || <span className="text-gray-400">—</span>}</Td>
                <Td className="capitalize">{exp.payment_method}</Td>
                <Td className="whitespace-nowrap font-medium">฿{money(exp.amount)}</Td>
                <Td className="whitespace-nowrap text-right">
                  <button
                    onClick={() => setAttachExpense(exp)}
                    title="Attachments"
                    className="relative cursor-pointer rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-primary-mist hover:text-primary-dark"
                  >
                    <Paperclip className="h-4 w-4" />
                    {(exp.attachment_count ?? 0) > 0 && (
                      <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-white">
                        {exp.attachment_count}
                      </span>
                    )}
                  </button>
                  <button
                    onClick={() => openEdit(exp)}
                    title="Edit expense"
                    className="cursor-pointer rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-primary-mist hover:text-primary-dark"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => remove(exp)}
                    title="Delete expense"
                    className="ml-1 cursor-pointer rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </Td>
              </Tr>
            ))}
          </Table>
          <Card className="mt-3 flex items-center justify-between py-3">
            <span className="text-sm text-gray-500">
              {expenses.length} expense{expenses.length === 1 ? "" : "s"} in filter
            </span>
            <span className="text-sm font-semibold text-gray-800">Total ฿{money(total)}</span>
          </Card>
        </>
      )}

      {/* Add / edit modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Expense" : "Add Expense"}
      >
        {formError && <ErrorBanner message={formError} onDismiss={() => setFormError(null)} />}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Date" required>
            <Input
              type="date"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
            />
          </Field>
          <Field label="Category">
            <Input
              list="expense-category-suggestions"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              placeholder="e.g. utilities"
            />
            <datalist id="expense-category-suggestions">
              {CATEGORY_SUGGESTIONS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field label="Description" className="sm:col-span-2">
            <Input
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="What was this expense for?"
            />
          </Field>
          <Field label="Amount (฿)" required>
            <Input
              type="number"
              min="0.01"
              step="0.01"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              placeholder="0.00"
            />
          </Field>
          <Field label="Payment method">
            <Select
              value={form.payment_method}
              onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
            >
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {m.charAt(0).toUpperCase() + m.slice(1)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Reference" className="sm:col-span-2">
            <Input
              value={form.reference}
              onChange={(e) => setForm({ ...form, reference: e.target.value })}
              placeholder="Receipt / bill number (optional)"
            />
          </Field>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setModalOpen(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={save}>
            {editing ? "Save Changes" : "Add Expense"}
          </Button>
        </div>
      </Modal>

      {/* Attachments modal */}
      <Modal
        open={attachExpense !== null}
        onClose={() => setAttachExpense(null)}
        title={
          attachExpense
            ? `Attachments — ${fmtDate(attachExpense.date)}${
                attachExpense.description ? ` · ${attachExpense.description}` : ""
              }`
            : "Attachments"
        }
      >
        {attachExpense && (
          <AttachmentSection
            entity="expenses"
            id={attachExpense.id}
            onCountChange={(count) =>
              setExpenses((prev) =>
                prev
                  ? prev.map((e) =>
                      e.id === attachExpense.id ? { ...e, attachment_count: count } : e
                    )
                  : prev
              )
            }
          />
        )}
      </Modal>
    </div>
  );
}
