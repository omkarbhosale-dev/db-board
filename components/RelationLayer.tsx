"use client";

import { useMemo } from "react";
import type { Relation, Rect } from "@/lib/types";
import { relationGeometry } from "@/lib/geometry";
import {
  cardinalityLabel,
  relationCardinality,
  relationSummary,
} from "@/lib/model";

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
          ends: relationCardinality(relation),
        })),
    [relations, obstacles],
  );

  const selected = geometry.find(
    ({ relation }) => relation.id === selectedRelationId,
  );
  const selectedLabel = selected
    ? `${relationSummary(selected.relation)}  ${cardinalityLabel(
        selected.relation,
      )}`
    : "";

  return (
    <svg className="relation-layer" aria-hidden="true">
      <defs>
        <marker
          id="rel-many"
          viewBox="-18 -11 18 22"
          markerWidth="18"
          markerHeight="22"
          refX="0"
          refY="0"
          orient="auto-start-reverse"
          markerUnits="userSpaceOnUse"
        >
          <path d="M -17 0 L 0 -9 M -17 0 L 0 9 M -17 0 L 0 0" />
        </marker>
        <marker
          id="rel-many-active"
          viewBox="-18 -11 18 22"
          markerWidth="18"
          markerHeight="22"
          refX="0"
          refY="0"
          orient="auto-start-reverse"
          markerUnits="userSpaceOnUse"
        >
          <path d="M -17 0 L 0 -9 M -17 0 L 0 9 M -17 0 L 0 0" />
        </marker>
        <marker
          id="rel-one"
          viewBox="-10 -9 10 18"
          markerWidth="10"
          markerHeight="18"
          refX="0"
          refY="0"
          orient="auto-start-reverse"
          markerUnits="userSpaceOnUse"
        >
          <path d="M -7 -8 L -7 8" />
        </marker>
        <marker
          id="rel-one-active"
          viewBox="-10 -9 10 18"
          markerWidth="10"
          markerHeight="18"
          refX="0"
          refY="0"
          orient="auto-start-reverse"
          markerUnits="userSpaceOnUse"
        >
          <path d="M -7 -8 L -7 8" />
        </marker>
      </defs>

      {geometry.map(({ relation, geo, ends }) => {
        const isSelected = relation.id === selectedRelationId;
        const isRelated =
          selectedTableId !== null &&
          (relation.source.table.id === selectedTableId ||
            relation.target?.table.id === selectedTableId);
        const active = isSelected || isRelated;
        const className = [
          "relation-path",
          isSelected ? "is-selected" : "",
          !isSelected && isRelated ? "is-related" : "",
        ]
          .filter(Boolean)
          .join(" ");
        const sourceMarker =
          ends.source === "one"
            ? active
              ? "rel-one-active"
              : "rel-one"
            : active
              ? "rel-many-active"
              : "rel-many";
        const targetMarker =
          ends.target === "one"
            ? active
              ? "rel-one-active"
              : "rel-one"
            : active
              ? "rel-many-active"
              : "rel-many";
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
              markerStart={`url(#${sourceMarker})`}
              markerEnd={`url(#${targetMarker})`}
            />
          </g>
        );
      })}

      {selected?.relation.target ? (
        <g
          className="relation-label-group"
          transform={`translate(${selected.geo.labelX}, ${selected.geo.labelY})`}
        >
          <rect
            className="relation-label-bg"
            x={-10}
            y={-26}
            width={selectedLabel.length * 6.4 + 24}
            height={22}
            rx={7}
          />
          <text className="relation-label" x={0} y={-10}>
            {selectedLabel}
          </text>
        </g>
      ) : null}
    </svg>
  );
}
