// Placeholders supported by the template render endpoint (documents module),
// grouped for the template-editor cheat sheet.
export interface PlaceholderDef {
  key: string;
  hint: string;
}

export const PLACEHOLDER_GROUPS: { label: string; items: PlaceholderDef[] }[] = [
  {
    label: "General",
    items: [
      { key: "clinic_name", hint: "Clinic name" },
      { key: "clinic_address", hint: "Clinic address" },
      { key: "clinic_phone", hint: "Clinic phone" },
      { key: "clinic_logo", hint: "Clinic logo image (from Settings)" },
      { key: "date", hint: "Today's date" },
      { key: "doc_number", hint: "Document number (assigned at save)" },
    ],
  },
  {
    label: "Patient",
    items: [
      { key: "patient_name", hint: "Patient full name" },
      { key: "patient_hn", hint: "Hospital number" },
      { key: "patient_age", hint: "Age in years" },
      { key: "patient_gender", hint: "Gender" },
      { key: "patient_birth_date", hint: "Birth date" },
    ],
  },
  {
    label: "Visit & vitals",
    items: [
      { key: "doctor_name", hint: "Visit doctor" },
      { key: "diagnosis", hint: "Visit diagnosis" },
      { key: "icd10", hint: "ICD-10 code" },
      { key: "treatment_plan", hint: "Treatment plan" },
      { key: "prescriptions", hint: "Prescription list" },
      { key: "weight", hint: "Weight (kg)" },
      { key: "height", hint: "Height (cm)" },
      { key: "bmi", hint: "Body mass index" },
      { key: "temperature", hint: "Temperature (°C)" },
      { key: "pulse", hint: "Pulse (bpm)" },
      { key: "resp_rate", hint: "Respiratory rate" },
      { key: "bp", hint: "Blood pressure (sys/dia mmHg)" },
      { key: "spo2", hint: "SpO2 (%)" },
    ],
  },
  {
    label: "Medication label",
    items: [
      { key: "medication_name", hint: "Product name" },
      { key: "instruction", hint: "Dosage, frequency, duration, instructions" },
      { key: "amount", hint: "Quantity + unit" },
      { key: "warning", hint: "Product warning" },
    ],
  },
];
