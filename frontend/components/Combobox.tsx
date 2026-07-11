"use client";

// Search-select with free-text entry ("combobox"). Typing fires onChange with the
// raw text immediately, so unknown values are always accepted; picking a
// suggestion replaces the value (and reports the chosen option). Used by the EMR
// for diagnosis / ICD-10 fields.

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Plus } from "lucide-react";

export interface ComboOption {
  value: string;
  label: string;
  hint?: string;
}

export default function Combobox({
  value,
  onChange,
  onSearch,
  placeholder,
  disabled,
  className = "",
}: {
  value: string;
  onChange: (v: string, option?: ComboOption) => void;
  onSearch: (q: string) => Promise<ComboOption[]>;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<ComboOption[]>([]);
  const [active, setActive] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef(onSearch);

  // Keep the latest onSearch without re-triggering the debounce effect.
  useEffect(() => {
    searchRef.current = onSearch;
  }, [onSearch]);

  // Debounced search whenever the field is open and the value changes.
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      searchRef.current(value).then((opts) => {
        setOptions(opts);
        setActive(-1);
      }).catch(() => setOptions([]));
    }, 200);
    return () => clearTimeout(t);
  }, [value, open]);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const pick = (opt: ComboOption) => {
    onChange(opt.value, opt);
    setOpen(false);
  };

  const exactMatch = options.some(
    (o) => o.value.toLowerCase() === value.trim().toLowerCase() || o.label.toLowerCase() === value.trim().toLowerCase(),
  );
  const showCreate = value.trim() !== "" && !exactMatch;

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <div className="relative">
        <input
          className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 pr-8 text-sm text-gray-800 placeholder-gray-400 outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary-soft disabled:bg-gray-50"
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
              setOpen(true);
              return;
            }
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, options.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, -1));
            } else if (e.key === "Enter") {
              if (open && active >= 0 && options[active]) {
                e.preventDefault();
                pick(options[active]);
              } else {
                setOpen(false);
              }
            } else if (e.key === "Escape" || e.key === "Tab") {
              setOpen(false);
            }
          }}
        />
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
      </div>

      {open && (options.length > 0 || showCreate) && (
        <div className="absolute z-30 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-gray-100 bg-white py-1 shadow-lg">
          {options.map((opt, i) => (
            <button
              key={`${opt.value}-${i}`}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                pick(opt);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex w-full items-baseline justify-between gap-3 px-3 py-2 text-left text-sm ${
                i === active ? "bg-primary-mist text-primary-dark" : "text-gray-700"
              }`}
            >
              <span className="truncate">{opt.label}</span>
              {opt.hint && <span className="shrink-0 text-xs text-gray-400">{opt.hint}</span>}
            </button>
          ))}
          {showCreate && (
            <div className="flex items-center gap-1.5 border-t border-gray-50 px-3 py-2 text-xs text-gray-400">
              <Plus className="h-3.5 w-3.5" />
              ใช้ &quot;{value.trim()}&quot; — will be remembered
            </div>
          )}
        </div>
      )}
    </div>
  );
}
