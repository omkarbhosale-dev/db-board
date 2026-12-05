"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Download, FileCode2, X } from "lucide-react";
import type { ExportFormat } from "@/lib/ddl";
import {
  EXPORT_OPTIONS,
  exportFilename,
  generateSource,
} from "@/lib/ddl";
import { copyText, downloadFile } from "@/lib/storage";
import { useBoard } from "./BoardProvider";

interface Props {
  open: boolean;
  onClose: () => void;
}

export function ExportDialog({ open, onClose }: Props) {
  const { doc, notify } = useBoard();
  const [format, setFormat] = useState<ExportFormat>("postgres");
  const [copied, setCopied] = useState(false);

  const active = EXPORT_OPTIONS.find((option) => option.id === format);
  const source = useMemo(
    () => (open ? generateSource(doc, format) : ""),
    [doc, format, open],
  );
  const lineCount = source ? source.split("\n").length : 0;

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const copy = async () => {
    const ok = await copyText(source);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      notify(`${active?.label} source copied`);
    } else {
      notify("Clipboard is blocked in this browser");
    }
  };

  const download = () => {
    downloadFile(
      exportFilename(doc, format),
      source,
      format === "json" ? "application/json" : "text/plain;charset=utf-8",
    );
    notify(`Downloaded ${exportFilename(doc, format)}`);
  };

  return (
    <div className="modal-backdrop" onPointerDown={onClose}>
      <div
        className="modal export-modal"
        onPointerDown={(event) => event.stopPropagation()}
        role="dialog"
        aria-label="Export schema"
      >
        <header className="modal-head">
          <div className="modal-title">
            <span className="modal-icon">
              <FileCode2 size={16} />
            </span>
            <div>
              <strong>Export schema</strong>
              <span>
                {doc.databases.length}{" "}
                {doc.databases.length === 1 ? "database" : "databases"} ·{" "}
                {active?.hint}
              </span>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close">
            <X size={16} />
          </button>
        </header>

        <div className="export-body">
          <nav className="export-formats">
            {EXPORT_OPTIONS.map((option) => (
              <button
                type="button"
                key={option.id}
                className={`export-format ${
                  option.id === format ? "is-active" : ""
                }`}
                onClick={() => setFormat(option.id)}
              >
                <span>{option.label}</span>
                <em>{option.hint}</em>
              </button>
            ))}
          </nav>

          <div className="export-code">
            <div className="code-head">
              <span>
                {active?.label} · {active?.language}
              </span>
              <span>
                {lineCount} lines · {formatBytes(source.length)}
              </span>
            </div>
            {source.trim().length === 0 ? (
              <div className="code-empty">
                Add a table to generate {active?.label} source.
              </div>
            ) : (
              <pre className="code-block">
                <code>{source}</code>
              </pre>
            )}
          </div>
        </div>

        <footer className="modal-foot">
          <span className="modal-foot-note">
            Generated in your browser. Nothing leaves this device.
          </span>
          <div className="modal-actions">
            <button type="button" className="wide-btn" onClick={copy}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              type="button"
              className="wide-btn primary"
              onClick={download}
            >
              <Download size={14} />
              Download {active?.extension}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

function formatBytes(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}
