"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  COUNSELOR_FIGURE,
  getClientFigure,
  type ClientFigureId,
} from "@/lib/figures";

type Rect = { x: number; y: number; w: number; h: number };

type ConfettiPiece = {
  x: number;
  y: number;
  w: number;
  h: number;
  vy: number;
  vx: number;
  swayAmp: number;
  swayFreq: number;
  spin: number;
  spinSpeed: number;
  phase: number;
  color: string;
  shape: "ribbon" | "circle" | "diamond";
};

const CONFETTI_COLORS = [
  "#f3c859",
  "#e38b62",
  "#89b58e",
  "#7bb8d1",
  "#f0a3bc",
  "#c5b2db",
];

function createConfetti(count: number, vw: number, vh: number): ConfettiPiece[] {
  let s = 1357911;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const shapes: ConfettiPiece["shape"][] = ["ribbon", "circle", "diamond"];
  return Array.from({ length: count }, (_, idx) => ({
    x: rand() * vw,
    y: rand() * vh,
    w: 6 + rand() * 7,
    h: 9 + rand() * 8,
    vy: 55 + rand() * 80,
    vx: (rand() - 0.5) * 18,
    swayAmp: 12 + rand() * 20,
    swayFreq: 1.5 + rand() * 2.2,
    spin: rand() * Math.PI * 2,
    spinSpeed: (rand() - 0.5) * 5.2,
    phase: rand() * Math.PI * 2,
    color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
    shape: shapes[idx % shapes.length],
  }));
}

export function FarewellCelebration({
  clientName,
  clientFigure,
  demo = false,
  onDemoRestart,
}: {
  clientName: string | null;
  clientFigure?: ClientFigureId;
  demo?: boolean;
  onDemoRestart?: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const btnRectRef = useRef<Rect>({ x: 0, y: 0, w: 0, h: 0 });
  const hoveredRef = useRef(false);
  const pressedRef = useRef(false);
  const focusedRef = useRef(false);

  const [cursorPointer, setCursorPointer] = useState(false);
  const [ended, setEnded] = useState(false);
  const [assets, setAssets] = useState<{
    bg?: HTMLImageElement;
    counselor?: HTMLImageElement;
    client?: HTMLImageElement;
  }>({});

  const clientMeta = getClientFigure(clientFigure);

  useEffect(() => {
    let alive = true;
    const load = (key: "bg" | "counselor" | "client", src: string) => {
      const img = new Image();
      img.onload = () => {
        if (alive) setAssets((old) => ({ ...old, [key]: img }));
      };
      img.src = src;
    };
    load("bg", "/assets/game/celebration-bg.jpg");
    load("counselor", COUNSELOR_FIGURE.src);
    load("client", clientMeta.src);
    return () => {
      alive = false;
    };
  }, [clientMeta.src]);

  const handleEndGame = useCallback(() => {
    if (demo) {
      setEnded(true);
      return;
    }
    try {
      window.close();
      window.open("", "_self");
      window.close();
    } catch {
      /* Browser may block script-triggered window close */
    }
    setTimeout(() => {
      setEnded(true);
    }, 200);
  }, [demo]);

  useEffect(() => {
    if (ended) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    let vw = window.innerWidth;
    let vh = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    const confetti = createConfetti(96, vw, vh);

    const resize = () => {
      vw = window.innerWidth;
      vh = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const bw = Math.round(vw * dpr);
      const bh = Math.round(vh * dpr);
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
      canvas.style.width = `${vw}px`;
      canvas.style.height = `${vh}px`;
    };
    resize();
    window.addEventListener("resize", resize);

    let frame = 0;
    let prevTime = performance.now();

    const drawCharacter = (
      img: HTMLImageElement | undefined,
      fallbackLabel: string,
      accent: string,
      cx: number,
      baseY: number,
      figSize: number,
      time: number,
      phase: number,
      waveDir: 1 | -1,
    ) => {
      const tilt = reduced ? 0 : Math.sin(time / 240 + phase) * 0.13;
      const bounce = reduced
        ? 0
        : -Math.abs(Math.sin(time / 480 + phase)) * 14;
      const shadowScale = Math.max(0.65, 1 + bounce / 34);

      // Ground shadow
      ctx.save();
      ctx.fillStyle = "rgba(32, 48, 36, 0.22)";
      ctx.beginPath();
      ctx.ellipse(
        cx,
        baseY + 4,
        figSize * 0.34 * shadowScale,
        figSize * 0.11 * shadowScale,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();

      // Drawn character with joyful wave-tilt & hop
      ctx.save();
      ctx.translate(cx, baseY + bounce);
      ctx.rotate(tilt);
      if (img) {
        ctx.drawImage(img, -figSize / 2, -figSize, figSize, figSize);
      } else {
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(0, -figSize * 0.5, figSize * 0.36, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = "#fff";
        ctx.font = `bold ${Math.round(figSize * 0.28)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(fallbackLabel, 0, -figSize * 0.5);
      }
      ctx.restore();

      // Animated goodbye wave motion arcs & cheerful sparkle beside character
      const arcOriginX = cx + waveDir * (figSize * 0.42);
      const arcOriginY = baseY - figSize * 0.62 + bounce * 0.6;
      const wavePulse = reduced ? 0.8 : 0.45 + 0.55 * Math.sin(time / 180 + phase);

      ctx.save();
      ctx.strokeStyle = `rgba(214, 134, 48, ${(0.45 + 0.35 * wavePulse).toFixed(2)})`;
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      for (let ring = 0; ring < 2; ring++) {
        const radius = 14 + ring * 10 + (reduced ? 0 : wavePulse * 4);
        const startA = waveDir > 0 ? -0.9 : Math.PI - 0.25;
        const endA = waveDir > 0 ? 0.25 : Math.PI + 0.9;
        ctx.beginPath();
        ctx.arc(arcOriginX, arcOriginY, radius, startA, endA);
        ctx.stroke();
      }

      // Floating golden sparkle / heart accent
      const floatOff = reduced ? 0 : ((time / 1600 + phase * 0.3) % 1) * 18;
      const sparkAlpha = reduced ? 0.85 : Math.sin(((time / 1600 + phase * 0.3) % 1) * Math.PI);
      ctx.fillStyle = `rgba(236, 178, 56, ${Math.max(0.15, sparkAlpha).toFixed(2)})`;
      ctx.font = `bold ${Math.max(14, Math.round(figSize * 0.14))}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("✦", arcOriginX + waveDir * 14, arcOriginY - 20 - floatOff);
      ctx.restore();
    };

    const draw = (time: number) => {
      const dt = Math.min(0.05, Math.max(0, (time - prevTime) / 1000));
      prevTime = time;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);

      // 1. Cheerful background artwork (cover-cropped)
      if (assets.bg) {
        const img = assets.bg;
        const srcRatio = img.width / (img.height || 1);
        const dstRatio = vw / (vh || 1);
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
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, vw, vh);
      } else {
        const sky = ctx.createLinearGradient(0, 0, 0, vh);
        sky.addColorStop(0, "#fdf6de");
        sky.addColorStop(0.55, "#edf4e2");
        sky.addColorStop(1, "#d5e4ca");
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, vw, vh);
      }

      // Soft warm radial glow so header & waving characters pop cleanly
      const glow = ctx.createRadialGradient(
        vw / 2,
        vh * 0.44,
        Math.min(vw, vh) * 0.08,
        vw / 2,
        vh * 0.48,
        Math.max(vw, vh) * 0.65,
      );
      glow.addColorStop(0, "rgba(255, 252, 240, 0.56)");
      glow.addColorStop(1, "rgba(255, 252, 240, 0.08)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, vw, vh);

      // 2. Falling animated confetti
      for (const p of confetti) {
        if (!reduced) {
          p.y += p.vy * dt;
          p.x += (p.vx + Math.sin((time / 1000) * p.swayFreq + p.phase) * p.swayAmp) * dt;
          p.spin += p.spinSpeed * dt;
          if (p.y > vh + 24) {
            p.y = -24;
            p.x = ((p.x % vw) + vw) % vw;
          }
          if (p.x < -24) p.x = vw + 20;
          if (p.x > vw + 24) p.x = -20;
        }

        const flipScale = reduced ? 1 : Math.cos(p.spin * 1.4);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.spin);
        ctx.scale(1, Math.abs(flipScale) * 0.75 + 0.25);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = 0.88;
        if (p.shape === "circle") {
          ctx.beginPath();
          ctx.arc(0, 0, p.w * 0.48, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === "diamond") {
          ctx.beginPath();
          ctx.moveTo(0, -p.h * 0.5);
          ctx.lineTo(p.w * 0.5, 0);
          ctx.lineTo(0, p.h * 0.5);
          ctx.lineTo(-p.w * 0.5, 0);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.roundRect(-p.w / 2, -p.h / 2, p.w, p.h, 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 3. Header celebration copy
      const compact = vw < 640;
      const topY = Math.max(36, Math.round(vh * 0.09));

      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = "#5c6f59";
      ctx.font = `700 ${compact ? 11 : 12}px Arial, Helvetica, sans-serif`;
      ctx.fillText("JOURNEY COMPLETE", vw / 2, topY);

      ctx.fillStyle = "#253f36";
      ctx.font = `400 ${compact ? 30 : Math.min(48, Math.round(vw * 0.04))}px Georgia, "Times New Roman", serif`;
      ctx.fillText("Every step brought you here.", vw / 2, topY + 24, vw - 40);

      ctx.fillStyle = "#485c52";
      ctx.font = `400 ${compact ? 14 : 16}px Arial, Helvetica, sans-serif`;
      const subtitle = clientName
        ? `Thank you for sharing this journey, ${clientName}!`
        : "Thank you for sharing this conversation together!";
      ctx.fillText(subtitle, vw / 2, topY + (compact ? 66 : 84), vw - 48);
      ctx.restore();

      // 4. Waving Characters (Counselor Owl + Client Companion)
      const figSize = Math.min(
        200,
        Math.max(115, Math.round(Math.min(vw, vh) * 0.25)),
      );
      const charBaseY = Math.round(vh * 0.67);
      const pairGap = Math.max(figSize * 0.92, Math.min(200, vw * 0.2));

      // Floating "Goodbye! ✦" ribbon pill above the characters
      const pillBob = reduced ? 0 : Math.sin(time / 500) * 3;
      const pillW = 136;
      const pillH = 30;
      const pillY = charBaseY - figSize - 48 + pillBob;
      ctx.save();
      ctx.fillStyle = "rgba(255, 255, 250, 0.94)";
      ctx.strokeStyle = "#cbd6bd";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(vw / 2 - pillW / 2, pillY, pillW, pillH, 999);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#315849";
      ctx.font = "600 13px Arial, Helvetica, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Goodbye! ✦", vw / 2, pillY + pillH / 2 + 0.5);
      ctx.restore();

      drawCharacter(
        assets.counselor,
        "C",
        COUNSELOR_FIGURE.accent,
        vw / 2 - pairGap * 0.65,
        charBaseY,
        figSize,
        time,
        0,
        -1,
      );
      drawCharacter(
        assets.client,
        "Y",
        clientMeta.accent,
        vw / 2 + pairGap * 0.65,
        charBaseY,
        figSize,
        time,
        Math.PI * 0.45,
        1,
      );

      // 5. Interactive In-Canvas 3D "End the game" Button
      const btnW = Math.min(240, vw - 48);
      const btnH = 54;
      const btnX = Math.round((vw - btnW) / 2);
      const btnY = Math.min(vh - btnH - 28, Math.round(vh * 0.77));
      btnRectRef.current = { x: btnX, y: btnY, w: btnW, h: btnH };

      const isHovered = hoveredRef.current;
      const isPressed = pressedRef.current;
      const pressOff = isPressed ? 2 : isHovered ? -1 : 0;
      const lipDepth = isPressed ? 1 : 4;

      ctx.save();
      if (focusedRef.current) {
        ctx.strokeStyle = "#c39648";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(btnX - 4, btnY - 4 + pressOff, btnW + 8, btnH + 8, 12);
        ctx.stroke();
      }

      // 3D base shadow & lip
      ctx.shadowColor = "rgba(24, 38, 30, 0.28)";
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 5;
      ctx.fillStyle = "#1c362c";
      ctx.beginPath();
      ctx.roundRect(btnX, btnY + lipDepth + pressOff, btnW, btnH, 10);
      ctx.fill();
      ctx.shadowColor = "transparent";

      ctx.fillStyle = isHovered ? "#24473a" : "#315849";
      ctx.beginPath();
      ctx.roundRect(btnX, btnY + pressOff, btnW, btnH, 10);
      ctx.fill();

      ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(btnX + 10, btnY + 1 + pressOff);
      ctx.lineTo(btnX + btnW - 10, btnY + 1 + pressOff);
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.font = "600 15px Arial, Helvetica, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        "End the game",
        btnX + btnW / 2,
        btnY + btnH / 2 + pressOff + 0.5,
      );
      ctx.restore();

      if (!reduced) {
        frame = requestAnimationFrame(draw);
      }
    };

    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, [assets, clientMeta.accent, clientName, ended]);

  if (ended) {
    return (
      <div
        className="farewell-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Session ended"
      >
        <div className="farewell-ended">
          <p className="eyebrow">JOURNEY COMPLETE</p>
          <h2>{demo ? "Preview ended." : "The session has ended."}</h2>
          <p className="muted">
            {demo
              ? "Thank you for exploring Along the Way."
              : "Your browser prevented closing this tab automatically. You may safely close this window now."}
          </p>
          <div className="row" style={{ justifyContent: "center", marginTop: 18 }}>
            {demo && onDemoRestart ? (
              <button type="button" onClick={onDemoRestart}>
                Explore again ↗
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  window.close();
                }}
              >
                Close this window
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  function localPt(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function inBtn(x: number, y: number) {
    const b = btnRectRef.current;
    return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
  }

  return (
    <div
      className="farewell-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Journey complete celebration"
    >
      <canvas
        ref={canvasRef}
        className="farewell-canvas"
        tabIndex={0}
        role="button"
        aria-label="End the game"
        style={{ cursor: cursorPointer ? "pointer" : "default" }}
        onPointerMove={(e) => {
          const { x, y } = localPt(e);
          const over = inBtn(x, y);
          hoveredRef.current = over;
          if (over !== cursorPointer) setCursorPointer(over);
        }}
        onPointerDown={(e) => {
          const { x, y } = localPt(e);
          if (inBtn(x, y)) pressedRef.current = true;
        }}
        onPointerUp={(e) => {
          const wasPressed = pressedRef.current;
          pressedRef.current = false;
          const { x, y } = localPt(e);
          if (wasPressed && inBtn(x, y)) handleEndGame();
        }}
        onPointerLeave={() => {
          hoveredRef.current = false;
          pressedRef.current = false;
          if (cursorPointer) setCursorPointer(false);
        }}
        onFocus={() => {
          focusedRef.current = true;
        }}
        onBlur={() => {
          focusedRef.current = false;
          pressedRef.current = false;
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleEndGame();
          }
        }}
      />
    </div>
  );
}
