"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FilePlus2, FileText, LayoutTemplate, Pencil, Plus, Trash2 } from "lucide-react";
import { api, fmtDate, fmtDateTime } from "@/lib/api";
import type { ClinicDocument, DocTemplate } from "@/lib/types";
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
  SearchInput,
  Spinner,
  Table,
  Td,
  Tr,
} from "@/components/ui";
import Wysiwyg from "@/components/Wysiwyg";
import { PLACEHOLDER_GROUPS } from "./placeholders";

type Tab = "documents" | "templates";

export default function DocumentsPage() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("documents");

  /* ---------- documents list ---------- */
  const [docs, setDocs] = useState<ClinicDocument[] | null>(null);
  const [docsError, setDocsError] = useState("");
  const [search, setSearch] = useState("");

  const fetchDocs = useCallback(async (q: string) => {
    try {
      setDocsError("");
      const data = await api.get<ClinicDocument[]>(
        `/documents${q ? `?search=${encodeURIComponent(q)}` : ""}`
      );
      setDocs(data);
    } catch (e) {
      setDocsError(e instanceof Error ? e.message : "Failed to load documents");
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => fetchDocs(search), 250);
    return () => clearTimeout(t);
  }, [search, fetchDocs]);

  const deleteDoc = async (d: ClinicDocument) => {
    if (!confirm(`Delete document "${d.title}"?`)) return;
    try {
      await api.del(`/documents/${d.id}`);
      fetchDocs(search);
    } catch (e) {
      setDocsError(e instanceof Error ? e.message : "Delete failed");
    }
  };

  /* ---------- templates ---------- */
  const [templates, setTemplates] = useState<DocTemplate[] | null>(null);
  const [tplError, setTplError] = useState("");

  const fetchTemplates = useCallback(
    () =>
      api
        .get<DocTemplate[]>("/templates")
        .then((rows) => {
          setTemplates(rows);
          setTplError("");
        })
        .catch((e: unknown) =>
          setTplError(e instanceof Error ? e.message : "Failed to load templates"),
        ),
    [],
  );

  useEffect(() => {
    fetchTemplates();
  }, [fetchTemplates]);

  const deleteTemplate = async (t: DocTemplate) => {
    if (!confirm(`Delete template "${t.name}"?`)) return;
    try {
      await api.del(`/templates/${t.id}`);
      fetchTemplates();
    } catch (e) {
      setTplError(e instanceof Error ? e.message : "Delete failed");
    }
  };

  /* ---------- template editor modal ---------- */
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<DocTemplate | null>(null);
  const [tplName, setTplName] = useState("");
  const [tplCategory, setTplCategory] = useState("general");
  const [tplContent, setTplContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [editorError, setEditorError] = useState("");

  const openEditor = (t?: DocTemplate) => {
    setEditing(t ?? null);
    setTplName(t?.name ?? "");
    setTplCategory(t?.category ?? "general");
    setTplContent(t?.content ?? "");
    setEditorError("");
    setEditorOpen(true);
  };

  const appendPlaceholder = (key: string) => {
    setTplContent((c) => `${c}{{${key}}}`);
  };

  const saveTemplate = async () => {
    if (!tplName.trim() || !tplContent.trim()) {
      setEditorError("Name and content are required.");
      return;
    }
    setSaving(true);
    setEditorError("");
    try {
      const payload = { name: tplName.trim(), category: tplCategory.trim() || "general", content: tplContent };
      if (editing) await api.put(`/templates/${editing.id}`, payload);
      else await api.post("/templates", payload);
      setEditorOpen(false);
      fetchTemplates();
    } catch (e) {
      setEditorError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const tabBtn = (t: Tab, label: string, Icon: typeof FileText) => (
    <button
      onClick={() => setTab(t)}
      className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors cursor-pointer ${
        tab === t ? "bg-primary text-white shadow-sm" : "text-gray-600 hover:bg-primary-mist"
      }`}
    >
      <Icon className="h-4 w-4" />
      {label}
    </button>
  );

  return (
    <div>
      <PageHeader
        title="Documents"
        subtitle="Generate and manage clinic documents from templates"
        actions={
          <Button onClick={() => router.push("/documents/new")}>
            <FilePlus2 className="h-4 w-4" /> New Document
          </Button>
        }
      />

      <div className="mb-5 flex gap-2">
        {tabBtn("documents", "Documents", FileText)}
        {tabBtn("templates", "Templates", LayoutTemplate)}
      </div>

      {tab === "documents" && (
        <div>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search by title or patient name…"
            className="mb-4 max-w-md"
          />
          {docsError && <ErrorBanner message={docsError} onDismiss={() => setDocsError("")} />}
          {docs === null && !docsError ? (
            <Spinner />
          ) : docs && docs.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No documents found"
              hint={search ? "Try a different search." : "Generate your first document from a template."}
              action={
                <Button onClick={() => router.push("/documents/new")}>
                  <FilePlus2 className="h-4 w-4" /> New Document
                </Button>
              }
            />
          ) : docs ? (
            <Table headers={["No.", "Title", "Patient", "Template", "Created", ""]}>
              {docs.map((d) => (
                <Tr key={d.id} onClick={() => router.push(`/documents/${d.id}`)}>
                  <Td className="whitespace-nowrap font-mono text-xs text-gray-500">
                    {d.doc_no ?? "—"}
                  </Td>
                  <Td className="font-medium text-gray-800">{d.title}</Td>
                  <Td>
                    {d.patient_name ? (
                      <span>
                        {d.patient_name}{" "}
                        <span className="text-xs text-gray-400">{d.patient_hn}</span>
                      </span>
                    ) : (
                      "—"
                    )}
                  </Td>
                  <Td>{d.template_name ?? "—"}</Td>
                  <Td className="whitespace-nowrap">{fmtDateTime(d.created_at)}</Td>
                  <Td className="whitespace-nowrap">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        className="px-2 py-1"
                        onClick={(e) => {
                          e.stopPropagation();
                          router.push(`/documents/${d.id}`);
                        }}
                      >
                        Open
                      </Button>
                      <Button
                        variant="danger"
                        className="border-0 px-2 py-1"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteDoc(d);
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </Td>
                </Tr>
              ))}
            </Table>
          ) : null}
        </div>
      )}

      {tab === "templates" && (
        <div>
          {tplError && <ErrorBanner message={tplError} onDismiss={() => setTplError("")} />}
          {templates === null && !tplError ? (
            <Spinner />
          ) : templates ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {templates.map((t) => (
                <Card key={t.id} className="flex flex-col">
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <h3 className="font-medium text-gray-800">{t.name}</h3>
                    <Badge tone="green">{t.category}</Badge>
                  </div>
                  <p className="mb-4 text-xs text-gray-400">Updated {fmtDate(t.updated_at)}</p>
                  <div className="mt-auto flex gap-2">
                    <Button variant="secondary" className="px-3 py-1.5" onClick={() => openEditor(t)}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    <Button variant="danger" className="px-3 py-1.5" onClick={() => deleteTemplate(t)}>
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </Button>
                  </div>
                </Card>
              ))}
              <button
                onClick={() => openEditor()}
                className="flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-gray-300 bg-white text-gray-400 transition-colors hover:border-primary hover:text-primary-dark"
              >
                <Plus className="h-6 w-6" />
                <span className="text-sm font-medium">New Template</span>
              </button>
            </div>
          ) : null}
          {templates && templates.length === 0 && (
            <div className="mt-4">
              <EmptyState
                icon={LayoutTemplate}
                title="No templates yet"
                hint="Create a template to start generating documents."
              />
            </div>
          )}
        </div>
      )}

      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? "Edit Template" : "New Template"}
        wide
      >
        {editorError && <ErrorBanner message={editorError} onDismiss={() => setEditorError("")} />}
        <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Name" required>
            <Input value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="e.g. Medical Certificate" />
          </Field>
          <Field label="Category">
            <Input value={tplCategory} onChange={(e) => setTplCategory(e.target.value)} placeholder="e.g. certificate, referral, consent" />
          </Field>
        </div>
        <Field label="Content (HTML with {{placeholders}})" required className="mb-3">
          <Wysiwyg value={tplContent} onChange={setTplContent} minHeight={280} />
        </Field>
        <div className="mb-5 rounded-xl bg-primary-mist p-3">
          <p className="mb-2 text-xs font-medium text-gray-600">
            Placeholders — click to insert:
          </p>
          <div className="space-y-2">
            {PLACEHOLDER_GROUPS.map((g) => (
              <div key={g.label}>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                  {g.label}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {g.items.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      title={p.hint}
                      onClick={() => appendPlaceholder(p.key)}
                      className="cursor-pointer rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 font-mono text-xs text-primary-dark transition-colors hover:bg-primary-soft"
                    >
                      {`{{${p.key}}}`}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setEditorOpen(false)}>
            Cancel
          </Button>
          <Button onClick={saveTemplate} loading={saving}>
            {editing ? "Save Changes" : "Create Template"}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
