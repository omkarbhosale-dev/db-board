"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CornerDownLeft,
  Database as DatabaseIcon,
  Download,
  HelpCircle,
  LayoutGrid,
  PanelRight,
  Plus,
  Search,
  Table2,
} from "lucide-react";
import { ENGINE_IDS, ENGINES } from "@/lib/engines";
import { allTables, findDatabase } from "@/lib/model";
import { useBoard } from "./BoardProvider";

interface Props {
  open: boolean;
  onClose: () => void;
  onExport: () => void;
  onHelp: () => void;
  onToggleInspector: () => void;
}

interface PaletteItem {
  id: string;
  group: "Jump to" | "Actions";
  label: string;
  sub: string;
  color?: string;
  icon: "table" | "database" | "action" | "engine";
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onExport,
  onHelp,
  onToggleInspector,
}: Props) {
  const {
    doc,
    select,
    addTable,
    addDatabase,
    runAutoLayout,
    selection,
    setLinking,
  } = useBoard();
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setCursor(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  const targeted =
    selection?.kind === "database"
      ? findDatabase(doc, selection.id)
      : selection?.kind === "table"
        ? (() => {
            const database = doc.databases.find((entry) =>
              entry.tables.some((table) => table.id === selection.id),
            );
            return database ?? doc.databases[0];
          })()
        : doc.databases[0];

  const items = useMemo<PaletteItem[]>(() => {
    const tables = allTables(doc).map(({ database, table }) => ({
      id: `table-${table.id}`,
      group: "Jump to" as const,
      label: table.name || "unnamed table",
      sub: `${database.name} · ${ENGINES[database.engine].label} · ${table.columns.length} columns`,
      color: table.color || ENGINES[database.engine].color,
      icon: "table" as const,
      run: () => select({ kind: "table", id: table.id }),
    }));
    const databases = doc.databases.map((database) => ({
      id: `db-${database.id}`,
      group: "Jump to" as const,
      label: database.name,
      sub: `${ENGINES[database.engine].label} · ${database.tables.length} tables`,
      color: ENGINES[database.engine].color,
      icon: "database" as const,
      run: () => select({ kind: "database", id: database.id }),
    }));
    const actions: PaletteItem[] = [
      {
        id: "action-add-table",
        group: "Actions",
        label: "Add table",
        sub: targeted ? `to ${targeted.name}` : "create a database first",
        icon: "action",
        run: () => {
          if (doc.databases.length === 0) addDatabase("postgres");
          else addTable(targeted?.id ?? doc.databases[0].id);
        },
      },
      ...ENGINE_IDS.map((engine) => ({
        id: `action-add-${engine}`,
        group: "Actions" as const,
        label: `Add ${ENGINES[engine].label} database`,
        sub: ENGINES[engine].family,
        color: ENGINES[engine].color,
        icon: "engine" as const,
        run: () => addDatabase(engine),
      })),
      {
        id: "action-arrange",
        group: "Actions",
        label: "Auto-arrange tables",
        sub: "Layered layout that follows references",
        icon: "action",
        run: runAutoLayout,
      },
      {
        id: "action-export",
        group: "Actions",
        label: "Export schema",
        sub: "SQL, Mongo, CQL, DynamoDB or Mermaid",
        icon: "action",
        run: onExport,
      },
      {
        id: "action-inspector",
        group: "Actions",
        label: "Toggle inspector",
        sub: "Show or hide the side panel",
        icon: "action",
        run: onToggleInspector,
      },
      {
        id: "action-help",
        group: "Actions",
        label: "Keyboard shortcuts",
        sub: "Learn the fast paths",
        icon: "action",
        run: onHelp,
      },
    ];
    return [...tables, ...databases, ...actions];
  }, [
    doc,
    targeted,
    select,
    addDatabase,
    addTable,
    runAutoLayout,
    onExport,
    onToggleInspector,
    onHelp,
  ]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(needle) ||
        item.sub.toLowerCase().includes(needle),
    );
  }, [items, query]);

  useEffect(() => {
    setCursor((current) =>
      filtered.length === 0 ? 0 : Math.min(current, filtered.length - 1),
    );
  }, [filtered.length]);

  if (!open) return null;

  const run = (item: PaletteItem) => {
    onClose();
    setLinking(null);
    item.run();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setCursor((current) => (current + 1) % Math.max(filtered.length, 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setCursor(
        (current) =>
          (current - 1 + filtered.length) % Math.max(filtered.length, 1),
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = filtered[cursor];
      if (item) run(item);
    } else if (event.key === "Escape") {
      onClose();
    }
  };

  let running = 0;
  const groups = ["Jump to", "Actions"] as const;

  return (
    <div className="modal-backdrop palette-backdrop" onPointerDown={onClose}>
      <div
        className="palette"
        onPointerDown={(event) => event.stopPropagation()}
        role="dialog"
        aria-label="Command palette"
      >
        <div className="palette-input">
          <Search size={16} />
          <input
            ref={inputRef}
            value={query}
            placeholder="Search tables, databases or actions…"
            onChange={(event) => {
              setQuery(event.target.value);
              setCursor(0);
            }}
            onKeyDown={onKeyDown}
            aria-label="Search"
          />
          <kbd>Esc</kbd>
        </div>
        <div className="palette-results">
          {filtered.length === 0 ? (
            <div className="palette-empty">No matches for “{query}”.</div>
          ) : (
            groups.map((group) => {
              const groupItems = filtered.filter((item) => item.group === group);
              if (groupItems.length === 0) return null;
              return (
                <div key={group} className="palette-group">
                  <div className="palette-group-title">{group}</div>
                  {groupItems.map((item) => {
                    const index = running++;
                    return (
                      <button
                        type="button"
                        key={item.id}
                        className={`palette-row ${
                          index === cursor ? "is-active" : ""
                        }`}
                        onPointerEnter={() => setCursor(index)}
                        onClick={() => run(item)}
                      >
                        <span
                          className="palette-icon"
                          style={
                            item.color
                              ? { ["--engine" as string]: item.color }
                              : undefined
                          }
                        >
                          {item.icon === "table" ? (
                            <Table2 size={13} />
                          ) : item.icon === "database" ? (
                            <DatabaseIcon size={13} />
                          ) : item.icon === "engine" ? (
                            <Plus size={13} />
                          ) : item.id === "action-export" ? (
                            <Download size={13} />
                          ) : item.id === "action-inspector" ? (
                            <PanelRight size={13} />
                          ) : item.id === "action-help" ? (
                            <HelpCircle size={13} />
                          ) : item.id === "action-arrange" ? (
                            <LayoutGrid size={13} />
                          ) : (
                            <Plus size={13} />
                          )}
                        </span>
                        <span className="palette-copy">
                          <strong>{item.label}</strong>
                          <em>{item.sub}</em>
                        </span>
                        {index === cursor ? (
                          <CornerDownLeft size={13} className="muted" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
        <footer className="palette-foot">
          <span>
            <ArrowUp size={11} />
            <ArrowDown size={11} /> navigate
          </span>
          <span>
            <CornerDownLeft size={11} /> run
          </span>
          <span>
            <kbd>Esc</kbd> close
          </span>
        </footer>
      </div>
    </div>
  );
}
