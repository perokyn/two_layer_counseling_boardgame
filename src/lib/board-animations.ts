import type { GameState, MovementSegment } from "./game";
import { animatedPoint, type Point } from "./geometry";

export type TimelineItem = {
  segment: MovementSegment;
  startMs: number;
  endMs: number;
};

export type AnimationTimeline = {
  items: TimelineItem[];
  totalMs: number;
};

export type BirdCarrierState = {
  x: number;
  y: number;
  shadowX: number;
  shadowY: number;
  facing: 1 | -1;
  alpha: number;
  carrying: boolean;
  wingPhase: number;
};

export type BalloonCarrierState = {
  x: number;
  y: number;
  shadowX: number;
  shadowY: number;
  alpha: number;
  inBasket: boolean;
  sway: number;
};

export type AnimationSample = {
  kind: MovementSegment["kind"];
  figureX: number;
  figureY: number;
  hopY: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  inBasket: boolean;
  bird: BirdCarrierState | null;
  balloon: BalloonCarrierState | null;
};

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function easeOutCubic(t: number) {
  const u = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - u, 3);
}

function easeInCubic(t: number) {
  const u = Math.max(0, Math.min(1, t));
  return u * u * u;
}

function easeInOutCubic(t: number) {
  const u = Math.max(0, Math.min(1, t));
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

function quadBezier(p0: Point, p1: { x: number; y: number }, p2: Point, t: number) {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
  };
}

function validIndex(idx: unknown, tileCount: number): idx is number {
  return (
    typeof idx === "number" &&
    Number.isInteger(idx) &&
    idx >= 0 &&
    idx < tileCount
  );
}

export function movementSignature(
  state: GameState | null | undefined,
): string | null {
  if (!state?.movement) return null;
  return JSON.stringify([
    state.movement.role,
    state.movement.path,
    state.movement.fallback,
    state.movement.segments ?? null,
    state.lastRoll,
    state.positions,
  ]);
}

export function isNewBoardMovement(
  prev: GameState | null,
  next: GameState,
): boolean {
  if (!prev || !next.movement) return false;
  return movementSignature(prev) !== movementSignature(next);
}

export function resolveSegments(
  movement: GameState["movement"],
  fromPos: number,
  tileCount: number,
): MovementSegment[] {
  if (!movement || tileCount <= 0) return [];
  const safeFrom = validIndex(fromPos, tileCount) ? fromPos : 0;

  if (movement.segments && movement.segments.length > 0) {
    const valid: MovementSegment[] = [];
    for (const seg of movement.segments) {
      if (!validIndex(seg.from, tileCount) || !validIndex(seg.to, tileCount))
        continue;
      const cleanPath = (seg.path || []).filter((p) => validIndex(p, tileCount));
      if (seg.from !== seg.to && cleanPath.length > 0) {
        valid.push({
          kind: seg.kind,
          from: seg.from,
          to: seg.to,
          path: cleanPath,
        });
      }
    }
    if (valid.length > 0) return valid;
  }

  const validPath = (movement.path || []).filter((p) => validIndex(p, tileCount));
  if (validPath.length === 0) return [];
  const last = validPath[validPath.length - 1];
  return [
    {
      kind: "walk",
      from: safeFrom,
      to: last,
      path: validPath,
    },
  ];
}

export function buildAnimationTimeline(
  segments: MovementSegment[],
): AnimationTimeline {
  if (!segments.length) return { items: [], totalMs: 0 };

  const rawDurations = segments.map((seg) => {
    if (seg.kind === "bird") return 2100;
    if (seg.kind === "balloon") return 2500;
    return Math.min(1800, Math.max(420, seg.path.length * 165));
  });

  const rawTotal = rawDurations.reduce((a, b) => a + b, 0);
  const scale = rawTotal > 5800 ? 5800 / rawTotal : 1;

  const items: TimelineItem[] = [];
  let cursor = 0;
  for (let i = 0; i < segments.length; i++) {
    const dur = Math.round(rawDurations[i] * scale);
    items.push({
      segment: segments[i],
      startMs: cursor,
      endMs: cursor + dur,
    });
    cursor += dur;
  }

  return { items, totalMs: cursor };
}

export function sampleBoardAnimation(
  tiles: Point[],
  timeline: AnimationTimeline,
  elapsedMs: number,
  tileSize: number,
): AnimationSample {
  const fallbackPt = tiles[0] || { x: 0, y: 0, angle: 0 };
  if (!timeline.items.length || !tiles.length) {
    return {
      kind: "walk",
      figureX: fallbackPt.x,
      figureY: fallbackPt.y,
      hopY: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      inBasket: false,
      bird: null,
      balloon: null,
    };
  }

  const clamped = Math.max(0, Math.min(timeline.totalMs, elapsedMs));
  let active = timeline.items[timeline.items.length - 1];
  for (const item of timeline.items) {
    if (clamped <= item.endMs) {
      active = item;
      break;
    }
  }

  const seg = active.segment;
  const span = Math.max(1, active.endMs - active.startMs);
  const u = Math.max(0, Math.min(1, (clamped - active.startMs) / span));
  const fromPt = tiles[seg.from] || fallbackPt;
  const toPt = tiles[seg.to] || fromPt;
  const facing: 1 | -1 = toPt.x >= fromPt.x ? 1 : -1;

  if (seg.kind === "bird") {
    const hoverOffset = tileSize * 0.65;
    const carryLift = tileSize * 0.85;
    const dist = Math.hypot(toPt.x - fromPt.x, toPt.y - fromPt.y);
    const arcPeak = Math.max(85, dist * 0.22);

    if (u < 0.22) {
      const k = easeOutCubic(u / 0.22);
      const bx = lerp(fromPt.x - facing * 240, fromPt.x, k);
      const by = lerp(fromPt.y - 190, fromPt.y - hoverOffset, k);
      return {
        kind: "bird",
        figureX: fromPt.x,
        figureY: fromPt.y,
        hopY: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        inBasket: false,
        bird: {
          x: bx,
          y: by,
          shadowX: bx,
          shadowY: lerp(fromPt.y - 8, fromPt.y, k),
          facing,
          alpha: Math.min(1, (u / 0.22) * 1.4),
          carrying: false,
          wingPhase: u * 26,
        },
        balloon: null,
      };
    }

    if (u < 0.34) {
      const k = easeInOutCubic((u - 0.22) / 0.12);
      const lift = lerp(0, carryLift, k);
      return {
        kind: "bird",
        figureX: fromPt.x,
        figureY: fromPt.y,
        hopY: -lift,
        scaleX: 1,
        scaleY: 1,
        rotation: facing * 0.05 * k,
        inBasket: false,
        bird: {
          x: fromPt.x,
          y: fromPt.y - hoverOffset - lift,
          shadowX: fromPt.x,
          shadowY: fromPt.y,
          facing,
          alpha: 1,
          carrying: true,
          wingPhase: u * 30,
        },
        balloon: null,
      };
    }

    if (u < 0.78) {
      const k = easeInOutCubic((u - 0.34) / 0.44);
      const ctrl = {
        x: (fromPt.x + toPt.x) / 2,
        y: Math.min(fromPt.y, toPt.y) - arcPeak,
      };
      const arcPt = quadBezier(fromPt, ctrl, toPt, k);
      const gx = lerp(fromPt.x, toPt.x, k);
      const gy = lerp(fromPt.y, toPt.y, k);
      return {
        kind: "bird",
        figureX: arcPt.x,
        figureY: arcPt.y,
        hopY: -carryLift,
        scaleX: 1,
        scaleY: 1,
        rotation: facing * 0.08,
        inBasket: false,
        bird: {
          x: arcPt.x,
          y: arcPt.y - hoverOffset - carryLift,
          shadowX: gx,
          shadowY: gy,
          facing,
          alpha: 1,
          carrying: true,
          wingPhase: u * 30,
        },
        balloon: null,
      };
    }

    if (u < 0.9) {
      const k = easeOutCubic((u - 0.78) / 0.12);
      const lift = lerp(carryLift, 0, k);
      return {
        kind: "bird",
        figureX: toPt.x,
        figureY: toPt.y,
        hopY: -lift,
        scaleX: 1,
        scaleY: 1,
        rotation: facing * 0.05 * (1 - k),
        inBasket: false,
        bird: {
          x: toPt.x,
          y: toPt.y - hoverOffset - lift,
          shadowX: toPt.x,
          shadowY: toPt.y,
          facing,
          alpha: 1,
          carrying: k < 0.85,
          wingPhase: u * 28,
        },
        balloon: null,
      };
    }

    const k = easeInCubic((u - 0.9) / 0.1);
    const bx = lerp(toPt.x, toPt.x + facing * 220, k);
    const by = lerp(toPt.y - hoverOffset, toPt.y - 200, k);
    return {
      kind: "bird",
      figureX: toPt.x,
      figureY: toPt.y,
      hopY: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      inBasket: false,
      bird: {
        x: bx,
        y: by,
        shadowX: lerp(toPt.x, toPt.x + facing * 120, k),
        shadowY: toPt.y,
        facing,
        alpha: Math.max(0, 1 - k),
        carrying: false,
        wingPhase: u * 26,
      },
      balloon: null,
    };
  }

  if (seg.kind === "balloon") {
    const altitude = Math.max(95, tileSize * 1.6);

    if (u < 0.24) {
      const k = easeOutCubic(u / 0.24);
      const bx = fromPt.x;
      const by = lerp(fromPt.y - 240, fromPt.y, k);
      return {
        kind: "balloon",
        figureX: fromPt.x,
        figureY: fromPt.y,
        hopY: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        inBasket: false,
        bird: null,
        balloon: {
          x: bx,
          y: by,
          shadowX: fromPt.x,
          shadowY: fromPt.y,
          alpha: Math.min(1, (u / 0.24) * 1.5),
          inBasket: false,
          sway: Math.sin(k * Math.PI) * 0.04,
        },
      };
    }

    if (u < 0.36) {
      const k = (u - 0.24) / 0.12;
      const hopY = -Math.sin(k * Math.PI) * tileSize * 0.45 - k * tileSize * 0.12;
      const inBasket = k >= 0.45;
      return {
        kind: "balloon",
        figureX: fromPt.x,
        figureY: fromPt.y,
        hopY,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        inBasket,
        bird: null,
        balloon: {
          x: fromPt.x,
          y: fromPt.y,
          shadowX: fromPt.x,
          shadowY: fromPt.y,
          alpha: 1,
          inBasket,
          sway: 0,
        },
      };
    }

    if (u < 0.78) {
      const k = easeInOutCubic((u - 0.36) / 0.42);
      const lift = Math.sin(k * Math.PI) * altitude;
      const driftX = Math.sin(k * Math.PI * 2) * 14;
      const gx = lerp(fromPt.x, toPt.x, k);
      const gy = lerp(fromPt.y, toPt.y, k);
      const bx = gx + Math.sin(k * Math.PI) * (driftX * 0.5);
      const by = gy - lift;
      const sway = Math.cos(k * Math.PI * 2) * 0.06;
      return {
        kind: "balloon",
        figureX: bx,
        figureY: by,
        hopY: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: sway * 0.7,
        inBasket: true,
        bird: null,
        balloon: {
          x: bx,
          y: by,
          shadowX: gx,
          shadowY: gy,
          alpha: 1,
          inBasket: true,
          sway,
        },
      };
    }

    if (u < 0.89) {
      const k = (u - 0.78) / 0.11;
      const hopY = -Math.sin(k * Math.PI) * tileSize * 0.42;
      const inBasket = k < 0.45;
      return {
        kind: "balloon",
        figureX: toPt.x,
        figureY: toPt.y,
        hopY,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        inBasket,
        bird: null,
        balloon: {
          x: toPt.x,
          y: toPt.y,
          shadowX: toPt.x,
          shadowY: toPt.y,
          alpha: 1,
          inBasket,
          sway: 0,
        },
      };
    }

    const k = easeInCubic((u - 0.89) / 0.11);
    return {
      kind: "balloon",
      figureX: toPt.x,
      figureY: toPt.y,
      hopY: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      inBasket: false,
      bird: null,
      balloon: {
        x: toPt.x + k * 24,
        y: lerp(toPt.y, toPt.y - 230, k),
        shadowX: toPt.x + k * 16,
        shadowY: toPt.y,
        alpha: Math.max(0, 1 - k),
        inBasket: false,
        sway: k * 0.05,
      },
    };
  }

  // Standard step-by-step walk segment
  const seq = [seg.from, ...seg.path];
  const pt = animatedPoint(tiles, seq, u);
  const stepT = seq.length > 1 ? (u * (seq.length - 1)) % 1 : 0;
  const arc = u >= 1 ? 0 : Math.sin(stepT * Math.PI);
  const scaleY = 1 + arc * 0.08;
  return {
    kind: "walk",
    figureX: pt.x,
    figureY: pt.y,
    hopY: -arc * tileSize * 0.28,
    scaleX: 1 / scaleY,
    scaleY,
    rotation: 0,
    inBasket: false,
    bird: null,
    balloon: null,
  };
}
