"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import type { Database, Table } from "@/lib/types";
import { engineOf, KEY_LABEL, typeLabel } from "@/lib/engines";

interface Props {
  database: Database;
  table: Table;
  selected: boolean;
  incoming: number;
  outgoing: number;
  onSelect: () => void;
}

/** Presentational, read-only version of a table card for shared boards. */
export function SharedTableCard({
  database,
  table,
  selected,
  incoming,
  outgoing,
  onSelect,
}: Props) {
  const def = engineOf(database.engine);

  return (
    <article
      className={[
        "table-card",
        selected ? "is-selected" : "",
        "is-readonly",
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
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
    >
      <header className="table-head">
        <span className="engine-glyph" aria-hidden="true">
          {def.label.slice(0, 1)}
        </span>
        <span className="table-head-copy">
          <span className="table-name">{table.name || "unnamed"}</span>
          <span className="table-sub">
            {def.label} · {table.columns.length}{" "}
            {table.columns.length === 1 ? def.columnLabel : def.columnLabelPlural}
          </span>
        </span>
        <span
          className="icon-btn tiny table-collapse is-static"
          aria-hidden="true"
        >
          {table.collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
        </span>
      </header>

      <div className="table-rows">
        {table.columns.length === 0 ? (
          <div className="table-empty">No {def.columnLabelPlural}</div>
        ) : (
          table.columns.map((column) => {
            const key = column.key ? KEY_LABEL[column.key] : null;
            const refTarget = column.ref
              ? (() => {
                  for (const other of database.tables) {
                    const target = other.columns.find(
                      (entry) => entry.id === column.ref,
                    );
                    if (target) return { table: other, column: target };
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
                  column.ref ? "has-ref" : "",
                  "is-static",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span
                  className={`row-key ${key ? `k-${column.key}` : ""}`}
                  title={key?.long}
                >
                  {key?.short ?? ""}
                </span>
                <span className="row-name" title={column.name}>
                  {column.name || <em>unnamed</em>}
                </span>
                {column.unique ? (
                  <span className="row-flag" title="Unique">
                    U
                  </span>
                ) : null}
                <span className="row-type">
                  {typeLabel(database.engine, column.type, column.length)}
                </span>
                {refTarget || column.ref ? (
                  <span
                    className={`row-fk ${refTarget ? "" : "is-broken"}`}
                    title={
                      refTarget
                        ? `Foreign key → ${refTarget.table.name}.${refTarget.column.name}`
                        : "Unresolved foreign key"
                    }
                  >
                    FK
                  </span>
                ) : null}
                {column.nullable && !key ? (
                  <span className="row-null" title={def.nullableLabel}>
                    null
                  </span>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      <footer className="table-foot">
        <span className="foot-add is-static">
          {table.columns.length}{" "}
          {table.columns.length === 1 ? def.columnLabel : def.columnLabelPlural}
        </span>
        <span className="foot-counts">
          {outgoing > 0 ? (
            <span title="Outgoing references">{outgoing} out</span>
          ) : null}
          {incoming > 0 ? (
            <span title="Incoming references">{incoming} in</span>
          ) : null}
          {outgoing === 0 && incoming === 0 ? (
            <span className="muted">No refs</span>
          ) : null}
        </span>
      </footer>
    </article>
  );
}
