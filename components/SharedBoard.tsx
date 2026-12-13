"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import type { BoardDoc, ViewState } from "@/lib/types";
import {
  allRelations,
  allTables,
  boardBounds,
  databaseBounds,
  tableRect,
} from "@/lib/model";
import { engineOf } from "@/lib/engines";
import { RelationLayer } from "./RelationLayer";
import { SharedTableCard } from "./SharedTableCard";

/** Pan-and-zoom, read-only rendering of a board received from a share link. */
export function SharedBoard({ doc }: { doc: BoardDoc }) {
  const [view, setView] = useState<ViewState>({ x: 80, y: 80, z: 1 });
  const [panning, setPanning] = useState(false);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [selectedRelationId, setSelectedRelationId] = useState<string | null>(
    null,
  );

  const stageRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const panRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    viewX: number;
    viewY: number;
  } | null>(null);

  const tables = useMemo(() => allTables(doc), [doc]);
  const relations = useMemo(() => allRelations(doc), [doc]);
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
    const padX = 56;
    const padTop = 72;
    const padBottom = 96;
    const z = Math.min(
      1.15,
      Math.max(
        0.2,
        Math.min(
          (rect.width - padX * 2) / Math.max(bounds.w, 1),
          (rect.height - padTop - padBottom) / Math.max(bounds.h, 1),
        ),
      ),
    );
    setView({
      x: (rect.width - bounds.w * z) / 2 - bounds.x * z,
      y: padTop + (rect.height - padTop - padBottom - bounds.h * z) / 2 - bounds.y * z,
      z,
    });
  }, [doc]);

  useEffect(() => {
    const timer = window.setTimeout(fitView, 80);
    const stage = stageRef.current;
    const observer =
      typeof ResizeObserver !== "undefined" && stage
        ? new ResizeObserver(() => fitView())
        : null;
    if (stage && observer) observer.observe(stage);
    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
    };
  }, [fitView]);

  const zoomAt = useCallback(
    (factor: number, clientX: number, clientY: number) => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const current = viewRef.current;
      const z = Math.min(2.4, Math.max(0.15, current.z * factor));
      const worldX = (px - current.x) / current.z;
      const worldY = (py - current.y) / current.z;
      setView({ x: px - worldX * z, y: py - worldY * z, z });
    },
    [],
  );

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const handler = (event: WheelEvent) => {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        zoomAt(Math.exp(-event.deltaY * 0.0016), event.clientX, event.clientY);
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
  }, [zoomAt]);

  const clearSelection = () => {
    setSelectedTableId(null);
    setSelectedRelationId(null);
  };

  const onStagePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest(".table-card, [data-ui]")) return;
    if (event.button !== 0 && event.button !== 1) return;
    panRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      viewX: view.x,
      viewY: view.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setPanning(true);
    if (event.button === 0) clearSelection();
  };

  const onStagePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    if (!pan) return;
    setView({
      x: pan.viewX + (event.clientX - pan.startX),
      y: pan.viewY + (event.clientY - pan.startY),
      z: view.z,
    });
  };

  const onStagePointerUp = () => {
    panRef.current = null;
    setPanning(false);
  };

  const showFrames = doc.databases.length > 1;

  return (
    <div
      ref={stageRef}
      className={`stage share-stage ${panning ? "is-panning" : ""}`}
      style={{
        backgroundSize: `${24 * view.z}px ${24 * view.z}px`,
        backgroundPosition: `${view.x}px ${view.y}px`,
      }}
      onPointerDown={onStagePointerDown}
      onPointerMove={onStagePointerMove}
      onPointerUp={onStagePointerUp}
      onPointerCancel={onStagePointerUp}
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
                  className="db-frame"
                  style={{
                    left: bounds.x,
                    top: bounds.y,
                    width: bounds.w,
                    height: bounds.h,
                    ["--engine" as string]: def.color,
                  }}
                >
                  <header className="db-frame-head">
                    <span className="db-engine-dot" />
                    <span className="db-frame-name">{database.name}</span>
                    <span className="db-frame-meta">
                      {def.label} · {database.tables.length}{" "}
                      {database.tables.length === 1
                        ? def.tableLabel
                        : def.tableLabelPlural}
                    </span>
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
          onSelect={(columnId) => {
            setSelectedTableId(null);
            setSelectedRelationId(columnId);
          }}
        />

        {tables.map(({ database, table }) => (
          <SharedTableCard
            key={table.id}
            database={database}
            table={table}
            selected={selectedTableId === table.id}
            incoming={counts.get(table.id)?.incoming ?? 0}
            outgoing={counts.get(table.id)?.outgoing ?? 0}
            onSelect={() => {
              setSelectedRelationId(null);
              setSelectedTableId(table.id);
            }}
          />
        ))}
      </div>

      <div className="stage-corner stage-corner-left" data-ui>
        <div className="zoom-cluster">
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
              setView({ x: centerX - worldX, y: centerY - worldY, z: 1 });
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
          <button type="button" className="icon-btn" title="Fit board" onClick={fitView}>
            <Maximize2 size={14} />
          </button>
        </div>
        <div className="stage-caption">
          {doc.databases.length}{" "}
          {doc.databases.length === 1 ? "database" : "databases"} ·{" "}
          {tables.length} {tables.length === 1 ? "table" : "tables"} ·{" "}
          {relations.length} {relations.length === 1 ? "relation" : "relations"}
        </div>
      </div>
    </div>
  );
}
