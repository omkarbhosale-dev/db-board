"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Download,
  FileUp,
  HelpCircle,
  LayoutGrid,
  PanelRight,
  Plus,
  Redo2,
  Search,
  Share2,
  Trash2,
  Undo2,
} from "lucide-react";
import { schemaProblems, allTables } from "@/lib/model";
import { useBoard } from "./BoardProvider";
import { ShareDialog } from "./ShareDialog";

interface Props {
  onExport: () => void;
  onSearch: () => void;
  onHelp: () => void;
  onToggleInspector: () => void;
  inspectorOpen: boolean;
  importSignal: number;
}

export function Toolbar({
  onExport,
  onSearch,
  onHelp,
  onToggleInspector,
  inspectorOpen,
  importSignal,
}: Props) {
  const {
    doc,
    canUndo,
    canRedo,
    undo,
    redo,
    addTable,
    addDatabase,
    runAutoLayout,
    importBoard,
    clearBoard,
    notify,
    selection,
  } = useBoard();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [clearing, setClearing] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const problems = schemaProblems(doc);
  const tables = allTables(doc);
  const errorCount = problems.filter(
    (issue) => issue.severity === "error",
  ).length;

  useEffect(() => {
    if (!clearing) return;
    const timer = window.setTimeout(() => setClearing(false), 3200);
    return () => window.clearTimeout(timer);
  }, [clearing]);

  useEffect(() => {
    if (importSignal <= 0) return;
    fileRef.current?.click();
  }, [importSignal]);

  const targetedDatabase =
    selection?.kind === "database"
      ? doc.databases.find((database) => database.id === selection.id)
      : selection?.kind === "table"
        ? (() => {
            const found = doc.databases.find((database) =>
              database.tables.some((table) => table.id === selection.id),
            );
            return found ?? doc.databases[0];
          })()
        : doc.databases[0];

  return (
    <>
      <header className="topbar">
      <button
        type="button"
        className="search-trigger"
        onClick={onSearch}
        data-anchor="search"
      >
        <Search size={14} />
        <span>Search tables, databases, actions…</span>
        <kbd>
          <span>Ctrl</span>K
        </kbd>
      </button>

      <div className="topbar-actions">
        <div className="tool-group">
          <button
            type="button"
            className="icon-btn"
            title="Undo (Ctrl+Z)"
            onClick={undo}
            disabled={!canUndo}
          >
            <Undo2 size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Redo (Ctrl+Shift+Z)"
            onClick={redo}
            disabled={!canRedo}
          >
            <Redo2 size={15} />
          </button>
        </div>

        <button
          type="button"
          className="tool-btn"
          data-anchor="add-table"
          onClick={() => {
            if (doc.databases.length === 0) {
              addDatabase("postgres");
              return;
            }
            addTable(targetedDatabase?.id ?? doc.databases[0].id);
          }}
          title="Add table (double-click canvas)"
        >
          <Plus size={14} />
          <span>Table</span>
        </button>

        <button
          type="button"
          className="tool-btn"
          onClick={runAutoLayout}
          disabled={tables.length === 0}
          title="Auto-arrange tables"
        >
          <LayoutGrid size={14} />
          <span>Arrange</span>
        </button>

        <button
          type="button"
          className={`tool-btn clear-btn ${clearing ? "is-confirming" : ""}`}
          onClick={() => {
            if (clearing) {
              clearBoard();
              setClearing(false);
            } else {
              setClearing(true);
            }
          }}
          disabled={tables.length === 0}
          title="Clear the board and remove every database and table"
        >
          <Trash2 size={14} />
          <span>{clearing ? "Confirm" : "Clear"}</span>
        </button>

        <button
          type="button"
          className={`tool-btn issues-btn ${errorCount > 0 ? "has-error" : ""}`}
          onClick={onToggleInspector}
          disabled={tables.length === 0}
          title="Schema checks"
        >
          <AlertTriangle size={14} />
          <span>{problems.length}</span>
        </button>

        <button
          type="button"
          className="tool-btn"
          onClick={() => setShareOpen(true)}
          disabled={tables.length === 0}
          title="Share a read-only link to this board"
        >
          <Share2 size={14} />
          <span>Share</span>
        </button>

        <button type="button" className="tool-btn primary" onClick={onExport}>
          <Download size={14} />
          <span>Export</span>
        </button>

        <button
          type="button"
          className="icon-btn"
          title="Import a board JSON"
          onClick={() => fileRef.current?.click()}
        >
          <FileUp size={15} />
        </button>

        <button
          type="button"
          className={`icon-btn ${inspectorOpen ? "is-active" : ""}`}
          title="Toggle inspector"
          onClick={onToggleInspector}
          disabled={tables.length === 0}
        >
          <PanelRight size={15} />
        </button>

        <button
          type="button"
          className="icon-btn"
          title="Keyboard shortcuts"
          onClick={onHelp}
        >
          <HelpCircle size={15} />
        </button>

        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="visually-hidden"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            try {
              importBoard(JSON.parse(await file.text()));
            } catch {
              notify("Could not import that JSON file");
            }
          }}
        />
      </div>
      </header>
      <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} />
    </>
  );
}
