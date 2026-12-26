import type { RippleLink, RippleNode } from "@/lib/ripple/types";

export type MapSpacingPreset = "standard" | "roomy";

export interface MapSpacing {
  boxWidth: number;
  minBoxHeight: number;
  colGap: number;
  rowGap: number;
  paddingX: number;
  paddingY: number;
}

/**
 * Sized so 4 columns (levels 0..3) sit at 852 px wide (including 4 px edge padding),
 * giving generous 100 px gaps for unbroken status lines while fitting cleanly beside
 * the 336 px evidence panel inside a 1280 px viewport (even with a vertical scrollbar).
 */
export const MAP_SPACING: Record<MapSpacingPreset, MapSpacing> = {
  standard: {
    boxWidth: 136,
    minBoxHeight: 112,
    colGap: 100,
    rowGap: 32,
    paddingX: 4,
    paddingY: 24,
  },
  roomy: {
    boxWidth: 136,
    minBoxHeight: 112,
    colGap: 100,
    rowGap: 52,
    paddingX: 4,
    paddingY: 28,
  },
};

export interface PositionedNode {
  node: RippleNode;
  column: number;
  row: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface PositionedEdge {
  link: RippleLink;
  from: PositionedNode;
  to: PositionedNode;
  /** SVG cubic Bezier path string. */
  path: string;
  /** Coordinates for the label button. */
  labelX: number;
  labelY: number;
  /** Parameter t in [0, 1] chosen along the edge curve. */
  labelT: number;
  /** True when the label sits slightly above a mostly flat curve so the full line shows. */
  labelAbove: boolean;
  /** Tab/keyboard order key: left-to-right column, then top-to-bottom row. */
  order: number;
}

export interface MapLayout {
  width: number;
  height: number;
  nodes: PositionedNode[];
  edges: PositionedEdge[];
  spacing: MapSpacing;
}

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const SHORT_LABEL_TEXT: Record<RippleLink["status"], string> = {
  checking: "Checking",
  supported: "Supported",
  limited: "Limited",
  disputed: "Disputed",
  unproven: "Unproven",
};

const LABEL_CANDIDATE_TS = [0.5, 0.36, 0.64, 0.28, 0.72, 0.43, 0.57, 0.22, 0.78];
const LABEL_HEIGHT = 26;
const LABEL_MARGIN = 6;
const FLAT_CURVE_DY = 32;
const FLAT_LABEL_OFFSET_Y = 22;

function estimateWrappedLines(label: string): number {
  const trimmed = label.trim();
  if (trimmed.length === 0) return 1;

  // Approximate ~13 characters per line inside a 136 px card with horizontal padding.
  const charsPerLine = 13;
  const words = trimmed.split(/\s+/);
  let lines = 1;
  let current = 0;

  for (const word of words) {
    const wordLen = Array.from(word).length;
    if (wordLen > charsPerLine) {
      if (current > 0) {
        lines += 1;
        current = 0;
      }
      const extraLines = Math.ceil(wordLen / charsPerLine);
      lines += extraLines - 1;
      current = wordLen % charsPerLine || charsPerLine;
    } else if (current === 0) {
      current = wordLen;
    } else if (current + 1 + wordLen <= charsPerLine) {
      current += 1 + wordLen;
    } else {
      lines += 1;
      current = wordLen;
    }
  }

  return Math.min(3, Math.max(1, lines));
}

function estimateBoxHeight(node: RippleNode, minBoxHeight: number): number {
  const lines = estimateWrappedLines(node.label);
  const kindHeaderHeight = node.kind === "event" || node.kind === "impact" ? 20 : 0;
  const textHeight = lines * 20;
  const directionHeight = 24;
  const verticalPadding = 20;
  return Math.max(
    minBoxHeight,
    kindHeaderHeight + textHeight + directionHeight + verticalPadding,
  );
}

function estimateLabelWidth(status: RippleLink["status"]): number {
  const text = SHORT_LABEL_TEXT[status];
  // Word-only compact pill (curve underneath already displays colour + line style).
  return Math.max(66, Math.round(text.length * 7.6 + 18));
}

function cubicPoint(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  const uu = u * u;
  const uuu = uu * u;
  const tt = t * t;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
  };
}

function makeRect(cx: number, cy: number, width: number, height: number): Rect {
  return {
    left: cx - width / 2,
    top: cy - height / 2,
    right: cx + width / 2,
    bottom: cy + height / 2,
  };
}

function overlapArea(a: Rect, b: Rect, margin: number): number {
  const dx = Math.min(a.right + margin, b.right) - Math.max(a.left - margin, b.left);
  const dy = Math.min(a.bottom + margin, b.bottom) - Math.max(a.top - margin, b.top);
  if (dx <= 0 || dy <= 0) return 0;
  return dx * dy;
}

function nodeRect(box: PositionedNode): Rect {
  return {
    left: box.x,
    top: box.y,
    right: box.x + box.width,
    bottom: box.y + box.height,
  };
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Fans multiple anchors smoothly across the vertical middle of a box edge
 * so outgoing or incoming curves separate cleanly without crossing label pills.
 */
function buildAnchorOffsets(
  groups: Map<string, RippleLink[]>,
  nodeById: Map<string, PositionedNode>,
  peerId: (link: RippleLink) => string,
): Map<string, number> {
  const offsets = new Map<string, number>();

  for (const [, group] of groups) {
    if (group.length <= 1) continue;

    const sorted = group.slice().sort((a, b) => {
      const pa = nodeById.get(peerId(a))!;
      const pb = nodeById.get(peerId(b))!;
      if (pa.y !== pb.y) return pa.y - pb.y;
      return a.id.localeCompare(b.id);
    });

    const maxSpread = Math.min(48, (sorted.length - 1) * 20);
    for (let i = 0; i < sorted.length; i += 1) {
      const fraction = sorted.length === 1 ? 0 : i / (sorted.length - 1) - 0.5;
      offsets.set(sorted[i].id, round(fraction * maxSpread));
    }
  }

  return offsets;
}

/**
 * Deterministic, pure layout for Ripple's cause-and-effect map.
 * - Column is always `node.level`.
 * - Row is arrival order within that column (independent of links or statuses),
 *   so existing boxes never move when links arrive or change labels.
 * - Links naming a missing node are silently skipped.
 */
export function computeMapLayout(
  nodes: readonly RippleNode[],
  links: readonly RippleLink[],
  preset: MapSpacingPreset = "standard",
): MapLayout {
  const spacing = MAP_SPACING[preset];
  const uniqueNodes: RippleNode[] = [];
  const seenNodeIds = new Set<string>();
  for (const node of nodes) {
    if (!seenNodeIds.has(node.id)) {
      seenNodeIds.add(node.id);
      uniqueNodes.push(node);
    }
  }

  // Group nodes by level preserving exact arrival order within each column.
  const columns = new Map<number, RippleNode[]>();
  for (const node of uniqueNodes) {
    const bucket = columns.get(node.level);
    if (bucket) {
      bucket.push(node);
    } else {
      columns.set(node.level, [node]);
    }
  }

  const maxLevel =
    uniqueNodes.length > 0
      ? Math.max(0, ...uniqueNodes.map((n) => n.level))
      : 0;

  const positionedNodes: PositionedNode[] = [];
  const nodeById = new Map<string, PositionedNode>();
  let maxColumnHeight = 0;

  for (let col = 0; col <= maxLevel; col += 1) {
    const colNodes = columns.get(col) ?? [];
    let cursorY = spacing.paddingY;

    for (let row = 0; row < colNodes.length; row += 1) {
      const node = colNodes[row];
      const height = estimateBoxHeight(node, spacing.minBoxHeight);
      const positioned: PositionedNode = {
        node,
        column: col,
        row,
        x: spacing.paddingX + col * (spacing.boxWidth + spacing.colGap),
        y: cursorY,
        width: spacing.boxWidth,
        height,
      };
      positionedNodes.push(positioned);
      nodeById.set(node.id, positioned);
      cursorY += height + spacing.rowGap;
    }

    if (colNodes.length > 0) {
      const colHeight = cursorY - spacing.rowGap + spacing.paddingY;
      if (colHeight > maxColumnHeight) {
        maxColumnHeight = colHeight;
      }
    }
  }

  const validLinks = links.filter(
    (link) => nodeById.has(link.from) && nodeById.has(link.to),
  );

  // Order edges by source column, source row, target column, target row, then id.
  const sortedLinks = validLinks.slice().sort((a, b) => {
    const aFrom = nodeById.get(a.from)!;
    const bFrom = nodeById.get(b.from)!;
    if (aFrom.column !== bFrom.column) return aFrom.column - bFrom.column;
    if (aFrom.row !== bFrom.row) return aFrom.row - bFrom.row;
    const aTo = nodeById.get(a.to)!;
    const bTo = nodeById.get(b.to)!;
    if (aTo.column !== bTo.column) return aTo.column - bTo.column;
    if (aTo.row !== bTo.row) return aTo.row - bTo.row;
    return a.id.localeCompare(b.id);
  });

  const outgoingGroups = new Map<string, RippleLink[]>();
  const incomingGroups = new Map<string, RippleLink[]>();
  for (const link of sortedLinks) {
    const out = outgoingGroups.get(link.from);
    if (out) out.push(link);
    else outgoingGroups.set(link.from, [link]);

    const inc = incomingGroups.get(link.to);
    if (inc) inc.push(link);
    else incomingGroups.set(link.to, [link]);
  }

  const outOffsets = buildAnchorOffsets(outgoingGroups, nodeById, (l) => l.to);
  const inOffsets = buildAnchorOffsets(incomingGroups, nodeById, (l) => l.from);

  const placedLabels: Rect[] = [];
  const boxObstacles: Rect[] = positionedNodes.map(nodeRect);
  const edges: PositionedEdge[] = [];

  for (let order = 0; order < sortedLinks.length; order += 1) {
    const link = sortedLinks[order];
    const from = nodeById.get(link.from)!;
    const to = nodeById.get(link.to)!;

    const p0: Point = {
      x: round(from.x + from.width),
      y: round(from.y + from.height / 2 + (outOffsets.get(link.id) ?? 0)),
    };
    const p3: Point = {
      x: round(to.x),
      y: round(to.y + to.height / 2 + (inOffsets.get(link.id) ?? 0)),
    };

    let p1: Point;
    let p2: Point;

    if (to.column > from.column) {
      const span = p3.x - p0.x;
      const pull = Math.max(44, span * 0.45);
      p1 = { x: round(p0.x + pull), y: p0.y };
      p2 = { x: round(p3.x - pull), y: p3.y };
    } else {
      const lift = Math.max(48, Math.abs(from.y - to.y) * 0.4 + 48);
      const topY = round(Math.min(p0.y, p3.y) - lift);
      p1 = { x: round(p0.x + 36), y: topY };
      p2 = { x: round(p3.x - 36), y: topY };
    }

    const path = `M ${p0.x} ${p0.y} C ${p1.x} ${p1.y}, ${p2.x} ${p2.y}, ${p3.x} ${p3.y}`;
    const labelWidth = estimateLabelWidth(link.status);
    const isMostlyFlat =
      to.column > from.column && Math.abs(p3.y - p0.y) <= FLAT_CURVE_DY;

    let bestT = 0.5;
    let bestPoint = cubicPoint(p0, p1, p2, p3, 0.5);
    let bestAbove = false;
    let bestScore = Number.POSITIVE_INFINITY;

    for (const candidateT of LABEL_CANDIDATE_TS) {
      const rawPt = cubicPoint(p0, p1, p2, p3, candidateT);
      const candidateY =
        isMostlyFlat && rawPt.y - FLAT_LABEL_OFFSET_Y >= LABEL_HEIGHT / 2 + 4
          ? rawPt.y - FLAT_LABEL_OFFSET_Y
          : rawPt.y;
      const above = candidateY !== rawPt.y;
      const pt = { x: rawPt.x, y: candidateY };
      const rect = makeRect(pt.x, pt.y, labelWidth, LABEL_HEIGHT);

      let score = 0;
      for (const other of placedLabels) {
        score += overlapArea(rect, other, LABEL_MARGIN) * 10;
      }
      for (const box of boxObstacles) {
        score += overlapArea(rect, box, 4) * 5;
      }

      if (score === 0) {
        bestT = candidateT;
        bestPoint = pt;
        bestAbove = above;
        bestScore = 0;
        break;
      }

      if (score < bestScore) {
        bestScore = score;
        bestT = candidateT;
        bestPoint = pt;
        bestAbove = above;
      }
    }

    const finalRect = makeRect(bestPoint.x, bestPoint.y, labelWidth, LABEL_HEIGHT);
    placedLabels.push(finalRect);

    edges.push({
      link,
      from,
      to,
      path,
      labelX: round(bestPoint.x),
      labelY: round(bestPoint.y),
      labelT: bestT,
      labelAbove: bestAbove,
      order,
    });
  }

  const columnCount = uniqueNodes.length > 0 ? maxLevel + 1 : 0;
  const width =
    columnCount > 0
      ? spacing.paddingX * 2 +
        columnCount * spacing.boxWidth +
        (columnCount - 1) * spacing.colGap
      : spacing.boxWidth;
  const height =
    maxColumnHeight > 0 ? maxColumnHeight : spacing.minBoxHeight + spacing.paddingY * 2;

  return {
    width,
    height,
    nodes: positionedNodes,
    edges,
    spacing,
  };
}
