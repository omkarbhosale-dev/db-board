"use client";

import { useEffect, useMemo, useState } from "react";
import { FolderOpen, HelpCircle, Table2 } from "lucide-react";
import { TABLE_WIDTH } from "@/lib/model";
import { useBoard } from "./BoardProvider";

interface Props {
  onOpen: () => void;
  onHelp: () => void;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

interface Anchors {
  search: Box | null;
  table: Box | null;
  zoom: Box | null;
  toolbar: Box | null;
}

function boxOf(selector: string): Box | null {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  return {
    left: rect.left,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height,
  };
}

function measure(): Anchors {
  return {
    search: boxOf('[data-anchor="search"]'),
    table: boxOf('[data-anchor="add-table"]'),
    zoom: boxOf('[data-anchor="zoom"]'),
    toolbar: boxOf(".topbar"),
  };
}

function sketch(
  from: { x: number; y: number },
  to: { x: number; y: number },
  bend: number,
) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;
  const control = {
    x: (from.x + to.x) / 2 + nx * bend,
    y: (from.y + to.y) / 2 + ny * bend,
  };
  return `M ${from.x} ${from.y} Q ${control.x} ${control.y} ${to.x} ${to.y}`;
}

export function WelcomeScreen({ onOpen, onHelp }: Props) {
  const { doc, view, addTable, addDatabase, notify } = useBoard();
  const [anchors, setAnchors] = useState<Anchors | null>(null);

  useEffect(() => {
    const update = () => setAnchors(measure());
    update();
    const first = window.setTimeout(update, 120);
    const second = window.setTimeout(update, 640);
    window.addEventListener("resize", update);
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(second);
      window.removeEventListener("resize", update);
    };
  }, []);

  const addFirstTable = () => {
    const database = doc.databases[0];
    if (!database) {
      addDatabase("postgres");
      notify("Database added — add a table to start");
      return;
    }
    // Drop the first table in the middle of the canvas, not at the origin.
    const centerX = window.innerWidth / 2;
    const centerY = window.innerHeight / 2;
    const x = Math.round((centerX - view.x) / view.z - TABLE_WIDTH / 2);
    const y = Math.round((centerY - view.y) / view.z - 110);
    addTable(database.id, { x, y });
  };

  const diagram = useMemo(() => {
    if (!anchors) return null;
    const { search, table, zoom, toolbar } = anchors;
    const barBottom = (toolbar?.bottom ?? 74) + 7;
    const lines: string[] = [];
    const notes: {
      key: string;
      text: string;
      style: React.CSSProperties;
    }[] = [];

    if (search) {
      const noteX = search.left + 40;
      const noteY = barBottom + 76;
      notes.push({
        key: "search",
        text: "Search anything",
        style: { left: noteX, top: noteY, transform: "rotate(1.2deg)" },
      });
      lines.push(
        sketch(
          { x: noteX + 14, y: noteY - 6 },
          { x: search.left + 164, y: barBottom },
          -34,
        ),
      );
    }

    if (table) {
      const center = table.left + table.width / 2;
      const noteX = center - 110;
      const noteY = Math.max(table.bottom + 88, barBottom + 66);
      notes.push({
        key: "table",
        text: "Pick a tool &\nstart designing!",
        style: {
          left: noteX,
          top: noteY,
          width: 220,
          textAlign: "center",
          transform: "rotate(-1.6deg)",
        },
      });
      lines.push(
        sketch(
          { x: center + 26, y: noteY - 8 },
          { x: center - 4, y: barBottom },
          40,
        ),
      );
    }

    if (zoom) {
      const noteX = zoom.left + 148;
      const noteY = zoom.top - 96;
      notes.push({
        key: "zoom",
        text: "Pan, zoom & fit",
        style: { left: noteX, top: noteY, transform: "rotate(-1deg)" },
      });
      lines.push(
        sketch(
          { x: noteX + 10, y: noteY + 38 },
          { x: zoom.left + 68, y: zoom.top - 9 },
          26,
        ),
      );
    }

    return { lines, notes };
  }, [anchors]);

  return (
    <div className="welcome">
      {diagram ? (
        <>
          <svg className="welcome-sketch" aria-hidden="true">
            <defs>
              <marker
                id="welcome-arrow"
                viewBox="0 0 12 12"
                refX="9"
                refY="6"
                markerWidth="8"
                markerHeight="8"
                orient="auto-start-reverse"
              >
                <path
                  d="M3 2.4 L9.2 6 L3 9.6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
            </defs>
            {diagram.lines.map((line, index) => (
              <path key={index} d={line} markerEnd="url(#welcome-arrow)" />
            ))}
          </svg>
          <div className="welcome-notes" aria-hidden="true">
            {diagram.notes.map((note) => (
              <span
                key={note.key}
                className="welcome-note"
                style={note.style}
              >
                {note.text.split("\n").map((line, index) => (
                  <span key={index} className="welcome-note-line">
                    {line}
                  </span>
                ))}
              </span>
            ))}
          </div>
        </>
      ) : null}

      <div className="welcome-center">
        <div className="welcome-brand">
          <span className="welcome-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="30" height="30">
              <rect
                x="4.5"
                y="5.5"
                width="23"
                height="21"
                rx="4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              />
              <path
                d="M4.5 12.2h23"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
              <path
                d="M12.6 12.2v14.3"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
              <circle cx="8.6" cy="9" r="1.15" fill="currentColor" />
            </svg>
          </span>
          <span className="welcome-word">SCHEMA BOARD</span>
        </div>

        <p className="welcome-copy">
          <span>Your boards are saved in this browser&apos;s storage.</span>
          <span>Browser storage can be cleared unexpectedly.</span>
          <span>
            Export your work to a file regularly so you never lose it.
          </span>
        </p>

        <div className="welcome-actions">
          <button
            type="button"
            className="welcome-action is-primary"
            onClick={addFirstTable}
          >
            <span className="welcome-action-icon">
              <Table2 size={15} />
            </span>
            <span className="welcome-action-label">Add your first table</span>
            <span className="welcome-hint">Double-click</span>
          </button>
          <button type="button" className="welcome-action" onClick={onOpen}>
            <span className="welcome-action-icon">
              <FolderOpen size={15} />
            </span>
            <span className="welcome-action-label">Open a board</span>
            <span className="welcome-hint">Ctrl+O</span>
          </button>
          <button type="button" className="welcome-action" onClick={onHelp}>
            <span className="welcome-action-icon">
              <HelpCircle size={15} />
            </span>
            <span className="welcome-action-label">Help &amp; shortcuts</span>
            <span className="welcome-hint">?</span>
          </button>
        </div>
      </div>
    </div>
  );
}
