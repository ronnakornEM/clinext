"use client";

import { useState } from "react";
import type { Patient } from "@/lib/types";
import { fmtDateBE, parseBEDate } from "@/lib/api";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";

export interface PatientFormData {
  title: string;
  first_name: string;
  last_name: string;
  first_name_en: string;
  last_name_en: string;
  citizen_id: string;
  gender: string;
  birth_date: string; // ISO CE, converted from the BE text input on submit
  address: string;
  soi: string;
  road: string;
  province: string;
  district: string;
  subdistrict: string;
  phone: string;
  email: string;
  blood_type: string;
  allergies: string;
  chronic_conditions: string;
  notes: string;
}

const BLOOD_TYPES = ["unknown", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

const GENDER_TEXT: Record<string, string> = { male: "ชาย", female: "หญิง", other: "" };

/** Card readers send "ชาย"/"หญิง" (or 1/2); fall back to inferring from the title prefix. */
function normalizeGender(text: string, title: string): string {
  const t = text.trim().toLowerCase();
  if (["ชาย", "male", "m", "ช", "1"].includes(t)) return "male";
  if (["หญิง", "female", "f", "ญ", "2"].includes(t)) return "female";
  if (t === "") {
    const ti = title.trim();
    if (/^(นาย|ด\.ช\.|เด็กชาย)/.test(ti)) return "male";
    if (/^(นาง|นางสาว|ด\.ญ\.|เด็กหญิง)/.test(ti)) return "female";
  }
  return "other";
}

// Form state keeps gender/birth date as the raw text the ID-card reader types.
type FormState = Omit<PatientFormData, "gender" | "birth_date"> & {
  gender_text: string;
  birth_date_be: string;
};

function fromPatient(p?: Patient | null): FormState {
  return {
    title: p?.title ?? "",
    first_name: p?.first_name ?? "",
    last_name: p?.last_name ?? "",
    first_name_en: p?.first_name_en ?? "",
    last_name_en: p?.last_name_en ?? "",
    citizen_id: p?.citizen_id ?? "",
    gender_text: p ? GENDER_TEXT[p.gender] ?? "" : "",
    birth_date_be: fmtDateBE(p?.birth_date),
    address: p?.address ?? "",
    soi: p?.soi ?? "",
    road: p?.road ?? "",
    province: p?.province ?? "",
    district: p?.district ?? "",
    subdistrict: p?.subdistrict ?? "",
    phone: p?.phone ?? "",
    email: p?.email ?? "",
    blood_type: p?.blood_type ?? "unknown",
    allergies: p?.allergies ?? "",
    chronic_conditions: p?.chronic_conditions ?? "",
    notes: p?.notes ?? "",
  };
}

export default function PatientForm({
  initial,
  onSubmit,
  onCancel,
  saving,
}: {
  initial?: Patient | null;
  onSubmit: (data: PatientFormData) => void;
  onCancel: () => void;
  saving: boolean;
}) {
  const [form, setForm] = useState<FormState>(() => fromPatient(initial));
  const [dateError, setDateError] = useState<string | null>(null);
  const set = (k: keyof FormState, v: string) => setForm((f) => ({ ...f, [k]: v }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    let birthDate = "";
    if (form.birth_date_be.trim() !== "") {
      const iso = parseBEDate(form.birth_date_be);
      if (!iso) {
        setDateError("รูปแบบวันเกิดไม่ถูกต้อง — ใช้ วว/ดด/ปปปป เช่น 12/04/2528");
        return;
      }
      birthDate = iso;
    }
    setDateError(null);
    const { gender_text, birth_date_be, ...rest } = form;
    void birth_date_be;
    onSubmit({
      ...rest,
      gender: normalizeGender(gender_text, form.title),
      birth_date: birthDate,
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {/* ID-card section — field order and tab order match the card-reader
          autofill sequence exactly (left→right, top→bottom). Keep all of these
          as plain text inputs so typed keystrokes + Tab land correctly. */}
      <p className="text-xs font-medium uppercase tracking-wide text-primary-dark">
        ข้อมูลบัตรประชาชน · ID card
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="คำนำหน้า">
          <Input value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="นาย / นาง / นางสาว" />
        </Field>
        <Field label="ชื่อ" required>
          <Input value={form.first_name} onChange={(e) => set("first_name", e.target.value)} required />
        </Field>
        <Field label="นามสกุล" required>
          <Input value={form.last_name} onChange={(e) => set("last_name", e.target.value)} required />
        </Field>

        <Field label="First Name">
          <Input value={form.first_name_en} onChange={(e) => set("first_name_en", e.target.value)} />
        </Field>
        <Field label="Last Name">
          <Input value={form.last_name_en} onChange={(e) => set("last_name_en", e.target.value)} />
        </Field>
        <Field label="เลขบัตรประชาชน">
          <Input value={form.citizen_id} onChange={(e) => set("citizen_id", e.target.value)} placeholder="1-2345-67890-12-3" />
        </Field>

        <Field label="เพศ">
          <Input value={form.gender_text} onChange={(e) => set("gender_text", e.target.value)} placeholder="ชาย / หญิง" />
        </Field>
        <Field label="วันเกิด (พ.ศ.)">
          <Input
            value={form.birth_date_be}
            onChange={(e) => set("birth_date_be", e.target.value)}
            placeholder="วว/ดด/ปปปป เช่น 12/04/2528"
            className={dateError ? "border-red-400" : ""}
          />
          {dateError && <p className="mt-1 text-xs text-red-600">{dateError}</p>}
        </Field>
        <Field label="ที่อยู่">
          <Input value={form.address} onChange={(e) => set("address", e.target.value)} placeholder="บ้านเลขที่ / หมู่" />
        </Field>

        <Field label="ซอย">
          <Input value={form.soi} onChange={(e) => set("soi", e.target.value)} />
        </Field>
        <Field label="ถนน">
          <Input value={form.road} onChange={(e) => set("road", e.target.value)} />
        </Field>
        <Field label="จังหวัด">
          <Input value={form.province} onChange={(e) => set("province", e.target.value)} />
        </Field>

        <Field label="เขต/อำเภอ">
          <Input value={form.district} onChange={(e) => set("district", e.target.value)} />
        </Field>
        <Field label="แขวง/ตำบล">
          <Input value={form.subdistrict} onChange={(e) => set("subdistrict", e.target.value)} />
        </Field>
      </div>

      <p className="pt-2 text-xs font-medium uppercase tracking-wide text-primary-dark">
        Contact &amp; medical
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Phone">
          <Input value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="08x-xxx-xxxx" />
        </Field>
        <Field label="Email">
          <Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="name@example.com" />
        </Field>
        <Field label="Blood type">
          <Select value={form.blood_type} onChange={(e) => set("blood_type", e.target.value)}>
            {BLOOD_TYPES.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Allergies">
          <Input value={form.allergies} onChange={(e) => set("allergies", e.target.value)} placeholder="e.g. Penicillin" />
        </Field>
      </div>
      <Field label="Chronic conditions">
        <Textarea
          value={form.chronic_conditions}
          onChange={(e) => set("chronic_conditions", e.target.value)}
          placeholder="e.g. Hypertension, Diabetes"
        />
      </Field>
      <Field label="Notes">
        <Textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Additional notes" />
      </Field>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          {initial ? "Save changes" : "Create patient"}
        </Button>
      </div>
    </form>
  );
}
