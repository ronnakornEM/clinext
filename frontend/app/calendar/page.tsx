"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { api, fmtDate, fmtTime, todayStr } from "@/lib/api";
import type { Appointment, AppointmentStatus, Doctor } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Modal,
  PageHeader,
  Spinner,
} from "@/components/ui";
import {
  AppointmentFormModal,
  STATUS_LABELS,
  STATUS_TONES,
  minutesToTime,
  quickActions,
  timeToMinutes,
} from "@/app/appointments/AppointmentModal";

const DAY_START = 8 * 60; // 08:00
const DAY_END = 20 * 60; // 20:00
const SLOT_MIN = 30;
const SLOT_H = 28; // px per 30-min slot
const SLOTS = (DAY_END - DAY_START) / SLOT_MIN;
const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function mondayOf(d: Date): Date {
  const out = new Date(d);
  out.setHours(0, 0, 0, 0);
  const dow = (out.getDay() + 6) % 7; // Mon=0 … Sun=6
  out.setDate(out.getDate() - dow);
  return out;
}

function addDays(d: Date, days: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + days);
  return out;
}

export default function CalendarPage() {
  const [weekStart, setWeekStart] = useState<Date>(() => mondayOf(new Date()));
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [selectedDoctors, setSelectedDoctors] = useState<number[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [detail, setDetail] = useState<Appointment | null>(null);
  const [newSlot, setNewSlot] = useState<{ date: string; start: string } | null>(null);

  const days = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart],
  );

  useEffect(() => {
    api
      .get<Doctor[]>("/doctors?active=1")
      .then((rows) => {
        setDoctors(rows);
        setSelectedDoctors(rows.map((d) => d.id));
      })
      .catch(() => setDoctors([]));
  }, []);

  const load = useCallback(() => {
    const from = ymd(days[0]);
    const to = ymd(days[6]);
    return api
      .get<Appointment[]>(`/appointments?from=${from}&to=${to}`)
      .then((rows) => {
        setAppointments(rows);
        setError(null);
      })
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "Failed to load appointments"),
      )
      .finally(() => setLoading(false));
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleDoctor = (id: number) => {
    setSelectedDoctors((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const visible = appointments.filter((a) => selectedDoctors.includes(a.doctor_id));

  const setStatus = async (id: number, status: AppointmentStatus) => {
    setActionError(null);
    try {
      const updated = await api.put<Appointment>(`/appointments/${id}`, { status });
      setDetail(updated);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to update appointment");
    }
  };

  const deleteAppointment = async (id: number) => {
    if (!confirm("Delete this appointment?")) return;
    setActionError(null);
    try {
      await api.del(`/appointments/${id}`);
      setDetail(null);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to delete appointment");
    }
  };

  const today = todayStr();
  const weekLabel = `${fmtDate(ymd(days[0]))} – ${fmtDate(ymd(days[6]))}`;

  return (
    <div>
      <PageHeader
        title="Doctor Calendar"
        subtitle={weekLabel}
        actions={
          <>
            <Button variant="ghost" onClick={() => setWeekStart(addDays(weekStart, -7))} title="Previous week">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="secondary" onClick={() => setWeekStart(mondayOf(new Date()))}>
              Today
            </Button>
            <Button variant="ghost" onClick={() => setWeekStart(addDays(weekStart, 7))} title="Next week">
              <ChevronRight className="h-4 w-4" />
            </Button>
          </>
        }
      />

      {/* Doctor filter chips */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button
          onClick={() => setSelectedDoctors(doctors.map((d) => d.id))}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
            selectedDoctors.length === doctors.length
              ? "border-primary bg-primary-mist text-primary-dark"
              : "border-gray-200 bg-white text-gray-500 hover:border-primary"
          }`}
        >
          All doctors
        </button>
        {doctors.map((d) => {
          const on = selectedDoctors.includes(d.id);
          return (
            <button
              key={d.id}
              onClick={() => toggleDoctor(d.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                on
                  ? "border-gray-300 bg-white text-gray-700 shadow-sm"
                  : "border-gray-200 bg-gray-50 text-gray-400"
              }`}
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: d.color, opacity: on ? 1 : 0.35 }}
              />
              {d.name}
            </button>
          );
        })}
      </div>

      {actionError && !detail && (
        <ErrorBanner message={actionError} onDismiss={() => setActionError(null)} />
      )}

      {loading ? (
        <Spinner />
      ) : error ? (
        <ErrorBanner message={error} />
      ) : (
        <Card className="!p-0 overflow-x-auto">
          <div className="min-w-[860px]">
            {/* Header row */}
            <div className="grid border-b border-gray-100" style={{ gridTemplateColumns: "56px repeat(7, 1fr)" }}>
              <div />
              {days.map((d, i) => {
                const isToday = ymd(d) === today;
                return (
                  <div
                    key={i}
                    className={`border-l border-gray-100 px-2 py-2 text-center text-sm ${
                      isToday ? "bg-primary-mist/70 font-semibold text-primary-dark" : "text-gray-600"
                    }`}
                  >
                    <div className="text-xs font-medium">{DAY_LABELS[i]}</div>
                    <div>{d.getDate()} {d.toLocaleDateString("en-GB", { month: "short" })}</div>
                  </div>
                );
              })}
            </div>

            {/* Time grid */}
            <div className="grid" style={{ gridTemplateColumns: "56px repeat(7, 1fr)" }}>
              {/* Time labels */}
              <div className="relative" style={{ height: SLOTS * SLOT_H }}>
                {Array.from({ length: SLOTS }, (_, i) => {
                  const min = DAY_START + i * SLOT_MIN;
                  return (
                    <div
                      key={i}
                      className="pr-2 text-right text-[11px] text-gray-400"
                      style={{ height: SLOT_H }}
                    >
                      {min % 60 === 0 ? minutesToTime(min) : ""}
                    </div>
                  );
                })}
              </div>

              {/* Day columns */}
              {days.map((d, di) => {
                const dayStr = ymd(d);
                const dayAppts = visible.filter((a) => a.date.slice(0, 10) === dayStr);
                return (
                  <div
                    key={di}
                    className={`relative border-l border-gray-100 ${dayStr === today ? "bg-primary-mist/25" : ""}`}
                    style={{ height: SLOTS * SLOT_H }}
                  >
                    {Array.from({ length: SLOTS }, (_, i) => (
                      <div
                        key={i}
                        className={`cursor-pointer border-t transition-colors hover:bg-primary-mist/60 ${
                          i % 2 === 0 ? "border-gray-100" : "border-gray-50"
                        }`}
                        style={{ height: SLOT_H }}
                        onClick={() =>
                          setNewSlot({ date: dayStr, start: minutesToTime(DAY_START + i * SLOT_MIN) })
                        }
                      />
                    ))}
                    {dayAppts.map((a) => {
                      const startMin = Math.max(timeToMinutes(a.start_time), DAY_START);
                      const endMin = Math.min(Math.max(timeToMinutes(a.end_time), startMin + 15), DAY_END);
                      if (startMin >= DAY_END || timeToMinutes(a.end_time) <= DAY_START) return null;
                      const top = ((startMin - DAY_START) / SLOT_MIN) * SLOT_H;
                      const height = ((endMin - startMin) / SLOT_MIN) * SLOT_H;
                      const muted = a.status === "cancelled" || a.status === "no_show";
                      return (
                        <button
                          key={a.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActionError(null);
                            setDetail(a);
                          }}
                          className={`absolute left-0.5 right-1 cursor-pointer overflow-hidden rounded-md px-1.5 py-0.5 text-left text-[11px] leading-tight text-gray-800 shadow-sm ${
                            muted ? "opacity-45" : ""
                          }`}
                          style={{
                            top,
                            height: Math.max(height, 16),
                            backgroundColor: `${a.doctor_color ?? "#6ee7b7"}2b`,
                            borderLeft: `3px solid ${a.doctor_color ?? "#6ee7b7"}`,
                          }}
                          title={`${fmtTime(a.start_time)}–${fmtTime(a.end_time)} ${a.patient_name ?? ""}`}
                        >
                          <span className="font-semibold">{fmtTime(a.start_time)}</span>{" "}
                          <span className={muted ? "line-through" : ""}>{a.patient_name}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      )}

      {!loading && !error && visible.length === 0 && (
        <div className="mt-4">
          <EmptyState
            icon={CalendarDays}
            title="No appointments this week"
            hint="Click an empty slot in the grid to schedule one."
          />
        </div>
      )}

      {/* Detail modal */}
      <Modal open={detail !== null} onClose={() => setDetail(null)} title="Appointment Details">
        {detail && (
          <div className="space-y-4">
            {actionError && <ErrorBanner message={actionError} onDismiss={() => setActionError(null)} />}
            <div className="flex items-center justify-between">
              <div>
                <p className="text-lg font-semibold text-gray-800">{detail.patient_name}</p>
                <p className="text-sm text-gray-400">{detail.patient_hn}</p>
              </div>
              <Badge tone={STATUS_TONES[detail.status]}>{STATUS_LABELS[detail.status]}</Badge>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-gray-400">Doctor</p>
                <p className="inline-flex items-center gap-2 text-gray-700">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: detail.doctor_color ?? "#6ee7b7" }}
                  />
                  {detail.doctor_name}
                </p>
              </div>
              <div>
                <p className="text-gray-400">Date &amp; time</p>
                <p className="text-gray-700">
                  {fmtDate(detail.date)}, {fmtTime(detail.start_time)} – {fmtTime(detail.end_time)}
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-gray-400">Reason</p>
                <p className="text-gray-700">{detail.reason ?? "—"}</p>
              </div>
              {detail.notes && (
                <div className="col-span-2">
                  <p className="text-gray-400">Notes</p>
                  <p className="text-gray-700">{detail.notes}</p>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-4">
              <div className="flex flex-wrap gap-1.5">
                {quickActions(detail.status).map((qa) => (
                  <Button
                    key={qa.to}
                    variant={qa.danger ? "danger" : "secondary"}
                    className="!px-2.5 !py-1 text-xs"
                    onClick={() => setStatus(detail.id, qa.to)}
                  >
                    {qa.label}
                  </Button>
                ))}
              </div>
              <Button
                variant="danger"
                className="!px-2.5 !py-1 text-xs"
                onClick={() => deleteAppointment(detail.id)}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* New appointment from empty slot */}
      <AppointmentFormModal
        open={newSlot !== null}
        onClose={() => setNewSlot(null)}
        onSaved={load}
        doctors={doctors}
        initialDate={newSlot?.date}
        initialStart={newSlot?.start}
      />
    </div>
  );
}
