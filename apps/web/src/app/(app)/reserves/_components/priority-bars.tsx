"use client";

import { useState } from "react";

import { DragHandle } from "../../_components/drag-handle";
import type { useReorderableList } from "../../_hooks/use-reorderable-list";
import { FundedBar } from "./funded-bar";
import { paletteColor } from "./priority-pie";

/** A crossed-out eye — the "hide this row" action button's icon, in place
 * of a text label, so the row stays compact. */
function EyeOffIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7Z" />
      <circle cx={12} cy={12} r={3} />
      <line x1={2} y1={2} x2={22} y2={22} />
    </svg>
  );
}

export interface PrioritySlice {
  id: string;
  name: string;
  /** This slice's own directly-set %-funded-of-its-own-target (0-100) —
   * independent of every sibling slice's own value. */
  fundedPercent: number;
  /** The highest value this slice can currently be dragged/typed to — the
   * shared pool minus whatever every *other* visible slice already claims;
   * see the caller's own doc comment for how that keeps the whole set from
   * collectively over-claiming the pool despite no slice ever rescaling
   * another. */
  maxFundedPercent: number;
  /** Pre-formatted figure shown above the bar (e.g. "$906.47: $17,049.72",
   * this slice's own allocated vs. target) — purely informational, the
   * caller computes it, the chart just displays it. */
  valueLabel?: string;
  /** Of `fundedPercent` (this slice's own pool, as a %-of-target), how much
   * has actually reached one of this slice's own wired items (e.g. a
   * group's own categories) — 0-100, same denominator as `fundedPercent`.
   * When given, draws a small two-tone bar under the value label: a solid
   * segment for this amount, a muted one for the rest of the pool that's
   * still sitting unclaimed above it. Omit to skip that bar entirely. */
  categoriesAllocatedPercent?: number;
  /**
   * False when this slice has no real reserve target to allocate against
   * (e.g. a group whose visible categories have no monthly baseline set) —
   * `maxFundedPercent` is then always 0 (nothing to divide into), which
   * would otherwise render as a normal-looking draggable bar that silently
   * snaps back to 0% on every attempt to move it: it "doesn't apply
   * smoothly" because every commit gets clamped straight back down. Mirrors
   * `SelectedGroupCard`'s identical category-row special case (a $0 target
   * shows a static "fully funded" badge instead of a bar that would "jump
   * to 0% on the first click"). Defaults to true — omit for a slice that
   * always has a real target.
   */
  hasTarget?: boolean;
}

/**
 * Bar-chart priority split — one horizontal `FundedBar` per slice instead of
 * a pie wedge. Each slice sets its own %-funded independently (dragging one
 * never touches another's value) — see `maxFundedPercent` above for what
 * keeps the set from collectively over-claiming a shared pool without any
 * cross-slice rescaling.
 */
export function PriorityBars({
  title,
  slices,
  onCommit,
  selectedSliceId,
  onSelectSlice,
  onToggleHidden,
  showTitle = true,
  reorder,
}: {
  /** Used for the chart's `aria-label` regardless of `showTitle`. */
  title: string;
  slices: PrioritySlice[];
  onCommit: (id: string, fundedPercent: number) => void;
  /** Currently focused slice — drawn with a highlight ring on its row. Only
   * meaningful together with `onSelectSlice`. */
  selectedSliceId?: string;
  /** When provided, clicking a row's swatch/name calls this with that
   * slice's id instead of doing nothing — drives click-to-focus selection
   * elsewhere on the page. */
  onSelectSlice?: (id: string) => void;
  /** When provided, each row gets a small hide-icon button calling this
   * with the slice's id — the caller is responsible for actually excluding
   * it (this component only ever renders whatever `slices` it's given). */
  onToggleHidden?: (id: string) => void;
  /** Hides the visible `<h3>{title}</h3>` heading — for a caller whose
   * surrounding layout already labels the chart. Default true. */
  showTitle?: boolean;
  /** When given, each row becomes press-and-hold draggable (`slices` should
   * already be in `reorder.order`'s live-dragging order — this component
   * doesn't reorder anything itself, just wires up the drag affordances).
   * Omit entirely to render a plain, non-reorderable list — e.g. outside
   * Edit Mode. */
  reorder?: ReturnType<typeof useReorderableList<PrioritySlice>>;
}) {
  const [editing, setEditing] = useState<Record<string, string>>({});

  if (slices.length === 0) {
    return <p className="text-muted-foreground text-sm">Nothing to prioritize yet.</p>;
  }

  return (
    <div className="flex flex-col gap-2" role="img" aria-label={`${title} priority bars`}>
      {showTitle && <h3 className="text-base font-bold">{title}</h3>}
      <div className="flex flex-col gap-3">
        {slices.map((slice, i) => {
          const isSelected = selectedSliceId === slice.id;

          function commit(next: number) {
            onCommit(slice.id, Math.max(0, Math.min(slice.maxFundedPercent, next)));
          }

          return (
            <div
              key={slice.id}
              ref={reorder?.registerRow(slice.id)}
              {...(reorder ? reorder.rowHandlers(slice.id) : {})}
              className={`flex flex-col gap-1 ${reorder?.draggingId === slice.id ? "opacity-50" : ""}`}
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={!onSelectSlice}
                  onClick={() => onSelectSlice?.(slice.id)}
                  className={`flex min-w-0 flex-1 items-center gap-1.5 py-0.5 pr-1 pl-2 text-left text-sm ${
                    onSelectSlice ? "cursor-pointer" : "cursor-default"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="size-3 shrink-0 rounded-sm"
                    style={{ backgroundColor: paletteColor(i) }}
                  />
                  <span
                    className={`truncate ${isSelected ? "underline decoration-2 underline-offset-4" : ""}`}
                  >
                    {slice.name}
                  </span>
                </button>
                {slice.valueLabel && (
                  <span className="shrink-0 text-sm font-semibold tabular-nums">
                    {slice.valueLabel}
                  </span>
                )}
                {reorder?.isReordering && <DragHandle active />}
                {onToggleHidden && (
                  <button
                    type="button"
                    onClick={() => onToggleHidden(slice.id)}
                    className="text-muted-foreground hover:text-foreground inline-flex shrink-0 items-center justify-center rounded-sm p-1"
                    title={`Hide ${slice.name} from this split`}
                    aria-label={`Hide ${slice.name} from this split`}
                  >
                    <EyeOffIcon className="size-3.5" />
                  </button>
                )}
              </div>
              {slice.categoriesAllocatedPercent != null && (
                <div className="bg-muted flex h-1.5 w-full overflow-hidden rounded-full">
                  <div
                    className="h-full"
                    style={{
                      width: `${Math.min(100, Math.max(0, slice.categoriesAllocatedPercent))}%`,
                      backgroundColor: paletteColor(i),
                    }}
                    title={`Reached a category: ${slice.categoriesAllocatedPercent.toFixed(1)}% of target`}
                  />
                  {slice.fundedPercent > slice.categoriesAllocatedPercent && (
                    <div
                      className="bg-muted-foreground/30 h-full"
                      style={{
                        width: `${Math.min(100, Math.max(0, slice.fundedPercent - slice.categoriesAllocatedPercent))}%`,
                      }}
                      title="Given to the group, not yet assigned to a category"
                    />
                  )}
                </div>
              )}
              {slice.hasTarget === false ? (
                // No real target to allocate against (see `hasTarget`'s doc
                // comment) — a static "fully funded" badge instead of a
                // `FundedBar` whose `max` would otherwise be pinned to 0,
                // which looks draggable but silently snaps every commit
                // back to 0%. Same treatment as `SelectedGroupCard`'s
                // identical $0-target category row.
                <div
                  className="flex items-center gap-2"
                  title="No reserve target set yet — nothing to allocate against"
                >
                  <div className="bg-muted relative h-4 w-full overflow-hidden">
                    <div className="absolute inset-y-0 left-0 h-full w-full bg-green-600" />
                  </div>
                  <span className="text-muted-foreground w-16 shrink-0 text-right text-sm tabular-nums">
                    100%
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <FundedBar
                    value={slice.fundedPercent}
                    max={slice.maxFundedPercent}
                    color={paletteColor(i)}
                    onCommit={commit}
                  />
                  <span className="relative inline-block shrink-0">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.1}
                      className="border-input bg-background focus:border-primary [appearance:textfield] w-16 rounded-md border py-1 pr-4 pl-1.5 text-right text-sm shadow-sm focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      value={editing[slice.id] ?? slice.fundedPercent.toFixed(1)}
                      onFocus={() =>
                        setEditing((prev) => ({ ...prev, [slice.id]: slice.fundedPercent.toFixed(1) }))
                      }
                      onChange={(event) =>
                        setEditing((prev) => ({ ...prev, [slice.id]: event.target.value }))
                      }
                      onBlur={(event) => {
                        const value = Number(event.target.value);
                        setEditing((prev) => {
                          const next = { ...prev };
                          delete next[slice.id];
                          return next;
                        });
                        if (Number.isFinite(value)) {
                          commit(value);
                        }
                      }}
                    />
                    <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-1.5 flex items-center text-[11px]">
                      %
                    </span>
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
