import type { RippleLink, RippleNode } from "@/lib/ripple/types";

export const DEFAULT_MAP_WIDTH = 1080;
/** Narrower screens get the vertical route instead. */
export const MIN_MAP_WIDTH = 920;

export const STATION_RADIUS = 14;
/** Room for half a station name on each side, so that names never leave the map. */
const SIDE = 92;
const TOP = 56;
const BOTTOM = 12;
const MAX_COLUMN_GAP = 330;
const NAME_GAP = 9;
/** The event and the user's own costs have bigger stations than the stops between them. */
export const BIG_STATION_RADIUS = 19;
const NAME_LINE = 20;
/** Lines that share a station run side by side, as on a metro map. */
const TRACK_GAP = 12;
const CORNER = 14;

/** Every label gets the same room, so none jumps when its word changes. */
export const LABEL_WIDTH = 124;
export const LABEL_HEIGHT = 32;
const LABEL_LIFT = 27;

export interface Point {
  x: number;
  y: number;
}

export interface PositionedNode {
  node: RippleNode;
  column: number;
  row: number;
  /** The middle of the station. */
  x: number;
  y: number;
  /** How many lines share this station. It is drawn longer when there are more. */
  tracks: number;
  nameTop: number;
  nameWidth: number;
  nameHeight: number;
}

export interface PositionedEdge {
  link: RippleLink;
  from: PositionedNode;
  to: PositionedNode;
  points: Point[];
  path: string;
  labelX: number;
  labelY: number;
  /** Reading and Tab order: left to right, then top to bottom. */
  order: number;
}

export interface MapLayout {
  width: number;
  height: number;
  nodes: PositionedNode[];
  edges: PositionedEdge[];
}

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const round = (n: number) => Math.round(n * 10) / 10;
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** How many lines a name needs, up to three. */
function countNameLines(label: string, width: number): number {
  const fits = Math.max(8, Math.floor(width / 9));
  let lines = 1;
  let used = 0;
  for (const word of label.trim().split(/\s+/)) {
    const length = Array.from(word).length;
    if (used > 0 && used + 1 + length > fits) {
      lines += 1;
      used = 0;
    }
    lines += Math.max(0, Math.ceil(length / fits) - 1);
    used += (used > 0 ? 1 : 0) + length;
  }
  return Math.min(3, lines);
}

/** Counts pairs of links that cross, for the given order of stations. */
function countCrossings(columns: RippleNode[][], links: readonly RippleLink[]): number {
  const place = new Map(
    columns.flatMap((column, c) => column.map((node, r) => [node.id, { c, r }] as const)),
  );
  let count = 0;
  for (let i = 0; i < links.length; i += 1) {
    for (let j = i + 1; j < links.length; j += 1) {
      const [a, b] = [place.get(links[i].from)!, place.get(links[i].to)!];
      const [c, d] = [place.get(links[j].from)!, place.get(links[j].to)!];
      if (a.c === c.c && b.c === d.c && (a.r - c.r) * (b.r - d.r) < 0) count += 1;
    }
  }
  return count;
}

/**
 * Moves stations up or down their column so that fewer lines cross. Only the links
 * themselves count, never their labels, so nothing moves while evidence arrives.
 */
function orderColumns(columns: RippleNode[][], links: readonly RippleLink[]): RippleNode[][] {
  let best = columns;
  let fewest = countCrossings(columns, links);
  let current = columns;
  for (let sweep = 0; sweep < 6 && fewest > 0; sweep += 1) {
    const isForward = sweep % 2 === 0;
    current = current.map((column) => column.slice());
    const order = current.map((_, index) => index);
    for (const c of isForward ? order : order.reverse()) {
      const rank = new Map(
        current.flatMap((column) =>
          column.map((node, r) => [node.id, (r + 0.5) / column.length] as const),
        ),
      );
      const wanted = (node: RippleNode) => {
        const others = links
          .filter((link) => (isForward ? link.to : link.from) === node.id)
          .map((link) => rank.get(isForward ? link.from : link.to)!);
        return others.length > 0 ? mean(others) : rank.get(node.id)!;
      };
      current[c].sort((a, b) => wanted(a) - wanted(b));
    }
    const count = countCrossings(current, links);
    if (count < fewest) {
      best = current;
      fewest = count;
    }
  }
  return best;
}

/**
 * Puts each station as near as possible to where it wants to be, in order, and never
 * closer to the next one than it needs. Neighbours that push each other share the shift.
 */
function spread(wanted: number[], needs: number[]): number[] {
  const offsets = [0];
  for (const need of needs.slice(0, -1)) offsets.push(offsets[offsets.length - 1] + need);
  const blocks: { sum: number; count: number }[] = [];
  wanted.forEach((value, index) => {
    blocks.push({ sum: value - offsets[index], count: 1 });
    while (blocks.length > 1) {
      const [upper, lower] = blocks.slice(-2);
      if (upper.sum / upper.count <= lower.sum / lower.count) break;
      blocks.splice(-2, 2, { sum: upper.sum + lower.sum, count: upper.count + lower.count });
    }
  });
  return blocks
    .flatMap(({ sum, count }) => Array.from({ length: count }, () => sum / count))
    .map((value, index) => value + offsets[index]);
}

/** Straight ahead, then a slope, then straight to the station, as on a metro map. */
function drawRoute(start: Point, end: Point, lead: number): Point[] {
  const rise = Math.abs(end.y - start.y);
  const run = end.x - start.x;
  if (run <= 0) {
    // A link that goes back is not expected. It takes a way over the top.
    const top = Math.min(start.y, end.y) - 64;
    return [start, { x: start.x + 30, y: top }, { x: end.x - 30, y: top }, end];
  }
  if (rise < 1) return [start, end];
  if (rise <= run - lead - 34) {
    return [start, { x: start.x + lead, y: start.y }, { x: start.x + lead + rise, y: end.y }, end];
  }
  const slope = Math.max(40, run - 2 * lead);
  const before = (run - slope) / 2;
  return [start, { x: start.x + before, y: start.y }, { x: end.x - before, y: end.y }, end];
}

/** The points as an SVG path with soft corners. */
export function toPath(points: Point[]): string {
  const at = ({ x, y }: Point) => `${round(x)} ${round(y)}`;
  let path = `M ${at(points[0])}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [before, corner, after] = [points[i - 1], points[i], points[i + 1]];
    const toward = (other: Point): Point => {
      const length = Math.hypot(other.x - corner.x, other.y - corner.y) || 1;
      const step = Math.min(CORNER, length / 2) / length;
      return {
        x: corner.x + (other.x - corner.x) * step,
        y: corner.y + (other.y - corner.y) * step,
      };
    };
    path += ` L ${at(toward(before))} Q ${at(corner)} ${at(toward(after))}`;
  }
  return `${path} L ${at(points[points.length - 1])}`;
}

/** The place of each link among the lines that share a station: "a" above "b" above "c". */
function sideBySide(
  links: readonly RippleLink[],
  station: (link: RippleLink) => string,
  otherY: (link: RippleLink) => number,
): Map<string, number> {
  const offsets = new Map<string, number>();
  for (const group of Map.groupBy(links, station).values()) {
    group
      .toSorted((a, b) => otherY(a) - otherY(b) || a.id.localeCompare(b.id))
      .forEach((link, index) => offsets.set(link.id, (index - (group.length - 1) / 2) * TRACK_GAP));
  }
  return offsets;
}

const overlap = (a: Rect, b: Rect, margin: number): number =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left) + margin) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) + margin);

const labelRect = ({ x, y }: Point): Rect => ({
  left: x - LABEL_WIDTH / 2,
  right: x + LABEL_WIDTH / 2,
  top: y - LABEL_HEIGHT / 2,
  bottom: y + LABEL_HEIGHT / 2,
});

const isInside = (p: Point, rect: Rect): boolean =>
  p.x > rect.left && p.x < rect.right && p.y > rect.top && p.y < rect.bottom;

/** Points along a line, close enough together that no label can slip between them. */
function pointsAlong(points: Point[]): Point[] {
  return points.slice(1).flatMap((end, index) => {
    const start = points[index];
    const steps = Math.max(1, Math.round(Math.hypot(end.x - start.x, end.y - start.y) / 10));
    return Array.from({ length: steps + 1 }, (_, i) => ({
      x: start.x + ((end.x - start.x) * i) / steps,
      y: start.y + ((end.y - start.y) * i) / steps,
    }));
  });
}

/** Where a label could go: over a flat stretch first, then beside a station, or else on a slope. */
function labelPlaces(points: Point[]): Point[] {
  const flat: Point[] = [];
  const [start, end] = [points[0], points[points.length - 1]];
  const beside = STATION_RADIUS + 12 + LABEL_WIDTH / 2;
  const near = [-LABEL_LIFT, LABEL_LIFT].flatMap((dy) => [
    { x: end.x - beside, y: end.y + dy },
    { x: start.x + beside, y: start.y + dy },
  ]);
  const sloped: Point[] = [];
  points.slice(1).forEach((end, index) => {
    const start = points[index];
    const at = (share: number, dy = 0) => ({
      x: start.x + (end.x - start.x) * share,
      y: start.y + (end.y - start.y) * share + dy,
    });
    if (Math.abs(end.y - start.y) < 1) {
      if (end.x - start.x < LABEL_WIDTH) return;
      for (const dy of [-LABEL_LIFT, LABEL_LIFT])
        for (const share of [0.5, 0.38, 0.62, 0.28, 0.72]) flat.push(at(share, dy));
    } else {
      for (const share of [0.5, 0.35, 0.65]) sloped.push(at(share));
    }
  });
  return [...flat, ...near, ...sloped];
}

/**
 * Chooses a place for every label. Each place has a cost: for covering a name, another line
 * or another label. Two labels may have to move together to make room, so pairs are tried too.
 */
function placeLabels(routes: Point[][], stations: Rect[]): Point[] {
  const lines = routes.map(pointsAlong);
  const options = routes.map((points, own) =>
    labelPlaces(points).map((point, preference) => {
      const rect = labelRect(point);
      let cost = preference;
      lines.forEach((line, index) => {
        if (index !== own) cost += 60 * line.filter((p) => isInside(p, rect)).length;
      });
      for (const station of stations) cost += 5 * overlap(rect, station, 2);
      return { point, rect, cost };
    }),
  );
  type Option = (typeof options)[number][number];
  const between = (a: Option, b: Option) => 10 * overlap(a.rect, b.rect, 6);

  const chosen = options.map((own) =>
    own.reduce((best, next) => (next.cost < best.cost ? next : best)),
  );
  const withOthers = (option: Option, ...except: number[]) =>
    chosen.reduce(
      (sum, other, index) => (except.includes(index) ? sum : sum + between(option, other)),
      option.cost,
    );
  for (let turn = 0, isBetter = true; isBetter && turn < 5; turn += 1) {
    isBetter = false;
    for (let a = 0; a < options.length; a += 1) {
      for (let b = a; b < options.length; b += 1) {
        const costOf = (first: Option, second: Option) =>
          a === b
            ? withOthers(first, a)
            : withOthers(first, a, b) + withOthers(second, a, b) + between(first, second);
        let lowest = costOf(chosen[a], chosen[b]);
        for (const first of options[a]) {
          for (const second of a === b ? [first] : options[b]) {
            const cost = costOf(first, second);
            if (cost >= lowest - 0.01) continue;
            lowest = cost;
            [chosen[a], chosen[b]] = [first, second];
            isBetter = true;
          }
        }
      }
    }
  }
  return chosen.map(({ point }) => point);
}

/**
 * Lays the map out as metro lines. The column is always the level of a box. The result
 * depends only on the boxes, the links between them and the width.
 */
export function computeMapLayout(
  nodes: readonly RippleNode[],
  links: readonly RippleLink[],
  availableWidth = DEFAULT_MAP_WIDTH,
): MapLayout {
  const unique = [...new Map(nodes.map((node) => [node.id, node])).values()];
  const known = new Set(unique.map(({ id }) => id));
  const valid = links.filter((link) => known.has(link.from) && known.has(link.to));

  const levels = [...new Set(unique.map(({ level }) => level))].sort((a, b) => a - b);
  const columns = orderColumns(
    levels.map((level) => unique.filter((node) => node.level === level)),
    valid,
  );
  const gaps = Math.max(1, columns.length - 1);
  const columnGap = Math.min(
    MAX_COLUMN_GAP,
    (Math.max(MIN_MAP_WIDTH, availableWidth) - 2 * SIDE) / gaps,
  );
  const nameWidth = Math.round(Math.min(2 * SIDE - 8, columnGap - 76));

  // The name, and one more line: "Event", or the direction, or "Your cost" and the direction.
  const nameHeight = (node: RippleNode) =>
    (countNameLines(node.label, nameWidth) + (node.kind === "impact" ? 2 : 1)) * NAME_LINE + 4;
  const radius = (node: RippleNode) =>
    node.kind === "effect" ? STATION_RADIUS : BIG_STATION_RADIUS;
  const tracksAt = (node: RippleNode) =>
    Math.max(
      1,
      valid.filter((link) => link.from === node.id).length,
      valid.filter((link) => link.to === node.id).length,
    );
  /** How far the lines at a station reach above and below its middle. */
  const reach = (node: RippleNode) => ((tracksAt(node) - 1) * TRACK_GAP) / 2;
  /** From one station to the next: its name, and then the label over the next line. */
  const need = (node: RippleNode, next?: RippleNode) =>
    radius(node) +
    reach(node) +
    NAME_GAP +
    nameHeight(node) +
    (next ? reach(next) : 0) +
    LABEL_LIFT +
    LABEL_HEIGHT / 2 +
    8;

  // The fullest column sets the height. The others line up with it, away on both sides.
  const y = new Map<string, number>();
  const fullness = columns.map((column) =>
    column.reduce((sum, node, r) => sum + need(node, column[r + 1]), 0),
  );
  const first = fullness.indexOf(Math.max(...fullness));
  const place = (c: number, wanted: (node: RippleNode, index: number) => number) =>
    spread(
      columns[c].map(wanted),
      columns[c].map((node, r) => need(node, columns[c][r + 1])),
    ).forEach((value, r) => y.set(columns[c][r].id, value));
  if (columns.length > 0) place(first, () => 0);
  const follow = (c: number, neighbours: (node: RippleNode) => string[]) => {
    const middle = mean([...y.values()]);
    place(c, (node) => {
      const placed = neighbours(node).flatMap((id) => (y.has(id) ? [y.get(id)!] : []));
      return placed.length > 0 ? mean(placed) : middle;
    });
  };
  for (let c = first - 1; c >= 0; c -= 1) {
    follow(c, (node) => valid.filter((link) => link.from === node.id).map((link) => link.to));
  }
  for (let c = first + 1; c < columns.length; c += 1) {
    follow(c, (node) => valid.filter((link) => link.to === node.id).map((link) => link.from));
  }

  const highest = Math.min(...y.values());
  const topReach = Math.max(0, ...columns.map((column) => reach(column[0])));
  const placed = columns.flatMap((column, c) =>
    column.map((node, row): PositionedNode => {
      const middle = round(y.get(node.id)! - highest + TOP + topReach);
      return {
        node,
        column: c,
        row,
        x: round(SIDE + c * columnGap),
        y: middle,
        tracks: tracksAt(node),
        nameTop: round(middle + radius(node) + reach(node) + NAME_GAP),
        nameWidth,
        nameHeight: nameHeight(node),
      };
    }),
  );
  const byId = new Map(placed.map((item) => [item.node.id, item]));

  const leaving = sideBySide(
    valid,
    (link) => link.from,
    (link) => byId.get(link.to)!.y,
  );
  const arriving = sideBySide(
    valid,
    (link) => link.to,
    (link) => byId.get(link.from)!.y,
  );
  const sorted = valid.toSorted((a, b) => {
    const [aFrom, bFrom] = [byId.get(a.from)!, byId.get(b.from)!];
    const [aTo, bTo] = [byId.get(a.to)!, byId.get(b.to)!];
    return (
      aFrom.column - bFrom.column ||
      aFrom.row - bFrom.row ||
      aTo.column - bTo.column ||
      aTo.row - bTo.row ||
      a.id.localeCompare(b.id)
    );
  });
  const isAlone = (link: RippleLink, end: "from" | "to") =>
    valid.filter((other) => other[end] === link[end]).length === 1;
  const routes = sorted.map((link) => {
    const [from, to] = [byId.get(link.from)!, byId.get(link.to)!];
    const start = { x: from.x, y: from.y + leaving.get(link.id)! };
    const end = { x: to.x, y: to.y + arriving.get(link.id)! };
    // A step too small to be a slope looks like a mistake. The station hides the difference.
    if (Math.abs(end.y - start.y) < STATION_RADIUS - 4) {
      if (isAlone(link, "from")) start.y = end.y;
      else if (isAlone(link, "to")) end.y = start.y;
    }
    return drawRoute(start, end, nameWidth / 2 + 10);
  });

  const stations = placed.flatMap((item): Rect[] => [
    { left: item.x - 24, right: item.x + 24, top: item.y - 24, bottom: item.nameTop },
    {
      left: item.x - item.nameWidth / 2,
      right: item.x + item.nameWidth / 2,
      top: item.nameTop,
      bottom: item.nameTop + item.nameHeight,
    },
  ]);
  const labels = placeLabels(routes, stations);

  const edges = sorted.map((link, order): PositionedEdge => ({
    link,
    from: byId.get(link.from)!,
    to: byId.get(link.to)!,
    points: routes[order],
    path: toPath(routes[order]),
    labelX: round(labels[order].x),
    labelY: round(labels[order].y),
    order,
  }));

  return {
    width: round(2 * SIDE + (columns.length > 1 ? (columns.length - 1) * columnGap : 0)),
    height: round(
      Math.max(
        TOP + BOTTOM,
        ...placed.map((item) => item.nameTop + item.nameHeight),
        ...edges.map(({ labelY }) => labelY + LABEL_HEIGHT / 2),
      ) + BOTTOM,
    ),
    nodes: placed,
    edges,
  };
}

const HAS_EVIDENCE = new Set<RippleLink["status"]>(["supported", "limited", "disputed"]);

/**
 * The ways from the event that evidence covers, each as far as it goes. A train runs on
 * these, so it never leaves on a link that nobody could prove.
 */
export function findProvenRoutes({ nodes, edges }: MapLayout, most = 3): string[] {
  const proven = edges.filter(({ link }) => HAS_EVIDENCE.has(link.status));
  const routes = new Map<string, Point[]>();
  const walk = (id: string, points: Point[], seen: Set<string>) => {
    const next = proven.filter(({ link }) => link.from === id && !seen.has(link.to));
    if (next.length === 0 && points.length > 0 && !routes.has(id)) routes.set(id, points);
    for (const edge of next) {
      walk(
        edge.link.to,
        [...points, ...edge.points.slice(points.length > 0 ? 1 : 0)],
        new Set([...seen, edge.link.to]),
      );
    }
  };
  for (const { node } of nodes) if (node.kind === "event") walk(node.id, [], new Set([node.id]));
  return [...routes.values()]
    .toSorted((a, b) => b[b.length - 1].x - a[a.length - 1].x)
    .slice(0, most)
    .map(toPath);
}
