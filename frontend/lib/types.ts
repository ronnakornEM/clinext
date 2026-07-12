// Shared entity types matching the MySQL schema.
// NOTE: MySQL DECIMAL columns arrive as strings over JSON — use money()/Number() before math.

export type Money = string | number;

export interface Patient {
  id: number;
  hn: string;
  title: string | null;
  first_name: string;
  last_name: string;
  first_name_en: string | null;
  last_name_en: string | null;
  citizen_id: string | null;
  gender: "male" | "female" | "other";
  birth_date: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  soi: string | null;
  road: string | null;
  province: string | null;
  district: string | null;
  subdistrict: string | null;
  blood_type: string;
  allergies: string | null;
  chronic_conditions: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Doctor {
  id: number;
  name: string;
  specialty: string | null;
  phone: string | null;
  email: string | null;
  color: string;
  active: number;
  created_at: string;
}

export type AppointmentStatus =
  | "scheduled" | "confirmed" | "arrived" | "completed" | "cancelled" | "no_show";

export interface Appointment {
  id: number;
  patient_id: number;
  doctor_id: number;
  date: string;
  start_time: string;
  end_time: string;
  status: AppointmentStatus;
  reason: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  // joined fields (provided by list endpoints)
  patient_name?: string;
  patient_hn?: string;
  doctor_name?: string;
  doctor_color?: string;
}

export interface Visit {
  id: number;
  patient_id: number;
  doctor_id: number;
  appointment_id: number | null;
  visit_date: string;
  status: "in_progress" | "completed";
  chief_complaint: string | null;
  present_illness: string | null;
  physical_exam: string | null;
  diagnosis: string | null;
  icd10: string | null;
  treatment_plan: string | null;
  notes: string | null;
  weight_kg: Money | null;
  height_cm: Money | null;
  temperature_c: Money | null;
  pulse_bpm: number | null;
  resp_rate: number | null;
  bp_systolic: number | null;
  bp_diastolic: number | null;
  spo2: number | null;
  created_at: string;
  updated_at: string;
  patient_name?: string;
  patient_hn?: string;
  doctor_name?: string;
}

export interface Prescription {
  id: number;
  visit_id: number;
  product_id: number;
  dosage: string | null;
  frequency: string | null;
  duration: string | null;
  quantity: number;
  instructions: string | null;
  product_name?: string;
  unit?: string;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  category: "medicine" | "supply" | "equipment" | "other";
  unit: string;
  cost_price: Money;
  sell_price: Money;
  warning: string | null;
  stock_qty: number;
  reorder_level: number;
  expiry_date: string | null;
  active: number;
  created_at: string;
}

export interface StockMovement {
  id: number;
  product_id: number;
  type: "in" | "out" | "adjustment";
  quantity: number;
  reason: string | null;
  reference: string | null;
  created_at: string;
  product_name?: string;
  sku?: string;
}

export interface Service {
  id: number;
  name: string;
  price: Money;
  active: number;
}

export type InvoiceStatus = "pending" | "partial" | "paid" | "cancelled";

export interface Invoice {
  id: number;
  invoice_no: string;
  patient_id: number | null;
  visit_id: number | null;
  subtotal: Money;
  discount: Money;
  tax: Money;
  total: Money;
  payment_method: "cash" | "card" | "transfer" | "other";
  status: InvoiceStatus;
  paid_at: string | null;
  created_at: string;
  patient_name?: string;
  patient_hn?: string;
  items?: InvoiceItem[];
  // provided by list/detail endpoints (SUM of payments)
  paid_amount?: Money;
  balance?: Money;
}

export interface Payment {
  id: number;
  invoice_id: number;
  amount: Money;
  method: "cash" | "card" | "transfer" | "other";
  note: string | null;
  paid_at: string;
  created_at: string;
}

export interface InvoiceRevision {
  id: number;
  invoice_id: number;
  action: "created" | "updated" | "payment" | "paid" | "cancelled";
  snapshot: string | null; // JSON string of prior state / payment details
  note: string | null;
  created_at: string;
}

export interface Expense {
  id: number;
  date: string;
  category: string;
  description: string | null;
  amount: Money;
  payment_method: "cash" | "card" | "transfer" | "other";
  reference: string | null;
  created_at: string;
  attachment_count?: number; // provided by the expenses list endpoint
}

/** A file (image or document) attached to an invoice or expense. */
export interface Attachment {
  id: number;
  filename: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  is_image: boolean;
  download_path: string; // relative to the API base — use apiUrl() to resolve
  data?: string;         // full data URL — only present on the single GET
}

export interface Icd10Code {
  id: number;
  code: string;
  description: string;
  is_custom: number;
}

export interface Diagnosis {
  id: number;
  name: string;
  icd10: string | null;
}

export interface InvoiceItem {
  id: number;
  invoice_id: number;
  item_type: "product" | "service";
  product_id: number | null;
  service_id: number | null;
  description: string;
  quantity: number;
  unit_price: Money;
  unit_cost: Money; // cost snapshot at sale time (0 for services)
  total: Money;
}

export interface DocTemplate {
  id: number;
  name: string;
  category: string;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface ClinicDocument {
  id: number;
  doc_no: string | null;
  template_id: number | null;
  patient_id: number | null;
  visit_id: number | null;
  title: string;
  content: string;
  created_at: string;
  patient_name?: string;
  patient_hn?: string;
  template_name?: string;
}

export type Settings = Record<string, string>;
