"use client";

import { api, ageFrom, fmtDate, fmtDateTime } from "@/lib/api";
import type {
  ClinicDocument,
  Diagnosis,
  Icd10Code,
  Money,
  Patient,
  Prescription,
  Product,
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
  SearchInput,
  Spinner,
  Table,
  Td,
  Textarea,
  Tr,
} from "@/components/ui";
import Combobox from "@/components/Combobox";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileText,
  Pill,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useCallback, useEffect, useState } from "react";

type VisitDetail = Visit & { prescriptions: Prescription[] };

interface LastVitals {
  weight_kg: Money | null;
  height_cm: Money | null;
  visit_date: string;
}

interface FormState {
  chief_complaint: string;
  present_illness: string;
  physical_exam: string;
  diagnosis: string;
  icd10: string;
  treatment_plan: string;
  notes: string;
  weight_kg: string;
  height_cm: string;
  temperature_c: string;
  pulse_bpm: string;
  resp_rate: string;
  bp_systolic: string;
  bp_diastolic: string;
  spo2: string;
}

function toForm(v: Visit): FormState {
  const s = (x: string | number | null | undefined) => (x === null || x === undefined ? "" : String(x));
  return {
    chief_complaint: s(v.chief_complaint),
    present_illness: s(v.present_illness),
    physical_exam: s(v.physical_exam),
    diagnosis: s(v.diagnosis),
    icd10: s(v.icd10),
    treatment_plan: s(v.treatment_plan),
    notes: s(v.notes),
    weight_kg: s(v.weight_kg),
    height_cm: s(v.height_cm),
    temperature_c: s(v.temperature_c),
    pulse_bpm: s(v.pulse_bpm),
    resp_rate: s(v.resp_rate),
    bp_systolic: s(v.bp_systolic),
    bp_diastolic: s(v.bp_diastolic),
    spo2: s(v.spo2),
  };
}

function AddPrescriptionModal({
  open,
  onClose,
  visitId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  visitId: number;
  onSaved: () => void;
}) {
  // The Modal unmounts its children while closed, so the form below is
  // remounted (and therefore reset) each time the modal opens.
  return (
    <Modal open={open} onClose={onClose} title="Add Prescription">
      <AddPrescriptionForm onClose={onClose} visitId={visitId} onSaved={onSaved} />
    </Modal>
  );
}

function AddPrescriptionForm({
  onClose,
  visitId,
  onSaved,
}: {
  onClose: () => void;
  visitId: number;
  onSaved: () => void;
}) {
  const [product, setProduct] = useState<Product | null>(null);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<Product[]>([]);
  const [dosage, setDosage] = useState("");
  const [frequency, setFrequency] = useState("");
  const [duration, setDuration] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [instructions, setInstructions] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const q = search.trim();
    const t = setTimeout(() => {
      if (q === "") {
        setResults([]);
        return;
      }
      api
        .get<Product[]>(`/products?search=${encodeURIComponent(q)}&category=medicine`)
        .then((rows) => setResults(rows.slice(0, 8)))
        .catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const add = async () => {
    if (!product) {
      setError("Please select a medicine.");
      return;
    }
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError("Quantity must be a positive number.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.post("/prescriptions", {
        visit_id: visitId,
        product_id: product.id,
        quantity: qty,
        dosage: dosage.trim() || null,
        frequency: frequency.trim() || null,
        duration: duration.trim() || null,
        instructions: instructions.trim() || null,
      });
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      <div className="space-y-4">
        <Field label="Medicine" required>
          {product ? (
            <div className="flex items-center justify-between rounded-xl border border-primary-soft bg-primary-mist px-3 py-2 text-sm">
              <span className="font-medium text-gray-800">
                {product.name}
                <span className="ml-2 text-xs text-gray-500">
                  stock: {product.stock_qty} {product.unit}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setProduct(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div>
              <SearchInput value={search} onChange={setSearch} placeholder="Search medicines…" />
              {results.length > 0 && (
                <div className="mt-1 max-h-48 overflow-y-auto rounded-xl border border-gray-100 shadow-sm">
                  {results.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setProduct(p);
                        setSearch("");
                        setResults([]);
                      }}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-sm text-gray-700 transition-colors hover:bg-primary-mist"
                    >
                      <span>{p.name}</span>
                      <span className="text-xs text-gray-400">
                        stock: {p.stock_qty} {p.unit}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Dosage">
            <Input value={dosage} onChange={(e) => setDosage(e.target.value)} placeholder="e.g. 500 mg" />
          </Field>
          <Field label="Frequency">
            <Input
              value={frequency}
              onChange={(e) => setFrequency(e.target.value)}
              placeholder="e.g. 3x daily"
            />
          </Field>
          <Field label="Duration">
            <Input
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              placeholder="e.g. 5 days"
            />
          </Field>
          <Field label="Quantity" required>
            <Input
              type="number"
              min={1}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </Field>
        </div>
        <Field label="Instructions">
          <Textarea
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="e.g. Take after meals"
            className="min-h-16"
          />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={add} loading={saving}>
            Add
          </Button>
        </div>
      </div>
    </>
  );
}

export default function VisitEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();

  const [visit, setVisit] = useState<VisitDetail | null>(null);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [rxModal, setRxModal] = useState(false);
  const [prefillDate, setPrefillDate] = useState<string | null>(null);
  const [docs, setDocs] = useState<ClinicDocument[] | null>(null);

  const fetchVisit = useCallback(
    (resetForm: boolean) =>
      api
        .get<VisitDetail>(`/visits/${id}`)
        .then((v) => {
          setVisit(v);
          if (resetForm) {
            const f = toForm(v);
            setForm(f);
            // Vitals prefill: for an in-progress visit with no weight/height
            // yet, suggest the values from the patient's previous visit.
            if (v.status === "in_progress" && f.weight_kg === "" && f.height_cm === "") {
              api
                .get<LastVitals | null>(
                  `/visits/last-vitals?patient_id=${v.patient_id}&exclude=${v.id}`
                )
                .then((lv) => {
                  if (!lv) return;
                  setForm((cur) => {
                    // Never overwrite values the user has typed meanwhile.
                    if (!cur || cur.weight_kg !== "" || cur.height_cm !== "") return cur;
                    return {
                      ...cur,
                      weight_kg: lv.weight_kg == null ? "" : String(lv.weight_kg),
                      height_cm: lv.height_cm == null ? "" : String(lv.height_cm),
                    };
                  });
                  setPrefillDate(lv.visit_date);
                })
                .catch(() => {});
            } else {
              setPrefillDate(null);
            }
          }
          api
            .get<Patient>(`/patients/${v.patient_id}`)
            .then(setPatient)
            .catch(() => setPatient(null));
        })
        .catch((e: unknown) => setError((e as Error).message))
        .finally(() => setLoading(false)),
    [id]
  );

  const fetchDocs = useCallback(
    () =>
      api
        .get<ClinicDocument[]>(`/documents?visit_id=${id}`)
        .then(setDocs)
        .catch(() => setDocs([])),
    [id]
  );

  useEffect(() => {
    fetchVisit(true);
    fetchDocs();
  }, [fetchVisit, fetchDocs]);

  // Refresh the documents list when the tab regains focus (e.g. after the
  // user created a document in another tab).
  useEffect(() => {
    const onFocus = () => fetchDocs();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [fetchDocs]);

  const searchDiagnoses = useCallback(async (q: string) => {
    const rows = await api.get<Diagnosis[]>(`/diagnoses?search=${encodeURIComponent(q)}`);
    return rows.map((d) => ({ value: d.name, label: d.name, hint: d.icd10 ?? "" }));
  }, []);

  const searchIcd10 = useCallback(async (q: string) => {
    const rows = await api.get<Icd10Code[]>(`/icd10?search=${encodeURIComponent(q)}`);
    return rows.map((c) => ({ value: c.code, label: `${c.code} — ${c.description}`, hint: "" }));
  }, []);

  const set = (key: keyof FormState) => (v: string) =>
    setForm((f) => (f ? { ...f, [key]: v } : f));

  const save = async (newStatus?: "completed" | "in_progress") => {
    if (!form || !visit) return;
    setSaving(true);
    setError(null);
    try {
      await api.put(`/visits/${visit.id}`, {
        ...form,
        ...(newStatus ? { status: newStatus } : {}),
      });
      // Remember new diagnosis / ICD-10 entries for future autocomplete
      // (fire-and-forget — the backend returns the existing row if known).
      const dxText = form.diagnosis.trim();
      const icdText = form.icd10.trim();
      if (dxText) {
        api.post("/diagnoses", { name: dxText, icd10: icdText || null }).catch(() => {});
      }
      if (icdText) {
        api.post("/icd10", { code: icdText, description: dxText || icdText }).catch(() => {});
      }
      await fetchVisit(true);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const complete = () => {
    if (window.confirm("Save and mark this visit as completed?")) save("completed");
  };

  const reopen = () => {
    if (window.confirm("Reopen this visit for editing?")) save("in_progress");
  };

  const deleteRx = async (rxId: number) => {
    if (!window.confirm("Remove this prescription?")) return;
    try {
      await api.del(`/prescriptions/${rxId}`);
      await fetchVisit(false);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (loading) return <Spinner />;
  if (error && !visit) return <ErrorBanner message={error} />;
  if (!visit || !form) return <ErrorBanner message="Visit not found" />;

  const locked = visit.status === "completed";
  const w = Number(form.weight_kg);
  const h = Number(form.height_cm);
  const bmi = w > 0 && h > 0 ? (w / Math.pow(h / 100, 2)).toFixed(1) : "—";

  const vitals: { key: keyof FormState; label: string; step?: string }[] = [
    { key: "weight_kg", label: "Weight (kg)", step: "0.1" },
    { key: "height_cm", label: "Height (cm)", step: "0.1" },
    { key: "temperature_c", label: "Temperature (°C)", step: "0.1" },
    { key: "pulse_bpm", label: "Pulse (bpm)" },
    { key: "resp_rate", label: "Resp. rate (/min)" },
    { key: "spo2", label: "SpO₂ (%)" },
  ];

  return (
    <div className="pb-8">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/patients/${visit.patient_id}`}
              className="text-2xl font-semibold text-gray-800 hover:text-primary-dark hover:underline"
            >
              {visit.patient_name}
            </Link>
            <span className="text-sm text-gray-500">{visit.patient_hn}</span>
            {patient?.birth_date && (
              <span className="text-sm text-gray-500">Age {ageFrom(patient.birth_date)}</span>
            )}
            {visit.status === "completed" ? (
              <Badge tone="green">Completed</Badge>
            ) : (
              <Badge tone="amber">In progress</Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-gray-500">
            {visit.doctor_name} · {fmtDateTime(visit.visit_date)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            onClick={() => router.push(`/documents/new?patient=${visit.patient_id}&visit=${visit.id}`)}
          >
            <FileText className="h-4 w-4" /> Create Document
          </Button>
          <Button
            variant="ghost"
            onClick={() => router.push(`/pos?patient=${visit.patient_id}&visit=${visit.id}`)}
          >
            <Receipt className="h-4 w-4" /> Bill Visit
          </Button>
          {locked ? (
            <Button variant="secondary" onClick={reopen} loading={saving}>
              <RotateCcw className="h-4 w-4" /> Reopen
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => save()} loading={saving}>
                <Save className="h-4 w-4" /> Save
              </Button>
              <Button onClick={complete} loading={saving}>
                <CheckCircle2 className="h-4 w-4" /> Complete Visit
              </Button>
            </>
          )}
        </div>
      </div>

      {saved && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4" /> Visit saved.
        </div>
      )}
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {patient?.allergies && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>Allergies: {patient.allergies}</span>
        </div>
      )}

      <div className="space-y-5">
        {/* Vitals */}
        <Card>
          <h2 className="mb-4 font-semibold text-gray-800">Vitals</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            <div className="col-span-2">
              <div className="grid grid-cols-2 gap-4">
                {vitals.slice(0, 2).map((v) => (
                  <Field key={v.key} label={v.label}>
                    <Input
                      type="number"
                      step={v.step}
                      value={form[v.key]}
                      onChange={(e) => set(v.key)(e.target.value)}
                      disabled={locked}
                    />
                  </Field>
                ))}
              </div>
              {prefillDate && !locked && (
                <span className="mt-1.5 inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] leading-4 text-gray-500">
                  ค่าเดิมจากครั้งก่อน {fmtDate(prefillDate)} — from previous visit
                </span>
              )}
            </div>
            <Field label="BMI">
              <Input value={bmi} readOnly disabled className="bg-gray-50" />
            </Field>
            {vitals.slice(2, 5).map((v) => (
              <Field key={v.key} label={v.label}>
                <Input
                  type="number"
                  step={v.step}
                  value={form[v.key]}
                  onChange={(e) => set(v.key)(e.target.value)}
                  disabled={locked}
                />
              </Field>
            ))}
            <Field label="Blood pressure (mmHg)">
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  placeholder="Sys"
                  value={form.bp_systolic}
                  onChange={(e) => set("bp_systolic")(e.target.value)}
                  disabled={locked}
                />
                <span className="text-gray-400">/</span>
                <Input
                  type="number"
                  placeholder="Dia"
                  value={form.bp_diastolic}
                  onChange={(e) => set("bp_diastolic")(e.target.value)}
                  disabled={locked}
                />
              </div>
            </Field>
            {vitals.slice(5).map((v) => (
              <Field key={v.key} label={v.label}>
                <Input
                  type="number"
                  step={v.step}
                  value={form[v.key]}
                  onChange={(e) => set(v.key)(e.target.value)}
                  disabled={locked}
                />
              </Field>
            ))}
          </div>
        </Card>

        {/* Clinical notes */}
        <Card>
          <h2 className="mb-4 font-semibold text-gray-800">Clinical Notes</h2>
          <div className="space-y-4">
            <Field label="Chief complaint">
              <Textarea
                value={form.chief_complaint}
                onChange={(e) => set("chief_complaint")(e.target.value)}
                disabled={locked}
              />
            </Field>
            <Field label="Present illness">
              <Textarea
                value={form.present_illness}
                onChange={(e) => set("present_illness")(e.target.value)}
                disabled={locked}
              />
            </Field>
            <Field label="Physical exam">
              <Textarea
                value={form.physical_exam}
                onChange={(e) => set("physical_exam")(e.target.value)}
                disabled={locked}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
              <Field label="Diagnosis">
                <Combobox
                  value={form.diagnosis}
                  onChange={(v, option) =>
                    setForm((f) => {
                      if (!f) return f;
                      const next = { ...f, diagnosis: v };
                      // Picking a known diagnosis auto-fills its ICD-10 code
                      // when the ICD-10 field is still empty.
                      if (option?.hint && next.icd10.trim() === "") next.icd10 = option.hint;
                      return next;
                    })
                  }
                  onSearch={searchDiagnoses}
                  placeholder="Search or type a diagnosis…"
                  disabled={locked}
                />
              </Field>
              <Field label="ICD-10">
                <Combobox
                  value={form.icd10}
                  onChange={(v) => set("icd10")(v)}
                  onSearch={searchIcd10}
                  placeholder="e.g. J06.9"
                  disabled={locked}
                />
              </Field>
            </div>
            <Field label="Treatment plan">
              <Textarea
                value={form.treatment_plan}
                onChange={(e) => set("treatment_plan")(e.target.value)}
                disabled={locked}
              />
            </Field>
            <Field label="Notes">
              <Textarea
                value={form.notes}
                onChange={(e) => set("notes")(e.target.value)}
                disabled={locked}
              />
            </Field>
          </div>
        </Card>

        {/* Prescriptions */}
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-gray-800">Prescriptions</h2>
            {!locked && (
              <Button variant="secondary" onClick={() => setRxModal(true)}>
                <Plus className="h-4 w-4" /> Add
              </Button>
            )}
          </div>
          {visit.prescriptions.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-gray-200 py-8 text-center">
              <Pill className="mb-2 h-8 w-8 text-emerald-200" />
              <p className="text-sm text-gray-400">No prescriptions for this visit.</p>
            </div>
          ) : (
            <Table
              headers={[
                "Product",
                "Dosage",
                "Frequency",
                "Duration",
                "Qty",
                "Instructions",
                "",
              ]}
            >
              {visit.prescriptions.map((rx) => (
                <Tr key={rx.id}>
                  <Td className="font-medium text-gray-800">{rx.product_name}</Td>
                  <Td>{rx.dosage ?? "—"}</Td>
                  <Td>{rx.frequency ?? "—"}</Td>
                  <Td>{rx.duration ?? "—"}</Td>
                  <Td className="whitespace-nowrap">
                    {rx.quantity} {rx.unit}
                  </Td>
                  <Td className="max-w-48 truncate">{rx.instructions ?? "—"}</Td>
                  <Td className="w-20">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          window.open(`/documents/label?prescription=${rx.id}`, "_blank")
                        }
                        className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-primary-mist hover:text-primary-dark"
                        title="Print label"
                      >
                        <Printer className="h-4 w-4" />
                      </button>
                      {!locked && (
                        <button
                          type="button"
                          onClick={() => deleteRx(rx.id)}
                          className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600"
                          title="Remove prescription"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </Td>
                </Tr>
              ))}
            </Table>
          )}
        </Card>

        {/* Documents */}
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-gray-800">Documents</h2>
            <Button
              variant="secondary"
              onClick={() =>
                router.push(`/documents/new?patient=${visit.patient_id}&visit=${visit.id}`)
              }
            >
              <Plus className="h-4 w-4" /> New Document
            </Button>
          </div>
          {docs === null ? (
            <Spinner />
          ) : docs.length === 0 ? (
            <EmptyState icon={FileText} title="No documents for this visit" />
          ) : (
            <Table headers={["Doc No", "Title", "Created", ""]}>
              {docs.map((d) => (
                <Tr key={d.id}>
                  <Td className="whitespace-nowrap">{d.doc_no ?? "—"}</Td>
                  <Td className="font-medium text-gray-800">{d.title}</Td>
                  <Td className="whitespace-nowrap">{fmtDateTime(d.created_at)}</Td>
                  <Td className="w-10">
                    <Link
                      href={`/documents/${d.id}`}
                      className="inline-flex rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-primary-mist hover:text-primary-dark"
                      title="Open document"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </Link>
                  </Td>
                </Tr>
              ))}
            </Table>
          )}
        </Card>
      </div>

      <AddPrescriptionModal
        open={rxModal}
        onClose={() => setRxModal(false)}
        visitId={visit.id}
        onSaved={() => fetchVisit(false)}
      />
    </div>
  );
}
