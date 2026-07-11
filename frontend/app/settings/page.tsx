"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, ImageIcon, Pencil, Plus, Stethoscope, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import type { Doctor, Settings } from "@/lib/types";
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
  Spinner,
  Table,
  Td,
  Tr,
} from "@/components/ui";

const CLINIC_FIELDS: { key: string; label: string }[] = [
  { key: "clinic_name", label: "Clinic name" },
  { key: "clinic_address", label: "Address" },
  { key: "clinic_phone", label: "Phone" },
  { key: "currency", label: "Currency symbol" },
  { key: "tax_rate", label: "Tax rate (%)" },
];

export default function SettingsPage() {
  return (
    <div>
      <PageHeader title="Settings" subtitle="Clinic information and doctor management" />
      <div className="grid gap-6 lg:grid-cols-2">
        <ClinicInfoCard />
        <DoctorsCard />
        <ClinicLogoCard />
      </div>
    </div>
  );
}

/* ---------- Clinic info ---------- */

function ClinicInfoCard() {
  const [form, setForm] = useState<Settings>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api
      .get<Settings>("/settings")
      .then((s) => setForm(s))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load settings"))
      .finally(() => setLoading(false));
  }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const payload: Settings = {};
      for (const f of CLINIC_FIELDS) payload[f.key] = form[f.key] ?? "";
      await api.put("/settings", payload);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <h2 className="mb-4 text-lg font-semibold text-gray-800">Clinic Information</h2>
      {loading ? (
        <Spinner />
      ) : (
        <>
          {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
          <form onSubmit={save} className="space-y-4">
            {CLINIC_FIELDS.map((f) => (
              <Field key={f.key} label={f.label}>
                <Input
                  value={form[f.key] ?? ""}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                />
              </Field>
            ))}
            <div className="flex items-center gap-3 pt-1">
              <Button type="submit" loading={saving}>
                Save Changes
              </Button>
              {saved && (
                <span className="inline-flex items-center gap-1 text-sm font-medium text-primary-dark">
                  <Check className="h-4 w-4" /> Saved
                </span>
              )}
            </div>
          </form>
        </>
      )}
    </Card>
  );
}

/* ---------- Clinic logo ---------- */

const MAX_LOGO_BYTES = 300 * 1024; // ~300 KB

function ClinicLogoCard() {
  const [logo, setLogo] = useState<string | null>(null); // saved value ('' = none)
  const [preview, setPreview] = useState<string | null>(null); // unsaved selection
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [inputKey, setInputKey] = useState(0); // bump to reset the file input

  useEffect(() => {
    api
      .get<Settings>("/settings")
      .then((s) => setLogo(s.clinic_logo ?? ""))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load settings"))
      .finally(() => setLoading(false));
  }, []);

  const pickFile = (file: File | undefined) => {
    setError(null);
    setSaved(false);
    if (!file) return;
    if (file.size > MAX_LOGO_BYTES) {
      setError("Please use an image under 300 KB");
      setInputKey((k) => k + 1);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setPreview(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => setError("Could not read the selected file");
    reader.readAsDataURL(file);
  };

  const save = async (value: string) => {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await api.put("/settings", { clinic_logo: value });
      setLogo(value);
      setPreview(null);
      setInputKey((k) => k + 1);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save logo");
    } finally {
      setSaving(false);
    }
  };

  const shown = preview ?? (logo || null);

  return (
    <Card>
      <h2 className="mb-1 text-lg font-semibold text-gray-800">Clinic Logo</h2>
      <p className="mb-4 text-sm text-gray-500">
        แสดงบนฉลากยาและเอกสาร / Shown on medication labels and documents ({"{{clinic_logo}}"})
      </p>
      {loading ? (
        <Spinner />
      ) : (
        <>
          {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

          {shown ? (
            <div className="mb-4 flex items-center justify-center rounded-xl border border-gray-100 bg-gray-50/60 p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={shown}
                alt="Clinic logo"
                className="max-h-24 object-contain"
              />
            </div>
          ) : (
            <div className="mb-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-gray-200 bg-white py-8 text-center">
              <ImageIcon className="mb-2 h-8 w-8 text-emerald-200" />
              <p className="text-sm text-gray-400">No logo uploaded yet</p>
            </div>
          )}

          <div className="space-y-3">
            <Input
              key={inputKey}
              type="file"
              accept="image/*"
              onChange={(e) => pickFile(e.target.files?.[0])}
            />
            <div className="flex items-center gap-3">
              {preview && (
                <Button loading={saving} onClick={() => save(preview)}>
                  Save Logo
                </Button>
              )}
              {logo && !preview && (
                <Button variant="danger" loading={saving} onClick={() => save("")}>
                  <Trash2 className="h-4 w-4" /> Remove
                </Button>
              )}
              {saved && (
                <span className="inline-flex items-center gap-1 text-sm font-medium text-primary-dark">
                  <Check className="h-4 w-4" /> Saved
                </span>
              )}
            </div>
          </div>
        </>
      )}
    </Card>
  );
}

/* ---------- Doctors management ---------- */

const EMPTY_DOCTOR = { name: "", specialty: "", phone: "", email: "", color: "#6ee7b7" };

function DoctorsCard() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Doctor | null>(null);
  const [form, setForm] = useState({ ...EMPTY_DOCTOR });
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      api
        .get<Doctor[]>("/doctors")
        .then((rows) => {
          setDoctors(rows);
          setError(null);
        })
        .catch((err: unknown) =>
          setError(err instanceof Error ? err.message : "Failed to load doctors"),
        )
        .finally(() => setLoading(false)),
    [],
  );

  useEffect(() => {
    load();
  }, [load]);

  const openAdd = () => {
    setEditing(null);
    setForm({ ...EMPTY_DOCTOR });
    setModalError(null);
    setModalOpen(true);
  };

  const openEdit = (d: Doctor) => {
    setEditing(d);
    setForm({
      name: d.name,
      specialty: d.specialty ?? "",
      phone: d.phone ?? "",
      email: d.email ?? "",
      color: d.color,
    });
    setModalError(null);
    setModalOpen(true);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setModalError(null);
    try {
      const payload = {
        name: form.name.trim(),
        specialty: form.specialty.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        color: form.color,
      };
      if (editing) {
        await api.put(`/doctors/${editing.id}`, payload);
      } else {
        await api.post("/doctors", payload);
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed to save doctor");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (d: Doctor) => {
    if (!confirm(`Delete ${d.name}? If the doctor has appointments or visits they will be deactivated instead.`)) return;
    setError(null);
    try {
      await api.del(`/doctors/${d.id}`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete doctor");
    }
  };

  const reactivate = async (d: Doctor) => {
    setError(null);
    try {
      await api.put(`/doctors/${d.id}`, { active: 1 });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update doctor");
    }
  };

  return (
    <Card>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-800">Doctors</h2>
        <Button onClick={openAdd}>
          <Plus className="h-4 w-4" /> Add Doctor
        </Button>
      </div>

      {loading ? (
        <Spinner />
      ) : error ? (
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
      ) : doctors.length === 0 ? (
        <EmptyState
          icon={Stethoscope}
          title="No doctors yet"
          hint="Add your first doctor to start scheduling."
          action={
            <Button onClick={openAdd}>
              <Plus className="h-4 w-4" /> Add Doctor
            </Button>
          }
        />
      ) : (
        <Table headers={["Name", "Specialty", "Phone", "Status", ""]}>
          {doctors.map((d) => (
            <Tr key={d.id}>
              <Td>
                <span className="inline-flex items-center gap-2 font-medium text-gray-800">
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: d.color }} />
                  {d.name}
                </span>
              </Td>
              <Td className="text-gray-500">{d.specialty ?? "—"}</Td>
              <Td className="text-gray-500">{d.phone ?? "—"}</Td>
              <Td>
                {d.active ? (
                  <Badge tone="green">Active</Badge>
                ) : (
                  <Badge tone="gray">Inactive</Badge>
                )}
              </Td>
              <Td>
                <div className="flex justify-end gap-1">
                  {!d.active && (
                    <Button
                      variant="secondary"
                      className="!px-2 !py-1 text-xs"
                      onClick={() => reactivate(d)}
                    >
                      Reactivate
                    </Button>
                  )}
                  <Button variant="ghost" className="!p-2" title="Edit" onClick={() => openEdit(d)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button variant="danger" className="!p-2 !border-0" title="Delete" onClick={() => remove(d)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </Td>
            </Tr>
          ))}
        </Table>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Doctor" : "Add Doctor"}
      >
        {modalError && <ErrorBanner message={modalError} onDismiss={() => setModalError(null)} />}
        <form onSubmit={save} className="space-y-4">
          <Field label="Name" required>
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Dr. …"
              required
            />
          </Field>
          <Field label="Specialty">
            <Input
              value={form.specialty}
              onChange={(e) => setForm({ ...form, specialty: e.target.value })}
              placeholder="General Practice"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Phone">
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Field label="Email">
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Calendar color">
            <input
              type="color"
              value={form.color}
              onChange={(e) => setForm({ ...form, color: e.target.value })}
              className="h-10 w-20 cursor-pointer rounded-lg border border-gray-200 bg-white p-1"
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editing ? "Save Changes" : "Add Doctor"}
            </Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}
