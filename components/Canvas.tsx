"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link2, Maximize2, Minus, MousePointer2, Plus, X } from "lucide-react";
import {
  allRelations,
  allTables,
  boardBounds,
  databaseBounds,
  findColumn,
  problemsByTable,
  schemaProblems,
  tableRect,
} from "@/lib/model";
import { loadView } from "@/lib/storage";
import { engineOf } from "@/lib/engines";
import { useBoard } from "./BoardProvider";
import { RelationLayer } from "./RelationLayer";
import { TableCard } from "./TableCard";

export function Canvas({
  inspectorOpen,
  onBackgroundClick,
}: {
  inspectorOpen: boolean;
  onBackgroundClick: () => void;
}) {
  const board = useBoard();
  const {
    doc,
    view,
    setView,
    select,
    selection,
    linking,
    setLinking,
    addTable,
    moveTable,
    moveDatabase,
    beginGesture,
    endGesture,
    importBoard,
    notify,
    fitToken,
  } = board;

  const stageRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const [panning, setPanning] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const panRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    viewX: number;
    viewY: number;
    moved: boolean;
  } | null>(null);
  const didFit = useRef(false);
  const showFrames = doc.databases.length > 1;

  const problems = useMemo(() => schemaProblems(doc), [doc]);
  const issuesByTable = useMemo(() => problemsByTable(doc), [doc]);
  const relations = useMemo(() => allRelations(doc), [doc]);
  const tables = useMemo(() => allTables(doc), [doc]);
  const obstacles = useMemo(
    () => tables.map(({ table }) => tableRect(table)),
    [tables],
  );

  const counts = useMemo(() => {
    const map = new Map<string, { incoming: number; outgoing: number }>();
    for (const { table } of tables) map.set(table.id, { incoming: 0, outgoing: 0 });
    for (const relation of relations) {
      const source = map.get(relation.source.table.id);
      if (source) source.outgoing += 1;
      if (relation.target) {
        const target = map.get(relation.target.table.id);
        if (target) target.incoming += 1;
      }
    }
    return map;
  }, [relations, tables]);

  const fitView = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const bounds = boardBounds(doc);
    if (!bounds) {
      setView({ x: rect.width / 2, y: rect.height / 2, z: 1 });
      return;
    }
    const sidebarAllowance = inspectorOpen
      ? rect.width >= 1180
        ? 406
        : Math.min(400, rect.width * 0.4)
      : 24;
    const usableWidth = Math.max(320, rect.width - sidebarAllowance);
    const z = Math.min(
      1.25,
      Math.max(
        0.22,
        Math.min(
          (usableWidth - 120) / Math.max(bounds.w, 1),
          (rect.height - 180) / Math.max(bounds.h, 1),
        ),
      ),
    );
    setView({
      x: (usableWidth - bounds.w * z) / 2 - bounds.x * z,
      y: (rect.height - bounds.h * z) / 2 - bounds.y * z,
      z,
    });
  }, [doc, setView, inspectorOpen]);

  useEffect(() => {
    if (didFit.current) return;
    if (tables.length === 0) return;
    const stored = loadView();
    if (stored && !(stored.x === 80 && stored.y === 80 && stored.z === 1)) {
      didFit.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      didFit.current = true;
      fitView();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [fitView, tables.length]);

  const revealedRef = useRef<string | null>(null);
  const lastFitToken = useRef(fitToken);

  useEffect(() => {
    if (fitToken === lastFitToken.current) return;
    lastFitToken.current = fitToken;
    const timer = window.setTimeout(() => {
      revealedRef.current = null;
      fitView();
    }, 70);
    return () => window.clearTimeout(timer);
  }, [fitToken, fitView]);

  const revealInView = useCallback(
    (rect: { x: number; y: number; w: number; h: number }) => {
      const stage = stageRef.current;
      if (!stage) return;
      const box = stage.getBoundingClientRect();
      const current = viewRef.current;
      const reserveRight =
        box.width >= 1180
          ? inspectorOpen
            ? 406
            : 0
          : Math.min(400, box.width * 0.4);
      const padLeft = 36;
      const padTop = 96;
      const padRight = 36 + reserveRight;
      const padBottom = 82;

      const left = current.x + rect.x * current.z;
      const top = current.y + rect.y * current.z;
      const right = current.x + (rect.x + rect.w) * current.z;
      const bottom = current.y + (rect.y + rect.h) * current.z;

      const fits =
        left >= padLeft &&
        top >= padTop &&
        right <= box.width - padRight &&
        bottom <= box.height - padBottom;
      if (fits) return;

      const usableW = Math.max(120, box.width - padLeft - padRight);
      const usableH = Math.max(120, box.height - padTop - padBottom);
      const centerX = padLeft + usableW / 2;
      const centerY = padTop + usableH / 2;
      setView({
        x: centerX - (rect.x + rect.w / 2) * current.z,
        y: centerY - (rect.y + rect.h / 2) * current.z,
        z: current.z,
      });
    },
    [inspectorOpen, setView],
  );

  useEffect(() => {
    if (!selection) {
      revealedRef.current = null;
      return;
    }
    const key = `${selection.kind}:${selection.id}`;
    if (revealedRef.current === key) return;
    revealedRef.current = key;
    if (selection.kind === "relation") return;

    if (selection.kind === "column") {
      const hit = findColumn(doc, selection.id);
      if (hit) revealInView(tableRect(hit.table));
      return;
    }

    if (selection.kind === "table") {
      for (const database of doc.databases) {
        const table = database.tables.find((entry) => entry.id === selection.id);
        if (table) {
          revealInView(tableRect(table));
          return;
        }
      }
      return;
    }

    const database = doc.databases.find((entry) => entry.id === selection.id);
    if (database) revealInView(databaseBounds(database));
  }, [selection, doc, revealInView]);

  const zoomAt = useCallback(
    (factor: number, clientX: number, clientY: number) => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const current = viewRef.current;
      const z = Math.min(2.4, Math.max(0.18, current.z * factor));
      const worldX = (px - current.x) / current.z;
      const worldY = (py - current.y) / current.z;
      setView({ x: px - worldX * z, y: py - worldY * z, z });
    },
    [setView],
  );

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const handler = (event: WheelEvent) => {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        const factor = Math.exp(-event.deltaY * 0.0016);
        zoomAt(factor, event.clientX, event.clientY);
      } else {
        const current = viewRef.current;
        setView({
          x: current.x - event.deltaX,
          y: current.y - event.deltaY,
          z: current.z,
        });
      }
    };
    stage.addEventListener("wheel", handler, { passive: false });
    return () => stage.removeEventListener("wheel", handler);
  }, [setView, zoomAt]);

  const onStagePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest(".table-card, .db-frame-head, [data-ui]")) return;
    if (event.button !== 0 && event.button !== 1) return;
    const stage = event.currentTarget;
    panRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      viewX: view.x,
      viewY: view.y,
      moved: false,
    };
    stage.setPointerCapture(event.pointerId);
    setPanning(true);
    if (event.button === 0 && !linking) {
      select(null);
      onBackgroundClick();
    }
  };

  const onStagePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    if (!pan) return;
    const dx = event.clientX - pan.startX;
    const dy = event.clientY - pan.startY;
    if (Math.abs(dx) + Math.abs(dy) > 3) pan.moved = true;
    setView({ x: pan.viewX + dx, y: pan.viewY + dy, z: view.z });
  };

  const onStagePointerUp = () => {
    panRef.current = null;
    setPanning(false);
  };

  const startTableDrag = (
    event: React.PointerEvent,
    tableId: string,
    origin: { x: number; y: number },
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const z = view.z;
    const startX = event.clientX;
    const startY = event.clientY;
    beginGesture();
    setDragging(tableId);
    const move = (moveEvent: PointerEvent) => {
      moveTable(
        tableId,
        origin.x + (moveEvent.clientX - startX) / z,
        origin.y + (moveEvent.clientY - startY) / z,
      );
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      endGesture();
      setDragging(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };

  const startDatabaseDrag = (event: React.PointerEvent, databaseId: string) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const z = view.z;
    let lastX = event.clientX;
    let lastY = event.clientY;
    beginGesture();
    setDragging(databaseId);
    select({ kind: "database", id: databaseId });
    const move = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - lastX) / z;
      const dy = (moveEvent.clientY - lastY) / z;
      lastX = moveEvent.clientX;
      lastY = moveEvent.clientY;
      if (dx !== 0 || dy !== 0) moveDatabase(databaseId, dx, dy);
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      endGesture();
      setDragging(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };

  const onDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest(".table-card, .db-frame, [data-ui]")) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const worldX = (event.clientX - rect.left - view.x) / view.z;
    const worldY = (event.clientY - rect.top - view.y) / view.z;
    const preferred =
      selection?.kind === "database"
        ? selection.id
        : doc.databases[0]?.id;
    if (!preferred) {
      notify("Add a database first");
      return;
    }
    addTable(preferred, { x: Math.round(worldX - 120), y: Math.round(worldY - 30) });
  };

  const onDrop = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importBoard(JSON.parse(text));
    } catch {
      notify("Could not read that JSON file");
    }
  };

  const selectedTableId =
    selection?.kind === "table" ? selection.id : null;
  const selectedRelationId =
    selection?.kind === "relation" ? selection.id : null;

  return (
    <div
      ref={stageRef}
      className={`stage ${panning ? "is-panning" : ""} ${
        linking ? "is-linking" : ""
      } ${dragging ? "is-dragging" : ""}`}
      style={{
        backgroundSize: `${24 * view.z}px ${24 * view.z}px`,
        backgroundPosition: `${view.x}px ${view.y}px`,
      }}
      onPointerDown={onStagePointerDown}
      onPointerMove={onStagePointerMove}
      onPointerUp={onStagePointerUp}
      onPointerCancel={onStagePointerUp}
      onDoubleClick={onDoubleClick}
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
    >
      <div
        className="world"
        style={{
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`,
        }}
      >
        {showFrames
          ? doc.databases.map((database) => {
              const bounds = databaseBounds(database);
              const def = engineOf(database.engine);
              return (
                <section
                  key={database.id}
                  className={`db-frame ${
                    selection?.kind === "database" && selection.id === database.id
                      ? "is-selected"
                      : ""
                  }`}
                  style={{
                    left: bounds.x,
                    top: bounds.y,
                    width: bounds.w,
                    height: bounds.h,
                    ["--engine" as string]: def.color,
                  }}
                >
                  <header
                    className="db-frame-head"
                    onPointerDown={(event) =>
                      startDatabaseDrag(event, database.id)
                    }
                  >
                    <span className="db-engine-dot" />
                    <span className="db-frame-name">{database.name}</span>
                    <span className="db-frame-meta">
                      {def.label} · {database.tables.length}{" "}
                      {database.tables.length === 1
                        ? def.tableLabel
                        : def.tableLabelPlural}
                    </span>
                    <button
                      type="button"
                      className="icon-btn tiny"
                      title={`Add ${def.tableLabel}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        addTable(database.id);
                      }}
                    >
                      <Plus size={13} />
                    </button>
                  </header>
                </section>
              );
            })
          : null}

        <RelationLayer
          relations={relations}
          obstacles={obstacles}
          selectedRelationId={selectedRelationId}
          selectedTableId={selectedTableId}
          onSelect={(columnId) => select({ kind: "relation", id: columnId })}
        />

        {tables.map(({ database, table }) => (
          <TableCard
            key={table.id}
            database={database}
            table={table}
            selected={
              (selection?.kind === "table" && selection.id === table.id) ||
              (selection?.kind === "database" &&
                selection.id === database.id)
            }
            issues={issuesByTable.get(table.id) ?? []}
            linkingColumnId={linking}
            incoming={counts.get(table.id)?.incoming ?? 0}
            outgoing={counts.get(table.id)?.outgoing ?? 0}
            onDragStart={startTableDrag}
          />
        ))}
      </div>

      <div className="stage-corner stage-corner-left" data-ui>
        <div className="zoom-cluster" data-anchor="zoom">
          <button
            type="button"
            className="icon-btn"
            title="Zoom out"
            onClick={(event) => zoomAt(0.87, event.clientX, event.clientY)}
          >
            <Minus size={15} />
          </button>
          <button
            type="button"
            className="zoom-value"
            title="Reset zoom"
            onClick={() => {
              const stage = stageRef.current;
              if (!stage) return;
              const rect = stage.getBoundingClientRect();
              const centerX = rect.width / 2;
              const centerY = rect.height / 2;
              const worldX = (centerX - view.x) / view.z;
              const worldY = (centerY - view.y) / view.z;
              setView({
                x: centerX - worldX,
                y: centerY - worldY,
                z: 1,
              });
            }}
          >
            {Math.round(view.z * 100)}%
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Zoom in"
            onClick={(event) => zoomAt(1.15, event.clientX, event.clientY)}
          >
            <Plus size={15} />
          </button>
          <span className="zoom-rule" />
          <button
            type="button"
            className="icon-btn"
            title="Fit board"
            onClick={fitView}
          >
            <Maximize2 size={14} />
          </button>
        </div>
        {tables.length > 0 ? (
          <div className="stage-caption">
            <MousePointer2 size={11} />
            {doc.databases.length}{" "}
            {doc.databases.length === 1 ? "database" : "databases"} ·{" "}
            {tables.length} {tables.length === 1 ? "table" : "tables"} ·{" "}
            {relations.length}{" "}
            {relations.length === 1 ? "relation" : "relations"}
          </div>
        ) : null}
      </div>

      <div className="stage-corner stage-corner-right" data-ui>
        {linking ? (
          <div className="hint-card linking-hint">
            <span className="hint-icon">
              <Link2 size={14} />
            </span>
            <span>
              Choose a column to link. Targets must live in the same database.
            </span>
            <button
              type="button"
              className="icon-btn tiny"
              onClick={() => setLinking(null)}
              title="Cancel (Esc)"
            >
              <X size={13} />
            </button>
          </div>
        ) : (
          <div className="hint-card">
            <span>
              Drag to pan · scroll to move · <kbd>Ctrl</kbd> + scroll to zoom ·
              double-click to add a table
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
