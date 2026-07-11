"use client";

import { api, fmtDateTime } from "@/lib/api";
import type { Doctor, Patient, Visit } from "@/lib/types";
import {
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  Field,
  Modal,
  PageHeader,
  SearchInput,
  Select,
  Spinner,
  Table,
  Td,
  Textarea,
  Tr,
} from "@/components/ui";
import { Plus, Stethoscope, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";

function statusBadge(status: Visit["status"]) {
  return status === "completed" ? (
    <Badge tone="green">Completed</Badge>
  ) : (
    <Badge tone="amber">In progress</Badge>
  );
}

function NewVisitModal({
  open,
  onClose,
  preselectedPatient,
}: {
  open: boolean;
  onClose: () => void;
  preselectedPatient: Patient | null;
}) {
  // The Modal unmounts its children while closed, so the form below is
  // remounted (and therefore reset) each time the modal opens.
  return (
    <Modal open={open} onClose={onClose} title="New Visit">
      <NewVisitForm onClose={onClose} preselectedPatient={preselectedPatient} />
    </Modal>
  );
}

function NewVisitForm({
  onClose,
  preselectedPatient,
}: {
  onClose: () => void;
  preselectedPatient: Patient | null;
}) {
  const router = useRouter();
  const [patient, setPatient] = useState<Patient | null>(preselectedPatient);
  const [patientSearch, setPatientSearch] = useState("");
  const [patientResults, setPatientResults] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [doctorId, setDoctorId] = useState("");
  const [chiefComplaint, setChiefComplaint] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<Doctor[]>("/doctors?active=1")
      .then(setDoctors)
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    const q = patientSearch.trim();
    const t = setTimeout(() => {
      if (q === "") {
        setPatientResults([]);
        return;
      }
      api
        .get<Patient[]>(`/patients?search=${encodeURIComponent(q)}`)
        .then((rows) => setPatientResults(rows.slice(0, 8)))
        .catch(() => setPatientResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [patientSearch]);

  const create = async () => {
    if (!patient || !doctorId) {
      setError("Please select a patient and a doctor.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const visit = await api.post<Visit>("/visits", {
        patient_id: patient.id,
        doctor_id: Number(doctorId),
        chief_complaint: chiefComplaint.trim() || null,
      });
      router.push(`/visits/${visit.id}`);
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  return (
    <>
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      <div className="space-y-4">
        <Field label="Patient" required>
          {patient ? (
            <div className="flex items-center justify-between rounded-xl border border-primary-soft bg-primary-mist px-3 py-2 text-sm">
              <span className="font-medium text-gray-800">
                {patient.first_name} {patient.last_name}
                <span className="ml-2 text-xs text-gray-500">{patient.hn}</span>
              </span>
              <button
                type="button"
                onClick={() => setPatient(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div>
              <SearchInput
                value={patientSearch}
                onChange={setPatientSearch}
                placeholder="Search by name or HN…"
              />
              {patientResults.length > 0 && (
                <div className="mt-1 max-h-48 overflow-y-auto rounded-xl border border-gray-100 shadow-sm">
                  {patientResults.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setPatient(p);
                        setPatientSearch("");
                        setPatientResults([]);
                      }}
                      className="block w-full px-3 py-2 text-left text-sm text-gray-700 transition-colors hover:bg-primary-mist"
                    >
                      {p.first_name} {p.last_name}
                      <span className="ml-2 text-xs text-gray-400">{p.hn}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </Field>
        <Field label="Doctor" required>
          <Select value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
            <option value="">Select doctor…</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
                {d.specialty ? ` — ${d.specialty}` : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Chief complaint">
          <Textarea
            value={chiefComplaint}
            onChange={(e) => setChiefComplaint(e.target.value)}
            placeholder="Reason for visit…"
          />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={create} loading={saving}>
            Start Visit
          </Button>
        </div>
      </div>
    </>
  );
}

function VisitsPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectId = searchParams.get("patient");

  const [visits, setVisits] = useState<Visit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [preselectedPatient, setPreselectedPatient] = useState<Patient | null>(null);

  const fetchVisits = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (status) params.set("status", status);
      const qs = params.toString();
      setVisits(await api.get<Visit[]>(`/visits${qs ? `?${qs}` : ""}`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [search, status]);

  useEffect(() => {
    const t = setTimeout(fetchVisits, 250);
    return () => clearTimeout(t);
  }, [fetchVisits]);

  useEffect(() => {
    if (!preselectId) return;
    api
      .get<Patient>(`/patients/${preselectId}`)
      .then((p) => {
        setPreselectedPatient(p);
        setModalOpen(true);
      })
      .catch(() => setModalOpen(true));
  }, [preselectId]);

  return (
    <div>
      <PageHeader
        title="Visits"
        subtitle="Electronic medical records"
        actions={
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" /> New Visit
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search patient, HN, diagnosis…"
          className="w-full max-w-sm"
        />
        <Select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="max-w-44"
        >
          <option value="">All statuses</option>
          <option value="in_progress">In progress</option>
          <option value="completed">Completed</option>
        </Select>
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {loading ? (
        <Spinner />
      ) : visits.length === 0 ? (
        <EmptyState
          icon={Stethoscope}
          title="No visits found"
          hint="Start a new visit to create a medical record."
          action={
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" /> New Visit
            </Button>
          }
        />
      ) : (
        <Table headers={["Date", "Patient", "Doctor", "Chief complaint", "Diagnosis", "Status"]}>
          {visits.map((v) => (
            <Tr key={v.id} onClick={() => router.push(`/visits/${v.id}`)}>
              <Td className="whitespace-nowrap">{fmtDateTime(v.visit_date)}</Td>
              <Td>
                <span className="font-medium text-gray-800">{v.patient_name}</span>
                <span className="ml-2 text-xs text-gray-400">{v.patient_hn}</span>
              </Td>
              <Td>{v.doctor_name}</Td>
              <Td className="max-w-56 truncate">{v.chief_complaint ?? "—"}</Td>
              <Td className="max-w-56 truncate">{v.diagnosis ?? "—"}</Td>
              <Td>{statusBadge(v.status)}</Td>
            </Tr>
          ))}
        </Table>
      )}

      <NewVisitModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        preselectedPatient={preselectedPatient}
      />
    </div>
  );
}

export default function VisitsPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <VisitsPageInner />
    </Suspense>
  );
}
