"use client";

// Lightweight WYSIWYG editor (contentEditable + execCommand) with an HTML source
// toggle. Used by the document system for templates and documents.

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  List,
  ListOrdered,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Minus,
  RemoveFormatting,
  Undo,
  Redo,
  Code,
} from "lucide-react";

function ToolbarButton({
  onAction,
  title,
  active,
  children,
}: {
  onAction: () => void;
  title: string;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      // mousedown + preventDefault keeps the text selection in the editor
      onMouseDown={(e) => {
        e.preventDefault();
        onAction();
      }}
      className={`rounded-lg p-1.5 transition-colors ${
        active ? "bg-primary-soft text-primary-dark" : "text-gray-500 hover:bg-gray-100 hover:text-gray-700"
      }`}
    >
      {children}
    </button>
  );
}

export default function Wysiwyg({
  value,
  onChange,
  minHeight = 260,
  className = "",
}: {
  value: string;
  onChange: (html: string) => void;
  minHeight?: number;
  className?: string;
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const [sourceMode, setSourceMode] = useState(false);

  // Sync external value changes into the editor without clobbering the caret
  // while the user is typing (only update when content actually differs).
  useEffect(() => {
    const el = editorRef.current;
    if (el && !sourceMode && el.innerHTML !== value) {
      el.innerHTML = value;
    }
  }, [value, sourceMode]);

  const exec = (command: string, arg?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, arg);
    if (editorRef.current) onChange(editorRef.current.innerHTML);
  };

  return (
    <div className={`overflow-hidden rounded-xl border border-gray-200 bg-white ${className}`}>
      <div className="flex flex-wrap items-center gap-0.5 border-b border-gray-100 bg-gray-50/60 px-2 py-1.5">
        <select
          title="Paragraph style"
          className="mr-1 rounded-lg border border-gray-200 bg-white px-1.5 py-1 text-xs text-gray-600 outline-none"
          value=""
          onChange={(e) => {
            if (e.target.value) exec("formatBlock", e.target.value);
            e.target.value = "";
          }}
        >
          <option value="" disabled>
            Style
          </option>
          <option value="p">Normal</option>
          <option value="h1">Heading 1</option>
          <option value="h2">Heading 2</option>
          <option value="h3">Heading 3</option>
        </select>
        <ToolbarButton title="Bold" onAction={() => exec("bold")}>
          <Bold className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title="Italic" onAction={() => exec("italic")}>
          <Italic className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title="Underline" onAction={() => exec("underline")}>
          <Underline className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title="Strikethrough" onAction={() => exec("strikeThrough")}>
          <Strikethrough className="h-4 w-4" />
        </ToolbarButton>
        <span className="mx-1 h-5 w-px bg-gray-200" />
        <ToolbarButton title="Bullet list" onAction={() => exec("insertUnorderedList")}>
          <List className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title="Numbered list" onAction={() => exec("insertOrderedList")}>
          <ListOrdered className="h-4 w-4" />
        </ToolbarButton>
        <span className="mx-1 h-5 w-px bg-gray-200" />
        <ToolbarButton title="Align left" onAction={() => exec("justifyLeft")}>
          <AlignLeft className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title="Align center" onAction={() => exec("justifyCenter")}>
          <AlignCenter className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title="Align right" onAction={() => exec("justifyRight")}>
          <AlignRight className="h-4 w-4" />
        </ToolbarButton>
        <span className="mx-1 h-5 w-px bg-gray-200" />
        <ToolbarButton title="Horizontal line" onAction={() => exec("insertHorizontalRule")}>
          <Minus className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title="Clear formatting" onAction={() => exec("removeFormat")}>
          <RemoveFormatting className="h-4 w-4" />
        </ToolbarButton>
        <span className="mx-1 h-5 w-px bg-gray-200" />
        <ToolbarButton title="Undo" onAction={() => exec("undo")}>
          <Undo className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title="Redo" onAction={() => exec("redo")}>
          <Redo className="h-4 w-4" />
        </ToolbarButton>
        <div className="ml-auto">
          <ToolbarButton
            title={sourceMode ? "Visual editor" : "HTML source"}
            active={sourceMode}
            onAction={() => setSourceMode((s) => !s)}
          >
            <Code className="h-4 w-4" />
          </ToolbarButton>
        </div>
      </div>

      {sourceMode ? (
        <textarea
          className="w-full resize-y bg-white p-3 font-mono text-xs text-gray-800 outline-none"
          style={{ minHeight }}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          className="wysiwyg-content max-w-none overflow-y-auto p-4 text-sm text-gray-800 outline-none"
          style={{ minHeight }}
          onInput={(e) => onChange((e.target as HTMLDivElement).innerHTML)}
        />
      )}
    </div>
  );
}
