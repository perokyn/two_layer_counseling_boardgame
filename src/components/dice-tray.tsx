"use client";
import { useEffect, useRef, useState } from "react";
import {
  DICE_FACES,
  bounceHeight,
  quatFromAxisAngle,
  quatMultiply,
  quatSlerp,
  rotateVec3,
  targetQuatForFace,
  type Quat,
  type Vec3,
} from "@/lib/dice3d";
import type { RollSignal } from "@/lib/roll-sync";

export type { RollSignal };

type Rect = { x: number; y: number; w: number; h: number };

type ActiveAnim = {
  id: number;
  startTime: number;
  settledAt: number | null;
  targetFace: number | null;
  startQuat: Quat;
  currentQuat: Quat;
  targetQuat: Quat;
  spinAxis: Vec3;
  spinSpeed: number;
  hopDriftX: number;
  hopDriftY: number;
  landedEmitted: boolean;
};

function pointInRect(px: number, py: number, r: Rect) {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  const usedWords = lines.join(" ").split(/\s+/).filter(Boolean).length;
  const remaining = words.slice(usedWords).join(" ");
  if (remaining) {
    let tail = remaining;
    while (tail.length > 3 && ctx.measureText(`${tail}…`).width > maxWidth) {
      tail = tail.slice(0, -1).trimEnd();
    }
    lines.push(
      ctx.measureText(remaining).width <= maxWidth ? remaining : `${tail}…`,
    );
  } else if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

function drawDie3D(
  ctx: CanvasRenderingContext2D,
  cx: number,
  groundY: number,
  liftPx: number,
  size: number,
  quat: Quat,
) {
  const half = size / 2;
  const focal = 360;
  const yCenter = groundY - half * 0.92 - liftPx;

  // Dynamic contact shadow on the felt surface
  const heightNorm = Math.min(1, liftPx / Math.max(1, size * 1.1));
  const shadowScale = 1 + heightNorm * 0.48;
  const shadowAlpha = Math.max(0.1, 0.34 - heightNorm * 0.18);
  ctx.save();
  ctx.fillStyle = `rgba(22, 34, 26, ${shadowAlpha.toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(
    cx + heightNorm * 10,
    groundY + 5,
    half * 1.12 * shadowScale,
    half * 0.42 * shadowScale,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.restore();

  const project = (v: Vec3) => {
    const zPos = v.z * half;
    const scale = focal / (focal - zPos);
    return {
      x: cx + v.x * half * scale,
      y: yCenter + v.y * half * scale,
      z: zPos,
    };
  };

  // Directional light from top-left-front
  const lx = -0.45,
    ly = -0.65,
    lz = 0.72;
  const lLen = Math.hypot(lx, ly, lz);
  const light = { x: lx / lLen, y: ly / lLen, z: lz / lLen };

  const visibleFaces = DICE_FACES.map((f) => {
    const rNormal = rotateVec3(f.normal, quat);
    const rCorners = f.corners.map((c) => rotateVec3(c, quat));
    const avgZ =
      (rCorners[0].z + rCorners[1].z + rCorners[2].z + rCorners[3].z) / 4;
    return { face: f, rNormal, rCorners, avgZ };
  })
    .filter((entry) => entry.rNormal.z > -0.08)
    .sort((a, b) => a.avgZ - b.avgZ);

  for (const entry of visibleFaces) {
    const { face, rNormal, rCorners } = entry;
    const pts = rCorners.map(project);

    const dot =
      rNormal.x * light.x + rNormal.y * light.y + rNormal.z * light.z;
    const brightness = Math.max(0, Math.min(1, 0.4 + 0.6 * Math.max(0, dot)));
    const r = Math.round(207 + (252 - 207) * brightness);
    const g = Math.round(196 + (248 - 196) * brightness);
    const b = Math.round(173 + (239 - 173) * brightness);
    const fill = `rgb(${r}, ${g}, ${b})`;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo(pts[1].x, pts[1].y);
    ctx.lineTo(pts[2].x, pts[2].y);
    ctx.lineTo(pts[3].x, pts[3].y);
    ctx.closePath();

    // Rounded bevel via thick round-joined stroke matching face color + subtle edge outline
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(4, size * 0.14);
    ctx.strokeStyle = fill;
    ctx.stroke();
    ctx.fillStyle = fill;
    ctx.fill();

    ctx.lineWidth = 1.25;
    ctx.strokeStyle = "rgba(128, 114, 92, 0.55)";
    ctx.stroke();

    // Perspective-foreshortened recessed pips
    const rU = rotateVec3(face.u, quat);
    const rV = rotateVec3(face.v, quat);
    const pipScale = 0.19;
    const pipColor = face.value === 1 ? "#b64b2a" : "#253f36";

    for (const [pu, pv] of face.pips) {
      const center3: Vec3 = {
        x: rNormal.x * 1.01 + rU.x * (pu * 1.1) + rV.x * (pv * 1.1),
        y: rNormal.y * 1.01 + rU.y * (pu * 1.1) + rV.y * (pv * 1.1),
        z: rNormal.z * 1.01 + rU.z * (pu * 1.1) + rV.z * (pv * 1.1),
      };
      const uEdge3: Vec3 = {
        x: center3.x + rU.x * pipScale,
        y: center3.y + rU.y * pipScale,
        z: center3.z + rU.z * pipScale,
      };
      const vEdge3: Vec3 = {
        x: center3.x + rV.x * pipScale,
        y: center3.y + rV.y * pipScale,
        z: center3.z + rV.z * pipScale,
      };
      const pc = project(center3);
      const pu2 = project(uEdge3);
      const pv2 = project(vEdge3);
      const dUx = pu2.x - pc.x;
      const dUy = pu2.y - pc.y;
      const dVx = pv2.x - pc.x;
      const dVy = pv2.y - pc.y;

      ctx.save();
      ctx.transform(dUx, dUy, dVx, dVy, pc.x, pc.y);
      ctx.fillStyle = pipColor;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
      ctx.beginPath();
      ctx.arc(0.18, 0.22, 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}

export function DiceTray({
  face,
  rollSignal,
  headline,
  notice,
  buttonLabel,
  disabled,
  onRoll,
  onRollLanded,
}: {
  face: number | null;
  rollSignal: RollSignal | null;
  headline: string;
  notice: string;
  buttonLabel: string;
  disabled: boolean;
  onRoll: () => void;
  onRollLanded?: (id: number) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [trayBg, setTrayBg] = useState<HTMLImageElement | null>(null);
  const [width, setWidth] = useState(820);
  const [cursorPointer, setCursorPointer] = useState(false);

  const propsRef = useRef({
    face,
    headline,
    notice,
    buttonLabel,
    disabled,
    onRoll,
    onRollLanded,
  });
  propsRef.current = {
    face,
    headline,
    notice,
    buttonLabel,
    disabled,
    onRoll,
    onRollLanded,
  };

  const restQuatRef = useRef<Quat>(targetQuatForFace(face ?? 5, -0.06));
  const animRef = useRef<ActiveAnim | null>(null);
  const btnRectRef = useRef<Rect>({ x: 0, y: 0, w: 0, h: 0 });
  const dieRectRef = useRef<Rect>({ x: 0, y: 0, w: 0, h: 0 });
  const hoveredBtnRef = useRef(false);
  const pressedBtnRef = useRef(false);
  const focusedRef = useRef(false);

  useEffect(() => {
    let alive = true;
    const img = new Image();
    img.onload = () => {
      if (alive) setTrayBg(img);
    };
    img.src = "/assets/game/dice-tray.jpg";
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || window.innerWidth;
      setWidth((old) => (Math.abs(old - w) < 2 ? old : w));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!rollSignal) {
      animRef.current = null;
      restQuatRef.current = targetQuatForFace(face ?? 5, -0.06);
      return;
    }

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const now = performance.now();

    if (reduced) {
      if (rollSignal.targetFace !== null) {
        restQuatRef.current = targetQuatForFace(rollSignal.targetFace, 0);
        animRef.current = null;
        propsRef.current.onRollLanded?.(rollSignal.id);
      }
      return;
    }

    const existing = animRef.current;
    if (!existing || existing.id !== rollSignal.id) {
      const yaw = (Math.random() - 0.5) * 0.65;
      const ax = (Math.random() - 0.5) * 2;
      const ay = (Math.random() - 0.5) * 2;
      const az = (Math.random() - 0.5) * 1.2;
      const aLen = Math.hypot(ax, ay, az) || 1;
      const target = rollSignal.targetFace ?? face ?? 5;
      animRef.current = {
        id: rollSignal.id,
        startTime: now,
        settledAt: rollSignal.targetFace !== null ? now : null,
        targetFace: rollSignal.targetFace,
        startQuat: existing ? existing.currentQuat : restQuatRef.current,
        currentQuat: existing ? existing.currentQuat : restQuatRef.current,
        targetQuat: targetQuatForFace(target, yaw),
        spinAxis: { x: ax / aLen, y: ay / aLen, z: az / aLen },
        spinSpeed: 11 + Math.random() * 6,
        hopDriftX: 16 + Math.random() * 34,
        hopDriftY: (Math.random() - 0.5) * 12,
        landedEmitted: false,
      };
    } else if (rollSignal.targetFace !== null && existing.targetFace === null) {
      const yaw = (Math.random() - 0.5) * 0.65;
      existing.targetFace = rollSignal.targetFace;
      existing.settledAt = now;
      existing.targetQuat = targetQuatForFace(rollSignal.targetFace, yaw);
    }
  }, [rollSignal, face]);

  useEffect(() => {
    if (!animRef.current && face) {
      restQuatRef.current = targetQuatForFace(face, -0.06);
    }
  }, [face]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const compact = width < 600;
    const w = Math.max(280, width);
    const h = compact ? 164 : 124;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const bw = Math.round(w * dpr);
    const bh = Math.round(h * dpr);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    let frame = 0;

    const draw = (time: number) => {
      const {
        headline: curHeadline,
        notice: curNotice,
        buttonLabel: curBtnLabel,
        disabled: curDisabled,
      } = propsRef.current;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // 1. Background tray artwork (9-slice preserves oak border & corner sprigs at any ratio)
      if (trayBg) {
        const iw = trayBg.width;
        const ih = trayBg.height;
        const sx = Math.round(iw * 0.16);
        const sy = Math.round(ih * 0.24);
        const sw = iw - 2 * sx;
        const sh = ih - 2 * sy;
        const dx = Math.min(44, Math.round(w * 0.14));
        const dy = Math.min(32, Math.round(h * 0.26));
        const dw = Math.max(1, w - 2 * dx);
        const dh = Math.max(1, h - 2 * dy);
        const colsSrc = [0, sx, sx + sw, iw];
        const rowsSrc = [0, sy, sy + sh, ih];
        const colsDst = [0, dx, dx + dw, w];
        const rowsDst = [0, dy, dy + dh, h];
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 3; c++) {
            ctx.drawImage(
              trayBg,
              colsSrc[c],
              rowsSrc[r],
              colsSrc[c + 1] - colsSrc[c],
              rowsSrc[r + 1] - rowsSrc[r],
              colsDst[c],
              rowsDst[r],
              colsDst[c + 1] - colsDst[c],
              rowsDst[r + 1] - rowsDst[r],
            );
          }
        }
        ctx.fillStyle = "rgba(247, 247, 240, 0.16)";
        ctx.fillRect(0, 0, w, h);
      } else {
        const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
        bgGrad.addColorStop(0, "#e2e8d5");
        bgGrad.addColorStop(1, "#cfd9c1");
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#b69870";
        ctx.lineWidth = 6;
        ctx.strokeRect(3, 3, w - 6, h - 6);
      }

      // Subtle inner felt vignette so button, text, and 3D die stand out cleanly
      ctx.strokeStyle = "rgba(74, 89, 68, 0.22)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(10, 10, w - 20, h - 20);

      // Layout regions
      const dieSize = compact ? 38 : 44;
      const arenaLeft = 24;
      const arenaRight = compact ? 118 : Math.min(240, Math.round(w * 0.26));
      const baseDieX = compact ? 64 : 78;
      const baseGroundY = compact ? 74 : Math.round(h * 0.72);

      // 2. Update 3D Die Physics / Quaternion
      let dieX = baseDieX;
      let groundY = baseGroundY;
      let liftPx = 0;
      let quat = restQuatRef.current;

      const anim = animRef.current;
      if (anim) {
        if (anim.targetFace === null) {
          const dt = (time - anim.startTime) / 1000;
          const spinQ = quatFromAxisAngle(anim.spinAxis, dt * anim.spinSpeed);
          quat = quatMultiply(spinQ, anim.startQuat);
          anim.currentQuat = quat;
          liftPx = 28 + Math.abs(Math.sin(dt * 7)) * 18;
          dieX = baseDieX + Math.sin(dt * 4.5) * 16 + 12;
        } else {
          const settledAt = anim.settledAt ?? anim.startTime;
          const totalEnd = Math.max(anim.startTime + 1050, settledAt + 620);
          const t = Math.max(
            0,
            Math.min(1, (time - anim.startTime) / (totalEnd - anim.startTime)),
          );
          const b = bounceHeight(t);
          liftPx = b * (compact ? 42 : 52);

          // Horizontal rebound across the felt arena
          const travel = Math.sin(Math.min(1, t * 1.1) * Math.PI);
          const maxShift = Math.max(8, arenaRight - baseDieX - dieSize * 0.8);
          dieX = baseDieX + Math.min(maxShift, anim.hopDriftX) * travel;
          groundY = baseGroundY + anim.hopDriftY * travel;

          const spinAngle =
            anim.spinSpeed * 1.05 * (1 - Math.pow(1 - Math.min(1, t / 0.58), 2));
          const midSpin = quatMultiply(
            quatFromAxisAngle(anim.spinAxis, spinAngle),
            anim.startQuat,
          );

          if (t < 0.45) {
            quat = midSpin;
          } else {
            const blend = Math.min(1, (t - 0.45) / 0.48);
            const eased = 1 - Math.pow(1 - blend, 3);
            quat = quatSlerp(midSpin, anim.targetQuat, eased);
          }
          anim.currentQuat = quat;

          if (t >= 1) {
            restQuatRef.current = anim.targetQuat;
            if (!anim.landedEmitted) {
              anim.landedEmitted = true;
              animRef.current = null;
              propsRef.current.onRollLanded?.(anim.id);
            }
          }
        }
      } else if (!reduced && !curDisabled) {
        // Gentle ready-to-roll float
        liftPx = 1.5 + Math.sin(time / 520) * 1.5;
      }

      // Draw subtle rolling arena felt pad
      ctx.save();
      ctx.fillStyle = "rgba(247, 247, 240, 0.34)";
      ctx.strokeStyle = "rgba(92, 110, 82, 0.2)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(
        arenaLeft - 8,
        16,
        arenaRight - arenaLeft + 8,
        compact ? 82 : h - 32,
        12,
      );
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      dieRectRef.current = {
        x: arenaLeft - 8,
        y: 16,
        w: arenaRight - arenaLeft + 8,
        h: compact ? 82 : h - 32,
      };

      // Draw 3D Die
      drawDie3D(ctx, dieX, groundY, liftPx, dieSize, quat);

      // 3. Action Button Geometry
      const btnW = compact ? w - 40 : Math.min(205, Math.max(168, Math.round(w * 0.25)));
      const btnH = compact ? 42 : 48;
      const btnX = compact ? 20 : w - 22 - btnW;
      const btnY = compact ? h - 18 - btnH : Math.round((h - btnH) / 2);
      btnRectRef.current = { x: btnX, y: btnY, w: btnW, h: btnH };

      // 4. Text Plaque (Turn headline + Notice)
      const textX = arenaRight + 16;
      const textRight = compact ? w - 22 : btnX - 18;
      const textMaxW = Math.max(80, textRight - textX);
      const textTop = compact ? 24 : 26;

      ctx.save();
      ctx.fillStyle = "rgba(255, 255, 252, 0.68)";
      ctx.beginPath();
      ctx.roundRect(
        textX - 10,
        16,
        textMaxW + 18,
        compact ? 82 : h - 32,
        10,
      );
      ctx.fill();

      ctx.fillStyle = "#253f36";
      ctx.font = `600 ${compact ? 14 : 16}px Arial, Helvetica, sans-serif`;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(curHeadline, textX, textTop, textMaxW);

      ctx.fillStyle = "#5b695f";
      ctx.font = `400 ${compact ? 11 : 12}px Arial, Helvetica, sans-serif`;
      const noticeLines = wrapLines(ctx, curNotice, textMaxW, 2);
      noticeLines.forEach((line, idx) => {
        ctx.fillText(line, textX, textTop + (compact ? 22 : 25) + idx * 16);
      });
      ctx.restore();

      // 5. In-Canvas 3D Action Button
      const isHovered = hoveredBtnRef.current && !curDisabled;
      const isPressed = pressedBtnRef.current && !curDisabled;
      const pressOffset = isPressed ? 2 : isHovered ? -1 : 0;
      const depthH = isPressed ? 1 : 3;

      ctx.save();
      if (focusedRef.current) {
        ctx.strokeStyle = "#c39648";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(btnX - 3, btnY - 3 + pressOffset, btnW + 6, btnH + 6, 11);
        ctx.stroke();
      }

      // 3D bottom lip
      ctx.fillStyle = curDisabled ? "#8d9c93" : "#1c362c";
      ctx.beginPath();
      ctx.roundRect(btnX, btnY + depthH + pressOffset, btnW, btnH, 9);
      ctx.fill();

      // Main button face
      ctx.fillStyle = curDisabled
        ? "#b3bfb7"
        : isHovered
          ? "#25473a"
          : "#315849";
      ctx.beginPath();
      ctx.roundRect(btnX, btnY + pressOffset, btnW, btnH, 9);
      ctx.fill();

      // Top highlight edge
      if (!curDisabled) {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(btnX + 9, btnY + 1 + pressOffset);
        ctx.lineTo(btnX + btnW - 9, btnY + 1 + pressOffset);
        ctx.stroke();
      }

      ctx.fillStyle = curDisabled ? "#f4f6f2" : "#ffffff";
      ctx.font = "600 13px Arial, Helvetica, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        curBtnLabel,
        btnX + btnW / 2,
        btnY + btnH / 2 + pressOffset + 0.5,
        btnW - 18,
      );
      ctx.restore();

      if (!reduced || animRef.current) {
        frame = requestAnimationFrame(draw);
      }
    };

    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [trayBg, width, rollSignal, face, headline, notice, buttonLabel, disabled]);

  function localPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const { x, y } = localPoint(e);
    const onBtn = pointInRect(x, y, btnRectRef.current);
    const onDie = pointInRect(x, y, dieRectRef.current);
    hoveredBtnRef.current = onBtn;
    const interactive = !disabled && (onBtn || onDie);
    if (interactive !== cursorPointer) setCursorPointer(interactive);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (disabled) return;
    const { x, y } = localPoint(e);
    if (pointInRect(x, y, btnRectRef.current)) {
      pressedBtnRef.current = true;
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    const wasPressed = pressedBtnRef.current;
    pressedBtnRef.current = false;
    if (disabled) return;
    const { x, y } = localPoint(e);
    const onBtn = pointInRect(x, y, btnRectRef.current);
    const onDie = pointInRect(x, y, dieRectRef.current);
    if ((wasPressed && onBtn) || onBtn || onDie) {
      onRoll();
    }
  }

  return (
    <div ref={wrapRef} className="dice-tray-wrap">
      <canvas
        ref={canvasRef}
        tabIndex={0}
        role="button"
        aria-disabled={disabled}
        aria-label={`${buttonLabel}. ${headline} ${notice}`}
        style={{ cursor: cursorPointer ? "pointer" : "default" }}
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          hoveredBtnRef.current = false;
          pressedBtnRef.current = false;
          if (cursorPointer) setCursorPointer(false);
        }}
        onFocus={() => {
          focusedRef.current = true;
        }}
        onBlur={() => {
          focusedRef.current = false;
          pressedBtnRef.current = false;
        }}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onRoll();
          }
        }}
      />
      <p className="sr-only" aria-live="polite">
        {notice}
      </p>
    </div>
  );
}
