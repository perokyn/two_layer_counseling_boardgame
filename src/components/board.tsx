"use client";
import { useEffect, useRef, useState } from "react";
import type { Board as BoardType, GameState, Role } from "@/lib/game";
import { track, animatedPoint, type GridStep } from "@/lib/geometry";

const colors = {
  standard: "#f3ecd9",
  question: "#dfad58",
  forward: "#97b7a0",
  trap: "#beabc8",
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
  const ref = useRef<HTMLCanvasElement>(null);
  const previous = useRef(state.positions);
  const [assets, setAssets] = useState<Record<string, HTMLImageElement>>({});

  useEffect(() => {
    let alive = true;
    for (const file of [
      "baseboard",
      "steptype1",
      "steptype2",
      "steptype3",
      "steptype4",
      "steptype_curve",
      "figures",
    ]) {
      const image = new Image();
      image.onload = () => {
        if (alive) setAssets((old) => ({ ...old, [file]: image }));
      };
      image.src = `/assets/game/${file}.jpg`;
    }
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const canvas = ref.current,
      ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const geometry = track(board.tiles.length, 1600, 900, board.seed || 42);
    let frame = 0;
    const start = performance.now();
    const from = { ...previous.current };
    previous.current = { ...state.positions };
    const movement = state.movement;
    const moving: Role | null =
      movement && from[movement.role] !== state.positions[movement.role]
        ? movement.role
        : null;

    const rawFromPos = moving ? from[moving] : undefined;
    const fromPos =
      typeof rawFromPos === "number" && rawFromPos >= 0 && rawFromPos < board.tiles.length
        ? rawFromPos
        : moving
          ? state.positions[moving]
          : 0;

    const rawPath = movement?.path || [];
    const validPath = rawPath.filter(
      (p) => typeof p === "number" && p >= 0 && p < board.tiles.length,
    );
    const sequence = moving ? [fromPos, ...validPath] : [];
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const duration =
      moving && !reduced
        ? Math.min(4500, Math.max(600, (sequence.length - 1) * 160))
        : 0;

    onAnimation?.(duration > 0);

    const draw = (time: number) => {
      const progress = duration
        ? Math.max(0, Math.min(1, (time - start) / duration))
        : 1;

      ctx.clearRect(0, 0, 1600, 900);

      // Background terrain
      if (assets.baseboard) {
        ctx.drawImage(assets.baseboard, 0, 0, 1600, 900);
      } else {
        ctx.fillStyle = "#e9eddf";
        ctx.fillRect(0, 0, 1600, 900);
        ctx.fillStyle = "#d9e3cd";
        ctx.beginPath();
        ctx.ellipse(350, 660, 560, 350, -0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#c3d7cb";
        ctx.beginPath();
        ctx.ellipse(1100, 150, 520, 330, 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#e8dcc0";
        ctx.beginPath();
        ctx.ellipse(1340, 680, 390, 390, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#82978a";
        ctx.font = "bold 16px sans-serif";
        ctx.fillText("THE COUNSELING JOURNEY", 140, 50);
        ctx.fillText("REFLECTION TRACK", 700, 50);
      }

      // Base walking trail (continuous dirt/gravel trail underlay)
      ctx.strokeStyle = "rgba(185, 170, 140, 0.8)";
      ctx.lineWidth = 42;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      geometry.tiles.forEach((p, i) =>
        i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y),
      );
      ctx.stroke();

      ctx.strokeStyle = "rgba(155, 140, 110, 0.5)";
      ctx.lineWidth = 34;
      ctx.beginPath();
      geometry.tiles.forEach((p, i) =>
        i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y),
      );
      ctx.stroke();

      // Render stone stepping path with wide pavers, precise 90° curve arcs, and wildflower accents
      geometry.tiles.forEach((p, i) => {
        const gridStep = p as Partial<GridStep>;
        const tile = board.tiles[i];
        const done =
          tile.questionId && state.completed.includes(tile.questionId);
        const kind = done ? "standard" : tile.kind;
        const dynamic = state.movement?.fallback === i;
        const tileSize = 50;
        const piece = gridStep.pieceType || "straight-h";

        ctx.save();
        ctx.translate(p.x, p.y);

        // Stone color palettes by tile kind
        const palette = dynamic
          ? { base: "#e39c7a", shade: "#b86842", line: "#7d3715", hi: "#fcdbc9" }
          : kind === "question"
            ? { base: "#eed482", shade: "#c79f38", line: "#8c6716", hi: "#fff0b8" }
            : kind === "forward"
              ? { base: "#9ec2a8", shade: "#699975", line: "#3c6647", hi: "#d4edd9" }
              : kind === "trap"
                ? { base: "#beabc8", shade: "#8a6e9a", line: "#583f66", hi: "#e4d8ec" }
                : { base: "#e6dfd3", shade: "#c5bca9", line: "#8c806f", hi: "#f8f4ed" };

        const paverW = 38; // 38px width out of 50px (76% of tile width)

        // Draw Stone Paver Geometry
        ctx.fillStyle = palette.base;
        ctx.strokeStyle = palette.line;
        ctx.lineWidth = 2;

        if (piece === "straight-h") {
          // Horizontal stepping paver
          ctx.beginPath();
          ctx.roundRect(-tileSize / 2, -paverW / 2, tileSize, paverW, 6);
          ctx.fill();
          ctx.stroke();

          // Highlight top edge
          ctx.strokeStyle = palette.hi;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(-tileSize / 2 + 4, -paverW / 2 + 2);
          ctx.lineTo(tileSize / 2 - 4, -paverW / 2 + 2);
          ctx.stroke();

          // Stone crack joints
          ctx.strokeStyle = palette.shade;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(-8, -paverW / 2 + 3);
          ctx.lineTo(-6, paverW / 2 - 3);
          ctx.moveTo(9, -paverW / 2 + 3);
          ctx.lineTo(11, paverW / 2 - 3);
          ctx.stroke();
        } else if (piece === "straight-v") {
          // Vertical stepping paver
          ctx.beginPath();
          ctx.roundRect(-paverW / 2, -tileSize / 2, paverW, tileSize, 6);
          ctx.fill();
          ctx.stroke();

          // Highlight left edge
          ctx.strokeStyle = palette.hi;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(-paverW / 2 + 2, -tileSize / 2 + 4);
          ctx.lineTo(-paverW / 2 + 2, tileSize / 2 - 4);
          ctx.stroke();

          // Stone crack joints
          ctx.strokeStyle = palette.shade;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(-paverW / 2 + 3, -8);
          ctx.lineTo(paverW / 2 - 3, -6);
          ctx.moveTo(-paverW / 2 + 3, 9);
          ctx.lineTo(paverW / 2 - 3, 11);
          ctx.stroke();
        } else {
          // Curve turns: exact 90° arc paths
          const drawArcTurn = (cx: number, cy: number, startA: number, endA: number) => {
            ctx.beginPath();
            ctx.arc(cx, cy, tileSize / 2, startA, endA);
            ctx.lineWidth = paverW;
            ctx.strokeStyle = palette.base;
            ctx.stroke();

            // Outline stroke
            ctx.lineWidth = paverW + 3;
            ctx.strokeStyle = palette.line;
            ctx.stroke();

            // Inner fill over outline
            ctx.lineWidth = paverW;
            ctx.strokeStyle = palette.base;
            ctx.stroke();

            // Inner highlight arc
            ctx.beginPath();
            ctx.arc(cx, cy, tileSize / 2 - paverW / 2 + 3, startA, endA);
            ctx.lineWidth = 2;
            ctx.strokeStyle = palette.hi;
            ctx.stroke();
          };

          if (piece === "turn-left") {
            drawArcTurn(-tileSize / 2, -tileSize / 2, 0, Math.PI / 2);
          } else if (piece === "turn-right") {
            drawArcTurn(tileSize / 2, -tileSize / 2, Math.PI / 2, Math.PI);
          } else if (piece === "turn-down-left") {
            drawArcTurn(-tileSize / 2, tileSize / 2, (3 * Math.PI) / 2, 2 * Math.PI);
          } else if (piece === "turn-down-right") {
            drawArcTurn(tileSize / 2, tileSize / 2, Math.PI, (3 * Math.PI) / 2);
          }
        }

        // Add small wildflower blossoms directly on/around stone path
        const flowerRng = (seed: number) => {
          let s = seed % 2147483647;
          return () => (s = (s * 16807) % 2147483647) / 2147483647;
        };
        const rand = flowerRng(i * 7919 + 104729);
        const flowerColors = ["#fee440", "#ffffff", "#c8b6ff", "#ff99c8", "#90e0ef"];

        for (let f = 0; f < 4; f++) {
          const fx = (rand() - 0.5) * 36;
          const fy = (rand() - 0.5) * 36;
          const petalColor = flowerColors[Math.floor(rand() * flowerColors.length)];

          // Stem leaf dot
          ctx.fillStyle = "#4a7c59";
          ctx.beginPath();
          ctx.arc(fx + 1, fy + 1, 3, 0, Math.PI * 2);
          ctx.fill();

          // 5-petal flower
          ctx.fillStyle = petalColor;
          for (let pIdx = 0; pIdx < 5; pIdx++) {
            const angle = (pIdx * Math.PI * 2) / 5;
            ctx.beginPath();
            ctx.arc(fx + Math.cos(angle) * 2.2, fy + Math.sin(angle) * 2.2, 1.6, 0, Math.PI * 2);
            ctx.fill();
          }
          // Center pistil
          ctx.fillStyle = "#ffb703";
          ctx.beginPath();
          ctx.arc(fx, fy, 1, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      });

      // Render step badges & legible text labels on top
      geometry.tiles.forEach((p, i) => {
        const tile = board.tiles[i];
        const done =
          tile.questionId && state.completed.includes(tile.questionId);
        const kind = done ? "standard" : tile.kind;

        ctx.save();
        ctx.translate(p.x, p.y);

        const isStart = i === 0;
        const isFinish = i === board.tiles.length - 1;

        const label = isStart
          ? "START"
          : isFinish
            ? "FINISH"
            : `${i + 1}${done ? " ✓" : kind === "question" ? " ?" : kind === "forward" ? " ↗" : kind === "trap" ? " ◇" : ""}`;

        // Badge pill background
        const badgeW = isStart || isFinish ? 52 : 32;
        const badgeH = 18;

        ctx.fillStyle = isStart
          ? "#386641"
          : isFinish
            ? "#bc4749"
            : "rgba(255, 255, 255, 0.9)";
        ctx.strokeStyle = isStart || isFinish ? "#ffffff" : "rgba(60, 50, 40, 0.35)";
        ctx.lineWidth = 1.5;

        ctx.beginPath();
        ctx.roundRect(-badgeW / 2, -badgeH / 2, badgeW, badgeH, 9);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isStart || isFinish ? "#ffffff" : "#1f332c";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "bold 11px sans-serif";
        ctx.fillText(label, 0, 0.5);

        ctx.restore();
      });

      // Draw Pawns (Counselor & Client)
      for (const role of ["counselor", "client"] as Role[]) {
        const targetPos = state.positions[role] ?? 0;
        let point = geometry.tiles[targetPos] || geometry.tiles[0] || { x: 0, y: 0, angle: 0 };
        if (role === moving && progress < 1 && sequence.length > 0)
          point = animatedPoint(geometry.tiles, sequence, progress) || point;

        const x = point.x + (role === "client" ? 10 : -10),
          y = point.y - 12;

        if (assets.figures) {
          ctx.drawImage(
            assets.figures,
            role === "counselor" ? 0 : 128,
            0,
            128,
            128,
            x - 22,
            y - 25,
            44,
            44,
          );
        } else {
          ctx.shadowColor = "rgba(0,0,0,0.3)";
          ctx.shadowBlur = 6;
          ctx.fillStyle = role === "counselor" ? "#305e62" : "#bd6d36";
          ctx.beginPath();
          ctx.arc(x, y, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 2.5;
          ctx.stroke();

          ctx.fillStyle = "#fff";
          ctx.font = "bold 13px sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(role === "counselor" ? "C" : "Y", x, y + 1);
        }
      }

      if (progress < 1) frame = requestAnimationFrame(draw);
      else onAnimation?.(false);
    };

    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [board, state, assets, onAnimation]);

  return (
    <div className="board-scroll">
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
