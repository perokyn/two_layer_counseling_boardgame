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

type Cell = { col: number; row: number };

function pickRowsBottomToTop(rows: number, k: number): number[] {
  if (k <= 1) return [rows - 1];
  const out: number[] = [];
  for (let i = 0; i < k; i++) {
    out.push(rows - 1 - Math.round((i * (rows - 1)) / (k - 1)));
  }
  return out;
}

function walkWaypoints(waypoints: Cell[]): Cell[] {
  const cells: Cell[] = [];
  for (let w = 0; w < waypoints.length; w++) {
    const target = waypoints[w];
    if (w === 0) {
      cells.push({ ...target });
      continue;
    }
    let { col, row } = cells[cells.length - 1];
    while (col !== target.col || row !== target.row) {
      if (col < target.col) col++;
      else if (col > target.col) col--;
      else if (row < target.row) row++;
      else if (row > target.row) row--;
      cells.push({ col, row });
    }
  }
  return cells;
}

function isValidGridPath(cells: Cell[]): boolean {
  if (cells.length < 2) return cells.length === 1;
  const seen = new Set<string>();
  for (let i = 0; i < cells.length; i++) {
    const key = `${cells[i].col},${cells[i].row}`;
    if (seen.has(key)) return false;
    seen.add(key);
    if (i > 0) {
      const manhattan =
        Math.abs(cells[i].col - cells[i - 1].col) +
        Math.abs(cells[i].row - cells[i - 1].row);
      if (manhattan !== 1) return false;
    }
    for (let j = i + 3; j < cells.length; j++) {
      const dc = cells[i].col - cells[j].col;
      const dr = cells[i].row - cells[j].row;
      if (dc * dc + dr * dr < 2) return false;
    }
  }
  return true;
}

function buildSteps(
  finalCells: Cell[],
  tileSize: number,
  originX: number,
  originY: number,
) {
  const steps: GridStep[] = finalCells.map((cell, i) => {
    const prev = finalCells[Math.max(0, i - 1)];
    const next = finalCells[Math.min(finalCells.length - 1, i + 1)];

    const getDir = (from: Cell, to: Cell): Direction => {
      if (to.col > from.col) return "right";
      if (to.col < from.col) return "left";
      if (to.row > from.row) return "down";
      return "up";
    };

    const dirIn: Direction = i === 0 ? getDir(cell, next) : getDir(prev, cell);
    const dirOut: Direction =
      i === finalCells.length - 1 ? dirIn : getDir(cell, next);

    const x = originX + cell.col * tileSize + tileSize / 2;
    const y = originY + cell.row * tileSize + tileSize / 2;

    const angle = Math.atan2(
      (next.row - prev.row) * tileSize,
      (next.col - prev.col) * tileSize,
    );

    let pieceType: TurnPieceType;
    if (dirIn === dirOut) {
      pieceType =
        dirIn === "left" || dirIn === "right" ? "straight-h" : "straight-v";
    } else {
      const isRightDown =
        (dirIn === "right" && dirOut === "down") ||
        (dirIn === "up" && dirOut === "left");
      const isLeftDown =
        (dirIn === "left" && dirOut === "down") ||
        (dirIn === "up" && dirOut === "right");
      const isRightUp =
        (dirIn === "right" && dirOut === "up") ||
        (dirIn === "down" && dirOut === "left");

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

function buildFourQuadrantWaypoints(
  cL1: number,
  cL2: number,
  cR1: number,
  cR2: number,
  leftRows: number[],
  rightRows: number[],
  leftIndents: number[],
  rightIndents: number[],
  startTrim: number,
  endTrim: number,
): Cell[] {
  const wp: Cell[] = [{ col: cL1 + startTrim, row: leftRows[0] }];
  const kL = leftRows.length;
  for (let t = 0; t < kL - 1; t++) {
    const col =
      t % 2 === 0 ? cL2 - leftIndents[t] : cL1 + leftIndents[t];
    wp.push({ col, row: leftRows[t] });
    wp.push({ col, row: leftRows[t + 1] });
  }
  const kR = rightRows.length;
  for (let t = 0; t < kR - 1; t++) {
    const col =
      t % 2 === 0 ? cR2 - rightIndents[t] : cR1 + rightIndents[t];
    wp.push({ col, row: rightRows[t] });
    wp.push({ col, row: rightRows[t + 1] });
  }
  const lastIsRight = (kR - 1) % 2 === 0;
  wp.push({
    col: lastIsRight ? cR2 - endTrim : cR1 + endTrim,
    row: rightRows[kR - 1],
  });
  return wp;
}

function tryLandscapeLayout(
  count: number,
  tileSize: number,
  width: number,
  height: number,
  rng: () => number,
) {
  const marginX = Math.max(width * 0.055, tileSize * 0.6);
  const marginY = Math.max(height * 0.075, tileSize * 0.6);
  const cols = Math.floor((width - 2 * marginX) / tileSize);
  const rows = Math.floor((height - 2 * marginY) / tileSize);
  if (cols < 6 || rows < 3) return null;

  const originX = (width - cols * tileSize) / 2;
  const originY = (height - rows * tileSize) / 2;
  const gapCols = cols >= 11 ? 2 : 1;
  const cL1 = 0;
  const cL2 = Math.floor((cols - gapCols) / 2) - 1;
  const cR1 = cL2 + 1 + gapCols;
  const cR2 = cols - 1;
  const leftW = cL2 - cL1 + 1;
  const rightW = cR2 - cR1 + 1;

  // 1) Balanced 4-quadrant brook-respecting serpentine (kLeft odd >= 3, kRight >= 2)
  if (leftW >= 3 && rightW >= 3 && rows >= 5) {
    const maxKLeft = Math.floor((rows + 1) / 2);
    const maxKRight = Math.floor((rows + 1) / 2);
    const pairs: { kL: number; kR: number }[] = [];
    for (let kL = 3; kL <= maxKLeft; kL += 2) {
      for (const kR of [kL - 1, kL, kL + 1]) {
        if (kR >= 2 && kR <= maxKRight) pairs.push({ kL, kR });
      }
    }

    for (const { kL, kR } of pairs) {
      const leftRows = pickRowsBottomToTop(rows, kL);
      const rightRows = pickRowsBottomToTop(rows, kR).reverse(); // top (0) -> bottom (rows - 1)
      const maxLeftIndent = Math.max(0, Math.floor((leftW - 3) / 2));
      const maxRightIndent = Math.max(0, Math.floor((rightW - 3) / 2));
      const maxStartTrim = Math.min(2, Math.max(0, leftW - maxLeftIndent - 2));
      const maxEndTrim = Math.min(2, Math.max(0, rightW - maxRightIndent - 2));

      const leftIndents = new Array(kL - 1).fill(0);
      const rightIndents = new Array(kR - 1).fill(0);
      const fullCells = walkWaypoints(
        buildFourQuadrantWaypoints(
          cL1,
          cL2,
          cR1,
          cR2,
          leftRows,
          rightRows,
          leftIndents,
          rightIndents,
          0,
          0,
        ),
      );
      const maxLen = fullCells.length;
      const minLen =
        maxLen -
        2 * ((kL - 1) * maxLeftIndent + (kR - 1) * maxRightIndent) -
        maxStartTrim -
        maxEndTrim;
      if (count < minLen || count > maxLen) continue;

      let deficit = maxLen - count;
      const slots: { side: "L" | "R"; idx: number; max: number }[] = [];
      for (let t = 0; t < kL - 1; t++) {
        if (maxLeftIndent > 0) slots.push({ side: "L", idx: t, max: maxLeftIndent });
      }
      for (let t = 0; t < kR - 1; t++) {
        if (maxRightIndent > 0) slots.push({ side: "R", idx: t, max: maxRightIndent });
      }
      // Distribute pairs of steps across randomly ordered hairpin indents
      const order = slots.map((_, i) => i);
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      let round = 0;
      while (deficit >= 2 && round < 10) {
        let progressed = false;
        for (const sIdx of order) {
          if (deficit < 2) break;
          const slot = slots[sIdx];
          const arr = slot.side === "L" ? leftIndents : rightIndents;
          if (arr[slot.idx] < slot.max) {
            arr[slot.idx]++;
            deficit -= 2;
            progressed = true;
          }
        }
        if (!progressed) break;
        round++;
      }

      const startTrim = Math.min(deficit, maxStartTrim);
      deficit -= startTrim;
      const endTrim = Math.min(deficit, maxEndTrim);
      deficit -= endTrim;

      if (deficit === 0) {
        const cells = walkWaypoints(
          buildFourQuadrantWaypoints(
            cL1,
            cL2,
            cR1,
            cR2,
            leftRows,
            rightRows,
            leftIndents,
            rightIndents,
            startTrim,
            endTrim,
          ),
        );
        if (cells.length === count && isValidGridPath(cells)) {
          return buildSteps(cells, tileSize, originX, originY);
        }
      }
    }
  }

  // 2) Grand 4-corner arch (covers ~18..28 steps across all 4 quadrants)
  if (cols >= 8 && rows >= 5) {
    const baseLen = (rows - 1) + (cols - 1) + (rows - 1) + 1;
    const maxStartTrim = Math.min(2, Math.floor(cols * 0.15));
    const maxEndTrim = Math.min(2, Math.floor(cols * 0.15));
    const minLen = baseLen - 2 * Math.floor((rows - 3) / 2);
    if (count >= minLen && count <= baseLen + maxStartTrim + maxEndTrim) {
      for (let drop = 0; drop <= rows - 4; drop++) {
        const bottomRow = rows - 1 - Math.floor(drop / 2);
        const topRow = Math.ceil(drop / 2);
        if (bottomRow - topRow < 3) continue;
        const archCells = walkWaypoints([
          { col: cL1, row: bottomRow },
          { col: cL1, row: topRow },
          { col: cR2, row: topRow },
          { col: cR2, row: bottomRow },
        ]);
        if (archCells.length === count && isValidGridPath(archCells)) {
          return buildSteps(archCells, tileSize, originX, originY);
        }
        // Optional inward bottom feet if count > archCells.length
        const extra = count - archCells.length;
        if (extra > 0 && extra <= maxStartTrim + maxEndTrim) {
          const sExtra = Math.min(maxStartTrim, Math.ceil(extra / 2));
          const eExtra = extra - sExtra;
          if (eExtra <= maxEndTrim) {
            const cells = walkWaypoints([
              { col: cL1 + sExtra, row: bottomRow },
              { col: cL1, row: bottomRow },
              { col: cL1, row: topRow },
              { col: cR2, row: topRow },
              { col: cR2, row: bottomRow },
              { col: cR2 - eExtra, row: bottomRow },
            ]);
            if (cells.length === count && isValidGridPath(cells)) {
              return buildSteps(cells, tileSize, originX, originY);
            }
          }
        }
      }
    }
  }

  // 3) Sweeping full-canvas S-path for ultra-short boards (11..19 steps)
  if (cols >= 6 && rows >= 3) {
    const fullLen = cols + rows - 1;
    const midCol =
      rng() < 0.5 ? Math.floor((cols - 1) / 2) : Math.ceil((cols - 1) / 2);
    const maxTrim = Math.min(2, midCol - 1, cols - 2 - midCol);
    const diff = fullLen - count;
    if (diff >= 0 && diff <= Math.max(0, maxTrim * 2)) {
      const trimLeft = Math.floor(diff / 2);
      const trimRight = diff - trimLeft;
      const topDown = rng() < 0.5;
      const cells = walkWaypoints(
        topDown
          ? [
              { col: trimLeft, row: 0 },
              { col: midCol, row: 0 },
              { col: midCol, row: rows - 1 },
              { col: cols - 1 - trimRight, row: rows - 1 },
            ]
          : [
              { col: trimLeft, row: rows - 1 },
              { col: midCol, row: rows - 1 },
              { col: midCol, row: 0 },
              { col: cols - 1 - trimRight, row: 0 },
            ],
      );
      if (cells.length === count && isValidGridPath(cells)) {
        return buildSteps(cells, tileSize, originX, originY);
      }
    }
  }

  return null;
}

function tryCompactLayout(
  count: number,
  tileSize: number,
  width: number,
  height: number,
  rng: () => number,
) {
  const marginX = Math.max(width * 0.055, tileSize * 0.55);
  const marginY = Math.max(height * 0.06, tileSize * 0.55);
  const cols = Math.floor((width - 2 * marginX) / tileSize);
  const rows = Math.floor((height - 2 * marginY) / tileSize);
  if (cols < 4 || rows < 4) return null;

  const originX = (width - cols * tileSize) / 2;
  const originY = (height - rows * tileSize) / 2;
  const maxK = Math.floor((rows + 1) / 2);

  for (let k = 2; k <= maxK; k++) {
    const rList = pickRowsBottomToTop(rows, k);
    const maxIndent = Math.max(0, Math.floor((cols - 3) / 2));
    const maxStartTrim = Math.min(2, Math.max(0, cols - maxIndent - 2));
    const maxEndTrim = Math.min(2, Math.max(0, cols - maxIndent - 2));

    const buildCompactWp = (
      indents: number[],
      startTrim: number,
      endTrim: number,
    ): Cell[] => {
      const wp: Cell[] = [{ col: startTrim, row: rList[0] }];
      for (let t = 0; t < k - 1; t++) {
        const col = t % 2 === 0 ? cols - 1 - indents[t] : indents[t];
        wp.push({ col, row: rList[t] });
        wp.push({ col, row: rList[t + 1] });
      }
      const lastRight = (k - 1) % 2 === 0;
      wp.push({
        col: lastRight ? cols - 1 - endTrim : endTrim,
        row: rList[k - 1],
      });
      return wp;
    };

    const indents = new Array(k - 1).fill(0);
    const maxLen = walkWaypoints(buildCompactWp(indents, 0, 0)).length;
    const minLen =
      maxLen - 2 * (k - 1) * maxIndent - maxStartTrim - maxEndTrim;
    if (count < minLen || count > maxLen) continue;

    let deficit = maxLen - count;
    const order = indents.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    let round = 0;
    while (deficit >= 2 && round < 10) {
      let progressed = false;
      for (const idx of order) {
        if (deficit < 2) break;
        if (indents[idx] < maxIndent) {
          indents[idx]++;
          deficit -= 2;
          progressed = true;
        }
      }
      if (!progressed) break;
      round++;
    }

    const startTrim = Math.min(deficit, maxStartTrim);
    deficit -= startTrim;
    const endTrim = Math.min(deficit, maxEndTrim);
    deficit -= endTrim;

    if (deficit === 0) {
      const cells = walkWaypoints(buildCompactWp(indents, startTrim, endTrim));
      if (cells.length === count && isValidGridPath(cells)) {
        return buildSteps(cells, tileSize, originX, originY);
      }
    }
  }

  return null;
}

export function gridTrack(
  count: number,
  seed: number = 42,
  width = 1600,
  height = 900,
) {
  const safeCount = Math.max(2, Math.floor(count));
  const isLandscape = width >= height;
  const scale = isLandscape ? width / 1600 : width / 900;
  const maxTile = Math.max(
    44,
    Math.round((isLandscape ? (safeCount <= 20 ? 168 : 114) : 156) * scale),
  );
  const minTile = Math.max(28, Math.round((isLandscape ? 42 : 38) * scale));

  for (let tileSize = maxTile; tileSize >= minTile; tileSize -= 2) {
    const rng = createPRNG(seed);
    const result = isLandscape
      ? tryLandscapeLayout(safeCount, tileSize, width, height, rng)
      : tryCompactLayout(safeCount, tileSize, width, height, rng);
    if (result) return result;
  }

  // Deterministic fallback for extreme aspect ratios or large counts
  const fallbackSize = Math.max(
    28,
    Math.floor(Math.min(width / 32, height / 18)),
  );
  const cols = Math.max(6, Math.floor((width - fallbackSize) / fallbackSize));
  const rows = Math.max(6, Math.floor((height - fallbackSize) / fallbackSize));
  const originX = (width - cols * fallbackSize) / 2;
  const originY = (height - rows * fallbackSize) / 2;
  const wp: Cell[] = [{ col: 0, row: rows - 1 }];
  let row = rows - 1;
  let goingRight = true;
  while (row >= 0) {
    const edge = goingRight ? cols - 1 : 0;
    wp.push({ col: edge, row });
    if (row >= 2) {
      wp.push({ col: edge, row: row - 2 });
    }
    row -= 2;
    goingRight = !goingRight;
  }
  const cells = walkWaypoints(wp).slice(0, safeCount);
  return buildSteps(cells, fallbackSize, originX, originY);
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
