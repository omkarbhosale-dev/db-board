"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Database, Sparkles, Table2 } from "lucide-react";
import { allTables, sampleDoc } from "@/lib/model";
import { useBoard } from "./BoardProvider";
import { Canvas } from "./Canvas";
import { CommandPalette } from "./CommandPalette";
import { ExportDialog } from "./ExportDialog";
import { HelpDialog } from "./HelpDialog";
import { Sidebar } from "./Sidebar";
import { Toolbar } from "./Toolbar";

export function BoardApp() {
  const {
    doc,
    selection,
    removeTable,
    duplicate,
    link,
    setLinking,
    select,
    addTable,
    addDatabase,
    resetDoc,
    undo,
    redo,
    toast,
  } = useBoard();

  const [exportOpen, setExportOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(
    () =>
      typeof window === "undefined" ||
      window.matchMedia("(min-width: 1180px)").matches,
  );
  const hadSelection = useRef(false);
  const tables = allTables(doc);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target !== null &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      const mod = event.ctrlKey || event.metaKey;

      if (event.key === "Escape") {
        setLinking(null);
        select(null);
        return;
      }

      if (exportOpen || paletteOpen || helpOpen) return;

      if (mod && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(true);
        return;
      }
      if ((event.key === "?" || (event.shiftKey && event.key === "/")) && !typing) {
        event.preventDefault();
        setHelpOpen(true);
        return;
      }
      if (typing) return;

      if (mod && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
        return;
      }
      if (mod && event.key.toLowerCase() === "d") {
        event.preventDefault();
        if (selection?.kind === "table") duplicate(selection.id);
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        if (!selection) return;
        event.preventDefault();
        if (selection.kind === "table") removeTable(selection.id);
        else if (selection.kind === "relation") link(selection.id, null);
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    exportOpen,
    paletteOpen,
    helpOpen,
    selection,
    duplicate,
    removeTable,
    link,
    redo,
    undo,
    setLinking,
    select,
  ]);

  useEffect(() => {
    if (selection) {
      hadSelection.current = true;
      setInspectorOpen(true);
      return;
    }
    if (!hadSelection.current) return;
    hadSelection.current = false;
    setInspectorOpen(false);
  }, [selection]);

  return (
    <main className={`app-shell ${inspectorOpen ? "inspector-open" : ""}`}>
      <Canvas
        inspectorOpen={inspectorOpen}
        onBackgroundClick={() => setInspectorOpen(false)}
      />
      <Toolbar
        onExport={() => setExportOpen(true)}
        onSearch={() => setPaletteOpen(true)}
        onHelp={() => setHelpOpen(true)}
        onToggleInspector={() => setInspectorOpen((open) => !open)}
        inspectorOpen={inspectorOpen}
      />
      <Sidebar
        open={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        onExport={() => setExportOpen(true)}
      />

      {tables.length === 0 ? (
        <div className="empty-board">
          <div className="empty-card">
            <span className="empty-icon">
              <Table2 size={20} />
            </span>
            <h2>An empty canvas</h2>
            <p>
              Sketch a schema, grow relations, then export migrations or an ER
              diagram. Your work stays in this browser.
            </p>
            <div className="empty-actions">
              <button
                type="button"
                className="wide-btn primary"
                onClick={() => {
                  if (doc.databases.length === 0) addDatabase("postgres");
                  else addTable(doc.databases[0].id);
                }}
              >
                <Table2 size={14} /> Add first table
              </button>
              <button
                type="button"
                className="wide-btn"
                onClick={() => resetDoc(sampleDoc())}
              >
                <Sparkles size={14} /> Load a demo schema
              </button>
            </div>
            <div className="empty-engines">
              <Database size={12} />
              PostgreSQL · MySQL · MongoDB · Cassandra · DynamoDB
            </div>
          </div>
        </div>
      ) : null}

      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} />
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onExport={() => setExportOpen(true)}
        onHelp={() => setHelpOpen(true)}
        onToggleInspector={() => setInspectorOpen((open) => !open)}
      />
      <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />

      {toast ? (
        <div className="toast" key={toast.id} role="status">
          <span className="toast-icon">
            <Check size={12} />
          </span>
          {toast.message}
        </div>
      ) : null}
    </main>
  );
}
