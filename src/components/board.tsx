"use client";
import { useEffect, useRef, useState } from "react";
import type { Board as BoardType, GameState, Role } from "@/lib/game";
import { track, type GridStep } from "@/lib/geometry";
import {
  buildAnimationTimeline,
  isNewBoardMovement,
  resolveSegments,
  sampleBoardAnimation,
  type AnimationTimeline,
  type BalloonCarrierState,
  type BirdCarrierState,
} from "@/lib/board-animations";
import {
  CLIENT_FIGURES,
  COUNSELOR_FIGURE,
  getClientFigure,
  type FigureMeta,
} from "@/lib/figures";

type StonePalette = {
  topLight: string;
  base: string;
  side: string;
  shade: string;
  line: string;
  hi: string;
};

const PALETTES: Record<
  "standard" | "question" | "forward" | "trap" | "dynamic",
  StonePalette
> = {
  dynamic: {
    topLight: "#f4bfa2",
    base: "#e39c7a",
    side: "#9c532e",
    shade: "#b86842",
    line: "#7d3715",
    hi: "#fde4d4",
  },
  question: {
    topLight: "#fae59d",
    base: "#eed482",
    side: "#a67d22",
    shade: "#c79f38",
    line: "#785710",
    hi: "#fff5cc",
  },
  forward: {
    topLight: "#bad9c2",
    base: "#9ec2a8",
    side: "#537d5e",
    shade: "#699975",
    line: "#35593f",
    hi: "#e1f4e5",
  },
  trap: {
    topLight: "#d5c5de",
    base: "#beabc8",
    side: "#745985",
    shade: "#8a6e9a",
    line: "#4e375c",
    hi: "#eee4f4",
  },
  standard: {
    topLight: "#f4efe6",
    base: "#e4dcd0",
    side: "#a59b8a",
    shade: "#c5bca9",
    line: "#786d5e",
    hi: "#fcfaf6",
  },
};

function strokeTurnArc(
  ctx: CanvasRenderingContext2D,
  piece: string,
  tileSize: number,
  radiusOffset = 0,
) {
  const half = tileSize / 2;
  ctx.lineCap = "butt";
  ctx.beginPath();
  if (piece === "turn-left") {
    ctx.arc(-half, -half, half + radiusOffset, 0, Math.PI / 2);
  } else if (piece === "turn-right") {
    ctx.arc(half, -half, half + radiusOffset, Math.PI / 2, Math.PI);
  } else if (piece === "turn-down-left") {
    ctx.arc(-half, half, half + radiusOffset, (3 * Math.PI) / 2, 2 * Math.PI);
  } else {
    ctx.arc(half, half, half + radiusOffset, Math.PI, (3 * Math.PI) / 2);
  }
}

type ActiveBoardAnim = {
  role: Role;
  timeline: AnimationTimeline;
  startMs: number;
  done: boolean;
};

export function Board({
  board,
  state,
  onAnimation,
}: {
  board: BoardType;
  state: GameState;
  onAnimation?: (active: boolean) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const previous = useRef(state.positions);
  const lastStateRef = useRef<GameState | null>(null);
  const activeAnimRef = useRef<ActiveBoardAnim | null>(null);
  const prevStuckRef = useRef<Record<Role, boolean>>({
    counselor: false,
    client: false,
  });
  const hammockStartRef = useRef<Record<Role, number | null>>({
    counselor: state.stuck.counselor ? 0 : null,
    client: state.stuck.client ? 0 : null,
  });
  const [assets, setAssets] = useState<Record<string, HTMLImageElement>>({});
  const [viewport, setViewport] = useState({ width: 1160, compact: false });

  useEffect(() => {
    let alive = true;
    const sources: Record<string, string> = {
      baseboard: "/assets/game/baseboard.jpg",
      [COUNSELOR_FIGURE.id]: COUNSELOR_FIGURE.src,
    };
    for (const fig of CLIENT_FIGURES) {
      sources[fig.id] = fig.src;
    }
    for (const [key, src] of Object.entries(sources)) {
      const image = new Image();
      image.onload = () => {
        if (alive) setAssets((old) => ({ ...old, [key]: image }));
      };
      image.src = src;
    }
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || window.innerWidth;
      setViewport((old) => {
        const compact = w < 680;
        return Math.abs(old.width - w) < 2 && old.compact === compact
          ? old
          : { width: w, compact };
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = ref.current,
      ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const boardW = viewport.compact ? 900 : 1600;
    const boardH = viewport.compact ? 1000 : 900;
    const displayW = Math.max(280, viewport.width);
    const displayH = Math.round((displayW * boardH) / boardW);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(displayW * dpr);
    const targetH = Math.round(displayH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    canvas.style.width = `${displayW}px`;
    canvas.style.height = `${displayH}px`;

    const geometry = track(board.tiles.length, boardW, boardH, board.seed || 42);
    const tileSize = geometry.size;
    const paverW = tileSize * 0.76;
    const depth = Math.max(4, Math.round(tileSize * 0.13));
    const strokeW = Math.max(1.5, tileSize * 0.036);
    const cornerR = Math.max(5, tileSize * 0.13);
    const detailScale = tileSize / 50;

    let frame = 0;
    const now = performance.now();
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    if (lastStateRef.current === null) {
      lastStateRef.current = state;
      previous.current = { ...state.positions };
      prevStuckRef.current = { ...state.stuck };
      activeAnimRef.current = null;
      onAnimation?.(false);
    } else if (lastStateRef.current !== state) {
      const prevState = lastStateRef.current;
      const from = { ...previous.current };
      previous.current = { ...state.positions };
      lastStateRef.current = state;

      if (isNewBoardMovement(prevState, state) && state.movement) {
        const moveRole = state.movement.role;
        const rawFromPos = from[moveRole];
        const fromPos =
          typeof rawFromPos === "number" &&
          rawFromPos >= 0 &&
          rawFromPos < board.tiles.length
            ? rawFromPos
            : state.positions[moveRole];
        const segments = resolveSegments(
          state.movement,
          fromPos,
          board.tiles.length,
        );
        const timeline = buildAnimationTimeline(segments);
        if (!reduced && timeline.totalMs > 0) {
          activeAnimRef.current = {
            role: moveRole,
            timeline,
            startMs: now,
            done: false,
          };
          onAnimation?.(true);
        } else {
          activeAnimRef.current = null;
          onAnimation?.(false);
        }
      } else if (!state.movement) {
        if (activeAnimRef.current && !activeAnimRef.current.done) {
          onAnimation?.(false);
        }
        activeAnimRef.current = null;
      }

      const remainingMs =
        activeAnimRef.current && !activeAnimRef.current.done
          ? Math.max(
              0,
              activeAnimRef.current.timeline.totalMs -
                (now - activeAnimRef.current.startMs),
            )
          : 0;
      for (const r of ["counselor", "client"] as Role[]) {
        if (state.stuck[r] && !prevStuckRef.current[r]) {
          hammockStartRef.current[r] = now + remainingMs;
        } else if (!state.stuck[r]) {
          hammockStartRef.current[r] = null;
        }
      }
      prevStuckRef.current = { ...state.stuck };
    }

    const drawFigureSprite = (
      x: number,
      anchorY: number,
      figSize: number,
      meta: FigureMeta,
      role: Role,
      rotation: number,
      scaleX: number,
      scaleY: number,
    ) => {
      const figAsset = assets[meta.id];
      if (figAsset) {
        ctx.save();
        ctx.translate(x, anchorY);
        if (rotation !== 0) ctx.rotate(rotation);
        if (scaleX !== 1 || scaleY !== 1) ctx.scale(scaleX, scaleY);
        ctx.drawImage(figAsset, -figSize / 2, -figSize, figSize, figSize);
        ctx.restore();
      } else {
        const fallbackR = Math.max(13, Math.round(figSize * 0.33));
        const fallbackY = anchorY - fallbackR - 2;
        ctx.save();
        ctx.shadowColor = "rgba(20, 32, 26, 0.38)";
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 3;
        ctx.fillStyle = meta.accent;
        ctx.beginPath();
        ctx.arc(x, fallbackY, fallbackR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(x, fallbackY, fallbackR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = "#fff";
        ctx.font = `bold ${Math.max(12, Math.round(fallbackR * 0.9))}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(role === "counselor" ? "C" : "Y", x, fallbackY + 1);
      }
    };

    const drawHotAirBalloonBack = (b: BalloonCarrierState, figSize: number) => {
      const basketW = figSize * 0.82;
      const basketH = figSize * 0.44;
      const ropeH = figSize * 0.48;
      const envRx = figSize * 0.66;
      const envRy = figSize * 0.78;
      const envCy = -basketH - ropeH - envRy;
      const altitude = Math.max(0, b.shadowY - b.y);
      const shadowScale = Math.max(0.5, 1 - altitude / 340);

      // Ground shadow
      ctx.save();
      ctx.globalAlpha = b.alpha * 0.28 * shadowScale;
      ctx.fillStyle = "#14201a";
      ctx.beginPath();
      ctx.ellipse(
        b.shadowX,
        b.shadowY + 2,
        envRx * 0.78 * shadowScale,
        envRx * 0.28 * shadowScale,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = b.alpha;
      ctx.translate(b.x, b.y);
      ctx.rotate(b.sway);

      // Ropes connecting basket to balloon envelope
      ctx.strokeStyle = "#6e5239";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-basketW * 0.42, -basketH);
      ctx.lineTo(-envRx * 0.36, -basketH - ropeH + 6);
      ctx.moveTo(basketW * 0.42, -basketH);
      ctx.lineTo(envRx * 0.36, -basketH - ropeH + 6);
      ctx.stroke();

      // Tiny warm burner flame
      ctx.fillStyle = "rgba(245, 166, 73, 0.85)";
      ctx.beginPath();
      ctx.ellipse(0, -basketH - ropeH * 0.58, 3.5, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Balloon envelope clipped for warm stripes
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, envCy, envRx, envRy, 0, 0, Math.PI * 2);
      ctx.clip();

      ctx.fillStyle = "#f7f0df";
      ctx.fillRect(-envRx, envCy - envRy, envRx * 2, envRy * 2);

      const stripes = [
        { offset: -0.7, w: 0.38, color: "#d8845b" },
        { offset: -0.18, w: 0.36, color: "#f3d37a" },
        { offset: 0.35, w: 0.38, color: "#8db396" },
      ];
      for (const s of stripes) {
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.ellipse(
          s.offset * envRx,
          envCy,
          envRx * s.w,
          envRy * 1.05,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }

      // Soft top-left highlight & bottom shade
      const envShade = ctx.createLinearGradient(-envRx, envCy - envRy, envRx, envCy + envRy);
      envShade.addColorStop(0, "rgba(255, 255, 255, 0.28)");
      envShade.addColorStop(0.55, "rgba(255, 255, 255, 0)");
      envShade.addColorStop(1, "rgba(44, 34, 24, 0.22)");
      ctx.fillStyle = envShade;
      ctx.fillRect(-envRx, envCy - envRy, envRx * 2, envRy * 2);
      ctx.restore();

      ctx.strokeStyle = "#634832";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, envCy, envRx, envRy, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Basket back interior wall
      ctx.fillStyle = "#7a5432";
      ctx.beginPath();
      ctx.roundRect(-basketW / 2, -basketH, basketW, basketH, 4);
      ctx.fill();
      ctx.restore();
    };

    const drawHotAirBalloonFront = (b: BalloonCarrierState, figSize: number) => {
      const basketW = figSize * 0.82;
      const basketH = figSize * 0.44;
      ctx.save();
      ctx.globalAlpha = b.alpha;
      ctx.translate(b.x, b.y);
      ctx.rotate(b.sway);

      // Woven wicker basket front wall
      ctx.fillStyle = "#c69765";
      ctx.strokeStyle = "#6e4b2a";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-basketW / 2, -basketH * 0.72, basketW, basketH * 0.74, 4);
      ctx.fill();
      ctx.stroke();

      // Wicker weave stripe & rim
      ctx.strokeStyle = "rgba(110, 75, 42, 0.45)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-basketW / 2 + 3, -basketH * 0.36);
      ctx.lineTo(basketW / 2 - 3, -basketH * 0.36);
      ctx.stroke();

      ctx.fillStyle = "#dfb584";
      ctx.beginPath();
      ctx.roundRect(-basketW / 2 - 2, -basketH * 0.78, basketW + 4, 5, 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    const drawBirdCarrier = (
      bird: BirdCarrierState,
      figSize: number,
      figX: number,
      figAnchorY: number,
    ) => {
      const birdScale = Math.max(0.85, figSize / 42);
      const altitude = Math.max(0, bird.shadowY - bird.y);
      const shadowScale = Math.max(0.45, 1 - altitude / 280);

      // Ground shadow
      ctx.save();
      ctx.globalAlpha = bird.alpha * 0.24 * shadowScale;
      ctx.fillStyle = "#14201a";
      ctx.beginPath();
      ctx.ellipse(
        bird.shadowX,
        bird.shadowY + 2,
        15 * birdScale * shadowScale,
        5.5 * birdScale * shadowScale,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();

      // Golden carry ribbon while transporting the figure
      if (bird.carrying) {
        ctx.save();
        ctx.globalAlpha = bird.alpha * 0.9;
        ctx.strokeStyle = "#e6b655";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(bird.x - 3 * bird.facing, bird.y + 5 * birdScale);
        ctx.lineTo(figX, figAnchorY - figSize * 0.56);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.globalAlpha = bird.alpha;
      ctx.translate(bird.x, bird.y);
      ctx.scale(bird.facing * birdScale, birdScale);

      const flap = Math.sin(bird.wingPhase);

      // Back wing
      ctx.save();
      ctx.translate(-2, -3);
      ctx.rotate(-0.45 + flap * 0.72);
      ctx.fillStyle = "#487c94";
      ctx.beginPath();
      ctx.ellipse(-4, -8, 12, 5.5, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Tail feathers
      ctx.fillStyle = "#44788f";
      ctx.beginPath();
      ctx.moveTo(-11, 1);
      ctx.lineTo(-24, -6);
      ctx.lineTo(-22, 4);
      ctx.closePath();
      ctx.fill();

      // Plump songbird body
      ctx.fillStyle = "#5e97b0";
      ctx.strokeStyle = "#2b5266";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 14, 9.5, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Cream chest
      ctx.fillStyle = "#f7f1e3";
      ctx.beginPath();
      ctx.ellipse(4, 3, 8.5, 5.5, -0.1, 0, Math.PI * 2);
      ctx.fill();

      // Head
      ctx.fillStyle = "#5e97b0";
      ctx.beginPath();
      ctx.arc(11, -5, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Orange beak
      ctx.fillStyle = "#e5923d";
      ctx.beginPath();
      ctx.moveTo(17, -6);
      ctx.lineTo(24, -4);
      ctx.lineTo(17, -2);
      ctx.closePath();
      ctx.fill();

      // Eye + glint
      ctx.fillStyle = "#1f2e35";
      ctx.beginPath();
      ctx.arc(13.5, -6, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(14, -6.5, 0.7, 0, Math.PI * 2);
      ctx.fill();

      // Front wing
      ctx.save();
      ctx.translate(-1, -1);
      ctx.rotate(-0.2 + flap * 0.85);
      ctx.fillStyle = "#76adc5";
      ctx.strokeStyle = "#2b5266";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(-3, -7, 13, 6, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    };

    const drawHammockResting = (
      x: number,
      baseY: number,
      figSize: number,
      meta: FigureMeta,
      role: Role,
      time: number,
      phase: number,
    ) => {
      const startTs = hammockStartRef.current[role] ?? 0;
      const elapsedInto = time - startTs;
      const hopT =
        reduced || elapsedInto <= 0 ? 1 : Math.min(1, elapsedInto / 480);
      const openScale = 0.75 + 0.25 * Math.min(1, hopT / 0.5);
      const sway = reduced ? 0 : Math.sin(time / 680 + phase) * 0.08;
      const postSpan = Math.max(tileSize * 0.44, figSize * 0.62) * openScale;
      const postH = figSize * 0.66;
      const slingDrop = figSize * 0.24;

      // Ground shadow under hammock
      ctx.save();
      ctx.fillStyle = "rgba(20, 32, 26, 0.24)";
      ctx.beginPath();
      ctx.ellipse(x, baseY, postSpan * 0.88, figSize * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();

      // Wooden hammock posts
      ctx.strokeStyle = "#6e4e32";
      ctx.lineWidth = Math.max(3, figSize * 0.09);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x - postSpan, baseY);
      ctx.lineTo(x - postSpan * 1.04, baseY - postH);
      ctx.moveTo(x + postSpan, baseY);
      ctx.lineTo(x + postSpan * 1.04, baseY - postH);
      ctx.stroke();

      // Tiny leaf sprigs on wooden posts
      ctx.fillStyle = "#6c9c6d";
      ctx.beginPath();
      ctx.ellipse(
        x - postSpan * 1.08,
        baseY - postH - 2,
        4.5,
        2.6,
        -0.5,
        0,
        Math.PI * 2,
      );
      ctx.ellipse(
        x + postSpan * 1.08,
        baseY - postH - 2,
        4.5,
        2.6,
        0.5,
        0,
        Math.PI * 2,
      );
      ctx.fill();

      // Back woven hammock sling
      const lx = x - postSpan * 1.02;
      const rx = x + postSpan * 1.02;
      const py = baseY - postH * 0.82;
      const cy = py + slingDrop + sway * 16;

      ctx.fillStyle = "#7a9e7e";
      ctx.strokeStyle = "#48664c";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(lx, py);
      ctx.quadraticCurveTo(x, cy + figSize * 0.28, rx, py);
      ctx.quadraticCurveTo(x, cy - figSize * 0.08, lx, py);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Figure hopping in or resting cozily inside hammock
      const hopArc = hopT < 1 ? -Math.sin(hopT * Math.PI) * figSize * 0.52 : 0;
      const figAnchorY =
        baseY - figSize * 0.14 + hopArc + (hopT >= 1 ? sway * 10 : 0);
      const figRot = hopT < 1 ? (1 - hopT) * 0.12 : sway - 0.14;
      drawFigureSprite(
        x,
        figAnchorY,
        figSize * 0.88,
        meta,
        role,
        figRot,
        1,
        1,
      );

      // Front hammock edge over the lower body
      ctx.save();
      ctx.fillStyle = "#a8c7a3";
      ctx.strokeStyle = "#48664c";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(lx, py);
      ctx.quadraticCurveTo(x, cy + figSize * 0.34, rx, py);
      ctx.quadraticCurveTo(x, cy + figSize * 0.12, lx, py);
      ctx.fill();
      ctx.stroke();

      // Gentle floating "z" sleep bubbles
      if (hopT >= 1) {
        ctx.font = `bold ${Math.max(10, Math.round(figSize * 0.26))}px sans-serif`;
        ctx.textAlign = "center";
        for (let z = 0; z < 3; z++) {
          const zPhase = reduced ? z * 0.33 : ((time / 1800 + z * 0.33) % 1);
          const zx = x + figSize * 0.24 + zPhase * 12 + Math.sin(zPhase * 5) * 2;
          const zy =
            baseY - figSize * 0.78 - zPhase * (figSize * 0.55);
          const zAlpha = reduced
            ? 0.65 - z * 0.15
            : Math.sin(zPhase * Math.PI) * 0.85;
          ctx.fillStyle = `rgba(49, 88, 73, ${zAlpha.toFixed(2)})`;
          ctx.fillText("z", zx, zy);
        }
      }
      ctx.restore();
    };

    const tileVisual = (i: number) => {
      const p = geometry.tiles[i] as Partial<GridStep>;
      const tile = board.tiles[i];
      const done = !!(tile.questionId && state.completed.includes(tile.questionId));
      const kind = done ? "standard" : tile.kind;
      const dynamic = state.movement?.fallback === i;
      const palette = dynamic ? PALETTES.dynamic : PALETTES[kind];
      const piece = p.pieceType || "straight-h";
      return { p: geometry.tiles[i], done, kind, palette, piece };
    };

    const draw = (time: number) => {
      const anim = activeAnimRef.current;
      let moving: Role | null = null;
      let animElapsed = 0;
      if (anim && !anim.done) {
        animElapsed = time - anim.startMs;
        if (animElapsed >= anim.timeline.totalMs) {
          anim.done = true;
          onAnimation?.(false);
        } else {
          moving = anim.role;
        }
      }

      ctx.setTransform(
        (displayW * dpr) / boardW,
        0,
        0,
        (displayH * dpr) / boardH,
        0,
        0,
      );
      ctx.clearRect(0, 0, boardW, boardH);

      // Background terrain (cover-cropped cleanly for both desktop & compact viewports)
      if (assets.baseboard) {
        const img = assets.baseboard;
        const srcRatio = img.width / (img.height || 1);
        const dstRatio = boardW / boardH;
        let sx = 0,
          sy = 0,
          sw = img.width,
          sh = img.height;
        if (srcRatio > dstRatio) {
          sw = img.height * dstRatio;
          sx = (img.width - sw) / 2;
        } else {
          sh = img.width / dstRatio;
          sy = (img.height - sh) / 2;
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, boardW, boardH);
        ctx.fillStyle = "rgba(247, 245, 236, 0.14)";
        ctx.fillRect(0, 0, boardW, boardH);
        const vignette = ctx.createRadialGradient(
          boardW / 2,
          boardH / 2,
          Math.min(boardW, boardH) * 0.45,
          boardW / 2,
          boardH / 2,
          Math.hypot(boardW, boardH) * 0.54,
        );
        vignette.addColorStop(0, "rgba(247, 245, 236, 0)");
        vignette.addColorStop(1, "rgba(49, 64, 52, 0.18)");
        ctx.fillStyle = vignette;
        ctx.fillRect(0, 0, boardW, boardH);
      } else {
        ctx.fillStyle = "#e9eddf";
        ctx.fillRect(0, 0, boardW, boardH);
        ctx.fillStyle = "#d9e3cd";
        ctx.beginPath();
        ctx.ellipse(
          boardW * 0.22,
          boardH * 0.73,
          boardW * 0.35,
          boardH * 0.38,
          -0.25,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.fillStyle = "#c3d7cb";
        ctx.beginPath();
        ctx.ellipse(
          boardW * 0.69,
          boardH * 0.17,
          boardW * 0.32,
          boardH * 0.36,
          0.3,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.fillStyle = "#e8dcc0";
        ctx.beginPath();
        ctx.ellipse(
          boardW * 0.84,
          boardH * 0.76,
          boardW * 0.25,
          boardH * 0.4,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }

      // Base walking trail underlay (scaled cleanly to dynamic tileSize)
      ctx.save();
      ctx.shadowColor = "rgba(38, 48, 36, 0.24)";
      ctx.shadowBlur = Math.max(8, tileSize * 0.22);
      ctx.shadowOffsetY = Math.max(3, depth * 0.5);
      ctx.strokeStyle = "rgba(170, 154, 122, 0.68)";
      ctx.lineWidth = tileSize * 0.92;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      geometry.tiles.forEach((p, i) =>
        i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y),
      );
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = "rgba(196, 182, 152, 0.62)";
      ctx.lineWidth = tileSize * 0.74;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      geometry.tiles.forEach((p, i) =>
        i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y),
      );
      ctx.stroke();
      ctx.restore();

      // PASS 1: 3D Extruded Stone Slab Base + Ground Contact Shadow
      for (let i = 0; i < geometry.tiles.length; i++) {
        const { p, palette, piece } = tileVisual(i);
        ctx.save();
        ctx.translate(p.x, p.y + depth);
        ctx.shadowColor = "rgba(28, 38, 28, 0.26)";
        ctx.shadowBlur = Math.max(6, tileSize * 0.16);
        ctx.shadowOffsetY = 2;

        if (piece === "straight-h") {
          ctx.fillStyle = palette.side;
          ctx.strokeStyle = palette.line;
          ctx.lineWidth = strokeW;
          ctx.beginPath();
          ctx.roundRect(-tileSize / 2, -paverW / 2, tileSize, paverW, cornerR);
          ctx.fill();
          ctx.shadowColor = "transparent";
          ctx.stroke();
        } else if (piece === "straight-v") {
          ctx.fillStyle = palette.side;
          ctx.strokeStyle = palette.line;
          ctx.lineWidth = strokeW;
          ctx.beginPath();
          ctx.roundRect(-paverW / 2, -tileSize / 2, paverW, tileSize, cornerR);
          ctx.fill();
          ctx.shadowColor = "transparent";
          ctx.stroke();
        } else {
          strokeTurnArc(ctx, piece, tileSize);
          ctx.lineWidth = paverW + strokeW * 1.4;
          ctx.strokeStyle = palette.line;
          ctx.stroke();
          ctx.shadowColor = "transparent";
          ctx.lineWidth = paverW;
          ctx.strokeStyle = palette.side;
          ctx.stroke();
        }
        ctx.restore();
      }

      // PASS 2: Top-Lit Beveled Stone Face + Carved Cracks + Wildflowers
      for (let i = 0; i < geometry.tiles.length; i++) {
        const { p, palette, piece } = tileVisual(i);
        ctx.save();
        ctx.translate(p.x, p.y);

        const grad = ctx.createLinearGradient(
          0,
          -tileSize / 2,
          0,
          tileSize / 2,
        );
        grad.addColorStop(0, palette.topLight);
        grad.addColorStop(1, palette.base);
        ctx.fillStyle = grad;
        ctx.strokeStyle = palette.line;
        ctx.lineWidth = strokeW;

        if (piece === "straight-h") {
          ctx.beginPath();
          ctx.roundRect(-tileSize / 2, -paverW / 2, tileSize, paverW, cornerR);
          ctx.fill();
          ctx.stroke();

          ctx.strokeStyle = palette.hi;
          ctx.lineWidth = Math.max(1.5, strokeW * 0.85);
          ctx.beginPath();
          ctx.moveTo(-tileSize / 2 + 4 * detailScale, -paverW / 2 + 2.2 * detailScale);
          ctx.lineTo(tileSize / 2 - 4 * detailScale, -paverW / 2 + 2.2 * detailScale);
          ctx.stroke();

          ctx.strokeStyle = palette.shade;
          ctx.lineWidth = Math.max(1, 1.3 * detailScale);
          ctx.beginPath();
          ctx.moveTo(-8 * detailScale, -paverW / 2 + 4 * detailScale);
          ctx.lineTo(-6 * detailScale, paverW / 2 - 4 * detailScale);
          ctx.moveTo(9 * detailScale, -paverW / 2 + 4 * detailScale);
          ctx.lineTo(11 * detailScale, paverW / 2 - 4 * detailScale);
          ctx.stroke();
        } else if (piece === "straight-v") {
          ctx.beginPath();
          ctx.roundRect(-paverW / 2, -tileSize / 2, paverW, tileSize, cornerR);
          ctx.fill();
          ctx.stroke();

          ctx.strokeStyle = palette.hi;
          ctx.lineWidth = Math.max(1.5, strokeW * 0.85);
          ctx.beginPath();
          ctx.moveTo(-paverW / 2 + 2.2 * detailScale, -tileSize / 2 + 4 * detailScale);
          ctx.lineTo(-paverW / 2 + 2.2 * detailScale, tileSize / 2 - 4 * detailScale);
          ctx.stroke();

          ctx.strokeStyle = palette.shade;
          ctx.lineWidth = Math.max(1, 1.3 * detailScale);
          ctx.beginPath();
          ctx.moveTo(-paverW / 2 + 4 * detailScale, -8 * detailScale);
          ctx.lineTo(paverW / 2 - 4 * detailScale, -6 * detailScale);
          ctx.moveTo(-paverW / 2 + 4 * detailScale, 9 * detailScale);
          ctx.lineTo(paverW / 2 - 4 * detailScale, 11 * detailScale);
          ctx.stroke();
        } else {
          strokeTurnArc(ctx, piece, tileSize);
          ctx.lineWidth = paverW + strokeW * 1.4;
          ctx.strokeStyle = palette.line;
          ctx.stroke();

          strokeTurnArc(ctx, piece, tileSize);
          ctx.lineWidth = paverW;
          ctx.strokeStyle = grad;
          ctx.stroke();

          strokeTurnArc(ctx, piece, tileSize, -paverW / 2 + 2.5 * detailScale);
          ctx.lineWidth = Math.max(1.5, strokeW * 0.95);
          ctx.strokeStyle = palette.hi;
          ctx.stroke();
        }

        // Small wildflowers scaled smoothly with tile size
        let seedVal = (i * 7919 + 104729) % 2147483647;
        const rand = () => (seedVal = (seedVal * 16807) % 2147483647) / 2147483647;
        const flowerColors = ["#fee440", "#ffffff", "#c8b6ff", "#ff99c8", "#90e0ef"];
        const fs = Math.max(0.85, Math.min(1.45, detailScale));

        for (let f = 0; f < 4; f++) {
          const fx = (rand() - 0.5) * (tileSize * 0.68);
          const fy = (rand() - 0.5) * (tileSize * 0.68);
          const petalColor =
            flowerColors[Math.floor(rand() * flowerColors.length)];

          ctx.fillStyle = "#4a7c59";
          ctx.beginPath();
          ctx.arc(fx + 1 * fs, fy + 1 * fs, 2.8 * fs, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = petalColor;
          for (let pIdx = 0; pIdx < 5; pIdx++) {
            const angle = (pIdx * Math.PI * 2) / 5;
            ctx.beginPath();
            ctx.arc(
              fx + Math.cos(angle) * 2.1 * fs,
              fy + Math.sin(angle) * 2.1 * fs,
              1.5 * fs,
              0,
              Math.PI * 2,
            );
            ctx.fill();
          }
          ctx.fillStyle = "#ffb703";
          ctx.beginPath();
          ctx.arc(fx, fy, 0.95 * fs, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      }

      // PASS 3: Raised Enamel Step Badges
      const badgeH = Math.max(17, Math.round(tileSize * 0.34));
      const fontSize = Math.max(11, Math.round(tileSize * 0.22));
      for (let i = 0; i < geometry.tiles.length; i++) {
        const { p, done, kind } = tileVisual(i);
        ctx.save();
        ctx.translate(p.x, p.y);

        const isStart = i === 0;
        const isFinish = i === board.tiles.length - 1;
        const label = isStart
          ? "START"
          : isFinish
            ? "FINISH"
            : `${i + 1}${done ? " ✓" : kind === "question" ? " ?" : kind === "forward" ? " ↗" : kind === "trap" ? " ◇" : ""}`;

        const badgeW =
          isStart || isFinish
            ? Math.max(50, Math.round(tileSize * 0.92))
            : Math.max(30, Math.round(tileSize * 0.62));
        const badgeR = badgeH / 2;

        // Subtle 1.5px lower lip for raised enamel badge feel
        ctx.fillStyle = "rgba(28, 38, 30, 0.22)";
        ctx.beginPath();
        ctx.roundRect(-badgeW / 2, -badgeH / 2 + 1.8, badgeW, badgeH, badgeR);
        ctx.fill();

        ctx.fillStyle = isStart
          ? "#386641"
          : isFinish
            ? "#bc4749"
            : "rgba(255, 255, 255, 0.94)";
        ctx.strokeStyle =
          isStart || isFinish ? "#ffffff" : "rgba(60, 50, 40, 0.35)";
        ctx.lineWidth = 1.5;

        ctx.beginPath();
        ctx.roundRect(-badgeW / 2, -badgeH / 2, badgeW, badgeH, badgeR);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isStart || isFinish ? "#ffffff" : "#1f332c";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `bold ${fontSize}px sans-serif`;
        ctx.fillText(label, 0, 0.5);

        ctx.restore();
      }

      // Draw Figurines, Resting Hammocks, & Active Carriers (Balloon / Bird)
      const figSize = Math.round(Math.max(38, Math.min(68, tileSize * 0.84)));
      const hopMax = tileSize * 0.28;
      const clientMeta = getClientFigure(state.clientFigure);
      const isAnimatingMove =
        !!moving && !!anim && anim.timeline.items.length > 0;
      const sameTile =
        !isAnimatingMove &&
        state.positions.counselor === state.positions.client;

      const drawOrder: Role[] = isAnimatingMove
        ? [moving === "counselor" ? "client" : "counselor", moving!]
        : ["counselor", "client"];

      for (const role of drawOrder) {
        const meta = role === "counselor" ? COUNSELOR_FIGURE : clientMeta;
        const isTurn = state.turn === role && !state.winner;
        const phase = role === "counselor" ? 0 : Math.PI * 0.85;

        if (role === moving && isAnimatingMove && anim) {
          const sample = sampleBoardAnimation(
            geometry.tiles,
            anim.timeline,
            animElapsed,
            tileSize,
          );
          const x = sample.figureX;
          const baseY = sample.figureY + tileSize * 0.08;

          if (sample.balloon) {
            drawHotAirBalloonBack(sample.balloon, figSize);
          }

          if (!sample.balloon && !sample.bird) {
            const shadowScale = Math.max(
              0.55,
              1 + sample.hopY / Math.max(24, hopMax * 2),
            );
            const shadowRx = figSize * 0.31;
            const shadowRy = figSize * 0.12;
            ctx.save();
            ctx.fillStyle = "rgba(20, 32, 26, 0.28)";
            ctx.beginPath();
            ctx.ellipse(
              x,
              baseY - 2,
              shadowRx * shadowScale,
              shadowRy * shadowScale,
              0,
              0,
              Math.PI * 2,
            );
            ctx.fill();
            ctx.restore();
          }

          const figDrawSize = sample.inBasket ? figSize * 0.82 : figSize;
          const figAnchorY = sample.inBasket
            ? baseY - figSize * 0.16 + sample.hopY
            : baseY + sample.hopY;

          drawFigureSprite(
            x,
            figAnchorY,
            figDrawSize,
            meta,
            role,
            sample.rotation,
            sample.scaleX,
            sample.scaleY,
          );

          if (sample.balloon) {
            drawHotAirBalloonFront(sample.balloon, figSize);
          }
          if (sample.bird) {
            drawBirdCarrier(sample.bird, figSize, x, figAnchorY);
          }
          continue;
        }

        const targetPos = state.positions[role] ?? 0;
        const point =
          geometry.tiles[targetPos] ||
          geometry.tiles[0] || { x: 0, y: 0, angle: 0 };
        const x =
          point.x +
          (sameTile ? (role === "client" ? tileSize * 0.3 : -tileSize * 0.3) : 0);
        const baseY = point.y + tileSize * 0.08;

        if (state.stuck[role]) {
          drawHammockResting(x, baseY, figSize, meta, role, time, phase);
          continue;
        }

        let hopY = 0;
        let rotation = 0;

        if (!reduced) {
          hopY = Math.sin(time / 600 + phase) * 1.5;
          const cycle = time % 4200;
          if (isTurn && cycle < 700) {
            const waveT = cycle / 700;
            rotation = Math.sin(waveT * Math.PI * 4) * 0.14;
            hopY += -Math.sin(waveT * Math.PI) * 5;
          }
          if (state.winner) {
            hopY += -Math.abs(Math.sin(time / 300 + phase)) * 7;
          }
        }

        const shadowScale = Math.max(0.55, 1 + hopY / Math.max(24, hopMax * 2));
        const shadowRx = figSize * 0.31;
        const shadowRy = figSize * 0.12;
        ctx.save();
        ctx.fillStyle = "rgba(20, 32, 26, 0.28)";
        ctx.beginPath();
        ctx.ellipse(
          x,
          baseY - 2,
          shadowRx * shadowScale,
          shadowRy * shadowScale,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();

        const pulse =
          isTurn && !reduced ? 0.5 + 0.3 * Math.sin(time / 350) : 0.45;
        ctx.strokeStyle = meta.accent;
        ctx.globalAlpha = pulse;
        ctx.lineWidth = isTurn ? 2.4 : 1.5;
        ctx.beginPath();
        ctx.ellipse(
          x,
          baseY - 2,
          shadowRx + 1,
          shadowRy + 0.5,
          0,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
        ctx.restore();

        drawFigureSprite(x, baseY + hopY, figSize, meta, role, rotation, 1, 1);
      }

      if (!reduced || (!!anim && !anim.done)) frame = requestAnimationFrame(draw);
    };

    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [board, state, assets, viewport, onAnimation]);

  return (
    <div ref={containerRef} className="board-scroll">
      <canvas
        ref={ref}
        width={1600}
        height={900}
        aria-label={`Adventure board with ${board.tiles.length} steps. Counselor at step ${state.positions.counselor + 1}; client at step ${state.positions.client + 1}. ${state.completed.length} questions completed.`}
        role="img"
      />
    </div>
  );
}
