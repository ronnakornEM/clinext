"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CalendarClock, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { api, fmtDate, fmtTime, todayStr } from "@/lib/api";
import type { Appointment, AppointmentStatus, Doctor, Patient } from "@/lib/types";
import {
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  Input,
  PageHeader,
  Select,
  Spinner,
  Table,
  Td,
  Tr,
} from "@/components/ui";
import {
  ALL_STATUSES,
  AppointmentFormModal,
  STATUS_LABELS,
  STATUS_TONES,
  quickActions,
  shiftDate,
} from "./AppointmentModal";

export default function AppointmentsPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <AppointmentsInner />
    </Suspense>
  );
}

function AppointmentsInner() {
  const searchParams = useSearchParams();
  const patientParam = searchParams.get("patient");

  const [date, setDate] = useState(todayStr());
  const [doctorFilter, setDoctorFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [preselected, setPreselected] = useState<{ id: number; label: string } | null>(null);

  useEffect(() => {
    api
      .get<Doctor[]>("/doctors?active=1")
      .then(setDoctors)
      .catch(() => setDoctors([]));
  }, []);

  // ?patient={id} → preselect the patient and open the new-appointment modal.
  useEffect(() => {
    if (!patientParam) return;
    api
      .get<Patient>(`/patients/${patientParam}`)
      .then((p) => {
        setPreselected({ id: p.id, label: `${p.first_name} ${p.last_name} (${p.hn})` });
        setModalOpen(true);
      })
      .catch(() => {
        setPreselected(null);
        setModalOpen(true);
      });
  }, [patientParam]);

  const load = useCallback(() => {
    const params = new URLSearchParams({ date });
    if (doctorFilter) params.set("doctor_id", doctorFilter);
    if (statusFilter) params.set("status", statusFilter);
    return api
      .get<Appointment[]>(`/appointments?${params.toString()}`)
      .then((rows) => {
        setAppointments(rows);
        setError(null);
      })
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "Failed to load appointments"),
      )
      .finally(() => setLoading(false));
  }, [date, doctorFilter, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const setStatus = async (id: number, status: AppointmentStatus) => {
    setActionError(null);
    try {
      await api.put(`/appointments/${id}`, { status });
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to update appointment");
    }
  };

  return (
    <div>
      <PageHeader
        title="Appointments"
        subtitle={fmtDate(date)}
        actions={
          <Button onClick={() => { setPreselected(null); setModalOpen(true); }}>
            <Plus className="h-4 w-4" /> New Appointment
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="ghost" onClick={() => setDate(shiftDate(date, -1))} title="Previous day">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Input
            type="date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className="w-44"
          />
          <Button variant="ghost" onClick={() => setDate(shiftDate(date, 1))} title="Next day">
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <Button variant="secondary" onClick={() => setDate(todayStr())}>
          Today
        </Button>
        <Select
          value={doctorFilter}
          onChange={(e) => setDoctorFilter(e.target.value)}
          className="w-56"
        >
          <option value="">All doctors</option>
          {doctors.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-44"
        >
          <option value="">All statuses</option>
          {ALL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </Select>
      </div>

      {actionError && <ErrorBanner message={actionError} onDismiss={() => setActionError(null)} />}

      {loading ? (
        <Spinner />
      ) : error ? (
        <ErrorBanner message={error} />
      ) : appointments.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No appointments for this day"
          hint="Try another date or create a new appointment."
          action={
            <Button onClick={() => { setPreselected(null); setModalOpen(true); }}>
              <Plus className="h-4 w-4" /> New Appointment
            </Button>
          }
        />
      ) : (
        <Table headers={["Time", "Patient", "Doctor", "Reason", "Status", "Actions"]}>
          {appointments.map((a) => (
            <Tr key={a.id}>
              <Td className="whitespace-nowrap font-medium">
                {fmtTime(a.start_time)} – {fmtTime(a.end_time)}
              </Td>
              <Td>
                <span className="font-medium text-gray-800">{a.patient_name}</span>
                <span className="ml-2 text-xs text-gray-400">{a.patient_hn}</span>
              </Td>
              <Td>
                <span className="inline-flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: a.doctor_color ?? "#6ee7b7" }}
                  />
                  {a.doctor_name}
                </span>
              </Td>
              <Td className="max-w-60 truncate text-gray-500">{a.reason ?? "—"}</Td>
              <Td>
                <Badge tone={STATUS_TONES[a.status]}>{STATUS_LABELS[a.status]}</Badge>
              </Td>
              <Td>
                <div className="flex flex-wrap gap-1">
                  {quickActions(a.status).map((qa) => (
                    <Button
                      key={qa.to}
                      variant={qa.danger ? "danger" : "secondary"}
                      className="!px-2.5 !py-1 text-xs"
                      onClick={() => setStatus(a.id, qa.to)}
                    >
                      {qa.label}
                    </Button>
                  ))}
                </div>
              </Td>
            </Tr>
          ))}
        </Table>
      )}

      <AppointmentFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={load}
        doctors={doctors}
        initialDate={date}
        initialPatient={preselected}
      />
    </div>
  );
}
