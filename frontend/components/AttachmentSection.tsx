"use client";

// Reusable file-attachment manager for an invoice or expense.
// Loads the entity's attachments, uploads images/documents (sent as base64
// data URLs), previews images inline, and links documents for download.

import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, Loader2, Paperclip, Trash2, Upload, X } from "lucide-react";
import { api, apiUrl } from "@/lib/api";
import type { Attachment } from "@/lib/types";
import { Button } from "@/components/ui";

const MAX_BYTES = 8 * 1024 * 1024; // keep in sync with backend ATT_MAX_BYTES
const ACCEPT =
  "image/*,application/pdf,.doc,.docx,.xls,.xlsx,.csv,.txt";

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error("Could not read file"));
    r.readAsDataURL(file);
  });
}

export default function AttachmentSection({
  entity,
  id,
  title = "Attachments",
  onCountChange,
}: {
  entity: "invoices" | "expenses";
  id: number;
  title?: string;
  onCountChange?: (count: number) => void;
}) {
  const [items, setItems] = useState<Attachment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Keep the callback in a ref so `load` stays stable even when the parent
  // passes a fresh function each render (avoids an effect loop).
  const cbRef = useRef(onCountChange);
  useEffect(() => {
    cbRef.current = onCountChange;
  });

  const base = `/${entity}/${id}/attachments`;

  const load = useCallback(async () => {
    try {
      const rows = await api.get<Attachment[]>(base);
      setItems(rows);
      cbRef.current?.(rows.length);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load attachments");
      setItems([]);
    }
  }, [base]);

  useEffect(() => {
    load();
  }, [load]);

  async function onFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        if (file.size > MAX_BYTES) {
          setError(`"${file.name}" is too large (max 8 MB)`);
          continue;
        }
        const dataUrl = await readAsDataUrl(file);
        await api.post(base, { filename: file.name, data: dataUrl });
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function remove(att: Attachment) {
    if (!window.confirm(`Remove "${att.filename}"?`)) return;
    try {
      await api.del(`${base}/${att.id}`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete attachment");
    }
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-gray-700">
          <Paperclip className="h-4 w-4" /> {title}
          {items && items.length > 0 && <span className="text-gray-400">({items.length})</span>}
        </h3>
        <Button variant="secondary" onClick={() => inputRef.current?.click()} loading={uploading}>
          <Upload className="h-4 w-4" /> Add file
        </Button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => onFiles(e.target.files)}
        />
      </div>

      {error && (
        <div className="mb-2 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="ml-2 text-red-400 hover:text-red-600">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {items === null ? (
        <div className="flex justify-center py-4">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        </div>
      ) : items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-200 py-4 text-center text-xs text-gray-400">
          No files attached. Add images or documents (PDF, Word, Excel, CSV, text).
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {items.map((att) => (
            <div
              key={att.id}
              className="overflow-hidden rounded-xl border border-gray-100 bg-gray-50"
            >
              <a
                href={apiUrl(att.download_path)}
                target="_blank"
                rel="noreferrer"
                className="block"
                title={`Open ${att.filename}`}
              >
                {att.is_image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={apiUrl(att.download_path)}
                    alt={att.filename}
                    className="h-24 w-full object-cover"
                  />
                ) : (
                  <div className="flex h-24 w-full flex-col items-center justify-center gap-1 text-gray-400">
                    <FileText className="h-8 w-8" />
                    <span className="text-[10px] uppercase">
                      {att.mime_type.split("/").pop()}
                    </span>
                  </div>
                )}
              </a>
              <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-gray-700" title={att.filename}>
                    {att.filename}
                  </p>
                  <p className="text-[10px] text-gray-400">{fmtBytes(att.size_bytes)}</p>
                </div>
                <button
                  onClick={() => remove(att)}
                  title="Remove file"
                  className="shrink-0 cursor-pointer rounded-lg p-1 text-gray-300 hover:bg-red-50 hover:text-red-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
