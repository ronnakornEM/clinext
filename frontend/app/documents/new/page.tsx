"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Eye,
  FileText,
  LayoutTemplate,
  Save,
  User,
} from "lucide-react";
import { api, ageFrom, fmtDate } from "@/lib/api";
import type { ClinicDocument, DocTemplate, Patient, Visit } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  PageHeader,
  SearchInput,
  Select,
  Spinner,
} from "@/components/ui";
import Wysiwyg from "@/components/Wysiwyg";

interface RenderResult {
  title: string;
  content: string;
}

const STEPS = [
  { n: 1, label: "Template" },
  { n: 2, label: "Patient & Visit" },
  { n: 3, label: "Preview & Save" },
];

export default function NewDocumentPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <NewDocumentInner />
    </Suspense>
  );
}

function NewDocumentInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [step, setStep] = useState(1);
  const [error, setError] = useState("");

  /* ---------- step 1: templates ---------- */
  const [templates, setTemplates] = useState<DocTemplate[] | null>(null);
  const [tplError, setTplError] = useState("");
  const [template, setTemplate] = useState<DocTemplate | null>(null);

  useEffect(() => {
    api
      .get<DocTemplate[]>("/templates")
      .then(setTemplates)
      .catch((e) => setTplError(e instanceof Error ? e.message : "Failed to load templates"));
  }, []);

  /* ---------- step 2: patient + visit ---------- */
  // ?patient=&visit= prefill
  const prefillPatient = searchParams.get("patient");
  const prefillVisit = searchParams.get("visit");

  const [patientSearch, setPatientSearch] = useState("");
  const [patients, setPatients] = useState<Patient[] | null>(null);
  const [patientsError, setPatientsError] = useState("");
  const [patient, setPatient] = useState<Patient | null>(null);
  const [visitsData, setVisitsData] = useState<{ patientId: number; rows: Visit[] } | null>(null);
  const [visitsError, setVisitsError] = useState("");
  const [visitId, setVisitId] = useState<number | null>(
    prefillVisit ? Number(prefillVisit) : null,
  );

  // Visits of the currently selected patient (null while loading or no patient).
  const visits =
    patient && visitsData && visitsData.patientId === patient.id ? visitsData.rows : null;

  useEffect(() => {
    if (!prefillPatient) return;
    api
      .get<Patient>(`/patients/${prefillPatient}`)
      .then((p) => setPatient(p))
      .catch(() => {});
  }, [prefillPatient]);

  useEffect(() => {
    const t = setTimeout(() => {
      api
        .get<Patient[]>(
          `/patients${patientSearch ? `?search=${encodeURIComponent(patientSearch)}` : ""}`
        )
        .then((rows) => {
          setPatients(rows);
          setPatientsError("");
        })
        .catch((e) =>
          setPatientsError(e instanceof Error ? e.message : "Failed to load patients")
        );
    }, 250);
    return () => clearTimeout(t);
  }, [patientSearch]);

  useEffect(() => {
    if (!patient) return;
    api
      .get<Visit[]>(`/visits?patient_id=${patient.id}`)
      .then((rows) => {
        setVisitsData({ patientId: patient.id, rows });
        setVisitsError("");
        // keep prefilled visit only if it belongs to this patient
        setVisitId((v) => (v !== null && rows.some((r) => r.id === v) ? v : null));
      })
      .catch((e) => setVisitsError(e instanceof Error ? e.message : "Failed to load visits"));
  }, [patient]);

  /* ---------- step 3: preview ---------- */
  const [rendering, setRendering] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);

  const goPreview = useCallback(
    async (tpl: DocTemplate, pat: Patient | null, vid: number | null) => {
      setStep(3);
      setRendering(true);
      setError("");
      try {
        const qs = new URLSearchParams();
        if (pat) qs.set("patient_id", String(pat.id));
        if (vid !== null) qs.set("visit_id", String(vid));
        const q = qs.toString();
        const r = await api.get<RenderResult>(
          `/templates/${tpl.id}/render${q ? `?${q}` : ""}`
        );
        setTitle(r.title);
        setContent(r.content);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to render template");
      } finally {
        setRendering(false);
      }
    },
    []
  );

  const saveDocument = async () => {
    if (!template || !title.trim() || !content.trim()) return;
    setSaving(true);
    setError("");
    try {
      const doc = await api.post<ClinicDocument>("/documents", {
        title: title.trim(),
        content,
        template_id: template.id,
        patient_id: patient?.id ?? null,
        visit_id: visitId,
      });
      router.push(`/documents/${doc.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save document");
      setSaving(false);
    }
  };

  /* ---------- stepper ---------- */
  const stepper = (
    <div className="mb-6 flex items-center gap-3">
      {STEPS.map((s, i) => (
        <div key={s.n} className="flex items-center gap-3">
          {i > 0 && <div className="h-px w-8 bg-gray-200 sm:w-14" />}
          <button
            onClick={() => s.n < step && setStep(s.n)}
            disabled={s.n >= step}
            className={`flex items-center gap-2 ${s.n < step ? "cursor-pointer" : "cursor-default"}`}
          >
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold ${
                s.n < step
                  ? "bg-primary-soft text-primary-dark"
                  : s.n === step
                    ? "bg-primary text-white shadow-sm"
                    : "bg-gray-100 text-gray-400"
              }`}
            >
              {s.n < step ? <Check className="h-4 w-4" /> : s.n}
            </span>
            <span
              className={`text-sm font-medium ${s.n === step ? "text-gray-800" : "text-gray-400"}`}
            >
              {s.label}
            </span>
          </button>
        </div>
      ))}
    </div>
  );

  return (
    <div>
      <PageHeader
        title="New Document"
        subtitle="Generate a document from a template"
        actions={
          <Button variant="secondary" onClick={() => router.push("/documents")}>
            <ArrowLeft className="h-4 w-4" /> Back to Documents
          </Button>
        }
      />
      {stepper}
      {error && <ErrorBanner message={error} onDismiss={() => setError("")} />}

      {/* ---------- Step 1 ---------- */}
      {step === 1 && (
        <div>
          {tplError && <ErrorBanner message={tplError} onDismiss={() => setTplError("")} />}
          {templates === null && !tplError ? (
            <Spinner />
          ) : templates && templates.length === 0 ? (
            <EmptyState
              icon={LayoutTemplate}
              title="No templates available"
              hint="Create a template first on the Documents page."
            />
          ) : templates ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {templates.map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    setTemplate(t);
                    setStep(2);
                  }}
                  className="cursor-pointer text-left"
                >
                  <Card
                    className={`h-full transition-colors hover:border-primary ${
                      template?.id === t.id ? "border-primary ring-2 ring-primary-soft" : ""
                    }`}
                  >
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <FileText className="h-5 w-5 text-primary" />
                        <h3 className="font-medium text-gray-800">{t.name}</h3>
                      </div>
                      <Badge tone="green">{t.category}</Badge>
                    </div>
                    <p className="text-xs text-gray-400">Updated {fmtDate(t.updated_at)}</p>
                  </Card>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      )}

      {/* ---------- Step 2 ---------- */}
      {step === 2 && template && (
        <div className="max-w-2xl">
          <Card className="mb-4">
            <p className="text-sm text-gray-500">
              Template: <span className="font-medium text-gray-800">{template.name}</span>
            </p>
          </Card>

          <Card className="mb-4">
            <h3 className="mb-3 font-medium text-gray-800">Choose patient</h3>
            {patient ? (
              <div className="mb-3 flex items-center justify-between rounded-xl border border-emerald-200 bg-primary-mist px-4 py-3">
                <div className="flex items-center gap-3">
                  <User className="h-5 w-5 text-primary-dark" />
                  <div>
                    <p className="font-medium text-gray-800">
                      {patient.first_name} {patient.last_name}
                    </p>
                    <p className="text-xs text-gray-500">
                      {patient.hn} · {patient.gender} · age {ageFrom(patient.birth_date)}
                    </p>
                  </div>
                </div>
                <Button variant="ghost" onClick={() => setPatient(null)}>
                  Change
                </Button>
              </div>
            ) : (
              <>
                <SearchInput
                  value={patientSearch}
                  onChange={setPatientSearch}
                  placeholder="Search patients by name or HN…"
                  className="mb-3"
                />
                {patientsError && (
                  <ErrorBanner message={patientsError} onDismiss={() => setPatientsError("")} />
                )}
                {patients === null && !patientsError ? (
                  <Spinner className="py-6" />
                ) : patients && patients.length === 0 ? (
                  <EmptyState icon={User} title="No patients found" hint="Try a different search." />
                ) : patients ? (
                  <div className="max-h-64 divide-y divide-gray-50 overflow-y-auto rounded-xl border border-gray-100">
                    {patients.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => setPatient(p)}
                        className="flex w-full cursor-pointer items-center justify-between px-4 py-2.5 text-left transition-colors hover:bg-primary-mist"
                      >
                        <span className="text-sm text-gray-800">
                          {p.first_name} {p.last_name}
                        </span>
                        <span className="text-xs text-gray-400">{p.hn}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </Card>

          {patient && (
            <Card className="mb-4">
              <h3 className="mb-3 font-medium text-gray-800">Visit (optional)</h3>
              {visitsError && (
                <ErrorBanner message={visitsError} onDismiss={() => setVisitsError("")} />
              )}
              {visits === null && !visitsError ? (
                <Spinner className="py-6" />
              ) : visits ? (
                visits.length === 0 ? (
                  <p className="text-sm text-gray-400">This patient has no visits.</p>
                ) : (
                  <Field label="Use data from a visit (doctor, diagnosis, prescriptions)">
                    <Select
                      value={visitId ?? ""}
                      onChange={(e) =>
                        setVisitId(e.target.value === "" ? null : Number(e.target.value))
                      }
                    >
                      <option value="">— No visit —</option>
                      {visits.map((v) => (
                        <option key={v.id} value={v.id}>
                          {fmtDate(v.visit_date)}
                          {v.diagnosis ? ` — ${v.diagnosis}` : ""}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )
              ) : null}
            </Card>
          )}

          <div className="flex justify-between">
            <Button variant="secondary" onClick={() => setStep(1)}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
            <div className="flex gap-2">
              {!patient && (
                <Button variant="ghost" onClick={() => goPreview(template, null, null)}>
                  Skip — no patient
                </Button>
              )}
              <Button
                disabled={!patient}
                onClick={() => goPreview(template, patient, visitId)}
              >
                <Eye className="h-4 w-4" /> Preview
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ---------- Step 3 ---------- */}
      {step === 3 && template && (
        <div className="max-w-3xl">
          {rendering ? (
            <Spinner />
          ) : (
            <>
              <Card className="mb-4">
                <Field label="Document title" required>
                  <Input value={title} onChange={(e) => setTitle(e.target.value)} />
                </Field>
              </Card>

              <div className="mb-3">
                <p className="text-sm font-medium text-gray-600">Preview &amp; edit</p>
              </div>

              <Wysiwyg value={content} onChange={setContent} minHeight={384} className="mb-4" />

              <div className="flex justify-between">
                <Button variant="secondary" onClick={() => setStep(2)}>
                  <ArrowLeft className="h-4 w-4" /> Back
                </Button>
                <Button onClick={saveDocument} loading={saving} disabled={!title.trim()}>
                  <Save className="h-4 w-4" /> Save Document
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
