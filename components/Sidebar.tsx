"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Database as DatabaseIcon,
  Download,
  GitBranch,
  KeyRound,
  LayoutGrid,
  Link2,
  Plus,
  Table2,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import type {
  Column,
  Database,
  EngineId,
  Issue,
  KeyKind,
  RefAction,
  Table,
} from "@/lib/types";
import {
  ENGINE_IDS,
  ENGINES,
  KEY_LABEL,
  engineOf,
  typeKind,
  typeLabel,
} from "@/lib/engines";
import {
  allRelations,
  countByDatabase,
  findColumn,
  findDatabase,
  findTable,
  freshName,
  schemaProblems,
  tableDisplayName,
  totalStats,
} from "@/lib/model";
import { TABLE_TINTS } from "@/lib/model";
import { useBoard } from "./BoardProvider";

const REF_ACTIONS: RefAction[] = [
  "no action",
  "restrict",
  "cascade",
  "set null",
  "set default",
];

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  onExport: () => void;
}

export function Sidebar({ open, onClose, onExport }: SidebarProps) {
  const board = useBoard();
  const { doc, selection, select } = board;
  const table =
    selection?.kind === "table" ? findTable(doc, selection.id) : null;
  const column =
    selection?.kind === "column" ? findColumn(doc, selection.id) : null;
  const database =
    selection?.kind === "database"
      ? findDatabase(doc, selection.id)
      : null;
  const relation =
    selection?.kind === "relation" ? findColumn(doc, selection.id) : null;
  const activeTable =
    table ??
    (column ? { database: column.database, table: column.table } : null);

  return (
    <aside className={`inspector ${open ? "is-open" : ""}`}>
      <header className="inspector-head">
        <div className="inspector-crumb">
          <span className="inspector-mark">
            <LayoutGrid size={13} />
          </span>
          <span className="inspector-crumb-text">
            {activeTable
              ? activeTable.database.name
              : database
                ? "Database"
                : relation
                  ? relation.database.name
                  : "Board"}
          </span>
          <ChevronRight size={12} className="crumb-sep" />
          <strong>
            {column
              ? `${column.table.name || "unnamed"}.${column.column.name || "unnamed"}`
              : table
                ? table.table.name || "unnamed table"
                : database
                  ? database.name
                  : relation
                    ? `${relation.table.name}.${relation.column.name}`
                    : "Overview"}
          </strong>
        </div>
        <button
          type="button"
          className="icon-btn inspector-close"
          onClick={onClose}
          title="Hide inspector"
        >
          <X size={15} />
        </button>
      </header>
      <div className="inspector-scroll">
        {activeTable ? (
          <TableInspector
            key={activeTable.table.id}
            database={activeTable.database}
            table={activeTable.table}
            focusColumnId={column?.column.id}
          />
        ) : relation ? (
          <RelationInspector
            database={relation.database}
            table={relation.table}
            column={relation.column}
          />
        ) : database ? (
          <DatabaseInspector database={database} />
        ) : (
          <BoardOverview onExport={onExport} />
        )}
      </div>
      <footer className="inspector-foot">
        <span className="foot-brand">
          <span className="foot-dot" />
          Schema Board
        </span>
        <span className="foot-hint">Saved locally</span>
      </footer>
    </aside>
  );
}

function Section({
  title,
  badge,
  action,
  children,
}: {
  title: string;
  badge?: string | number;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="panel-section">
      <header className="section-head">
        <h3>
          {title}
          {badge !== undefined ? <span className="section-badge">{badge}</span> : null}
        </h3>
        {action}
      </header>
      {children}
    </section>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="field">
      <span className="field-label">
        {label}
        {hint ? <em>{hint}</em> : null}
      </span>
      {children}
    </label>
  );
}

function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={`switch-row ${checked ? "is-on" : ""}`}
      onClick={() => !disabled && onChange(!checked)}
      disabled={disabled}
    >
      <span className={`switch ${checked ? "is-on" : ""}`}>
        <span />
      </span>
      {label}
    </button>
  );
}

function DeleteButton({
  label,
  confirmLabel,
  onDelete,
}: {
  label: string;
  confirmLabel: string;
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const timer = window.setTimeout(() => setConfirming(false), 3200);
    return () => window.clearTimeout(timer);
  }, [confirming]);
  return (
    <button
      type="button"
      className={`danger-btn ${confirming ? "is-confirming" : ""}`}
      onClick={() => {
        if (confirming) onDelete();
        else setConfirming(true);
      }}
    >
      <Trash2 size={13} />
      {confirming ? confirmLabel : label}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Board overview                                                      */
/* ------------------------------------------------------------------ */

function BoardOverview({ onExport }: { onExport: () => void }) {
  const {
    doc,
    addDatabase,
    setBoardName,
    runAutoLayout,
    clearBoard,
    select,
  } = useBoard();
  const stats = totalStats(doc);
  const problems = useMemo(() => schemaProblems(doc), [doc]);
  const [clearing, setClearing] = useState(false);

  return (
    <>
      <div className="panel-hero">
        <div className="hero-eyebrow">Workspace</div>
        <input
          className="hero-input"
          value={doc.name}
          aria-label="Board name"
          onChange={(event) => setBoardName(event.target.value)}
          placeholder="Untitled schema"
        />
        <p className="hero-sub">
          Design the shape of a database before you write a migration. Every
          table, key and reference lives in your browser.
        </p>
        <div className="stat-grid">
          <div>
            <strong>{stats.databases}</strong>
            <span>databases</span>
          </div>
          <div>
            <strong>{stats.tables}</strong>
            <span>tables</span>
          </div>
          <div>
            <strong>{stats.columns}</strong>
            <span>columns</span>
          </div>
          <div>
            <strong>{stats.relations}</strong>
            <span>relations</span>
          </div>
        </div>
      </div>

      <Section title="Databases" badge={doc.databases.length}>
        <div className="database-list">
          {doc.databases.map((database) => {
            const def = engineOf(database.engine);
            const counts = countByDatabase(database);
            return (
              <button
                type="button"
                key={database.id}
                className="database-row"
                onClick={() => select({ kind: "database", id: database.id })}
              >
                <span
                  className="engine-badge"
                  style={{ ["--engine" as string]: def.color }}
                >
                  {def.label.slice(0, 1)}
                </span>
                <span className="database-copy">
                  <strong>{database.name}</strong>
                  <em>
                    {def.label} · {counts.tables} {def.tableLabelPlural}
                  </em>
                </span>
                <ChevronRight size={14} className="muted" />
              </button>
            );
          })}
        </div>
        <div className="engine-add-grid">
          {ENGINE_IDS.map((engine) => {
            const def = ENGINES[engine];
            return (
              <button
                type="button"
                key={engine}
                className="engine-add"
                style={{ ["--engine" as string]: def.color }}
                onClick={() => addDatabase(engine)}
                title={`Add a ${def.label} database`}
              >
                <span>{def.label.slice(0, 1)}</span>
                {def.label}
              </button>
            );
          })}
        </div>
      </Section>

      <Section
        title="Schema checks"
        badge={problems.length}
        action={
          problems.length === 0 ? (
            <span className="section-ok">
              <Check size={12} /> clean
            </span>
          ) : undefined
        }
      >
        {problems.length === 0 ? (
          <div className="empty-note">
            <Check size={14} />
            Every key, name and reference checks out.
          </div>
        ) : (
          <div className="issue-list">
            {problems.slice(0, 9).map((issue) => (
              <IssueRow key={issue.id} issue={issue} />
            ))}
            {problems.length > 9 ? (
              <div className="issue-more">+{problems.length - 9} more</div>
            ) : null}
          </div>
        )}
      </Section>

      <Section title="Actions">
        <div className="action-stack">
          <button type="button" className="wide-btn" onClick={runAutoLayout}>
            <LayoutGrid size={14} />
            Auto-arrange tables
          </button>
          <button type="button" className="wide-btn" onClick={onExport}>
            <Download size={14} />
            Export SQL, code & diagram
          </button>
          <button
            type="button"
            className={`wide-btn ${clearing ? "danger" : ""}`}
            onClick={() => {
              if (clearing) {
                clearBoard();
                setClearing(false);
              } else {
                setClearing(true);
              }
            }}
          >
            <Trash2 size={14} />
            {clearing ? "Tap again to clear everything" : "Clear board"}
          </button>
        </div>
      </Section>
    </>
  );
}

function IssueRow({ issue }: { issue: Issue }) {
  const { doc, select } = useBoard();
  const table = issue.tableId ? findTable(doc, issue.tableId) : null;
  const database = issue.databaseId
    ? findDatabase(doc, issue.databaseId)
    : null;
  const location = table
    ? `${table.table.name || "unnamed"}${
        issue.columnId
          ? `.${
              table.table.columns.find((column) => column.id === issue.columnId)
                ?.name || "?"
            }`
          : ""
      }`
    : database?.name ?? "Board";
  return (
    <button
      type="button"
      className={`issue-row ${issue.severity}`}
      onClick={() => {
        if (issue.tableId) select({ kind: "table", id: issue.tableId });
        else if (issue.databaseId)
          select({ kind: "database", id: issue.databaseId });
      }}
    >
      <span className="issue-icon">
        <AlertTriangle size={12} />
      </span>
      <span className="issue-copy">
        <strong>{location}</strong>
        <span>{issue.message}</span>
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Database inspector                                                  */
/* ------------------------------------------------------------------ */

function DatabaseInspector({ database }: { database: Database }) {
  const {
    doc,
    updateDatabase,
    changeEngine,
    addTable,
    removeDatabase,
    select,
  } = useBoard();
  const def = engineOf(database.engine);
  const counts = countByDatabase(database);
  const problems = schemaProblems(doc).filter(
    (issue) => issue.databaseId === database.id,
  );

  return (
    <>
      <div className="panel-hero compact">
        <div className="hero-eyebrow">
          <DatabaseIcon size={12} /> Database
        </div>
        <input
          className="hero-input"
          value={database.name}
          aria-label="Database name"
          onChange={(event) =>
            updateDatabase(database.id, { name: event.target.value })
          }
        />
        <div className="database-facts">
          <span>
            <strong>{counts.tables}</strong> {def.tableLabelPlural}
          </span>
          <span>
            <strong>{counts.columns}</strong> {def.columnLabelPlural}
          </span>
          <span>
            <strong>{counts.relations}</strong> refs
          </span>
        </div>
      </div>

      <Section title="Engine">
        <div className="engine-picker">
          {ENGINE_IDS.map((engine) => {
            const engineDef = ENGINES[engine];
            return (
              <button
                type="button"
                key={engine}
                className={`engine-option ${
                  database.engine === engine ? "is-active" : ""
                }`}
                style={{ ["--engine" as string]: engineDef.color }}
                onClick={() => changeEngine(database.id, engine)}
              >
                <span className="engine-option-mark">
                  {engineDef.label.slice(0, 1)}
                </span>
                <span>
                  <strong>{engineDef.label}</strong>
                  <em>{engineDef.family}</em>
                </span>
              </button>
            );
          })}
        </div>
        <p className="panel-note">
          Changing the engine converts column types and drops unsupported keys,
          references and unique constraints.
        </p>
      </Section>

      <Section
        title={def.tableLabelPlural[0].toUpperCase() + def.tableLabelPlural.slice(1)}
        badge={database.tables.length}
        action={
          <button
            type="button"
            className="mini-action"
            onClick={() => addTable(database.id)}
          >
            <Plus size={12} /> Add
          </button>
        }
      >
        <div className="table-list">
          {database.tables.length === 0 ? (
            <div className="empty-note">
              No {def.tableLabelPlural} yet. Add one to start sketching.
            </div>
          ) : (
            database.tables.map((table) => (
              <button
                type="button"
                key={table.id}
                className="table-list-row"
                onClick={() => select({ kind: "table", id: table.id })}
              >
                <span
                  className="table-tint"
                  style={{ background: table.color || def.color }}
                />
                <span className="table-list-copy">
                  <strong>{table.name || "unnamed"}</strong>
                  <em>
                    {table.columns.length} {def.columnLabelPlural} ·{" "}
                    {table.columns.filter((column) => column.ref).length} refs
                  </em>
                </span>
                <ChevronRight size={13} className="muted" />
              </button>
            ))
          )}
        </div>
      </Section>

      {problems.length > 0 ? (
        <Section title="Checks" badge={problems.length}>
          <div className="issue-list">
            {problems.map((issue) => (
              <IssueRow key={issue.id} issue={issue} />
            ))}
          </div>
        </Section>
      ) : null}

      <Section title="Danger zone">
        <DeleteButton
          label="Delete database"
          confirmLabel={`Delete ${database.name}?`}
          onDelete={() => removeDatabase(database.id)}
        />
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Table inspector                                                     */
/* ------------------------------------------------------------------ */

function TableInspector({
  database,
  table,
  focusColumnId,
}: {
  database: Database;
  table: Table;
  focusColumnId?: string;
}) {
  const {
    doc,
    updateTable,
    addColumn,
    removeTable,
    duplicate,
    select,
    removeUniqueGroup,
    addUniqueGroup,
    toggleUniqueColumn,
  } = useBoard();
  const def = engineOf(database.engine);
  const [openColumn, setOpenColumn] = useState<string | null>(
    focusColumnId ?? null,
  );
  const focusColumnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (focusColumnId) setOpenColumn(focusColumnId);
  }, [focusColumnId]);

  useEffect(() => {
    if (!focusColumnId || openColumn !== focusColumnId) return;
    focusColumnRef.current?.scrollIntoView({ block: "nearest" });
  }, [focusColumnId, openColumn]);
  const relations = allRelations(doc);
  const outgoing = relations.filter(
    (relation) => relation.source.table.id === table.id,
  );
  const incoming = relations.filter(
    (relation) => relation.target?.table.id === table.id,
  );
  const problems = schemaProblems(doc).filter(
    (issue) => issue.tableId === table.id,
  );

  return (
    <>
      <div className="panel-hero compact">
        <div className="hero-eyebrow">
          <Table2 size={12} /> {def.tableLabel}
        </div>
        <input
          className="hero-input"
          value={table.name}
          aria-label="Table name"
          placeholder={`unnamed ${def.tableLabel}`}
          onChange={(event) =>
            updateTable(table.id, { name: event.target.value })
          }
        />
        <div className="hero-meta-row">
          <button
            type="button"
            className="entity-link"
            onClick={() => select({ kind: "database", id: database.id })}
          >
            <span
              className="engine-badge small"
              style={{ ["--engine" as string]: def.color }}
            >
              {def.label.slice(0, 1)}
            </span>
            {database.name}
          </button>
          <span className="muted">
            {table.columns.length} {def.columnLabelPlural}
          </span>
        </div>
      </div>

      <Section
        title={def.columnLabelPlural[0].toUpperCase() + def.columnLabelPlural.slice(1)}
        badge={table.columns.length}
        action={
          <button
            type="button"
            className="mini-action"
            onClick={() => setOpenColumn(addColumn(table.id))}
          >
            <Plus size={12} /> Add
          </button>
        }
      >
        <div className="column-stack">
          {table.columns.length === 0 ? (
            <div className="empty-note">
              Add a {def.columnLabel} to give this {def.tableLabel} a shape.
            </div>
          ) : (
            table.columns.map((column) => (
              <ColumnEditor
                key={column.id}
                database={database}
                table={table}
                column={column}
                open={openColumn === column.id}
                nodeRef={column.id === focusColumnId ? focusColumnRef : undefined}
                onToggle={() =>
                  setOpenColumn((current) =>
                    current === column.id ? null : column.id,
                  )
                }
              />
            ))
          )}
        </div>
      </Section>

      <Section
        title="Column details"
        action={
          <button
            type="button"
            className="mini-action"
            onClick={() => setOpenColumn(addColumn(table.id))}
          >
            <Plus size={12} /> Add
          </button>
        }
      >
        <Field label="Description" hint="optional">
          <textarea
            className="field-input field-textarea"
            rows={2}
            value={table.description ?? ""}
            placeholder="What does this table hold?"
            onChange={(event) =>
              updateTable(table.id, {
                description: event.target.value || undefined,
              })
            }
          />
        </Field>
        <div className="field">
          <span className="field-label">Tint</span>
          <div className="tint-row">
            {TABLE_TINTS.map((tint) => (
              <button
                key={tint.id || "neutral"}
                type="button"
                className={`tint-swatch ${
                  (table.color ?? "") === tint.id ? "is-active" : ""
                }`}
                style={{ ["--tint" as string]: tint.id || def.color }}
                title={tint.label}
                onClick={() =>
                  updateTable(table.id, { color: tint.id || undefined })
                }
              />
            ))}
          </div>
        </div>
      </Section>

      {def.supportsUnique ? (
        <Section
          title="Unique together"
          badge={table.uniques?.length ?? 0}
          action={
            <button
              type="button"
              className="mini-action"
              onClick={() => {
                addUniqueGroup(table.id);
              }}
            >
              <Plus size={12} /> Group
            </button>
          }
        >
          {table.uniques?.length ? (
            <div className="unique-groups">
              {table.uniques.map((group, groupIndex) => (
                <div key={groupIndex} className="unique-group">
                  <header>
                    <span>
                      <KeyRound size={11} /> Constraint {groupIndex + 1}
                    </span>
                    <button
                      type="button"
                      className="icon-btn tiny"
                      title="Remove constraint"
                      onClick={() => removeUniqueGroup(table.id, groupIndex)}
                    >
                      <X size={12} />
                    </button>
                  </header>
                  <div className="unique-chips">
                    {table.columns.map((column) => {
                      const active = group.includes(column.id);
                      return (
                        <button
                          key={column.id}
                          type="button"
                          className={`chip ${active ? "is-on" : ""}`}
                          onClick={() =>
                            toggleUniqueColumn(
                              table.id,
                              groupIndex,
                              column.id,
                            )
                          }
                        >
                          {active ? <Check size={10} /> : null}
                          {column.name || "unnamed"}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-note">
              No composite constraints. Add a group to make a set of columns
              unique together.
            </div>
          )}
        </Section>
      ) : null}

      <Section title="Relations" badge={outgoing.length + incoming.length}>
        {outgoing.length === 0 && incoming.length === 0 ? (
          <div className="empty-note">No references touch this table yet.</div>
        ) : (
          <div className="relation-list">
            {outgoing.map((relation) => (
              <button
                type="button"
                key={`out-${relation.id}`}
                className="relation-row"
                onClick={() =>
                  select({ kind: "relation", id: relation.source.column.id })
                }
              >
                <span className="relation-dir out">
                  <GitBranch size={11} /> out
                </span>
                <span className="relation-copy">
                  <strong>{relation.source.column.name || "?"}</strong>
                  <em>
                    → {relation.target?.table.name}.
                    {relation.target?.column.name}
                  </em>
                </span>
              </button>
            ))}
            {incoming.map((relation) => (
              <button
                type="button"
                key={`in-${relation.id}`}
                className="relation-row"
                onClick={() =>
                  select({ kind: "relation", id: relation.source.column.id })
                }
              >
                <span className="relation-dir in">
                  <GitBranch size={11} /> in
                </span>
                <span className="relation-copy">
                  <strong>
                    {relation.source.table.name}.{relation.source.column.name}
                  </strong>
                  <em>→ {relation.target?.column.name || "?"}</em>
                </span>
              </button>
            ))}
          </div>
        )}
      </Section>

      {problems.length > 0 ? (
        <Section title="Checks" badge={problems.length}>
          <div className="issue-list">
            {problems.map((issue) => (
              <IssueRow key={issue.id} issue={issue} />
            ))}
          </div>
        </Section>
      ) : null}

      <Section title="Danger zone">
        <div className="action-stack">
          <button
            type="button"
            className="wide-btn"
            onClick={() => duplicate(table.id)}
          >
            <Copy size={13} /> Duplicate table
          </button>
          <DeleteButton
            label="Delete table"
            confirmLabel={`Delete ${table.name || "table"}?`}
            onDelete={() => removeTable(table.id)}
          />
        </div>
      </Section>
    </>
  );
}

function ColumnEditor({
  database,
  table,
  column,
  open,
  onToggle,
  nodeRef,
}: {
  database: Database;
  table: Table;
  column: Column;
  open: boolean;
  onToggle: () => void;
  nodeRef?: React.Ref<HTMLDivElement>;
}) {
  const { doc, updateColumn, removeColumn, link } = useBoard();
  const def = engineOf(database.engine);
  const key = column.key ? KEY_LABEL[column.key] : null;
  const target = column.ref ? findColumn(doc, column.ref) : null;
  const isMissing = Boolean(column.ref) && !target;
  const typeOptions = useMemo(() => {
    const list = def.types.map((entry) => entry.name);
    if (column.type && !list.includes(column.type)) list.unshift(column.type);
    return list;
  }, [def.types, column.type]);
  const targets = database.tables
    .map((entry) => ({
      table: entry,
      columns: entry.columns.filter((candidate) => candidate.id !== column.id),
    }))
    .filter((entry) => entry.columns.length > 0);

  const patch = (value: Partial<Column>) =>
    updateColumn(table.id, column.id, value);

  return (
    <div
      ref={nodeRef}
      className={`column-card ${open ? "is-open" : ""}`}
    >
      <button type="button" className="column-card-head" onClick={onToggle}>
        <span className={`key-pill ${column.key ? `k-${column.key}` : ""}`}>
          {key?.short ?? "—"}
        </span>
        <span className="column-card-name">
          {column.name || <em>unnamed</em>}
          {column.ref ? <span className="mini-tag fk">FK</span> : null}
          {column.unique ? <span className="mini-tag">unique</span> : null}
          {column.nullable ? <span className="mini-tag muted">null</span> : null}
        </span>
        <span className="column-card-type">
          {typeLabel(database.engine, column.type, column.length)}
        </span>
        {column.ref ? <Link2 size={11} className="ref-mark" /> : null}
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
      </button>

      {open ? (
        <div className="column-editor">
          <div className="field-grid">
            <Field label={`${def.columnLabel[0].toUpperCase()}${def.columnLabel.slice(1)} name`}>
              <input
                className="field-input"
                value={column.name}
                placeholder="column_name"
                onChange={(event) => patch({ name: event.target.value })}
              />
            </Field>
            <Field label="Type">
              <select
                className="field-input"
                value={column.type}
                onChange={(event) => patch({ type: event.target.value })}
              >
                {typeOptions.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {database.engine === "postgres" &&
          (column.type === "varchar" || column.type === "char") ? (
            <Field label="Length" hint="255 default">
              <input
                type="number"
                min={1}
                className="field-input"
                value={column.length ?? ""}
                placeholder="255"
                onChange={(event) =>
                  patch({
                    length: event.target.value
                      ? Number(event.target.value)
                      : undefined,
                  })
                }
              />
            </Field>
          ) : null}

          <div className="field-grid">
            <Field label="Key">
              <select
                className="field-input"
                value={column.key ?? ""}
                onChange={(event) =>
                  patch({
                    key: event.target.value
                      ? (event.target.value as KeyKind)
                      : null,
                  })
                }
              >
                <option value="">None</option>
                {def.keys.map((keyKind) => (
                  <option key={keyKind} value={keyKind}>
                    {KEY_LABEL[keyKind].long}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Default">
              <input
                className="field-input"
                value={column.defaultValue ?? ""}
                placeholder="none"
                onChange={(event) =>
                  patch({ defaultValue: event.target.value || undefined })
                }
              />
            </Field>
          </div>

          <div className="toggle-row">
            <Toggle
              checked={column.nullable}
              disabled={Boolean(column.key)}
              onChange={(nullable) => patch({ nullable })}
              label={def.nullableLabel}
            />
            {def.supportsUnique ? (
              <Toggle
                checked={column.unique}
                disabled={column.key === "primary"}
                onChange={(unique) => patch({ unique })}
                label="Unique"
              />
            ) : null}
          </div>

          {def.supportsRefs ? (
            <>
              <Field label="References" hint="foreign key">
                <select
                  className="field-input"
                  value={column.ref ?? ""}
                  onChange={(event) => link(column.id, event.target.value || null)}
                >
                  <option value="">No reference</option>
                  {targets.map((entry) => (
                    <optgroup
                      key={entry.table.id}
                      label={tableDisplayName(entry.table, database.engine)}
                    >
                      {entry.columns.map((candidate) => (
                        <option key={candidate.id} value={candidate.id}>
                          {candidate.name || "unnamed"} ·{" "}
                          {typeLabel(
                            database.engine,
                            candidate.type,
                            candidate.length,
                          )}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </Field>
              {isMissing ? (
                <div className="inline-warning">
                  <AlertTriangle size={12} /> Target column no longer exists.
                </div>
              ) : null}
              {target ? (
                <div className="ref-summary">
                  <span className="ref-summary-line">
                    <Link2 size={12} />
                    {target.table.name}.{target.column.name}
                  </span>
                  <span className="ref-type">
                    {typeKind(database.engine, column.type)} · on delete
                  </span>
                  <select
                    className="field-input compact"
                    value={column.onDelete ?? "no action"}
                    onChange={(event) =>
                      patch({ onDelete: event.target.value as RefAction })
                    }
                  >
                    {REF_ACTIONS.map((action) => (
                      <option key={action} value={action}>
                        {action}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="mini-action"
                    onClick={() => link(column.id, null)}
                  >
                    <Unlink size={11} /> Remove
                  </button>
                </div>
              ) : null}
            </>
          ) : (
            <p className="panel-note">
              {def.label} does not support references between{" "}
              {def.tableLabelPlural}.
            </p>
          )}

          <div className="column-editor-foot">
            <button
              type="button"
              className="mini-action danger"
              onClick={() => removeColumn(table.id, column.id)}
            >
              <Trash2 size={12} /> Delete {def.columnLabel}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Relation inspector                                                  */
/* ------------------------------------------------------------------ */

function RelationInspector({
  database,
  table,
  column,
}: {
  database: Database;
  table: Table;
  column: Column;
}) {
  const { doc, select, link, updateColumn } = useBoard();
  const target = column.ref ? findColumn(doc, column.ref) : null;
  const def = engineOf(database.engine);
  const targets = database.tables
    .map((entry) => ({
      table: entry,
      columns: entry.columns.filter((candidate) => candidate.id !== column.id),
    }))
    .filter((entry) => entry.columns.length > 0);

  if (!target) {
    return (
      <>
        <div className="panel-hero compact">
          <div className="hero-eyebrow">
            <GitBranch size={12} /> Relation
          </div>
          <input
            className="hero-input"
            value={`${table.name}.${column.name}`}
            readOnly
          />
          <p className="hero-sub">
            This column points at a target that no longer exists.
          </p>
        </div>
        <Section title="Fix reference">
          <Field label="New target">
            <select
              className="field-input"
              value=""
              onChange={(event) => link(column.id, event.target.value || null)}
            >
              <option value="">Pick a target column</option>
              {targets.map((entry) => (
                <optgroup key={entry.table.id} label={entry.table.name}>
                  {entry.columns.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>
          <button
            type="button"
            className="wide-btn"
            onClick={() => select({ kind: "table", id: table.id })}
          >
            <ArrowRight size={13} /> Open source table
          </button>
        </Section>
      </>
    );
  }

  const sourceKind = typeKind(database.engine, column.type);
  const targetKind = typeKind(target.database.engine, target.column.type);
  const mismatch = sourceKind !== targetKind;

  return (
    <>
      <div className="panel-hero compact">
        <div className="hero-eyebrow">
          <GitBranch size={12} /> Relation
        </div>
        <div className="relation-hero">
          <div>
            <strong>{table.name}</strong>
            <span>{column.name}</span>
            <em>{typeLabel(database.engine, column.type, column.length)}</em>
          </div>
          <ArrowRight size={16} />
          <div>
            <strong>{target.table.name}</strong>
            <span>{target.column.name}</span>
            <em>
              {typeLabel(
                target.database.engine,
                target.column.type,
                target.column.length,
              )}
            </em>
          </div>
        </div>
        <div className={`kind-pair ${mismatch ? "is-mismatch" : ""}`}>
          <span>{sourceKind}</span>
          <Link2 size={12} />
          <span>{targetKind}</span>
          {mismatch ? <em>types differ</em> : <em>compatible</em>}
        </div>
      </div>

      <Section title="Target">
        <Field label="References" hint={`${def.tableLabel} column`}>
          <select
            className="field-input"
            value={column.ref ?? ""}
            onChange={(event) => link(column.id, event.target.value || null)}
          >
            <option value="">No reference</option>
            {targets.map((entry) => (
              <optgroup
                key={entry.table.id}
                label={entry.table.name || "unnamed"}
              >
                {entry.columns.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name || "unnamed"}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>
        <Field label="On delete">
          <select
            className="field-input"
            value={column.onDelete ?? "no action"}
            onChange={(event) =>
              updateColumn(table.id, column.id, {
                onDelete: event.target.value as RefAction,
              })
            }
          >
            {REF_ACTIONS.map((action) => (
              <option key={action} value={action}>
                {action}
              </option>
            ))}
          </select>
        </Field>
        <p className="panel-note">
          Referential actions are emitted in PostgreSQL and MySQL exports.
          Composite foreign keys are not supported.
        </p>
      </Section>

      <Section title="Jump to">
        <div className="action-stack">
          <button
            type="button"
            className="wide-btn"
            onClick={() => select({ kind: "table", id: table.id })}
          >
            <Table2 size={13} /> {table.name || "Source table"}
          </button>
          <button
            type="button"
            className="wide-btn"
            onClick={() => select({ kind: "table", id: target.table.id })}
          >
            <Table2 size={13} /> {target.table.name || "Target table"}
          </button>
        </div>
      </Section>

      <Section title="Danger zone">
        <button
          type="button"
          className="wide-btn danger"
          onClick={() => link(column.id, null)}
        >
          <Unlink size={13} /> Remove relation
        </button>
      </Section>
    </>
  );
}
