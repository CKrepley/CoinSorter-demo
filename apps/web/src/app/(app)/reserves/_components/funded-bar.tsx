"use client";

import { useEffect, useRef, useState } from "react";

const STEP = 5;

/** Same ruler-tick idea as `RulerBar` — every 5%, taller "major" ticks at
 * the landmarks a ruler would call out. */
const RULER_TICKS = Array.from({ length: 100 / STEP + 1 }, (_, i) => {
  const value = i * STEP;
  return { value, major: [0, 10, 25, 50, 75, 100].includes(value) };
});

/**
 * A draggable, ruler-styled bar for one category's own %-funded — unlike
 * `RulerBar` (which redistributes weight across sibling slices so they keep
 * summing to 100), this bar only ever changes its own value. Categories are
 * now funded independently of one another: moving one never touches another
 * category's balance. `max` is the highest value this bar can currently be
 * dragged/typed to (the group's fund pool minus what every other category
 * already claims — see `SelectedGroupCard`'s doc comment) rather than a
 * fixed 100; going further right just has no effect once nothing's left.
 */
export function FundedBar({
  value,
  max = 100,
  color,
  onCommit,
}: {
  value: number;
  max?: number;
  color: string;
  onCommit: (next: number) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [liveValue, setLiveValue] = useState<number | null>(null);
  const displayValue = Math.max(0, Math.min(100, liveValue ?? value));

  // A commit round-trips through a mutation + query refetch, so `value` (the
  // prop) stays stale for a beat after `onCommit` fires. Keeping `liveValue`
  // set past pointer-up — instead of clearing it immediately — means the bar
  // keeps showing what was just committed instead of snapping back to the
  // stale prop and then jumping again once the refetch lands. Clears itself
  // once `value` catches up, or after a short timeout as a safety net so a
  // no-op commit (dragged back to the same value) doesn't freeze the bar.
  useEffect(() => {
    if (liveValue == null) return;
    if (Math.abs(value - liveValue) < 0.05) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLiveValue(null);
      return;
    }
    const timeout = setTimeout(() => setLiveValue(null), 2000);
    return () => clearTimeout(timeout);
  }, [value, liveValue]);

  function valueFromClientX(clientX: number): number {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return displayValue;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    const snapped = Math.round(raw / STEP) * STEP;
    return Math.max(0, Math.min(max, snapped));
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setLiveValue(valueFromClientX(event.clientX));
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (liveValue == null) return;
    setLiveValue(valueFromClientX(event.clientX));
  }

  function handlePointerUp() {
    if (liveValue != null) onCommit(liveValue);
    // Deliberately not clearing `liveValue` here — see the effect above.
  }

  return (
    <div className="flex w-full flex-col gap-0.5">
      <div
        ref={trackRef}
        role="slider"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(displayValue)}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") {
            const next = Math.min(max, displayValue + STEP);
            setLiveValue(next);
            onCommit(next);
          }
          if (event.key === "ArrowLeft") {
            const next = Math.max(0, displayValue - STEP);
            setLiveValue(next);
            onCommit(next);
          }
        }}
        className="bg-muted relative h-4 w-full cursor-pointer touch-none select-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <div
          className="pointer-events-none absolute inset-y-0 left-0 transition-[width]"
          style={{ width: `${displayValue}%`, backgroundColor: color }}
        />
        {RULER_TICKS.map((tick) => (
          <div
            key={tick.value}
            aria-hidden="true"
            className={`pointer-events-none absolute top-0 w-px ${
              tick.major ? "bg-foreground/40 h-full" : "bg-foreground/20 h-1/2"
            }`}
            style={{ left: `${tick.value}%` }}
          />
        ))}
      </div>
      <div className="relative h-3 w-full">
        {RULER_TICKS.filter((t) => t.major).map((tick) => (
          <span
            key={tick.value}
            aria-hidden="true"
            className="text-muted-foreground absolute text-[9px] tabular-nums"
            style={{
              left: `${tick.value}%`,
              transform: tick.value === 0 ? "none" : tick.value === 100 ? "translateX(-100%)" : "translateX(-50%)",
            }}
          >
            {tick.value}
          </span>
        ))}
      </div>
    </div>
  );
}
