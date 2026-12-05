import type { Rect } from "./types";

interface Point {
  x: number;
  y: number;
}

export interface RelationGeometry {
  d: string;
  labelX: number;
  labelY: number;
  anchors: { x: number; y: number }[];
}

function roundedPath(points: Point[], radius = 14): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  const parts: string[] = [`M ${points[0].x} ${points[0].y}`];
  for (let i = 1; i < points.length - 1; i += 1) {
    const previous = points[i - 1];
    const current = points[i];
    const next = points[i + 1];
    const inLength = Math.hypot(current.x - previous.x, current.y - previous.y);
    const outLength = Math.hypot(next.x - current.x, next.y - current.y);
    if (inLength < 0.5 || outLength < 0.5) {
      parts.push(`L ${current.x} ${current.y}`);
      continue;
    }
    const r = Math.min(radius, inLength / 2, outLength / 2);
    const inX = current.x - ((current.x - previous.x) / inLength) * r;
    const inY = current.y - ((current.y - previous.y) / inLength) * r;
    const outX = current.x + ((next.x - current.x) / outLength) * r;
    const outY = current.y + ((next.y - current.y) / outLength) * r;
    parts.push(`L ${inX} ${inY}`);
    parts.push(`Q ${current.x} ${current.y} ${outX} ${outY}`);
  }
  const last = points[points.length - 1];
  parts.push(`L ${last.x} ${last.y}`);
  return parts.join(" ");
}

function segmentHitsRect(a: Point, b: Point, rect: Rect, pad = 10) {
  const left = rect.x - pad;
  const right = rect.x + rect.w + pad;
  const top = rect.y - pad;
  const bottom = rect.y + rect.h + pad;
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  return maxX > left && minX < right && maxY > top && minY < bottom;
}

function overlappingRects(a: Rect, b: Rect) {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

export function relationGeometry(
  sourceRect: Rect,
  sourceY: number,
  targetRect: Rect,
  targetY: number,
  obstacles: Rect[] = [],
): RelationGeometry {
  if (overlappingRects(sourceRect, targetRect)) {
    const laneX = sourceRect.x + sourceRect.w + 46;
    const topY = Math.min(sourceY, targetY);
    const bottomY = Math.max(sourceY, targetY);
    const points: Point[] = [
      { x: sourceRect.x + sourceRect.w, y: sourceY },
      { x: laneX, y: sourceY },
      { x: laneX, y: targetY },
      { x: sourceRect.x + sourceRect.w, y: targetY },
    ];
    return {
      d: roundedPath(points),
      labelX: laneX + 10,
      labelY: (topY + bottomY) / 2,
      anchors: points,
    };
  }

  const sourceCenter = sourceRect.x + sourceRect.w / 2;
  const targetCenter = targetRect.x + targetRect.w / 2;
  const toRight = sourceCenter <= targetCenter;
  const sourceEdge = toRight
    ? sourceRect.x + sourceRect.w
    : sourceRect.x;
  const targetEdge = toRight ? targetRect.x : targetRect.x + targetRect.w;
  const gap =
    targetEdge - sourceEdge > 0 ? targetEdge - sourceEdge : -1;

  const clearGap =
    toRight
      ? targetRect.x - (sourceRect.x + sourceRect.w)
      : sourceRect.x - (targetRect.x + targetRect.w);

  if (clearGap >= 44) {
    const gapLeft = Math.min(sourceEdge, targetEdge);
    const gapRight = Math.max(sourceEdge, targetEdge);
    const candidates: number[] = [];
    for (let i = 1; i <= 8; i += 1) {
      candidates.push(gapLeft + ((gapRight - gapLeft) * i) / 9);
    }
    let laneX = (sourceEdge + targetEdge) / 2;
    const blocking = obstacles.filter(
      (rect) =>
        !overlappingRects(rect, sourceRect) &&
        !overlappingRects(rect, targetRect),
    );
    if (blocking.length > 0) {
      const free = candidates.find((candidate) => {
        const vertical = [
          { x: candidate, y: sourceY },
          { x: candidate, y: targetY },
        ];
        return !blocking.some((rect) =>
          segmentHitsRect(vertical[0], vertical[1], rect, 16),
        );
      });
      if (free) laneX = free;
    }
    const points: Point[] =
      Math.abs(sourceY - targetY) < 0.5
        ? [
            { x: sourceEdge, y: sourceY },
            { x: targetEdge, y: sourceY },
          ]
        : [
            { x: sourceEdge, y: sourceY },
            { x: laneX, y: sourceY },
            { x: laneX, y: targetY },
            { x: targetEdge, y: targetY },
          ];
    return {
      d: roundedPath(points),
      labelX: laneX + (toRight ? 10 : -10),
      labelY: (sourceY + targetY) / 2,
      anchors: points,
    };
  }

  // Not enough room between the cards: loop around the outer edge instead.
  const outerX = toRight
    ? Math.max(sourceRect.x + sourceRect.w, targetRect.x + targetRect.w) + 44
    : Math.min(sourceRect.x, targetRect.x) - 44;
  const points: Point[] = [
    { x: sourceEdge, y: sourceY },
    { x: outerX, y: sourceY },
    { x: outerX, y: targetY },
    { x: targetEdge, y: targetY },
  ];
  return {
    d: roundedPath(points),
    labelX: outerX + (toRight ? 10 : -10),
    labelY: (sourceY + targetY) / 2,
    anchors: points,
  };
}
