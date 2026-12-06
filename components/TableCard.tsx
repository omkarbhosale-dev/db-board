"use client";

import { useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Link2,
  Plus,
} from "lucide-react";
import type { Column, Database, Issue, Table } from "@/lib/types";
import { engineOf, typeLabel } from "@/lib/engines";
import { KEY_LABEL } from "@/lib/engines";
import { useBoard } from "./BoardProvider";

interface Props {
  database: Database;
  table: Table;
  selected: boolean;
  issues: Issue[];
  linkingColumnId: string | null;
  incoming: number;
  outgoing: number;
  onDragStart: (
    event: React.PointerEvent,
    tableId: string,
    origin: { x: number; y: number },
  ) => void;
}

export function TableCard({
  database,
  table,
  selected,
  issues,
  linkingColumnId,
  incoming,
  outgoing,
  onDragStart,
}: Props) {
  const {
    addColumn,
    link,
    select,
    setLinking,
    updateTable,
    updateColumn,
    selection,
  } = useBoard();
  const def = engineOf(database.engine);
  const errorCount = issues.filter((issue) => issue.severity === "error").length;
  const warningCount = issues.length - errorCount;
  const sourceColumn = linkingColumnId
    ? table.columns.find((column) => column.id === linkingColumnId)
    : null;
  const canBeTarget = Boolean(linkingColumnId) && def.supportsRefs;
  const [editing, setEditing] = useState<{
    columnId: string;
    field: "name" | "type";
  } | null>(null);
  const [editingName, setEditingName] = useState(false);
  const skipNameBlur = useRef(false);
  const skipTableNameBlur = useRef(false);

  const commitTableName = (value: string) => {
    skipTableNameBlur.current = true;
    const name = value.trim();
    if (name && name !== table.name) updateTable(table.id, { name });
    setEditingName(false);
  };

  const beginNameEdit = (column: Column) => {
    skipNameBlur.current = false;
    setEditing({ columnId: column.id, field: "name" });
  };

  const finishNameEdit = (
    column: Column,
    value: string,
    next: "type" | null,
  ) => {
    skipNameBlur.current = true;
    const name = value.trim();
    if (name !== column.name) {
      updateColumn(table.id, column.id, { name });
    }
    setEditing(next ? { columnId: column.id, field: "type" } : null);
  };

  return (
    <article
      className={[
        "table-card",
        selected ? "is-selected" : "",
        errorCount > 0 ? "has-errors" : "",
        linkingColumnId ? "is-linking" : "",
        table.collapsed ? "is-collapsed" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={{
        left: table.x,
        top: table.y,
        width: 356,
        ["--tint" as string]: table.color || def.color,
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={() => select({ kind: "table", id: table.id })}
    >
      <header
        className="table-head"
        onPointerDown={(event) => {
          if ((event.target as HTMLElement).closest("button, input")) return;
          onDragStart(event, table.id, { x: table.x, y: table.y });
        }}
        onDoubleClick={(event) => {
          event.stopPropagation();
          select({ kind: "table", id: table.id });
        }}
      >
        <span className="engine-glyph" aria-hidden="true">
          {def.label.slice(0, 1)}
        </span>
        <span className="table-head-copy">
          {editingName ? (
            <input
              className="table-name-input"
              defaultValue={table.name}
              placeholder={`unnamed ${def.tableLabel}`}
              autoFocus
              spellCheck={false}
              aria-label="Table name"
              onFocus={(event) => event.currentTarget.select()}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
              onDoubleClick={(event) => event.stopPropagation()}
              onBlur={(event) => {
                if (skipTableNameBlur.current) {
                  skipTableNameBlur.current = false;
                  return;
                }
                commitTableName(event.currentTarget.value);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  commitTableName(event.currentTarget.value);
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  skipTableNameBlur.current = true;
                  setEditingName(false);
                }
              }}
            />
          ) : (
            <button
              type="button"
              className="table-name table-name-btn"
              title="Click to open, double-click to rename"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                select({ kind: "table", id: table.id });
              }}
              onDoubleClick={(event) => {
                event.stopPropagation();
                skipTableNameBlur.current = false;
                setEditingName(true);
              }}
            >
              {table.name || "unnamed"}
            </button>
          )}
          <span className="table-sub">
            {def.label} · {table.columns.length}{" "}
            {table.columns.length === 1 ? def.columnLabel : def.columnLabelPlural}
          </span>
        </span>
        {errorCount + warningCount > 0 ? (
          <span
            className={`issue-pip ${errorCount > 0 ? "is-error" : "is-warning"}`}
            title={issues.map((issue) => issue.message).join("\n")}
          >
            <AlertTriangle size={12} />
            {errorCount + warningCount}
          </span>
        ) : null}
        <button
          type="button"
          className="icon-btn tiny table-collapse"
          title={table.collapsed ? "Expand table" : "Collapse table"}
          onClick={(event) => {
            event.stopPropagation();
            updateTable(table.id, { collapsed: !table.collapsed });
          }}
        >
          {table.collapsed ? (
            <ChevronRight size={14} />
          ) : (
            <ChevronDown size={14} />
          )}
        </button>
      </header>

      {table.collapsed ? null : (
        <>
          <div className="table-rows">
            {table.columns.length === 0 ? (
              <div className="table-empty">No {def.columnLabelPlural} yet</div>
            ) : (
              table.columns.map((column) => {
                const key = column.key ? KEY_LABEL[column.key] : null;
                const selectedRelation =
                  selection?.kind === "relation" && selection.id === column.id;
                const selectedColumn =
                  selection?.kind === "column" && selection.id === column.id;
                const linkSource = linkingColumnId === column.id;
                const isTarget =
                  canBeTarget && linkingColumnId !== column.id;
                const rowIssues = issues.filter(
                  (issue) => issue.columnId === column.id,
                );
                const refTarget = column.ref
                  ? (() => {
                      for (const other of database.tables) {
                        const target = other.columns.find(
                          (entry) => entry.id === column.ref,
                        );
                        if (target)
                          return { table: other, column: target };
                      }
                      return null;
                    })()
                  : null;
                return (
                  <div
                    key={column.id}
                    className={[
                      "col-row",
                      key ? `key-${column.key}` : "",
                      selectedRelation ? "is-relation" : "",
                      selectedColumn ? "is-column-selected" : "",
                      linkSource ? "is-link-source" : "",
                      isTarget ? "is-link-target" : "",
                      column.ref ? "has-ref" : "",
                      rowIssues.some((issue) => issue.severity === "error")
                        ? "has-error"
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    style={{ top: undefined }}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (canBeTarget && linkingColumnId) {
                        link(linkingColumnId, column.id);
                        return;
                      }
                      select(
                        column.ref
                          ? { kind: "relation", id: column.id }
                          : { kind: "table", id: table.id },
                      );
                    }}
                  >
                    <span
                      className={`row-key ${key ? `k-${column.key}` : ""}`}
                      title={key?.long}
                    >
                      {key?.short ?? ""}
                    </span>
                    {editing?.columnId === column.id &&
                    editing.field === "name" ? (
                      <input
                        className="row-edit-input"
                        defaultValue={column.name}
                        placeholder="column name"
                        autoFocus
                        spellCheck={false}
                        onFocus={(event) => event.currentTarget.select()}
                        onClick={(event) => event.stopPropagation()}
                        onPointerDown={(event) => event.stopPropagation()}
                        onBlur={(event) => {
                          if (skipNameBlur.current) return;
                          finishNameEdit(column, event.currentTarget.value, null);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            finishNameEdit(
                              column,
                              event.currentTarget.value,
                              null,
                            );
                          } else if (event.key === "Tab") {
                            event.preventDefault();
                            finishNameEdit(
                              column,
                              event.currentTarget.value,
                              "type",
                            );
                          } else if (event.key === "Escape") {
                            event.preventDefault();
                            skipNameBlur.current = true;
                            setEditing(null);
                          }
                        }}
                      />
                    ) : (
                      <button
                        type="button"
                        className="row-name row-name-btn"
                        title="Click to open, double-click to rename"
                        onClick={(event) => {
                          if (linkingColumnId) return;
                          event.stopPropagation();
                          select({ kind: "column", id: column.id });
                        }}
                        onDoubleClick={(event) => {
                          if (linkingColumnId) return;
                          event.stopPropagation();
                          beginNameEdit(column);
                        }}
                      >
                        {column.name || <em>unnamed</em>}
                      </button>
                    )}
                    {column.unique ? (
                      <span className="row-flag" title="Unique">
                        U
                      </span>
                    ) : null}
                    {editing?.columnId === column.id &&
                    editing.field === "type" ? (
                      <select
                        className="row-type-select"
                        value={column.type}
                        autoFocus
                        onClick={(event) => event.stopPropagation()}
                        onPointerDown={(event) => event.stopPropagation()}
                        onChange={(event) => {
                          updateColumn(table.id, column.id, {
                            type: event.target.value,
                          });
                          setEditing(null);
                        }}
                        onBlur={() => setEditing(null)}
                        onKeyDown={(event) => {
                          if (event.key === "Escape") {
                            event.preventDefault();
                            setEditing(null);
                          }
                        }}
                      >
                        {def.types.some((type) => type.name === column.type)
                          ? null
                          : (
                              <option value={column.type}>
                                {column.type} (custom)
                              </option>
                            )}
                        {def.types.map((type) => (
                          <option key={type.name} value={type.name}>
                            {type.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <button
                        type="button"
                        className="row-type row-type-btn"
                        title="Click to change type"
                        onClick={(event) => {
                          if (linkingColumnId) return;
                          event.stopPropagation();
                          setEditing({ columnId: column.id, field: "type" });
                        }}
                      >
                        {typeLabel(database.engine, column.type, column.length)}
                      </button>
                    )}
                    {!linkingColumnId && (refTarget || column.ref) ? (
                      <button
                        type="button"
                        className={`row-fk ${refTarget ? "" : "is-broken"}`}
                        title={
                          refTarget
                            ? `Foreign key → ${refTarget.table.name}.${refTarget.column.name}`
                            : "Unresolved foreign key"
                        }
                        onClick={(event) => {
                          event.stopPropagation();
                          select({ kind: "relation", id: column.id });
                        }}
                        onPointerDown={(event) => event.stopPropagation()}
                      >
                        FK
                      </button>
                    ) : null}
                    {column.nullable && !key ? (
                      <span className="row-null" title={def.nullableLabel}>
                        null
                      </span>
                    ) : null}
                    {rowIssues.length > 0 ? (
                      <span
                        className={`row-warn ${
                          rowIssues.some((issue) => issue.severity === "error")
                            ? "is-error"
                            : ""
                        }`}
                        title={rowIssues.map((issue) => issue.message).join("\n")}
                      >
                        <AlertTriangle size={11} />
                      </span>
                    ) : null}
                    {def.supportsRefs && !canBeTarget && !linkingColumnId ? (
                      <button
                        type="button"
                        className="row-link"
                        title={`Link ${column.name || "column"} to another column`}
                        onClick={(event) => {
                          event.stopPropagation();
                          setLinking(column.id);
                        }}
                      >
                        <Link2 size={12} />
                      </button>
                    ) : null}
                    {isTarget ? (
                      <span className="row-link-ready" aria-hidden="true">
                        <Link2 size={12} />
                      </span>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
          <footer className="table-foot">
            <button
              type="button"
              className="foot-add"
              onClick={(event) => {
                event.stopPropagation();
                const columnId = addColumn(table.id);
                skipNameBlur.current = false;
                setEditing({ columnId, field: "name" });
              }}
            >
              <Plus size={12} />
              {def.columnLabel}
            </button>
            <span className="foot-counts">
              {outgoing > 0 ? <span title="Outgoing references">{outgoing} out</span> : null}
              {incoming > 0 ? <span title="Incoming references">{incoming} in</span> : null}
              {outgoing === 0 && incoming === 0 ? (
                <span className="muted">No refs</span>
              ) : null}
            </span>
          </footer>
        </>
      )}

      {sourceColumn ? (
        <div className="linking-tip">
          <span>
            Link <strong>{sourceColumn.name || "column"}</strong> — pick a target
            column
          </span>
          <button
            type="button"
            className="icon-btn tiny"
            title="Cancel linking"
            onClick={(event) => {
              event.stopPropagation();
              setLinking(null);
            }}
          >
            Esc
          </button>
        </div>
      ) : null}
    </article>
  );
}
