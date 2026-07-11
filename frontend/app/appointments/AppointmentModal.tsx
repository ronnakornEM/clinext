"use client";

// Shared appointment helpers + "new appointment" modal.
// Used by the appointments day list and the doctor calendar.

import { useEffect, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { api, todayStr } from "@/lib/api";
import type { AppointmentStatus, Doctor, Patient } from "@/lib/types";
import {
  Button,
  ErrorBanner,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
  type BadgeTone,
} from "@/components/ui";

/* ---------- Status helpers ---------- */

export const STATUS_TONES: Record<AppointmentStatus, BadgeTone> = {
  scheduled: "gray",
  confirmed: "blue",
  arrived: "amber",
  completed: "green",
  cancelled: "red",
  no_show: "red",
};

export const STATUS_LABELS: Record<AppointmentStatus, string> = {
  scheduled: "Scheduled",
  confirmed: "Confirmed",
  arrived: "Arrived",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-show",
};

export const ALL_STATUSES: AppointmentStatus[] = [
  "scheduled", "confirmed", "arrived", "completed", "cancelled", "no_show",
];

/** Workflow quick actions available from a given status. */
export function quickActions(
  status: AppointmentStatus,
): { label: string; to: AppointmentStatus; danger?: boolean }[] {
  const actions: { label: string; to: AppointmentStatus; danger?: boolean }[] = [];
  if (status === "scheduled") actions.push({ label: "Confirm", to: "confirmed" });
  if (status === "confirmed") actions.push({ label: "Arrived", to: "arrived" });
  if (status === "arrived") actions.push({ label: "Complete", to: "completed" });
  if (status === "scheduled" || status === "confirmed" || status === "arrived") {
    actions.push({ label: "Cancel", to: "cancelled", danger: true });
    actions.push({ label: "No-show", to: "no_show", danger: true });
  }
  return actions;
}

/* ---------- Time helpers ---------- */

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(min: number): string {
  const m = Math.max(0, Math.min(min, 23 * 60 + 59));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function addMinutes(t: string, mins: number): string {
  return minutesToTime(timeToMinutes(t) + mins);
}

/** Shift a "YYYY-MM-DD" string by n days. */
export function shiftDate(d: string, days: number): string {
  const dt = new Date(`${d}T00:00:00`);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

/* ---------- Patient searchable select ---------- */

export function PatientSearchSelect({
  value,
  label,
  onSelect,
}: {
  value: number | null;
  label: string;
  onSelect: (id: number | null, label: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Patient[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const q = query.trim();
    const t = setTimeout(() => {
      if (!q) {
        setResults([]);
        return;
      }
      api
        .get<Patient[]>(`/patients?search=${encodeURIComponent(q)}`)
        .then((rows) => setResults(rows.slice(0, 8)))
        .catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  if (value !== null) {
    return (
      <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-primary-mist/40 px-3 py-2 text-sm text-gray-800">
        <span>{label}</span>
        <button
          type="button"
          onClick={() => onSelect(null, "")}
          className="ml-2 text-gray-400 hover:text-gray-600"
          title="Change patient"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <Input
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Search patient by name or HN…"
      />
      {open && query.trim() !== "" && (
        <div className="absolute z-10 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg">
          {results.length === 0 ? (
            <p className="px-3 py-2 text-sm text-gray-400">No patients found</p>
          ) : (
            results.map((p) => (
              <button
                key={p.id}
                type="button"
                className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-primary-mist"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onSelect(p.id, `${p.first_name} ${p.last_name} (${p.hn})`);
                  setQuery("");
                  setOpen(false);
                }}
              >
                {p.first_name} {p.last_name}
                <span className="ml-2 text-xs text-gray-400">{p.hn}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- New appointment modal ---------- */

export function AppointmentFormModal({
  open,
  onClose,
  onSaved,
  doctors,
  initialDate,
  initialStart,
  initialPatient,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  doctors: Doctor[];
  initialDate?: string;
  initialStart?: string; // "HH:MM"
  initialPatient?: { id: number; label: string } | null;
}) {
  // The Modal unmounts its children while closed, so the form below is
  // remounted (and therefore reset) each time the modal opens.
  return (
    <Modal open={open} onClose={onClose} title="New Appointment">
      <AppointmentForm
        onClose={onClose}
        onSaved={onSaved}
        doctors={doctors}
        initialDate={initialDate}
        initialStart={initialStart}
        initialPatient={initialPatient}
      />
    </Modal>
  );
}

function AppointmentForm({
  onClose,
  onSaved,
  doctors,
  initialDate,
  initialStart,
  initialPatient,
}: {
  onClose: () => void;
  onSaved: () => void;
  doctors: Doctor[];
  initialDate?: string;
  initialStart?: string;
  initialPatient?: { id: number; label: string } | null;
}) {
  const initialStartTime = initialStart ?? "09:00";
  const [patientId, setPatientId] = useState<number | null>(initialPatient?.id ?? null);
  const [patientLabel, setPatientLabel] = useState(initialPatient?.label ?? "");
  const [doctorId, setDoctorId] = useState(doctors[0] ? String(doctors[0].id) : "");
  const [date, setDate] = useState(initialDate ?? todayStr());
  const [start, setStart] = useState(initialStartTime);
  const [end, setEnd] = useState(addMinutes(initialStartTime, 30));
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (patientId === null) {
      setError("Please select a patient");
      return;
    }
    if (!doctorId) {
      setError("Please select a doctor");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.post("/appointments", {
        patient_id: patientId,
        doctor_id: Number(doctorId),
        date,
        start_time: start,
        end_time: end,
        reason: reason.trim() === "" ? null : reason.trim(),
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save appointment");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      <form onSubmit={submit} className="space-y-4">
        <Field label="Patient" required>
          <PatientSearchSelect
            value={patientId}
            label={patientLabel}
            onSelect={(id, label) => {
              setPatientId(id);
              setPatientLabel(label);
            }}
          />
        </Field>
        <Field label="Doctor" required>
          <Select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} required>
            <option value="">Select a doctor…</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
                {d.specialty ? ` — ${d.specialty}` : ""}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Date" required>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <Field label="Start" required>
            <Input
              type="time"
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                if (e.target.value) setEnd(addMinutes(e.target.value, 30));
              }}
              required
            />
          </Field>
          <Field label="End" required>
            <Input type="time" value={end} onChange={(e) => setEnd(e.target.value)} required />
          </Field>
        </div>
        <Field label="Reason">
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for visit…"
          />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Create Appointment
          </Button>
        </div>
      </form>
    </>
  );
}
