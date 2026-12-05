"use client";

import { useMemo } from "react";
import type { Relation, Rect } from "@/lib/types";
import { relationGeometry } from "@/lib/geometry";

interface Props {
  relations: Relation[];
  obstacles: Rect[];
  selectedRelationId: string | null;
  selectedTableId: string | null;
  onSelect: (columnId: string) => void;
}

export function RelationLayer({
  relations,
  obstacles,
  selectedRelationId,
  selectedTableId,
  onSelect,
}: Props) {
  const geometry = useMemo(
    () =>
      relations
        .filter((relation) => relation.target && relation.targetRect)
        .map((relation) => ({
          relation,
          geo: relationGeometry(
            relation.sourceRect,
            relation.sourceY,
            relation.targetRect as Rect,
            relation.targetY ?? 0,
            obstacles,
          ),
        })),
    [relations, obstacles],
  );

  const selected = geometry.find(
    ({ relation }) => relation.id === selectedRelationId,
  );

  return (
    <svg className="relation-layer" aria-hidden="true">
      <defs>
        <marker
          id="rel-crow"
          viewBox="0 -6 12 12"
          markerWidth="11"
          markerHeight="11"
          refX="0"
          refY="0"
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path d="M 10 0 L 0 -5 M 10 0 L 0 0 M 10 0 L 0 5" />
        </marker>
        <marker
          id="rel-crow-active"
          viewBox="0 -6 12 12"
          markerWidth="12"
          markerHeight="12"
          refX="0"
          refY="0"
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path d="M 10 0 L 0 -5 M 10 0 L 0 0 M 10 0 L 0 5" />
        </marker>
        <marker
          id="rel-tick"
          viewBox="-2 -6 6 12"
          markerWidth="7"
          markerHeight="12"
          refX="-0.5"
          refY="0"
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path d="M 0 -5 L 0 5" />
        </marker>
        <marker
          id="rel-dot"
          viewBox="-3 -3 6 6"
          markerWidth="5"
          markerHeight="5"
          refX="0"
          refY="0"
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <circle cx="0" cy="0" r="2.4" />
        </marker>
        <marker
          id="rel-dot-active"
          viewBox="-3.5 -3.5 7 7"
          markerWidth="6"
          markerHeight="6"
          refX="0"
          refY="0"
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <circle cx="0" cy="0" r="2.8" />
        </marker>
      </defs>

      {geometry.map(({ relation, geo }) => {
        const isSelected = relation.id === selectedRelationId;
        const isRelated =
          selectedTableId !== null &&
          (relation.source.table.id === selectedTableId ||
            relation.target?.table.id === selectedTableId);
        const className = [
          "relation-path",
          isSelected ? "is-selected" : "",
          !isSelected && isRelated ? "is-related" : "",
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <g key={relation.id} className="relation-group">
            <path
              className="relation-hit"
              d={geo.d}
              onPointerDown={(event) => {
                event.stopPropagation();
                onSelect(relation.id);
              }}
            />
            <path
              className={className}
              d={geo.d}
              markerStart={`url(#${
                isSelected ? "rel-crow-active" : "rel-crow"
              })`}
              markerEnd={`url(#${
                isSelected ? "rel-dot-active" : "rel-dot"
              })`}
            />
          </g>
        );
      })}

      {selected?.relation.target ? (
        <g
          className="relation-label-group"
          transform={`translate(${selected.geo.labelX}, ${selected.geo.labelY})`}
        >
          <text className="relation-label" textAnchor="start" dy="-6">
            {`${selected.relation.source.table.name || "?"}.${
              selected.relation.source.column.name || "?"
            } → ${selected.relation.target.table.name || "?"}.${
              selected.relation.target.column.name || "?"
            }`}
          </text>
        </g>
      ) : null}
    </svg>
  );
}
