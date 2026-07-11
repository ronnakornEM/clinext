"use client";

import { use, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Pencil, Printer, Save, Trash2, X } from "lucide-react";
import { api, fmtDateTime } from "@/lib/api";
import type { ClinicDocument } from "@/lib/types";
import {
  Button,
  Card,
  ErrorBanner,
  Field,
  Input,
  PageHeader,
  Spinner,
} from "@/components/ui";
import Wysiwyg from "@/components/Wysiwyg";

export default function DocumentViewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();

  const [doc, setDoc] = useState<ClinicDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);

  const fetchDoc = useCallback(
    () =>
      api
        .get<ClinicDocument>(`/documents/${id}`)
        .then((d) => {
          setDoc(d);
          setError("");
        })
        .catch((e: unknown) =>
          setError(e instanceof Error ? e.message : "Failed to load document"),
        )
        .finally(() => setLoading(false)),
    [id],
  );

  useEffect(() => {
    fetchDoc();
  }, [fetchDoc]);

  const startEdit = () => {
    if (!doc) return;
    setTitle(doc.title);
    setContent(doc.content);
    setEditing(true);
  };

  const save = async () => {
    if (!title.trim() || !content.trim()) return;
    setSaving(true);
    setError("");
    try {
      await api.put(`/documents/${id}`, { title: title.trim(), content });
      setEditing(false);
      await fetchDoc();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!doc || !confirm(`Delete document "${doc.title}"?`)) return;
    try {
      await api.del(`/documents/${id}`);
      router.push("/documents");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    }
  };

  if (loading) return <Spinner />;

  if (!doc) {
    return (
      <div>
        <PageHeader
          title="Document"
          actions={
            <Button variant="secondary" onClick={() => router.push("/documents")}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
          }
        />
        <ErrorBanner message={error || "Document not found"} />
      </div>
    );
  }

  return (
    <div>
      <div className="no-print">
        <PageHeader
          title={doc.doc_no ? `${doc.title} · ${doc.doc_no}` : doc.title}
          subtitle={`${doc.patient_name ? `${doc.patient_name} (${doc.patient_hn})` : "No patient"} · Created ${fmtDateTime(doc.created_at)}`}
          actions={
            editing ? (
              <>
                <Button variant="secondary" onClick={() => setEditing(false)}>
                  <X className="h-4 w-4" /> Cancel
                </Button>
                <Button onClick={save} loading={saving}>
                  <Save className="h-4 w-4" /> Save
                </Button>
              </>
            ) : (
              <>
                <Button variant="secondary" onClick={() => router.push("/documents")}>
                  <ArrowLeft className="h-4 w-4" /> Back
                </Button>
                <Button variant="secondary" onClick={startEdit}>
                  <Pencil className="h-4 w-4" /> Edit
                </Button>
                <Button variant="danger" onClick={remove}>
                  <Trash2 className="h-4 w-4" /> Delete
                </Button>
                <Button onClick={() => window.print()}>
                  <Printer className="h-4 w-4" /> Print
                </Button>
              </>
            )
          }
        />
        {error && <ErrorBanner message={error} onDismiss={() => setError("")} />}
      </div>

      {editing ? (
        <div className="no-print mx-auto max-w-3xl">
          <Card className="mb-4">
            <Field label="Title" required>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
          </Card>
          <Field label="Content" required>
            <Wysiwyg value={content} onChange={setContent} minHeight={384} />
          </Field>
        </div>
      ) : (
        <Card className="mx-auto max-w-3xl p-10 sm:p-12">
          <div className="print-area">
            <div
              className="font-serif text-[15px] leading-7 text-gray-800"
              dangerouslySetInnerHTML={{ __html: doc.content }}
            />
          </div>
        </Card>
      )}
    </div>
  );
}
