"use client";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

export type WalkthroughStep = {
  target: string;
  title: string;
  body: string;
  tip?: string;
};

type Rect = { top: number; left: number; width: number; height: number };

export function Walkthrough({
  open,
  steps,
  onClose,
  returnFocusTo,
}: {
  open: boolean;
  steps: readonly WalkthroughStep[];
  onClose: () => void;
  returnFocusTo?: React.RefObject<HTMLElement | null>;
}) {
  const [index, setIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<Rect | null>(null);
  const [cardPos, setCardPos] = useState<{ top: number; left: number; width: number }>({
    top: 80,
    left: 16,
    width: 360,
  });

  const cardRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);
  const titleId = useId();
  const bodyId = useId();

  const step = steps[index];

  const closeTour = useCallback(() => {
    onClose();
    requestAnimationFrame(() => {
      returnFocusTo?.current?.focus();
    });
  }, [onClose, returnFocusTo]);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setIndex(0);
    }
    wasOpenRef.current = open;
  }, [open]);

  const measureAndPosition = useCallback(() => {
    if (!open || !step) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 16;
    const cardW = Math.min(380, Math.max(260, vw - margin * 2));
    const cardH = cardRef.current?.offsetHeight || 250;

    const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    if (!el) {
      setTargetRect(null);
      setCardPos({
        top: Math.max(margin, Math.round((vh - cardH) / 2)),
        left: Math.max(margin, Math.round((vw - cardW) / 2)),
        width: cardW,
      });
      return;
    }

    const r = el.getBoundingClientRect();
    const pad = 8;
    const rect: Rect = {
      top: Math.max(4, r.top - pad),
      left: Math.max(4, r.left - pad),
      width: Math.min(vw - 8, r.width + pad * 2),
      height: r.height + pad * 2,
    };
    setTargetRect(rect);

    const gap = 14;
    let top: number;
    let left: number;

    const spaceBelow = vh - (rect.top + rect.height);
    const spaceAbove = rect.top;
    const spaceRight = vw - (rect.left + rect.width);
    const spaceLeft = rect.left;

    if (spaceBelow >= cardH + gap + margin) {
      top = rect.top + rect.height + gap;
      left = rect.left + rect.width / 2 - cardW / 2;
    } else if (spaceAbove >= cardH + gap + margin) {
      top = rect.top - cardH - gap;
      left = rect.left + rect.width / 2 - cardW / 2;
    } else if (spaceRight >= cardW + gap + margin) {
      top = rect.top + rect.height / 2 - cardH / 2;
      left = rect.left + rect.width + gap;
    } else if (spaceLeft >= cardW + gap + margin) {
      top = rect.top + rect.height / 2 - cardH / 2;
      left = rect.left - cardW - gap;
    } else {
      // Fallback: anchor neatly within viewport when target covers most of screen
      top = Math.max(margin, vh - cardH - margin);
      left = (vw - cardW) / 2;
    }

    setCardPos({
      top: Math.max(margin, Math.min(vh - cardH - margin, Math.round(top))),
      left: Math.max(margin, Math.min(vw - cardW - margin, Math.round(left))),
      width: cardW,
    });
  }, [open, step]);

  useEffect(() => {
    if (!open || !step) return;
    const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    if (el) {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({
        behavior: reduced ? "instant" : "smooth",
        block: "center",
        inline: "nearest",
      });
    }
    measureAndPosition();
    const t1 = setTimeout(measureAndPosition, 160);
    const t2 = setTimeout(measureAndPosition, 380);
    window.addEventListener("resize", measureAndPosition);
    window.addEventListener("scroll", measureAndPosition, true);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener("resize", measureAndPosition);
      window.removeEventListener("scroll", measureAndPosition, true);
    };
  }, [open, step, measureAndPosition]);

  useLayoutEffect(() => {
    if (open) measureAndPosition();
  }, [open, index, measureAndPosition]);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      const card = cardRef.current;
      if (!card) return;
      const focusable = card.querySelectorAll<HTMLElement>(
        "button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex='-1'])",
      );
      if (focusable.length) {
        const primary = card.querySelector<HTMLElement>("[data-tour-primary]");
        (primary ?? focusable[0]).focus();
      } else {
        card.focus();
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeTour();
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        setIndex((i) => Math.min(steps.length - 1, i + 1));
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
        return;
      }
      if (e.key === "Tab") {
        const card = cardRef.current;
        if (!card) return;
        const focusable = Array.from(
          card.querySelectorAll<HTMLElement>(
            "button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex='-1'])",
          ),
        );
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, steps.length, closeTour]);

  if (!open || !step) return null;

  const isFirst = index === 0;
  const isLast = index === steps.length - 1;

  return (
    <div className="tour-layer">
      <div
        className="tour-backdrop"
        aria-hidden="true"
        onClick={closeTour}
      />
      {targetRect && (
        <div
          className="tour-spotlight"
          aria-hidden="true"
          style={{
            top: targetRect.top,
            left: targetRect.left,
            width: targetRect.width,
            height: targetRect.height,
          }}
        />
      )}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        className="tour-card"
        style={{
          top: cardPos.top,
          left: cardPos.left,
          width: cardPos.width,
        }}
      >
        <div className="section-line">
          <span className="eyebrow">
            GUIDE · STEP {index + 1} OF {steps.length}
          </span>
          <button
            type="button"
            className="tool close"
            aria-label="Close walkthrough guide"
            onClick={closeTour}
          >
            ×
          </button>
        </div>

        <h3 id={titleId}>{step.title}</h3>
        <p id={bodyId}>{step.body}</p>
        {step.tip && <p className="tour-tip">{step.tip}</p>}

        <div className="tour-dots" role="tablist" aria-label="Walkthrough steps">
          {steps.map((s, i) => (
            <button
              key={s.target}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`Step ${i + 1}: ${s.title}`}
              className={`tour-dot ${i === index ? "active" : ""}`}
              onClick={() => setIndex(i)}
            />
          ))}
        </div>

        <div className="tour-footer">
          <button type="button" className="text-link" onClick={closeTour}>
            Skip guide
          </button>
          <div className="row">
            {!isFirst && (
              <button
                type="button"
                className="secondary small"
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
              >
                ← Back
              </button>
            )}
            <button
              type="button"
              data-tour-primary
              className="small"
              onClick={() => {
                if (isLast) closeTour();
                else setIndex((i) => Math.min(steps.length - 1, i + 1));
              }}
            >
              {isLast ? "Finish guide ✓" : "Next →"}
            </button>
          </div>
        </div>

        <p className="sr-only" aria-live="polite">
          Step {index + 1} of {steps.length}: {step.title}. {step.body}
        </p>
      </div>
    </div>
  );
}
