"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { allTables } from "@/lib/model";
import { useBoard } from "./BoardProvider";
import { Canvas } from "./Canvas";
import { CommandPalette } from "./CommandPalette";
import { ExportDialog } from "./ExportDialog";
import { HelpDialog } from "./HelpDialog";
import { Sidebar } from "./Sidebar";
import { Toolbar } from "./Toolbar";
import { WelcomeScreen } from "./WelcomeScreen";

export function BoardApp() {
  const {
    doc,
    selection,
    removeTable,
    duplicate,
    link,
    setLinking,
    select,
    undo,
    redo,
    toast,
  } = useBoard();

  const [exportOpen, setExportOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [importSignal, setImportSignal] = useState(0);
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
      if (mod && event.key.toLowerCase() === "o") {
        event.preventDefault();
        setImportSignal((signal) => signal + 1);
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

  const empty = tables.length === 0;
  const panelOpen = inspectorOpen && !empty;

  return (
    <main className={`app-shell ${panelOpen ? "inspector-open" : ""}`}>
      <Canvas
        inspectorOpen={panelOpen}
        onBackgroundClick={() => setInspectorOpen(false)}
      />
      <Toolbar
        onExport={() => setExportOpen(true)}
        onSearch={() => setPaletteOpen(true)}
        onHelp={() => setHelpOpen(true)}
        onToggleInspector={() => setInspectorOpen((open) => !open)}
        inspectorOpen={panelOpen}
        importSignal={importSignal}
      />
      {empty ? null : (
        <Sidebar
          open={panelOpen}
          onClose={() => setInspectorOpen(false)}
          onExport={() => setExportOpen(true)}
        />
      )}

      {empty ? (
        <WelcomeScreen
          onOpen={() => setImportSignal((signal) => signal + 1)}
          onHelp={() => setHelpOpen(true)}
        />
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
