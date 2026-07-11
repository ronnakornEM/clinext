"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { UserPlus, Users } from "lucide-react";
import { api, ageFrom } from "@/lib/api";
import type { Patient } from "@/lib/types";
import {
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  Modal,
  PageHeader,
  SearchInput,
  Spinner,
  Table,
  Td,
  Tr,
} from "@/components/ui";
import PatientForm, { type PatientFormData } from "./PatientForm";

export default function PatientsPage() {
  const router = useRouter();
  const [patients, setPatients] = useState<Patient[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const load = useCallback(async (q: string) => {
    try {
      setError(null);
      const data = await api.get<Patient[]>(`/patients?search=${encodeURIComponent(q)}`);
      setPatients(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load patients");
      setPatients([]);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => load(search), search ? 300 : 0);
    return () => clearTimeout(t);
  }, [search, load]);

  async function createPatient(form: PatientFormData) {
    setSaving(true);
    setSaveError(null);
    try {
      const created = await api.post<Patient>("/patients", form);
      setModalOpen(false);
      await load(search);
      router.push(`/patients/${created.id}`);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Failed to create patient");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Patients"
        subtitle="Search and manage patient records"
        actions={
          <Button onClick={() => { setSaveError(null); setModalOpen(true); }}>
            <UserPlus className="h-4 w-4" /> New Patient
          </Button>
        }
      />

      <div className="mb-4 max-w-md">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search by HN, name, citizen ID or phone…"
        />
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {patients === null ? (
        <Spinner />
      ) : patients.length === 0 ? (
        <EmptyState
          icon={Users}
          title={search ? "No patients match your search" : "No patients yet"}
          hint={search ? "Try a different HN, name or phone number." : "Add your first patient to get started."}
          action={
            !search ? (
              <Button onClick={() => setModalOpen(true)}>
                <UserPlus className="h-4 w-4" /> New Patient
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Table headers={["HN", "Name", "Gender", "Age", "Phone", ""]}>
          {patients.map((p) => (
            <Tr key={p.id} onClick={() => router.push(`/patients/${p.id}`)}>
              <Td className="font-medium text-primary-dark">{p.hn}</Td>
              <Td className="font-medium">{p.title ? `${p.title} ` : ""}{p.first_name} {p.last_name}</Td>
              <Td className="capitalize">{p.gender}</Td>
              <Td>{ageFrom(p.birth_date)}</Td>
              <Td>{p.phone ?? "—"}</Td>
              <Td>{p.allergies ? <Badge tone="red">Allergy</Badge> : null}</Td>
            </Tr>
          ))}
        </Table>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="New Patient" wide>
        {saveError && <ErrorBanner message={saveError} onDismiss={() => setSaveError(null)} />}
        <PatientForm
          onSubmit={createPatient}
          onCancel={() => setModalOpen(false)}
          saving={saving}
        />
      </Modal>
    </div>
  );
}
