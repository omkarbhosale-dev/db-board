"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Share2,
  X,
} from "lucide-react";
import type { BoardDoc } from "@/lib/types";
import { buildShareLink, shareStats, shareSubset } from "@/lib/share";
import { copyText, downloadFile } from "@/lib/storage";
import { allTables } from "@/lib/model";
import { useBoard } from "./BoardProvider";

interface Props {
  open: boolean;
  onClose: () => void;
}

type Scope = "board" | "database";

export function ShareDialog({ open, onClose }: Props) {
  const { doc, selection, notify } = useBoard();
  const [scope, setScope] = useState<Scope>("board");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const targetDatabase =
    selection?.kind === "database"
      ? doc.databases.find((database) => database.id === selection.id)
      : selection?.kind === "table"
        ? doc.databases.find((database) =>
            database.tables.some((table) => table.id === selection.id),
          )
        : doc.databases[0];

  const target: BoardDoc = useMemo(
    () =>
      scope === "database" && targetDatabase
        ? shareSubset(doc, targetDatabase.id)
        : doc,
    [doc, scope, targetDatabase],
  );
  const stats = useMemo(() => shareStats(target), [target]);
  const tables = allTables(doc).length;
  const longLink = link.length > 20_000;

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setBusy(true);
    setError(null);
    buildShareLink(target)
      .then((url) => {
        if (cancelled) return;
        setLink(url);
        setBusy(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError("Could not build a share link in this browser.");
        setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, target]);

  if (!open) return null;

  const copy = async () => {
    if (!link) return;
    const ok = await copyText(link);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      notify("Share link copied");
    } else {
      notify("Clipboard is blocked in this browser");
    }
  };

  const download = () => {
    const filename = `${slug(target.name)}.json`;
    downloadFile(filename, JSON.stringify(target, null, 2), "application/json");
    notify(`Downloaded ${filename}`);
  };

  const tableCount = target.databases.reduce(
    (total, database) => total + database.tables.length,
    0,
  );

  return (
    <div className="modal-backdrop" onPointerDown={onClose}>
      <div
        className="modal share-modal"
        onPointerDown={(event) => event.stopPropagation()}
        role="dialog"
        aria-label="Share board"
      >
        <header className="modal-head">
          <div className="modal-title">
            <span className="modal-icon">
              <Share2 size={16} />
            </span>
            <div>
              <strong>Share this board</strong>
              <span>Read-only link · view and import, no account needed</span>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close">
            <X size={16} />
          </button>
        </header>

        <div className="share-body">
          {doc.databases.length > 1 ? (
            <div className="share-scopes">
              <button
                type="button"
                className={`share-scope ${scope === "board" ? "is-active" : ""}`}
                onClick={() => setScope("board")}
              >
                <span>Entire board</span>
                <em>
                  {doc.databases.length} databases · {tables} tables
                </em>
              </button>
              <button
                type="button"
                className={`share-scope ${
                  scope === "database" ? "is-active" : ""
                }`}
                onClick={() => setScope("database")}
                disabled={!targetDatabase}
              >
                <span>This database</span>
                <em>
                  {targetDatabase
                    ? `${targetDatabase.name} · ${targetDatabase.tables.length} tables`
                    : "No database selected"}
                </em>
              </button>
            </div>
          ) : null}

          <div className="share-field">
            <label htmlFor="share-link">Share link</label>
            <div className="share-link-row">
              <span className="share-link-icon">
                <Link2 size={14} />
              </span>
              <input
                id="share-link"
                readOnly
                value={busy ? "Building link…" : link}
                spellCheck={false}
                onFocus={(event) => event.currentTarget.select()}
              />
              <button
                type="button"
                className="wide-btn primary"
                onClick={copy}
                disabled={busy || !link}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>

          <div className="share-meta">
            <span>
              {tableCount} {tableCount === 1 ? "table" : "tables"} ·{" "}
              {stats.columns} columns · {stats.refs} relations
            </span>
            {link ? <span>{formatSize(link.length)} link</span> : null}
          </div>

          <p className="share-note">
            The board is packed into a compact binary form inside the part of
            the link after the <code>#</code>. It is never uploaded or stored on
            a server, so this snapshot stays exactly as shared — editing your
            copy later will not change this link.
          </p>

          {longLink ? (
            <p className="share-warning">
              This link is unusually long. Some chat apps truncate long URLs — if
              that happens, download the JSON and send the file instead.
            </p>
          ) : null}

          {error ? <p className="share-warning">{error}</p> : null}
        </div>

        <footer className="modal-foot">
          <span className="modal-foot-note">
            Anyone with the link can view and import this design. No account, no
            server copy.
          </span>
          <div className="modal-actions">
            <button type="button" className="wide-btn" onClick={download}>
              <Download size={14} />
              JSON
            </button>
            <button
              type="button"
              className="wide-btn"
              onClick={() => {
                if (link) window.open(link, "_blank", "noopener,noreferrer");
              }}
              disabled={busy || !link}
            >
              <ExternalLink size={14} />
              Preview
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

function slug(value: string) {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "shared-schema";
}

function formatSize(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}
