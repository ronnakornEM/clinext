// API client for the PHP backend. All endpoints return { ok, data } or { ok, error }.
const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080/api";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
    cache: "no-store",
  });
  let body: { ok: boolean; data?: T; error?: string };
  try {
    body = await res.json();
  } catch {
    throw new Error(`API returned invalid JSON (HTTP ${res.status})`);
  }
  if (!body.ok) throw new Error(body.error ?? `Request failed (HTTP ${res.status})`);
  return body.data as T;
}

/** Absolute URL for a resource path (e.g. a file download), for <img>/<a href>. */
export function apiUrl(path: string): string {
  return `${BASE}${path}`;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, data?: unknown) =>
    request<T>(path, { method: "POST", body: JSON.stringify(data ?? {}) }),
  put: <T>(path: string, data?: unknown) =>
    request<T>(path, { method: "PUT", body: JSON.stringify(data ?? {}) }),
  del: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};

/** Format a MySQL DECIMAL (string|number) as money, e.g. "1,250.00". */
export function money(v: string | number | null | undefined): string {
  return Number(v ?? 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** "2026-07-11" → "11 Jul 2026" */
export function fmtDate(d: string | null | undefined): string {
  if (!d) return "—";
  const date = new Date(d.includes("T") || d.includes(" ") ? d.replace(" ", "T") : `${d}T00:00:00`);
  if (isNaN(date.getTime())) return d;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** "2026-07-11 14:30:00" → "11 Jul 2026, 14:30" */
export function fmtDateTime(d: string | null | undefined): string {
  if (!d) return "—";
  const date = new Date(d.replace(" ", "T"));
  if (isNaN(date.getTime())) return d;
  return (
    date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) +
    ", " +
    date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
  );
}

/** "09:00:00" → "09:00" */
export function fmtTime(t: string | null | undefined): string {
  return t ? t.slice(0, 5) : "—";
}

/** Age in years from a birth date string. */
export function ageFrom(birthDate: string | null | undefined): string {
  if (!birthDate) return "—";
  const b = new Date(`${birthDate}T00:00:00`);
  if (isNaN(b.getTime())) return "—";
  const now = new Date();
  let age = now.getFullYear() - b.getFullYear();
  const m = now.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age--;
  return `${age}`;
}

/**
 * Parse a Thai ID-card style date "dd/mm/yyyy" with a BE (พ.ศ.) year into ISO CE.
 * Accepts / - . or space separators and CE years too. Returns null when unparseable.
 */
export function parseBEDate(text: string): string | null {
  const m = text.trim().match(/^(\d{1,2})[/\-. ](\d{1,2})[/\-. ](\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  let year = Number(m[3]);
  if (year >= 2400) year -= 543; // BE → CE
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** ISO CE date → "dd/mm/yyyy" with BE (พ.ศ.) year, e.g. "1985-04-12" → "12/04/2528". */
export function fmtDateBE(iso: string | null | undefined): string {
  if (!iso) return "";
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${Number(m[1]) + 543}`;
}

/** Today's date as "YYYY-MM-DD" in local time. */
export function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
