"use client";
import { useEffect, useRef, useState } from "react";
import type { Board as BoardType, GameState, Role } from "@/lib/game";
import { track, animatedPoint } from "@/lib/geometry";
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
    const geometry = track(board.tiles.length);
    let frame = 0;
    const start = performance.now();
    const from = { ...previous.current };
    previous.current = { ...state.positions };
    const movement = state.movement;
    const moving: Role | null =
      movement && from[movement.role] !== state.positions[movement.role]
        ? movement.role
        : null;
    const sequence = moving ? [from[moving], ...movement!.path] : [];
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
      if (assets.baseboard) ctx.drawImage(assets.baseboard, 0, 0, 1600, 900);
      else {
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
        ctx.font = "18px sans-serif";
        ctx.fillText("THE QUIET WOODS", 170, 420);
        ctx.fillText("ROOM TO REFLECT", 690, 190);
        ctx.fillText("A NEW PERSPECTIVE", 1150, 850);
        ctx.strokeStyle = "#b4cdd1";
        ctx.lineWidth = 58;
        ctx.beginPath();
        ctx.moveTo(560, 0);
        ctx.bezierCurveTo(1000, 300, 400, 700, 850, 900);
        ctx.stroke();
      }
      ctx.strokeStyle = "#2D251E";
      ctx.lineWidth = geometry.size * 1.15;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      geometry.samples.forEach((p, i) =>
        i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y),
      );
      ctx.stroke();
      geometry.tiles.forEach((p, i) => {
        const tile = board.tiles[i];
        const done =
          tile.questionId && state.completed.includes(tile.questionId);
        const kind = done ? "standard" : tile.kind;
        const dynamic = state.movement?.fallback === i;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        const size = geometry.size;
        const asset =
          assets[
            `steptype${kind === "question" ? 2 : kind === "forward" || dynamic ? 3 : kind === "trap" ? 4 : 1}`
          ];
        if (asset) ctx.drawImage(asset, -size / 2, -size / 2, size, size);
        else {
          ctx.fillStyle = dynamic ? "#d89572" : colors[kind];
          ctx.fillRect(-size / 2, -size / 2, size, size);
          ctx.strokeStyle = "rgba(70,77,58,.4)";
          ctx.lineWidth = 2;
          ctx.strokeRect(-size / 2, -size / 2, size, size);
        }
        ctx.restore();
      });
      // Labels render after every tile, so overlapping corners cannot hide step numbers.
      geometry.tiles.forEach((p, i) => {
        const tile = board.tiles[i];
        const done =
          tile.questionId && state.completed.includes(tile.questionId);
        const kind = done ? "standard" : tile.kind;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.fillStyle = "#283e37";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `600 ${Math.max(12, Math.min(24, geometry.size * 0.27))}px sans-serif`;
        ctx.fillText(
          i === 0
            ? "START"
            : i === board.tiles.length - 1
              ? "FINISH"
              : `${i + 1}${done ? " ✓" : kind === "question" ? " ?" : kind === "forward" ? " ↗" : kind === "trap" ? " ◇" : ""}`,
          0,
          0,
        );
        ctx.restore();
      });
      for (const role of ["counselor", "client"] as Role[]) {
        let point = geometry.tiles[state.positions[role]];
        if (role === moving && progress < 1)
          point = animatedPoint(geometry.tiles, sequence, progress);
        const x = point.x + (role === "client" ? 12 : -12),
          y = point.y - 24;
        if (assets.figures)
          ctx.drawImage(
            assets.figures,
            role === "counselor" ? 0 : 128,
            0,
            128,
            128,
            x - 27,
            y - 40,
            54,
            54,
          );
        else {
          ctx.shadowColor = "#263c3740";
          ctx.shadowBlur = 8;
          ctx.fillStyle = role === "counselor" ? "#305e62" : "#bd6d36";
          ctx.beginPath();
          ctx.arc(x, y, 17, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.fillStyle = "#fff";
          ctx.font = "bold 16px sans-serif";
          ctx.textAlign = "center";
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
