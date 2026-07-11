"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CalendarPlus,
  FileText,
  FilePlus2,
  Mail,
  Pencil,
  Phone,
  Receipt,
  Stethoscope,
  Trash2,
  CalendarDays,
} from "lucide-react";
import { api, ageFrom, fmtDate, fmtDateBE, fmtDateTime, fmtTime, money } from "@/lib/api";
import type {
  Appointment,
  AppointmentStatus,
  ClinicDocument,
  Invoice,
  InvoiceStatus,
  Patient,
  Visit,
} from "@/lib/types";
import {
  Badge,
  type BadgeTone,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Modal,
  Spinner,
  Table,
  Td,
  Tr,
} from "@/components/ui";
import PatientForm, { type PatientFormData } from "../PatientForm";

interface PatientSummary {
  appointments: Appointment[];
  visits: Visit[];
  invoices: Invoice[];
  documents: ClinicDocument[];
}

const apptTone: Record<AppointmentStatus, BadgeTone> = {
  scheduled: "blue",
  confirmed: "green",
  arrived: "amber",
  completed: "green",
  cancelled: "red",
  no_show: "red",
};

const invoiceTone: Record<InvoiceStatus, BadgeTone> = {
  pending: "amber",
  partial: "blue",
  paid: "green",
  cancelled: "red",
};

function initials(p: Patient): string {
  return `${p.first_name.charAt(0)}${p.last_name.charAt(0)}`.toUpperCase();
}

function fullAddress(p: Patient): string {
  return [
    p.address,
    p.soi && `ซ.${p.soi}`,
    p.road && `ถ.${p.road}`,
    p.subdistrict && `แขวง/ต.${p.subdistrict}`,
    p.district && `เขต/อ.${p.district}`,
    p.province && `จ.${p.province}`,
  ]
    .filter(Boolean)
    .join(" ");
}

export default function PatientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();

  const [patient, setPatient] = useState<Patient | null>(null);
  const [summary, setSummary] = useState<PatientSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(
    () =>
      Promise.all([
        api.get<Patient>(`/patients/${id}`),
        api.get<PatientSummary>(`/patients/${id}/summary`),
      ])
        .then(([p, s]) => {
          setPatient(p);
          setSummary(s);
          setError(null);
        })
        .catch((e: unknown) =>
          setError(e instanceof Error ? e.message : "Failed to load patient"),
        )
        .finally(() => setLoading(false)),
    [id],
  );

  useEffect(() => {
    load();
  }, [load]);

  async function saveEdit(form: PatientFormData) {
    setSaving(true);
    setSaveError(null);
    try {
      await api.put<Patient>(`/patients/${id}`, form);
      setEditOpen(false);
      await load();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Failed to save changes");
    } finally {
      setSaving(false);
    }
  }

  async function deletePatient() {
    if (!patient) return;
    if (!window.confirm(`Delete patient ${patient.first_name} ${patient.last_name} (${patient.hn})? This cannot be undone.`)) return;
    setDeleting(true);
    try {
      await api.del(`/patients/${id}`);
      router.push("/patients");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete patient");
      setDeleting(false);
    }
  }

  if (loading) return <Spinner />;
  if (error && !patient)
    return <ErrorBanner message={error} onDismiss={() => setError(null)} />;
  if (!patient) return <EmptyState title="Patient not found" />;

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {/* Header card */}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary-mist text-xl font-semibold text-primary-dark">
              {initials(patient)}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold text-gray-800">
                  {patient.title ? `${patient.title} ` : ""}{patient.first_name} {patient.last_name}
                </h1>
                <Badge tone="green">{patient.hn}</Badge>
                {patient.blood_type && patient.blood_type !== "unknown" && (
                  <Badge tone="purple">Blood {patient.blood_type}</Badge>
                )}
              </div>
              <p className="mt-1 text-sm text-gray-500">
                {(patient.first_name_en || patient.last_name_en) && (
                  <span>{patient.first_name_en} {patient.last_name_en} · </span>
                )}
                {ageFrom(patient.birth_date)} years · <span className="capitalize">{patient.gender}</span>
                {patient.birth_date ? ` · เกิด ${fmtDateBE(patient.birth_date)}` : ""}
                {patient.citizen_id ? ` · บัตร ปชช. ${patient.citizen_id}` : ""}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-4 text-sm text-gray-600">
                {patient.phone && (
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="h-4 w-4 text-primary" /> {patient.phone}
                  </span>
                )}
                {patient.email && (
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="h-4 w-4 text-primary" /> {patient.email}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => { setSaveError(null); setEditOpen(true); }}>
              <Pencil className="h-4 w-4" /> Edit
            </Button>
            <Button variant="danger" onClick={deletePatient} loading={deleting}>
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          </div>
        </div>

        {patient.allergies && (
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-red-500" />
            <div className="text-sm">
              <span className="font-semibold text-red-700">Allergies: </span>
              <span className="text-red-700">{patient.allergies}</span>
            </div>
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          {patient.chronic_conditions && (
            <div>
              <p className="font-medium text-gray-600">Chronic conditions</p>
              <p className="text-gray-500">{patient.chronic_conditions}</p>
            </div>
          )}
          {fullAddress(patient) && (
            <div>
              <p className="font-medium text-gray-600">Address</p>
              <p className="text-gray-500">{fullAddress(patient)}</p>
            </div>
          )}
          {patient.notes && (
            <div>
              <p className="font-medium text-gray-600">Notes</p>
              <p className="text-gray-500">{patient.notes}</p>
            </div>
          )}
        </div>

        {/* Quick actions */}
        <div className="mt-5 flex flex-wrap gap-2 border-t border-gray-100 pt-4">
          <Link href={`/appointments?patient=${patient.id}`}>
            <Button variant="secondary">
              <CalendarPlus className="h-4 w-4" /> New Appointment
            </Button>
          </Link>
          <Link href={`/visits?patient=${patient.id}`}>
            <Button variant="secondary">
              <Stethoscope className="h-4 w-4" /> New Visit
            </Button>
          </Link>
          <Link href={`/documents/new?patient=${patient.id}`}>
            <Button variant="secondary">
              <FilePlus2 className="h-4 w-4" /> New Document
            </Button>
          </Link>
        </div>
      </Card>

      {/* Appointments */}
      <section>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-gray-800">
          <CalendarDays className="h-5 w-5 text-primary" /> Appointments
        </h2>
        {!summary || summary.appointments.length === 0 ? (
          <EmptyState icon={CalendarDays} title="No appointments" hint="This patient has no appointment history yet." />
        ) : (
          <Table headers={["Date", "Time", "Doctor", "Reason", "Status"]}>
            {summary.appointments.map((a) => (
              <Tr key={a.id}>
                <Td>{fmtDate(a.date)}</Td>
                <Td>{fmtTime(a.start_time)} – {fmtTime(a.end_time)}</Td>
                <Td>{a.doctor_name ?? "—"}</Td>
                <Td>{a.reason ?? "—"}</Td>
                <Td><Badge tone={apptTone[a.status]}>{a.status.replace("_", " ")}</Badge></Td>
              </Tr>
            ))}
          </Table>
        )}
      </section>

      {/* Visits */}
      <section>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-gray-800">
          <Stethoscope className="h-5 w-5 text-primary" /> Visits
        </h2>
        {!summary || summary.visits.length === 0 ? (
          <EmptyState icon={Stethoscope} title="No visits" hint="This patient has no visit records yet." />
        ) : (
          <Table headers={["Date", "Doctor", "Chief complaint", "Diagnosis", "Status"]}>
            {summary.visits.map((v) => (
              <Tr key={v.id} onClick={() => router.push(`/visits/${v.id}`)}>
                <Td>{fmtDateTime(v.visit_date)}</Td>
                <Td>{v.doctor_name ?? "—"}</Td>
                <Td>{v.chief_complaint ?? "—"}</Td>
                <Td>{v.diagnosis ?? "—"}</Td>
                <Td>
                  <Badge tone={v.status === "completed" ? "green" : "amber"}>
                    {v.status === "completed" ? "completed" : "in progress"}
                  </Badge>
                </Td>
              </Tr>
            ))}
          </Table>
        )}
      </section>

      {/* Invoices */}
      <section>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-gray-800">
          <Receipt className="h-5 w-5 text-primary" /> Invoices
        </h2>
        {!summary || summary.invoices.length === 0 ? (
          <EmptyState icon={Receipt} title="No invoices" hint="This patient has no invoices yet." />
        ) : (
          <Table headers={["Invoice No.", "Date", "Total", "Status"]}>
            {summary.invoices.map((inv) => (
              <Tr key={inv.id}>
                <Td className="font-medium">{inv.invoice_no}</Td>
                <Td>{fmtDate(inv.created_at)}</Td>
                <Td>{money(inv.total)}</Td>
                <Td><Badge tone={invoiceTone[inv.status]}>{inv.status}</Badge></Td>
              </Tr>
            ))}
          </Table>
        )}
      </section>

      {/* Documents */}
      <section>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-gray-800">
          <FileText className="h-5 w-5 text-primary" /> Documents
        </h2>
        {!summary || summary.documents.length === 0 ? (
          <EmptyState icon={FileText} title="No documents" hint="This patient has no documents yet." />
        ) : (
          <Table headers={["Title", "Template", "Created"]}>
            {summary.documents.map((doc) => (
              <Tr key={doc.id} onClick={() => router.push(`/documents/${doc.id}`)}>
                <Td className="font-medium">{doc.title}</Td>
                <Td>{doc.template_name ?? "—"}</Td>
                <Td>{fmtDateTime(doc.created_at)}</Td>
              </Tr>
            ))}
          </Table>
        )}
      </section>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Patient" wide>
        {saveError && <ErrorBanner message={saveError} onDismiss={() => setSaveError(null)} />}
        <PatientForm
          initial={patient}
          onSubmit={saveEdit}
          onCancel={() => setEditOpen(false)}
          saving={saving}
        />
      </Modal>
    </div>
  );
}
