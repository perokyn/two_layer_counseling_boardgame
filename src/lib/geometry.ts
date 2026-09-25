export const WAYPOINTS = [
  [0.082, 0.775],
  [0.16, 0.82],
  [0.275, 0.755],
  [0.245, 0.52],
  [0.38, 0.44],
  [0.42, 0.62],
  [0.545, 0.78],
  [0.625, 0.66],
  [0.54, 0.485],
  [0.585, 0.36],
  [0.735, 0.3],
  [0.855, 0.44],
  [0.76, 0.6],
  [0.865, 0.78],
  [0.795, 0.22],
  [0.92, 0.14],
];
export type Point = { x: number; y: number; angle: number };

export type TurnPieceType =
  | "straight-h"
  | "straight-v"
  | "turn-left"
  | "turn-right"
  | "turn-down-left"
  | "turn-down-right";

export type Direction = "up" | "down" | "left" | "right";

export type GridStep = Point & {
  col: number;
  row: number;
  pieceType: TurnPieceType;
  dirIn: Direction;
  dirOut: Direction;
};

export function animatedPoint(
  tiles: Point[],
  sequence: number[],
  progress: number,
): Point {
  const fallbackPoint: Point = tiles?.[0] || { x: 0, y: 0, angle: 0 };
  if (!tiles || !tiles.length) return { x: 0, y: 0, angle: 0 };

  const validSeq = (sequence || []).filter(
    (idx) => typeof idx === "number" && Number.isInteger(idx) && idx >= 0 && idx < tiles.length,
  );

  if (!validSeq.length) return fallbackPoint;
  if (validSeq.length === 1) return tiles[validSeq[0]] || fallbackPoint;

  const bounded = Math.max(0, Math.min(1, progress));
  const position = bounded * (validSeq.length - 1);
  const index = Math.floor(position);

  const idxA = validSeq[index];
  const idxB = validSeq[Math.min(validSeq.length - 1, index + 1)];

  const a = tiles[idxA] || fallbackPoint;
  const b = tiles[idxB] || a;
  const t = position - index;

  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: a.angle + ((b.angle - a.angle) || 0) * t,
  };
}

function createPRNG(seed: number) {
  let s = (seed || 42) >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gridTrack(
  count: number,
  seed: number = 42,
  width = 1600,
  height = 900,
) {
  const rng = createPRNG(seed);
  const tileSize = 50;
  const cols = Math.floor(width / tileSize); // 32
  const rows = Math.floor(height / tileSize); // 18

  // We build a 4-quadrant guided serpentine tour across the 32 x 18 grid canvas
  // Quadrant 1 (Bottom-Left): cols 1..15, rows 9..16
  // Quadrant 2 (Top-Left): cols 1..15, rows 1..8
  // Quadrant 3 (Top-Right): cols 16..30, rows 1..8
  // Quadrant 4 (Bottom-Right): cols 16..30, rows 9..16

  const rawPath: { col: number; row: number }[] = [];
  const visited = new Set<string>();

  const pushCell = (c: number, r: number) => {
    const key = `${c},${r}`;
    if (!visited.has(key) && c >= 1 && c <= cols - 2 && r >= 1 && r <= rows - 2) {
      rawPath.push({ col: c, row: r });
      visited.add(key);
    }
  };

  const walkLine = (fromCol: number, fromRow: number, toCol: number, toRow: number) => {
    let c = fromCol;
    let r = fromRow;
    pushCell(c, r);

    while (c !== toCol || r !== toRow) {
      if (c < toCol) c++;
      else if (c > toCol) c--;
      else if (r < toRow) r++;
      else if (r > toRow) r--;
      pushCell(c, r);
    }
  };

  // Build 4-quadrant serpentine path with 2-row / 2-col strides (1-tile gap guarantee)
  // Q1: Bottom-Left
  walkLine(1, 16, 14, 16);
  walkLine(14, 16, 14, 14);
  walkLine(14, 14, 2, 14);
  walkLine(2, 14, 2, 12);
  walkLine(2, 12, 14, 12);
  walkLine(14, 12, 14, 10);
  walkLine(14, 10, 2, 10);

  // Q2: Top-Left (populates top-left region)
  walkLine(2, 10, 2, 8);
  walkLine(2, 8, 14, 8);
  walkLine(14, 8, 14, 6);
  walkLine(14, 6, 2, 6);
  walkLine(2, 6, 2, 4);
  walkLine(2, 4, 14, 4);
  walkLine(14, 4, 14, 2);
  walkLine(14, 2, 15, 2);

  // Q3: Top-Right
  walkLine(15, 2, 29, 2);
  walkLine(29, 2, 29, 4);
  walkLine(29, 4, 17, 4);
  walkLine(17, 4, 17, 6);
  walkLine(17, 6, 29, 6);
  walkLine(29, 6, 29, 8);
  walkLine(29, 8, 17, 8);

  // Q4: Bottom-Right (populates bottom-right region)
  walkLine(17, 8, 17, 10);
  walkLine(17, 10, 29, 10);
  walkLine(29, 10, 29, 12);
  walkLine(29, 12, 17, 12);
  walkLine(17, 12, 17, 14);
  walkLine(17, 14, 29, 14);
  walkLine(29, 14, 29, 16);
  walkLine(29, 16, 17, 16);

  // Slice rawPath directly to get exact count continuous 50px steps
  const finalCells = rawPath.slice(0, count);

  const steps: GridStep[] = finalCells.map((cell, i) => {
    const prev = finalCells[Math.max(0, i - 1)];
    const next = finalCells[Math.min(finalCells.length - 1, i + 1)];

    const getDir = (from: { col: number; row: number }, to: { col: number; row: number }): Direction => {
      if (to.col > from.col) return "right";
      if (to.col < from.col) return "left";
      if (to.row > from.row) return "down";
      return "up";
    };

    const dirIn: Direction = i === 0 ? getDir(cell, next) : getDir(prev, cell);
    const dirOut: Direction = i === finalCells.length - 1 ? dirIn : getDir(cell, next);

    const x = cell.col * tileSize + tileSize / 2;
    const y = cell.row * tileSize + tileSize / 2;

    const angle = Math.atan2(
      (next.row - prev.row) * tileSize,
      (next.col - prev.col) * tileSize,
    );

    let pieceType: TurnPieceType;
    if (dirIn === dirOut) {
      pieceType = dirIn === "left" || dirIn === "right" ? "straight-h" : "straight-v";
    } else {
      const isRightDown = (dirIn === "right" && dirOut === "down") || (dirIn === "up" && dirOut === "left");
      const isLeftDown = (dirIn === "left" && dirOut === "down") || (dirIn === "up" && dirOut === "right");
      const isRightUp = (dirIn === "right" && dirOut === "up") || (dirIn === "down" && dirOut === "left");

      if (isRightDown) pieceType = "turn-down-left";
      else if (isLeftDown) pieceType = "turn-down-right";
      else if (isRightUp) pieceType = "turn-left";
      else pieceType = "turn-right";
    }

    return {
      x,
      y,
      col: cell.col,
      row: cell.row,
      angle,
      pieceType,
      dirIn,
      dirOut,
    };
  });

  const samples = steps.map((s, idx) => ({
    x: s.x,
    y: s.y,
    distance: idx * tileSize,
  }));

  return { tiles: steps, samples, size: tileSize };
}

export function track(count: number, width = 1600, height = 900, seed?: number) {
  if (typeof seed === "number") {
    return gridTrack(count, seed, width, height);
  }
  const points = WAYPOINTS.map(([x, y]) => ({ x: x * width, y: y * height }));
  const samples: { x: number; y: number; distance: number }[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)],
      p1 = points[i],
      p2 = points[i + 1],
      p3 = points[Math.min(points.length - 1, i + 2)];
    for (let k = 0; k <= 100; k++) {
      const t = k / 100;
      const axis = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b +
          (-a + c) * t +
          (2 * a - 5 * b + 4 * c - d) * t * t +
          (-a + 3 * b - 3 * c + d) * t * t * t);
      const x = axis(p0.x, p1.x, p2.x, p3.x),
        y = axis(p0.y, p1.y, p2.y, p3.y),
        last = samples.at(-1);
      samples.push({
        x,
        y,
        distance: last ? last.distance + Math.hypot(x - last.x, y - last.y) : 0,
      });
    }
  }
  const length = samples.at(-1)!.distance,
    delta = length / (count - 1);
  let cursor = 1;
  const tiles: Point[] = Array.from({ length: count }, (_, i) => {
    const d = i * delta;
    while (cursor < samples.length - 1 && samples[cursor].distance < d)
      cursor++;
    const a = samples[cursor - 1],
      b = samples[cursor],
      ratio = (d - a.distance) / (b.distance - a.distance || 1);
    return {
      x: a.x + (b.x - a.x) * ratio,
      y: a.y + (b.y - a.y) * ratio,
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    };
  });
  return { tiles, samples, size: delta * 1.08 };
}
