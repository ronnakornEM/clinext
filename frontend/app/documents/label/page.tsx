"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LayoutTemplate, Printer, Tag } from "lucide-react";
import { api } from "@/lib/api";
import type { DocTemplate } from "@/lib/types";
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  Select,
  Spinner,
} from "@/components/ui";

interface RenderResult {
  title: string;
  content: string;
}

export default function MedicationLabelPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <MedicationLabelInner />
    </Suspense>
  );
}

function MedicationLabelInner() {
  const searchParams = useSearchParams();
  const prescriptionId = searchParams.get("prescription");
  const templateParam = searchParams.get("template");

  const [templates, setTemplates] = useState<DocTemplate[] | null>(null);
  const [templateId, setTemplateId] = useState<number | null>(null);
  const [result, setResult] = useState<{
    key: string;
    render: RenderResult | null;
    error: string;
  } | null>(null);
  const [loadError, setLoadError] = useState("");
  const printedRef = useRef(false);

  // Derived render state: we are "rendering" until a result for the currently
  // selected template + prescription has arrived (no setState needed at effect start).
  const renderKey =
    prescriptionId && templateId !== null ? `${templateId}|${prescriptionId}` : null;
  const current = result && result.key === renderKey ? result : null;
  const rendering = renderKey !== null && current === null;
  const render = current?.render ?? result?.render ?? null; // keep last preview while re-rendering
  const error = loadError || (current?.error ?? "");

  // Load label-category templates once.
  useEffect(() => {
    api
      .get<DocTemplate[]>("/templates")
      .then((rows) => {
        const labels = rows.filter((t) => t.category === "label");
        setTemplates(labels);
        setTemplateId((cur) => {
          if (cur !== null) return cur;
          const wanted = templateParam ? Number(templateParam) : null;
          if (wanted !== null && labels.some((t) => t.id === wanted)) return wanted;
          return labels[0]?.id ?? null;
        });
      })
      .catch((e) => setLoadError(e instanceof Error ? e.message : "Failed to load templates"));
  }, [templateParam]);

  // Render the label whenever the template or prescription changes.
  useEffect(() => {
    if (!prescriptionId || templateId === null) return;
    const key = `${templateId}|${prescriptionId}`;
    let cancelled = false;
    api
      .get<RenderResult>(
        `/templates/${templateId}/render?prescription_id=${encodeURIComponent(prescriptionId)}`
      )
      .then((r) => {
        if (cancelled) return;
        setResult({ key, render: r, error: "" });
        // Auto-open the print dialog once, after the preview has painted.
        if (!printedRef.current) {
          printedRef.current = true;
          setTimeout(() => window.print(), 400);
        }
      })
      .catch((e) => {
        if (!cancelled)
          setResult({
            key,
            render: null,
            error: e instanceof Error ? e.message : "Failed to render label",
          });
      });
    return () => {
      cancelled = true;
    };
  }, [prescriptionId, templateId]);

  if (!prescriptionId) {
    return (
      <EmptyState
        icon={Tag}
        title="No prescription selected"
        hint="Open this page from a prescription row in a visit."
      />
    );
  }

  if (templates === null && !error) return <Spinner />;

  if (templates !== null && templates.length === 0) {
    return (
      <EmptyState
        icon={LayoutTemplate}
        title="No label templates"
        hint='Create a template with category "label" first.'
        action={
          <Link href="/documents">
            <Button>
              <LayoutTemplate className="h-4 w-4" /> Go to Templates
            </Button>
          </Link>
        }
      />
    );
  }

  return (
    <div>
      {/* Sticker print setup: 80mm x 50mm page, no extra padding from global print CSS */}
      <style>{`
        @media print {
          @page { size: 80mm 50mm; margin: 2mm; }
          .print-area { padding: 0 !important; }
        }
      `}</style>

      <div className="no-print mb-6">
        <h1 className="text-2xl font-semibold text-gray-800">Medication Label</h1>
        <p className="mt-1 text-sm text-gray-500">
          ฉลากยาขนาดสติกเกอร์ 80×50mm / Sticker-size medication label
        </p>
      </div>

      {error && (
        <div className="no-print">
          <ErrorBanner
            message={error}
            onDismiss={() => {
              setLoadError("");
              setResult((r) => (r ? { ...r, error: "" } : r));
            }}
          />
        </div>
      )}

      <div className="flex flex-wrap items-start gap-8">
        {/* ---------- Sticker preview ---------- */}
        <div className="print-area">
          {rendering && !render ? (
            <Spinner />
          ) : render ? (
            <div
              className="bg-white"
              style={{
                width: "80mm",
                minHeight: "50mm",
                padding: "2mm",
                boxShadow: "0 0 0 1px #e5e7eb, 0 4px 12px rgba(0,0,0,0.06)",
              }}
              dangerouslySetInnerHTML={{ __html: render.content }}
            />
          ) : null}
        </div>

        {/* ---------- Controls ---------- */}
        <div className="no-print w-full max-w-xs">
          <Card>
            {templates !== null && templates.length > 1 && (
              <Field label="Label template" className="mb-4">
                <Select
                  value={templateId ?? ""}
                  onChange={(e) => setTemplateId(Number(e.target.value))}
                >
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Button
              className="w-full py-3 text-base"
              disabled={!render || rendering}
              onClick={() => window.print()}
            >
              <Printer className="h-5 w-5" /> Print
            </Button>
            <p className="mt-3 text-xs text-gray-400">
              ตั้งค่ากระดาษเป็น 80×50mm ในหน้าต่างพิมพ์
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
