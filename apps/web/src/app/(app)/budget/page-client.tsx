"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Button } from "@coinsorter/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@coinsorter/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@coinsorter/ui/dialog";
import { Separator } from "@coinsorter/ui/separator";
import { Skeleton } from "@coinsorter/ui/skeleton";

import type { Category } from "../_components/goal-category-table";
import { useTRPC } from "~/trpc/react";
import { useCategoryCache } from "../_components/category-cache";
import { useEditMode } from "../_components/edit-mode-context";
import { FullWiringOverview } from "../_components/full-wiring-overview";
import {
  clearBudgetTargetAdjustments,
  computeWiredGoalByHubId,
  formatMilliunits,
  goalAmountForPeriod,
  setBudgetTargetAdjustment,
  useBudgetTargetAdjustments,
  useSetBudgetOverageMultiplier,
} from "../_components/goal-category-table";

// Page-local (not shared via goal-category-table.tsx like the other Budget
// Targets storage keys) — see the doc comment on `savedMonthlyById` in
// `BudgetPage` for why this exists.
const BUDGET_TARGET_SAVED_MONTHLY_STORAGE_KEY =
  "coinsorter:budget-target-saved-monthly";

const PALETTE = [
  "#6366f1",
  "#22c55e",
  "#f59e0b",
  "#ec4899",
  "#06b6d4",
  "#a855f7",
  "#ef4444",
  "#84cc16",
  "#0ea5e9",
  "#f97316",
];

type Metric = "balance" | "budgeted" | "activity" | "goal";
type Period = "weekly" | "biweekly" | "monthly";

/** Metric values in the cache are monthly (YNAB has no native weekly/biweekly
 * figures), so "weekly"/"biweekly" are derived by dividing the monthly
 * amount down — same conversion factor as the "1 wk" projection column
 * below. Only applies to flow metrics (assigned/activity); balance is a
 * point-in-time snapshot and ignores the period filter. */
const PERIOD_DIVISORS: Record<Period, number> = {
  weekly: 30.44 / 7,
  biweekly: 30.44 / 14,
  monthly: 1,
};

const PERIOD_OPTIONS: { value: Period; label: string }[] = [
  { value: "weekly", label: "Weekly" },
  { value: "biweekly", label: "Bi-Weekly" },
  { value: "monthly", label: "Monthly" },
];

interface Slice {
  id: string;
  name: string;
  value: number;
  color: string;
}

interface GoalBar {
  id: string;
  name: string;
  goal: number;
  adjustedGoal: number;
  spending: number;
  available: number;
  goalType: Category["goalType"];
}

/** One category's pending real YNAB write, staged for the Budget Targets
 * Save confirmation dialog — see `BudgetPage`'s `handleSaveClick`. `unit`
 * is display-only (which figure `goalTargetMilliunits` actually represents)
 * — Spending is always written as a weekly amount, Funds always as a
 * monthly one computed from the wiring formula. */
interface PendingGoalUpdate {
  categoryId: string;
  categoryName: string;
  goalType: Category["goalType"];
  goalTargetMilliunits: number;
  previousGoalTargetMilliunits: number;
  unit: "weekly" | "monthly";
  /** Only set for `unit: "weekly"` (Spending) entries — the exact monthly
   * figure the user entered, *before* the weekly conversion below. Recorded
   * into `savedMonthlyById` on success so this page keeps displaying that
   * monthly amount instead of misreading the real (now weekly-scaled)
   * `goalTarget` as if it were still monthly. */
  sourceMonthlyMilliunits?: number;
}

/** "goal" isn't a real `Category` key (the field is `goalTarget`) — every
 * other metric indexes straight into the category, this is the one
 * exception. */
function metricRawValue(category: Category, metric: Metric): number {
  if (metric === "goal") return category.goalTarget ?? 0;
  return category[metric] ?? 0;
}

function arcPath(
  cx: number,
  cy: number,
  radius: number,
  startFrac: number,
  endFrac: number,
): string {
  const toXY = (frac: number) => {
    const angle = 2 * Math.PI * frac - Math.PI / 2;
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
  };
  const [x1, y1] = toXY(startFrac);
  const [x2, y2] = toXY(endFrac);
  const largeArc = endFrac - startFrac > 0.5 ? 1 : 0;
  return `M ${cx},${cy} L ${x1},${y1} A ${radius},${radius} 0 ${largeArc} 1 ${x2},${y2} Z`;
}

function PieChart({ slices }: { slices: Slice[] }) {
  // Same cross-highlight idea as the front page's own pie chart (hovering a
  // wedge or its legend row fades every other slice) — but purely visual
  // here, no click-to-navigate, so it's just local hover state instead of
  // being lifted to a shared `onSliceClick` prop.
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const handleHoverEnter = (id: string) => setHoveredId(id);
  const handleHoverLeave = (id: string) =>
    setHoveredId((current) => (current === id ? null : current));

  // No categories at all (e.g. an empty/missing group) has nothing to show.
  // If categories exist but every value is zero, the empty ring (see the
  // `total <= 0` branch further down) is drawn with no legend rows.
  if (slices.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">Nothing to chart yet.</p>
    );
  }

  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  let cumulative = 0;
  // Both the chart and the label grid are their own natural size (not
  // stretched to fill leftover row width — that's what kept producing a
  // one-sided gap somewhere, whether inside the label box or inside the
  // grid's own unused column space). The [chart, labels] pair is centered
  // as one unit in the row instead, so any leftover room reads as
  // symmetric breathing space rather than a lopsided gap on one side.
  const size = 340;
  const radius = size / 2 - 4;
  const cx = size / 2;
  const cy = size / 2;

  return (
    <div className="flex flex-col items-center justify-center gap-6 sm:flex-row sm:items-start">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label="Category breakdown pie chart"
        className="shrink-0"
      >
        {total <= 0 ? (
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            className="stroke-muted-foreground/25"
            strokeWidth={2}
          />
        ) : (
          slices.map((slice) => {
            const startFrac = cumulative / total;
            cumulative += slice.value;
            const endFrac = cumulative / total;
            return (
              <path
                key={slice.id}
                d={arcPath(cx, cy, radius, startFrac, endFrac)}
                fill={slice.color}
                opacity={hoveredId == null || hoveredId === slice.id ? 1 : 0.4}
                className="cursor-pointer transition-opacity"
                onMouseEnter={() => handleHoverEnter(slice.id)}
                onMouseLeave={() => handleHoverLeave(slice.id)}
              >
                <title>
                  {slice.name}: {formatMilliunits(slice.value)} (
                  {((slice.value / total) * 100).toFixed(1)}%)
                </title>
              </path>
            );
          })
        )}
      </svg>
      <ul className="grid w-fit grid-cols-[repeat(auto-fill,minmax(160px,200px))] gap-x-6 gap-y-2">
        {/* A $0 category has no wedge, so its legend key would point at nothing. */}
        {slices.filter((slice) => slice.value > 0).map((slice) => (
          <li
            key={slice.id}
            className="flex cursor-pointer flex-col rounded px-1 py-0.5 text-sm transition-opacity"
            style={{
              opacity: hoveredId == null || hoveredId === slice.id ? 1 : 0.4,
            }}
            onMouseEnter={() => handleHoverEnter(slice.id)}
            onMouseLeave={() => handleHoverLeave(slice.id)}
          >
            <span className="flex items-center gap-2">
              <span
                className="inline-block size-3 shrink-0 rounded-sm"
                style={{ backgroundColor: slice.color }}
              />
              {slice.name}
            </span>
            <span className="text-foreground pl-5 text-sm font-semibold tabular-nums">
              {formatMilliunits(slice.value)}{" "}
              <span className="text-muted-foreground font-medium">
                ({total > 0 ? ((slice.value / total) * 100).toFixed(1) : "0.0"}
                %)
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const BAR_WIDTH_PX = 256;
const SLIDER_STEP_MILLIUNITS = 10_000; // $10 per drag/keyboard step on the budget slider
const MAX_RULER_TICKS = 200; // cap rendered ruler ticks so a large goal doesn't flood the DOM

interface DragState {
  ids: string[];
  pointerId: number;
  startX: number;
  startValues: Record<string, number>;
  trackWidth: number;
}

/** "+10" -> +$10 flat; "-5%" -> -5% relative change. No sign = positive. */
function parseSignedAmount(
  input: string,
): { kind: "percent" | "flat"; value: number } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const isPercent = trimmed.endsWith("%");
  const value = Number(isPercent ? trimmed.slice(0, -1) : trimmed);
  if (!Number.isFinite(value)) return null;
  return { kind: isPercent ? "percent" : "flat", value };
}

/** Only the two Budget Targets bars/inputs that represent a flow (budget,
 * spending) get rescaled by this toggle — "Available" is a point-in-time
 * balance and always shows the real snapshot regardless of view. */
type BudgetView = "weekly" | "biweekly" | "monthly" | "sixMonth" | "yearly";

const BUDGET_VIEW_DIVISORS: Record<BudgetView, number> = {
  weekly: 30.44 / 7,
  biweekly: 30.44 / 14,
  monthly: 1,
  sixMonth: 1 / 6,
  yearly: 1 / 12,
};

/** Width shared by the two right-hand columns of the Scheduled-totals row
 * (Scheduled Total, Combined) and the Spending Budget header row (Total
 * Adjusted Budget, Sweep Amount); both rows are right-aligned, so each pair
 * lines up. */
const BUDGET_ROW_COL = "w-44 shrink-0 whitespace-nowrap";

const BUDGET_VIEW_SUFFIXES: Record<BudgetView, string> = {
  weekly: "/wk",
  biweekly: "/2wk",
  monthly: "/mo",
  sixMonth: "/6mo",
  yearly: "/yr",
};

const BUDGET_VIEW_OPTIONS: { value: BudgetView; label: string }[] = [
  { value: "monthly", label: "Monthly" },
  { value: "biweekly", label: "Bi-Weekly" },
  { value: "weekly", label: "Weekly" },
  { value: "sixMonth", label: "6-Month" },
  { value: "yearly", label: "Yearly" },
];

/** The Budget Targets Totals row — one condensed bar per metric
 * (Available/Budget/Spending), aggregated across every visible category —
 * rendered inline at the top of `GoalBarChart`'s own section, right below
 * the toolbar, so the overview and the per-category breakdown live in one
 * combined card instead of two stacked ones. */
function BudgetTotalsRow({
  bars,
  view,
  showDivider,
}: {
  bars: GoalBar[];
  view: BudgetView;
  showDivider: boolean;
}) {
  if (bars.length === 0) return null;

  const divisor = BUDGET_VIEW_DIVISORS[view];
  const toDisplay = (monthly: number) => monthly / divisor;
  const unitSuffix = BUDGET_VIEW_SUFFIXES[view];

  const segments = [
    {
      label: "Available",
      value: bars.reduce((sum, bar) => sum + Math.max(0, bar.available), 0),
      color: "bg-green-500",
    },
    {
      label: `Budget${unitSuffix}`,
      value: bars.reduce((sum, bar) => sum + toDisplay(bar.adjustedGoal), 0),
      color: "bg-blue-500",
    },
    {
      label: `Spending${unitSuffix}`,
      value: bars.reduce((sum, bar) => sum + toDisplay(bar.spending), 0),
      color: "bg-red-500",
    },
  ];
  const maximum = Math.max(...segments.map((s) => s.value), 1);

  return (
    <div
      className={`flex flex-col gap-1.5 ${showDivider ? "mb-4 border-b pb-4" : ""}`}
    >
      <span className="text-muted-foreground text-[10px] font-semibold tracking-wide uppercase">
        Totals
      </span>
      {segments.map((segment) => (
        <div key={segment.label} className="flex items-center gap-2">
          <span className="text-muted-foreground w-20 shrink-0 text-xs">
            {segment.label}
          </span>
          <div className="bg-muted relative h-3 flex-1 overflow-hidden">
            <div
              className={`absolute inset-y-0 left-0 ${segment.color}`}
              style={{ width: `${(segment.value / maximum) * 100}%` }}
              title={`${segment.label}: ${formatMilliunits(segment.value)}`}
            />
          </div>
          <span className="text-muted-foreground w-24 shrink-0 text-right text-xs tabular-nums">
            {formatMilliunits(segment.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

function GoalBarChart({
  bars,
  onAdjust,
  view,
  sweepEnabledIds,
  onToggleSweep,
  sweepAmount,
  pendingSaveCount,
  saveStatus,
  onSaveClick,
  overageScalar,
  onOverageScalarChange,
  committedOverageMultiplier,
}: {
  bars: GoalBar[];
  onAdjust: (id: string, amount: number) => void;
  view: BudgetView;
  /** Which of `bars` currently has the Distribution page's Sweep section
   * enabled for it — see `savingsSweep.wires.setEnabled`. */
  sweepEnabledIds: Set<string>;
  onToggleSweep: (id: string, name: string, enabled: boolean) => void;
  /** Total that would actually be swept right now (balance above goal,
   * summed across every sweep-enabled + wired category) — a point-in-time snapshot
   * like Available, not a flow, so it's shown as-is regardless of the
   * Monthly/Weekly toggle. */
  sweepAmount: number;
  /** How many *Spending* categories currently differ from their real YNAB
   * goal — the Save button is disabled at 0. The parent (`BudgetPage`) owns
   * the actual mutation, since a save also has to touch wired Funds
   * categories (`computeFundsUpdates`), which this component has no
   * visibility into. */
  pendingSaveCount: number;
  saveStatus: "idle" | "pending" | "success" | "error";
  /** Opens the parent's confirmation dialog — nothing is written to YNAB
   * until the user confirms there. */
  onSaveClick: () => void;
  /** Free-typed, not-yet-committed string — the parent (`BudgetPage`) owns
   * the actual committed value (`AppSettings.budgetOverageMultiplier`), only
   * writing it on a successful Save, per explicit request that this field
   * behave like every other Budget Targets input (no write until Save is
   * pressed) instead of persisting on every keystroke. */
  overageScalar: string;
  onOverageScalarChange: (value: string) => void;
  /** The last-committed DB value — what "Revert All" resets `overageScalar`
   * back to. */
  committedOverageMultiplier: number;
}) {
  // Every control in the Spending Budget section is read-only outside Edit Mode.
  const { editMode } = useEditMode();
  const dragRef = useRef<DragState | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchInput, setBatchInput] = useState("");
  const [expanded, setExpanded] = useState(false);
  // Per-category dollar input, keyed by bar id — free typing (an in-progress
  // "10" while retyping toward "100" isn't a category's own real value yet)
  // only commits via `onAdjust` on blur, not on every keystroke. This used to
  // commit on every `onChange`, so a momentarily-incomplete typed value (e.g.
  // clearing the field, or a stray character) got persisted to the
  // shared `adjustments` layer immediately and stuck there —
  // same "editing" local-state-then-commit-on-blur pattern already used for
  // the Reserves page's %-funded inputs.
  const [editingBudget, setEditingBudget] = useState<Record<string, string>>(
    {},
  );
  // `overageScalar` itself (the free-typed string, with 1 as the fallback
  // for an in-progress/invalid edit) is owned by the parent — see this
  // component's own prop doc comment for why.
  const overageScalarValue = Number(overageScalar) || 1;

  if (bars.length === 0)
    return (
      <p className="text-muted-foreground text-sm">
        No categories in this group yet.
      </p>
    );
  // Budget/spending are monthly amounts in storage; the view toggle only
  // rescales them for display/editing, converted back to monthly at every
  // onAdjust call site so the underlying (unpersisted, what-if) values stay
  // in one consistent unit.
  const divisor = BUDGET_VIEW_DIVISORS[view];
  const toDisplay = (monthly: number) => monthly / divisor;
  const fromDisplay = (display: number) => display * divisor;
  const unitSuffix = BUDGET_VIEW_SUFFIXES[view];

  const maximum = Math.max(
    ...bars.flatMap((bar) => [
      toDisplay(bar.adjustedGoal),
      toDisplay(bar.spending),
      Math.max(0, bar.available),
    ]),
    1,
  );
  const pool = toDisplay(
    bars.reduce((sum, bar) => sum + bar.goal - bar.adjustedGoal, 0),
  );

  // Drag/keyboard both snap the budget slider to $10 increments; ruler ticks
  // mark those same increments along the track. A stride keeps the ruler
  // readable (rather than a dense smear of ticks) when a goal is large — every
  // 5th rendered tick is drawn taller as a "major" mark.
  const snapToStep = (value: number) =>
    Math.max(
      0,
      Math.round(value / SLIDER_STEP_MILLIUNITS) * SLIDER_STEP_MILLIUNITS,
    );
  const totalSteps = Math.floor(maximum / SLIDER_STEP_MILLIUNITS);
  const tickStride = Math.max(1, Math.ceil(totalSteps / MAX_RULER_TICKS));
  const rulerTicks: { value: number; major: boolean }[] = [];
  for (let step = 0, i = 0; step <= totalSteps; step += tickStride, i++) {
    rulerTicks.push({
      value: step * SLIDER_STEP_MILLIUNITS,
      major: i % 5 === 0,
    });
  }
  const goalTotal = bars.reduce((sum, bar) => sum + bar.goal, 0);

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const applyBatch = () => {
    const parsed = parseSignedAmount(batchInput);
    if (!parsed || selectedIds.size === 0) return;
    for (const bar of bars) {
      if (!selectedIds.has(bar.id)) continue;
      const currentDisplay = toDisplay(bar.adjustedGoal);
      // Flat amounts are entered in whatever unit is currently displayed
      // (e.g. "+10" means +$10/wk while the weekly view is active); percent
      // is scale-invariant so it needs no conversion.
      const nextDisplay =
        parsed.kind === "percent"
          ? currentDisplay * (1 + parsed.value / 100)
          : currentDisplay + parsed.value * 1000;
      onAdjust(bar.id, Math.max(0, Math.round(fromDisplay(nextDisplay))));
    }
  };

  const handlePointerDown = (
    event: React.PointerEvent<HTMLDivElement>,
    bar: GoalBar,
  ) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const track = (event.currentTarget as HTMLElement).closest<HTMLElement>(
      "[data-bar-track]",
    );
    const trackWidth = track?.getBoundingClientRect().width ?? BAR_WIDTH_PX;
    // Dragging a selected bar's handle moves every selected bar together, by the
    // same dollar delta; dragging an unselected bar's handle moves only that bar.
    const ids = selectedIds.has(bar.id) ? Array.from(selectedIds) : [bar.id];
    const startValues: Record<string, number> = {};
    for (const id of ids) {
      const b = bars.find((candidate) => candidate.id === id);
      if (b) startValues[id] = toDisplay(b.adjustedGoal);
    }
    dragRef.current = {
      ids,
      pointerId: event.pointerId,
      startX: event.clientX,
      startValues,
      trackWidth,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const deltaValue =
      ((event.clientX - drag.startX) / drag.trackWidth) * maximum;
    for (const id of drag.ids) {
      const startValue = drag.startValues[id] ?? 0;
      onAdjust(
        id,
        Math.round(fromDisplay(snapToStep(startValue + deltaValue))),
      );
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  };

  return (
    <Collapsible open={expanded} onOpenChange={setExpanded}>
      <div>
        <div className="flex w-full flex-wrap items-center justify-between gap-2 p-1">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="hover:bg-accent -m-1 flex shrink-0 items-center gap-3 rounded-sm p-1 text-left"
            >
              <span
                aria-hidden
                className="text-muted-foreground text-3xl leading-none"
              >
                {expanded ? "▾" : "▸"}
              </span>
              <h2 className="text-lg font-bold">Spending Budget</h2>
            </button>
          </CollapsibleTrigger>
          <div className="flex flex-1 flex-wrap items-start gap-4">
            <div className="flex flex-1 flex-col items-center gap-1">
              <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                Total Budget
              </span>
              <span className="text-foreground text-xl font-bold">
                {formatMilliunits(toDisplay(goalTotal))}
              </span>
            </div>

            <div className="bg-border hidden h-8 w-px sm:block" />

            <div className="flex flex-col items-center gap-1">
              <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                Overage Multiplier
              </span>
              <input
                type="number"
                step="0.01"
                className="border-input bg-background focus:border-primary w-20 [appearance:textfield] rounded-md border px-2 py-1 text-center text-sm shadow-sm focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                value={overageScalar}
                onChange={(event) => onOverageScalarChange(event.target.value)}
                onClick={(event) => event.stopPropagation()}
                disabled={!editMode}
                aria-label="Overage multiplier"
                title="Multiplier applied to the total budget to get the total adjusted budget"
              />
            </div>

            <div className="bg-border hidden h-8 w-px sm:block" />

            <div className={`flex flex-col items-center gap-1 ${BUDGET_ROW_COL}`}>
              <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                Total Adjusted Budget
              </span>
              <span className="text-foreground text-xl font-bold">
                {formatMilliunits(toDisplay(goalTotal) * overageScalarValue)}
              </span>
            </div>

            <div className="bg-border hidden h-8 w-px sm:block" />

            <div className={`flex flex-col items-center gap-1 ${BUDGET_ROW_COL}`}>
              <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                Sweep Amount
              </span>
              <span className="text-foreground text-xl font-bold">
                {formatMilliunits(toDisplay(sweepAmount))}
              </span>
            </div>
          </div>
        </div>

        <BudgetTotalsRow bars={bars} view={view} showDivider={expanded} />

        <CollapsibleContent>
          <div className="bg-muted/40 mb-3 flex flex-wrap items-start gap-4 rounded-md border p-3">
            <div className="flex flex-col items-center gap-2">
              <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                Selection
              </span>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  size="sm"
                  disabled={!editMode}
                  onClick={() =>
                    setSelectedIds(new Set(bars.map((bar) => bar.id)))
                  }
                >
                  Select all
                </Button>
                <Button
                  size="sm"
                  disabled={!editMode}
                  onClick={() => setSelectedIds(new Set())}
                >
                  Clear
                </Button>
                <span className="bg-primary/10 text-primary rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums">
                  {selectedIds.size} selected
                </span>
              </div>
            </div>

            <div className="bg-border hidden w-px self-stretch sm:block" />

            <div className="flex flex-col items-center gap-2">
              <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                Batch adjust
              </span>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <input
                  className="border-input bg-background focus:border-primary w-28 rounded-md border px-2 py-1.5 text-center text-sm shadow-sm focus:outline-none"
                  type="text"
                  inputMode="decimal"
                  placeholder="$ or %"
                  value={batchInput}
                  onChange={(event) => setBatchInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") applyBatch();
                  }}
                  disabled={!editMode || selectedIds.size === 0}
                />
                <Button
                  size="sm"
                  disabled={
                    !editMode ||
                    selectedIds.size === 0 ||
                    parseSignedAmount(batchInput) === null
                  }
                  onClick={applyBatch}
                >
                  Apply
                </Button>
              </div>
            </div>

            <div className="bg-border hidden w-px self-stretch sm:block" />

            <div className="flex flex-col items-center gap-2">
              <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                Adjusted Amount
              </span>
              <span
                className={`text-lg font-bold tabular-nums ${pool < 0 ? "text-destructive" : "text-primary"}`}
                title="Lowering a budget adds money; raising one uses money."
              >
                {formatMilliunits(pool)}
              </span>
            </div>

            <div className="flex flex-col items-center gap-2">
              {/* Invisible spacer matching every other group's label height,
                  so this button's top (and therefore its bottom, being the
                  same size as Select all/Clear/Apply) lines up with theirs
                  instead of sitting wherever centering against the shorter
                  Adjusted Amount value would put it. */}
              <span aria-hidden className="invisible text-[11px] font-semibold">
                Revert All
              </span>
              <Button
                size="sm"
                disabled={!editMode}
                onClick={() => {
                  bars.forEach((bar) => onAdjust(bar.id, bar.goal));
                  // Discards any unsaved Overage Multiplier edit too, back
                  // to whatever's actually committed — same "revert to the
                  // real source of truth" idea as the per-category bars
                  // above, not a hardcoded reset to 1.
                  onOverageScalarChange(committedOverageMultiplier.toFixed(2));
                }}
              >
                Revert All
              </Button>
            </div>

            <div className="bg-border ml-auto hidden w-px self-stretch sm:block" />

            <div className="flex flex-col items-center gap-2">
              <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                Save
              </span>
              <Button
                size="sm"
                disabled={
                  !editMode ||
                  pendingSaveCount === 0 ||
                  saveStatus === "pending"
                }
                onClick={onSaveClick}
              >
                {saveStatus === "pending" ? "Saving…" : "Save"}
              </Button>
              {saveStatus === "error" && (
                <span className="text-destructive text-[10px] font-medium">
                  Save failed
                </span>
              )}
              {saveStatus === "success" && (
                <span className="text-primary text-[10px] font-medium">
                  Saved to YNAB
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col divide-y">
            {bars.map((bar) => {
              const displayAdjustedGoal = toDisplay(bar.adjustedGoal);
              const displaySpending = toDisplay(bar.spending);
              const goalPct = Math.max(
                0,
                (displayAdjustedGoal / maximum) * 100,
              );
              const spendingPct = Math.max(
                0,
                (displaySpending / maximum) * 100,
              );
              const availablePct = Math.max(
                0,
                (Math.max(0, bar.available) / maximum) * 100,
              );
              return (
                <div
                  key={bar.id}
                  className={`flex flex-col gap-2 rounded-md px-3 py-2.5 first:pt-0 last:pb-0 ${selectedIds.has(bar.id) ? "bg-accent/50" : ""}`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="shrink-0"
                      checked={selectedIds.has(bar.id)}
                      disabled={!editMode}
                      onChange={() => toggleSelected(bar.id)}
                      aria-label={`Select ${bar.name}`}
                    />
                    <span className="text-sm font-semibold">{bar.name}</span>
                    <div className="ml-auto flex items-center gap-2">
                      <button
                        type="button"
                        title="Revert to original goal"
                        aria-label={`Revert ${bar.name}'s budget to its original goal`}
                        disabled={!editMode || bar.adjustedGoal === bar.goal}
                        onClick={() => onAdjust(bar.id, bar.goal)}
                        className="text-muted-foreground hover:border-primary hover:text-foreground flex size-6 shrink-0 items-center justify-center rounded-full border disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <span aria-hidden className="text-sm leading-none">
                          ↺
                        </span>
                      </button>
                      <label
                        className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium"
                        title="Include this category in the Distribution page's Sweep section (sweeps balance above goal into its wired Savings category)"
                      >
                        <input
                          type="checkbox"
                          checked={sweepEnabledIds.has(bar.id)}
                          disabled={!editMode}
                          onChange={(e) =>
                            onToggleSweep(bar.id, bar.name, e.target.checked)
                          }
                        />
                        Sweep
                      </label>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="flex flex-1 flex-col gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground w-20 shrink-0 text-xs">
                          Available
                        </span>
                        <div className="bg-muted relative h-3 flex-1 overflow-hidden">
                          <div
                            className="absolute inset-y-0 left-0 bg-green-500"
                            style={{ width: `${availablePct}%` }}
                            title={`Available: ${formatMilliunits(bar.available)}`}
                          />
                        </div>
                        <span className="text-muted-foreground w-24 shrink-0 text-right text-xs tabular-nums">
                          {formatMilliunits(bar.available)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground w-20 shrink-0 text-xs">
                          Budget{unitSuffix}
                        </span>
                        <div
                          className="bg-muted relative h-3 flex-1 overflow-visible"
                          data-bar-track
                        >
                          <div
                            className="absolute inset-y-0 left-0 bg-blue-500"
                            style={{ width: `${goalPct}%` }}
                            title={`Adjusted budget: ${formatMilliunits(displayAdjustedGoal)}`}
                          />
                          {rulerTicks.map((tick) => (
                            <div
                              key={tick.value}
                              aria-hidden="true"
                              className={`pointer-events-none absolute top-0 w-px -translate-x-1/2 ${tick.major ? "bg-foreground/40 h-full" : "bg-foreground/20 h-1/2"}`}
                              style={{
                                left: `${(tick.value / maximum) * 100}%`,
                              }}
                            />
                          ))}
                          <div
                            role="slider"
                            aria-label={`Drag to adjust ${bar.name} budget`}
                            aria-valuenow={Math.round(
                              displayAdjustedGoal / 1000,
                            )}
                            aria-disabled={!editMode}
                            tabIndex={editMode ? 0 : -1}
                            className={`border-background bg-foreground/70 absolute top-1/2 h-5 w-4 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border-2 shadow-sm select-none ${editMode ? "hover:bg-foreground active:bg-foreground cursor-ew-resize" : "cursor-default opacity-60"}`}
                            style={{ left: `${goalPct}%` }}
                            onPointerDown={(event) => {
                              if (editMode) handlePointerDown(event, bar);
                            }}
                            onPointerMove={handlePointerMove}
                            onPointerUp={handlePointerUp}
                            onPointerCancel={handlePointerUp}
                            onKeyDown={(event) => {
                              if (!editMode) return;
                              if (
                                event.key === "ArrowRight" ||
                                event.key === "ArrowUp"
                              )
                                onAdjust(
                                  bar.id,
                                  Math.round(
                                    fromDisplay(
                                      displayAdjustedGoal +
                                        SLIDER_STEP_MILLIUNITS,
                                    ),
                                  ),
                                );
                              if (
                                event.key === "ArrowLeft" ||
                                event.key === "ArrowDown"
                              )
                                onAdjust(
                                  bar.id,
                                  Math.max(
                                    0,
                                    Math.round(
                                      fromDisplay(
                                        displayAdjustedGoal -
                                          SLIDER_STEP_MILLIUNITS,
                                      ),
                                    ),
                                  ),
                                );
                            }}
                          />
                        </div>
                        <span className="text-muted-foreground w-24 shrink-0 text-right text-xs tabular-nums">
                          {formatMilliunits(displayAdjustedGoal)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground w-20 shrink-0 text-xs">
                          Spending{unitSuffix}
                        </span>
                        <div className="bg-muted relative h-3 flex-1 overflow-hidden">
                          <div
                            className="absolute inset-y-0 left-0 bg-red-500"
                            style={{ width: `${spendingPct}%` }}
                            title={`Spending: ${formatMilliunits(displaySpending)}`}
                          />
                        </div>
                        <span className="text-muted-foreground w-24 shrink-0 text-right text-xs tabular-nums">
                          {formatMilliunits(displaySpending)}
                        </span>
                      </div>
                    </div>
                    <div className="bg-background flex w-28 shrink-0 flex-col gap-1 rounded-md border p-1.5">
                      <label className="text-muted-foreground flex flex-col gap-1 text-[10px] font-semibold tracking-wide uppercase">
                        Budget{unitSuffix}
                        <span className="relative">
                          <span className="text-muted-foreground pointer-events-none absolute inset-y-0 left-2 flex items-center text-xs normal-case">
                            $
                          </span>
                          <input
                            className="border-input focus:border-primary text-foreground w-full [appearance:textfield] rounded-md border bg-transparent py-1 pr-2 pl-5 text-right text-xs font-medium focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            type="number"
                            min="0"
                            step="0.01"
                            disabled={!editMode}
                            value={
                              editingBudget[bar.id] ??
                              (displayAdjustedGoal / 1000).toFixed(2)
                            }
                            onFocus={() =>
                              setEditingBudget((prev) => ({
                                ...prev,
                                [bar.id]: (displayAdjustedGoal / 1000).toFixed(
                                  2,
                                ),
                              }))
                            }
                            onChange={(event) =>
                              setEditingBudget((prev) => ({
                                ...prev,
                                [bar.id]: event.target.value,
                              }))
                            }
                            onBlur={(event) => {
                              setEditingBudget((prev) => {
                                const next = { ...prev };
                                delete next[bar.id];
                                return next;
                              });
                              // The field is seeded with the *displayed* value,
                              // rounded to cents in the current Weekly/Monthly
                              // unit. Merely focusing and leaving it must not
                              // commit that rounded text back through the unit
                              // conversion — doing so rewrote the category's
                              // real (unrounded) monthly goal with a slightly
                              // different number and flagged it as "changed"
                              // on Save, even though the user never touched it.
                              // Only commit when the text actually differs.
                              if (
                                event.target.value ===
                                (displayAdjustedGoal / 1000).toFixed(2)
                              )
                                return;
                              onAdjust(
                                bar.id,
                                Math.max(
                                  0,
                                  Math.round(
                                    fromDisplay(
                                      Number(event.target.value || 0) * 1000,
                                    ),
                                  ),
                                ),
                              );
                            }}
                          />
                        </span>
                      </label>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}

const METRIC_OPTIONS: { value: Metric; label: string }[] = [
  { value: "balance", label: "Balance" },
  { value: "budgeted", label: "Assigned" },
  { value: "activity", label: "Activity" },
  { value: "goal", label: "Goal" },
];

function GroupMetricControls({
  groups,
  selectedGroup,
  onGroupChange,
  metric,
  onMetricChange,
  period,
  onPeriodChange,
}: {
  groups: { id: string; name: string }[];
  selectedGroup: { id: string } | null;
  onGroupChange: (id: string) => void;
  metric: Metric;
  onMetricChange: (metric: Metric) => void;
  period: Period;
  onPeriodChange: (period: Period) => void;
}) {
  // Balance is a point-in-time snapshot with no meaningful weekly/bi-weekly
  // amortization; every other metric (including Goal, itself a monthly
  // figure in the cache) amortizes down via `PERIOD_DIVISORS`.
  const periodApplies = metric !== "balance";
  return (
    <div className="flex w-full flex-row flex-wrap items-center gap-2">
      <select
        className="border-input bg-background hover:border-primary focus:border-primary min-w-0 flex-1 rounded-md border-2 px-3 py-1.5 text-sm font-medium shadow-sm focus:outline-none"
        value={selectedGroup?.id ?? ""}
        onChange={(event) => onGroupChange(event.target.value)}
      >
        {groups.map((group) => (
          <option key={group.id} value={group.id}>
            {group.name}
          </option>
        ))}
      </select>
      <select
        className="border-input bg-background hover:border-primary focus:border-primary min-w-0 flex-1 rounded-md border-2 px-3 py-1.5 text-sm font-medium shadow-sm focus:outline-none"
        value={metric}
        onChange={(event) => onMetricChange(event.target.value as Metric)}
      >
        {METRIC_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <select
        className="border-input bg-background hover:border-primary focus:border-primary min-w-0 flex-1 rounded-md border-2 px-3 py-1.5 text-sm font-medium shadow-sm focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
        value={period}
        disabled={!periodApplies}
        title={
          periodApplies
            ? undefined
            : "Balance is a point-in-time snapshot and has no time period"
        }
        onChange={(event) => onPeriodChange(event.target.value as Period)}
      >
        {PERIOD_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export default function BudgetPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { categories, refresh: refreshCategories } = useCategoryCache();
  const fundsSpendingWires = useQuery(trpc.reservoir.wires.list.queryOptions());
  const sweepWires = useQuery(trpc.savingsSweep.wires.list.queryOptions());
  const invalidateSweepWires = () =>
    queryClient.invalidateQueries(trpc.savingsSweep.wires.list.queryFilter());
  const setSweepEnabled = useMutation(
    trpc.savingsSweep.wires.setEnabled.mutationOptions({
      onSuccess: invalidateSweepWires,
    }),
  );
  const sweepEnabledIds = new Set(
    (sweepWires.data ?? [])
      .filter((w) => w.sweepEnabled)
      .map((w) => w.spendingCategoryId),
  );
  const [fullWiringExpanded, setFullWiringExpanded] = useState(false);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [metric, setMetric] = useState<Metric>("balance");
  const [period, setPeriod] = useState<Period>("monthly");
  // Module-scoped, not localStorage (a "what-if" layer, not real budget
  // data) — see `useBudgetTargetAdjustments`'s doc comment for why: it needs
  // to survive navigating to the Distribution page and back (so that page's
  // Funds⇄Spending wiring can factor these in), but must NOT survive an
  // actual page reload the way the old localStorage version did — that let a
  // dragged-then-abandoned edit resurface as "already adjusted" on some
  // later, unrelated visit.
  const adjustments = useBudgetTargetAdjustments();
  // A Spending category's real YNAB `goalTarget` is always written as a
  // *weekly* amount (see `handleSaveClick` below), but this app tracks and
  // displays that same category's goal as a *monthly* figure everywhere.
  // Once saved, those two are permanently different scales — reading the
  // real (now weekly-sized) `goalTarget` back and treating it as "the
  // monthly goal" would silently corrupt the number the user actually
  // entered (this is exactly the bug reported 2026-09-12: typing $5/mo,
  // saving, and having it "become something else"). This persists the
  // *monthly* amount actually saved for each category, so `goalBars` below
  // can prefer it over the real (weekly-scaled) `goalTarget` — the user's
  // entered monthly figure survives a save, and a reload, unchanged.
  const [savedMonthlyById, setSavedMonthlyByIdState] = useState<
    Record<string, number>
  >({});
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(
        BUDGET_TARGET_SAVED_MONTHLY_STORAGE_KEY,
      );
      if (saved) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSavedMonthlyByIdState(JSON.parse(saved) as Record<string, number>);
      }
    } catch {
      // Malformed storage — fall back to the empty default already set.
    }
  }, []);
  function setSavedMonthlyById(
    updater: (current: Record<string, number>) => Record<string, number>,
  ) {
    setSavedMonthlyByIdState((current) => {
      const next = updater(current);
      window.localStorage.setItem(
        BUDGET_TARGET_SAVED_MONTHLY_STORAGE_KEY,
        JSON.stringify(next),
      );
      return next;
    });
  }
  // Multiplier applied to the (unadjusted) total budget to get "Total
  // Adjusted Budget," and the scalar `buildFundsUpdates` below uses for the
  // Funds wiring sum — kept as a free-typed string, with 1 as the fallback
  // for an in-progress/invalid edit. Owned here (not inside `GoalBarChart`)
  // so `buildFundsUpdates` can read the live in-progress value directly
  // instead of the last *committed* DB value — but it's only actually
  // written back to that shared/persisted value (`AppSettings.
  // budgetOverageMultiplier`) inside `handleConfirmSave`, on a successful
  // save, per explicit request that this field not persist on every
  // keystroke like it used to.
  const appSettings = useQuery(trpc.appSettings.get.queryOptions());
  const setOverageMultiplier = useSetBudgetOverageMultiplier();
  const [overageScalar, setOverageScalarState] = useState("1");
  // The last DB value this field was synced to — `null` until the first
  // load. Used (instead of a one-shot "seeded" flag) so the field keeps
  // tracking the shared `AppSettings.budgetOverageMultiplier` for as long as
  // the user hasn't diverged from it (e.g. the Funds⇄Spending wiring
  // diagram's own "Funds Multiplier" field committing a new value elsewhere)
  // while still never clobbering an in-progress unsaved edit here.
  const lastSyncedOverageMultiplierRef = useRef<number | null>(null);
  useEffect(() => {
    if (appSettings.data == null) return;
    const committed = appSettings.data.budgetOverageMultiplier;
    const priorSynced = lastSyncedOverageMultiplierRef.current;
    if (priorSynced === committed) return;
    const hasUnsavedEdit = priorSynced != null && Number(overageScalar) !== priorSynced;
    lastSyncedOverageMultiplierRef.current = committed;
    if (!hasUnsavedEdit) {
      setOverageScalarState(committed.toFixed(2));
    }
  }, [appSettings.data, overageScalar]);
  // Whether the free-typed Overage Multiplier buffer has actually diverged
  // from the committed DB value — used to fold a multiplier-only edit into
  // the Save button's enabled state and `handleSaveClick`'s decision to
  // write it, since `changedSpendingBars` alone (per-category edits) used
  // to be the only thing that could enable Save.
  const hasUnsavedOverageEdit =
    (Number(overageScalar) || 1) !== (appSettings.data?.budgetOverageMultiplier ?? 1);
  // After a real write: drop the local "unsaved edit" override for the
  // saved categories (the row's own baseline — `savedMonthlyById` below —
  // now already reflects this value, so the override would just be a
  // redundant duplicate of it) and pull fresh balance/activity/etc. data in.
  // Never touches `savedMonthlyById` itself — that's set separately, in
  // `handleConfirmSave`, from the exact pre-conversion monthly amount.
  function handleGoalsSaved(savedIds: string[]) {
    clearBudgetTargetAdjustments(savedIds);
    refreshCategories.mutate();
  }
  const [groupId2, setGroupId2] = useState<string | null>(null);
  const [metric2, setMetric2] = useState<Metric>("balance");
  const [period2, setPeriod2] = useState<Period>("monthly");
  const [groupId3, setGroupId3] = useState<string | null>(null);
  const [metric3, setMetric3] = useState<Metric>("balance");
  const [period3, setPeriod3] = useState<Period>("monthly");
  const [budgetView, setBudgetView] = useState<BudgetView>("monthly");

  const groups = useMemo(
    () =>
      categories.data?.categoryGroups.filter(
        (g) => !g.hidden && g.name !== "Internal Master Category",
      ) ?? [],
    [categories.data],
  );
  const selectedGroup = useMemo(
    () =>
      groupId
        ? (groups.find((group) => group.id === groupId) ?? null)
        : (groups.find((group) => group.name.toLowerCase().includes("funds")) ??
          groups[0] ??
          null),
    [groups, groupId],
  );
  const selectedGroup2 = useMemo(
    () =>
      groupId2
        ? (groups.find((group) => group.id === groupId2) ?? null)
        : (groups.find((group) =>
            group.name.toLowerCase().includes("spending"),
          ) ??
          groups[0] ??
          null),
    [groups, groupId2],
  );
  const selectedGroup3 = useMemo(
    () =>
      groupId3
        ? (groups.find((group) => group.id === groupId3) ?? null)
        : (groups.find((group) =>
            group.name.toLowerCase().includes("savings"),
          ) ??
          groups[0] ??
          null),
    [groups, groupId3],
  );
  // Budget Targets always tracks the Spending group's goals, independent of
  // whatever group any pie chart above happens to have selected.
  const targetsGroup = useMemo(
    () => groups.find((group) => group.name === "Spending") ?? null,
    [groups],
  );
  // Combined Bills/Subscriptions/Provisions monthly goal totals — the same
  // amortized-monthly figure (`goalAmountForPeriod`) the Spending Budget
  // Targets section below uses for its own bars, just summed per group
  // instead of shown per category. Shown as its own row above that section
  // since none of these three groups get an adjustable "what-if" target
  // here the way Spending does — this is read-only, at-a-glance context.
  const monthlyGoalTotal = (groupName: string) => {
    const group = groups.find((g) => g.name === groupName);
    if (!group) return 0;
    return group.categories
      .filter((c) => !c.hidden)
      .reduce((sum, c) => sum + (goalAmountForPeriod(c, "monthly") ?? 0), 0);
  };
  // (Credit Card Payments and Reserves are part of the same row.)
  const billsSubsProvisionsTotals = useMemo(() => {
    const bills = monthlyGoalTotal("Bills");
    const subscriptions = monthlyGoalTotal("Subscriptions");
    const provisions = monthlyGoalTotal("Provisions");
    const creditCards = monthlyGoalTotal("Credit Card Payments");
    const reserves = monthlyGoalTotal("Reserves");
    return {
      bills,
      subscriptions,
      provisions,
      creditCards,
      reserves,
      total: bills + subscriptions + provisions + creditCards + reserves,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups]);
  // Assigned once per visible category (not per filtered chart list) so a category's
  // color stays the same between a pie chart and the bar chart's available bar.
  const categoryColor = useMemo(() => {
    const visible =
      selectedGroup?.categories.filter((category) => !category.hidden) ?? [];
    return new Map(
      visible.map((category, index) => [
        category.id,
        PALETTE[index % PALETTE.length]!,
      ]),
    );
  }, [selectedGroup]);
  const categoryColor2 = useMemo(() => {
    const visible =
      selectedGroup2?.categories.filter((category) => !category.hidden) ?? [];
    return new Map(
      visible.map((category, index) => [
        category.id,
        PALETTE[index % PALETTE.length]!,
      ]),
    );
  }, [selectedGroup2]);
  const categoryColor3 = useMemo(() => {
    const visible =
      selectedGroup3?.categories.filter((category) => !category.hidden) ?? [];
    return new Map(
      visible.map((category, index) => [
        category.id,
        PALETTE[index % PALETTE.length]!,
      ]),
    );
  }, [selectedGroup3]);
  const slices = useMemo<Slice[]>(
    () =>
      !selectedGroup
        ? []
        : selectedGroup.categories
            .filter((category) => !category.hidden)
            .map((category) => {
              const raw = metricRawValue(category, metric);
              // "activity" is a spend total (negative = money out), so its
              // magnitude is what the slice should show. Every other metric
              // (balance, budgeted, goal) is a real signed amount — a
              // negative balance means "overspent", not a slice to draw, so
              // it clamps to 0 instead of getting flipped positive by abs().
              const magnitude =
                metric === "activity" ? Math.abs(raw) : Math.max(0, raw);
              const divisor =
                metric === "balance" ? 1 : PERIOD_DIVISORS[period];
              return {
                id: category.id,
                name: category.name,
                value: Math.max(0, Math.round(magnitude / divisor)),
                color: categoryColor.get(category.id)!,
              };
            }),
    [selectedGroup, metric, period, categoryColor],
  );
  const slices2 = useMemo<Slice[]>(
    () =>
      !selectedGroup2
        ? []
        : selectedGroup2.categories
            .filter((category) => !category.hidden)
            .map((category) => {
              const raw = metricRawValue(category, metric2);
              const magnitude =
                metric2 === "activity" ? Math.abs(raw) : Math.max(0, raw);
              const divisor =
                metric2 === "balance" ? 1 : PERIOD_DIVISORS[period2];
              return {
                id: category.id,
                name: category.name,
                value: Math.max(0, Math.round(magnitude / divisor)),
                color: categoryColor2.get(category.id)!,
              };
            }),
    [selectedGroup2, metric2, period2, categoryColor2],
  );
  const slices3 = useMemo<Slice[]>(
    () =>
      !selectedGroup3
        ? []
        : selectedGroup3.categories
            .filter((category) => !category.hidden)
            .map((category) => {
              const raw = metricRawValue(category, metric3);
              const magnitude =
                metric3 === "activity" ? Math.abs(raw) : Math.max(0, raw);
              const divisor =
                metric3 === "balance" ? 1 : PERIOD_DIVISORS[period3];
              return {
                id: category.id,
                name: category.name,
                value: Math.max(0, Math.round(magnitude / divisor)),
                color: categoryColor3.get(category.id)!,
              };
            }),
    [selectedGroup3, metric3, period3, categoryColor3],
  );
  // Every visible Spending category gets a bar, not just ones with a real
  // YNAB goal target — a category with no goal configured (e.g. Groceries)
  // still has real Available/Spending figures worth reviewing here, and
  // starts its adjustable target at $0 rather than being hidden entirely.
  const goalBars = useMemo<GoalBar[]>(
    () =>
      !targetsGroup
        ? []
        : targetsGroup.categories
            .filter((category) => !category.hidden)
            .map((category) => {
              // Prefer the monthly amount we know we actually saved (see
              // `savedMonthlyById`'s doc comment) over the category's real
              // `goalTarget` — once saved, that real value is deliberately
              // weekly-scaled, not monthly, so treating it as "the monthly
              // goal" would silently corrupt what the user entered. Only
              // categories never saved through this page fall back, and that
              // fallback must amortize through `goalAmountForPeriod` (the
              // same conversion the Distribution page's Funds Day Transfer
              // diagram uses) rather than reading `goalTarget` raw — a
              // category with a real weekly YNAB goal cadence has a
              // `goalTarget` that's already the *weekly* per-cycle amount,
              // and displaying that number unconverted as "the monthly
              // goal" is exactly the mismatch reported against the
              // Distribution page (this page showed the small weekly figure
              // where that page correctly shows the amortized monthly one).
              const goal =
                savedMonthlyById[category.id] ??
                goalAmountForPeriod(category, "monthly") ??
                0;
              return {
                id: category.id,
                name: category.name,
                goal,
                adjustedGoal: adjustments.get(category.id) ?? goal,
                spending: Math.max(0, -(category.activity ?? 0)),
                available: category.balance ?? 0,
                goalType: category.goalType,
              };
            }),
    [adjustments, savedMonthlyById, targetsGroup],
  );
  // Same formula as the Distribution page's Sweep section: every
  // sweep-enabled, wired-to-a-Savings-destination category's balance above
  // its own goal — what would actually be swept if Sweep ran right now.
  const sweepAmount = useMemo(() => {
    if (!targetsGroup) return 0;
    const byId = new Map(targetsGroup.categories.map((c) => [c.id, c]));
    return (sweepWires.data ?? []).reduce((sum, wire) => {
      if (!wire.sweepEnabled || !wire.savingsCategoryId) return sum;
      const category = byId.get(wire.spendingCategoryId);
      if (!category) return sum;
      return sum + Math.max(0, category.balance - (category.goalTarget ?? 0));
    }, 0);
  }, [sweepWires.data, targetsGroup]);

  // ---- Budget Targets "Save" — two real writes to YNAB, together ------
  // (1) Every changed Spending category's `adjustedGoal` (always tracked
  // internally as a monthly figure regardless of the Weekly/Monthly display
  // toggle — see `GoalBarChart`'s own doc comment) is converted down to its
  // weekly equivalent and written as that category's real YNAB goal target.
  // (2) Every Funds category wired (via the Distribution page's
  // Funds⇄Spending wiring diagram) to at least one of those Spending
  // categories gets its own real goal recomputed from the exact same
  // formula that diagram already displays — see its "≈ $X" tooltip and
  // `computeWiredGoalByHubId`: the sum of its wired Spending categories' own
  // monthly targets, scaled by the Overage Multiplier. The Funds side was
  // previously display-only (never written back); this is the first time
  // it's a real write, per explicit user request.
  const fundsGroup = useMemo(
    () =>
      categories.data?.categoryGroups.find(
        (g) => !g.hidden && g.name === "Funds",
      ) ?? null,
    [categories.data],
  );
  const spendingCategoriesById = useMemo(
    () => new Map((targetsGroup?.categories ?? []).map((c) => [c.id, c])),
    [targetsGroup],
  );
  // Every visible Spending category's *current* monthly figure (what-if
  // adjustment if it has one, else its real goal) — not just the changed
  // ones, since a Funds hub's wired sum needs every wired category's
  // current amount whether or not that particular one changed.
  const spendingMonthlyById = useMemo(
    () => new Map(goalBars.map((bar) => [bar.id, bar.adjustedGoal])),
    [goalBars],
  );
  const changedSpendingBars = useMemo(
    () => goalBars.filter((bar) => bar.adjustedGoal !== bar.goal),
    [goalBars],
  );

  const [confirmUpdates, setConfirmUpdates] = useState<
    PendingGoalUpdate[] | null
  >(null);
  const saveGoals = useMutation(
    trpc.ynab.setCategoryGoalTargets.mutationOptions(),
  );

  function buildFundsUpdates(): PendingGoalUpdate[] {
    if (!fundsGroup || !fundsSpendingWires.data) return [];
    // The *current* (possibly not-yet-saved) Overage Multiplier value —
    // not the last-committed DB one — so a Funds update reflects whatever
    // the user's actually looking at right now.
    const wiredMonthlyByFundsId = computeWiredGoalByHubId(
      fundsSpendingWires.data,
      spendingCategoriesById,
      "monthly",
      {
        overrideMonthlyById: spendingMonthlyById,
        scalar: Number(overageScalar) || 1,
      },
    );
    const updates: PendingGoalUpdate[] = [];
    for (const fundsCategory of fundsGroup.categories) {
      const computed = wiredMonthlyByFundsId.get(fundsCategory.id);
      if (computed == null) continue;
      const rounded = Math.round(computed);
      const previous = fundsCategory.goalTarget ?? 0;
      if (rounded === previous) continue;
      updates.push({
        categoryId: fundsCategory.id,
        categoryName: fundsCategory.name,
        goalType: fundsCategory.goalType,
        goalTargetMilliunits: rounded,
        previousGoalTargetMilliunits: previous,
        unit: "monthly",
      });
    }
    return updates;
  }

  function handleSaveClick() {
    const fundsUpdates = buildFundsUpdates();
    if (changedSpendingBars.length === 0 && fundsUpdates.length === 0) {
      // No real YNAB writes to confirm — but the Overage Multiplier itself
      // may still be an unsaved edit (e.g. no Funds category is currently
      // wired, or the recomputed Funds goal happens to round to the same
      // value). Commit it directly; there's nothing here that needs the
      // "writes real goals to YNAB" confirmation dialog below.
      if (hasUnsavedOverageEdit)
        setOverageMultiplier.mutate({ value: Number(overageScalar) || 1 });
      return;
    }
    const spendingUpdates: PendingGoalUpdate[] = changedSpendingBars.map(
      (bar) => ({
        categoryId: bar.id,
        categoryName: bar.name,
        goalType: bar.goalType,
        goalTargetMilliunits: Math.round(
          bar.adjustedGoal / BUDGET_VIEW_DIVISORS.weekly,
        ),
        previousGoalTargetMilliunits: bar.goal,
        unit: "weekly",
        sourceMonthlyMilliunits: bar.adjustedGoal,
      }),
    );
    // Opens the confirmation dialog below — nothing is written to YNAB
    // until the user explicitly confirms there.
    setConfirmUpdates([...spendingUpdates, ...fundsUpdates]);
  }

  function handleConfirmSave() {
    if (!confirmUpdates) return;
    const spendingUpdates = confirmUpdates.filter((u) => u.unit === "weekly");
    saveGoals.mutate(
      confirmUpdates.map((u) => ({
        categoryId: u.categoryId,
        goalType: u.goalType,
        goalTargetMilliunits: u.goalTargetMilliunits,
      })),
      {
        onSuccess: () => {
          // Record the exact monthly figure behind each just-saved weekly
          // write — see `savedMonthlyById`'s doc comment — before clearing
          // the (now-redundant) unsaved-edit override for the same ids.
          setSavedMonthlyById((current) => {
            const next = { ...current };
            for (const u of spendingUpdates) {
              if (u.sourceMonthlyMilliunits != null)
                next[u.categoryId] = u.sourceMonthlyMilliunits;
            }
            return next;
          });
          handleGoalsSaved(spendingUpdates.map((u) => u.categoryId));
          // Commits the Overage Multiplier now that Save actually
          // succeeded — see its own declaration for why this doesn't
          // happen any earlier (e.g. on every keystroke).
          setOverageMultiplier.mutate({ value: Number(overageScalar) || 1 });
          setConfirmUpdates(null);
        },
      },
    );
  }

  return (
    <main className="container mx-auto flex max-w-[1500px] flex-col gap-6 px-4 py-12">
      {categories.isLoading ? (
        <div className="flex flex-col gap-6">
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="bg-card flex flex-col items-center gap-4 rounded-lg border p-5 shadow-sm"
              >
                <Skeleton className="h-8 w-full" />
                <Skeleton className="size-40 rounded-full" />
              </div>
            ))}
          </div>
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-96 w-full" />
        </div>
      ) : !categories.data ? (
        <p className="text-muted-foreground text-sm">
          No cached data yet — use the settings menu (top right) to refresh from
          YNAB.
        </p>
      ) : groups.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No category groups found.
        </p>
      ) : (
        <div className="animate-in fade-in-0 flex flex-col gap-6 duration-300">
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            <section
              className="bg-card rounded-lg border p-5 shadow-sm"
              style={{ zoom: 0.85 }}
            >
              <div className="flex flex-col gap-4">
                <GroupMetricControls
                  groups={groups}
                  selectedGroup={selectedGroup}
                  onGroupChange={setGroupId}
                  metric={metric}
                  onMetricChange={setMetric}
                  period={period}
                  onPeriodChange={setPeriod}
                />
                <PieChart slices={slices} />
              </div>
            </section>
            <section
              className="bg-card rounded-lg border p-5 shadow-sm"
              style={{ zoom: 0.85 }}
            >
              <div className="flex flex-col gap-4">
                <GroupMetricControls
                  groups={groups}
                  selectedGroup={selectedGroup2}
                  onGroupChange={setGroupId2}
                  metric={metric2}
                  onMetricChange={setMetric2}
                  period={period2}
                  onPeriodChange={setPeriod2}
                />
                <PieChart slices={slices2} />
              </div>
            </section>
            <section
              className="bg-card rounded-lg border p-5 shadow-sm"
              style={{ zoom: 0.85 }}
            >
              <div className="flex flex-col gap-4">
                <GroupMetricControls
                  groups={groups}
                  selectedGroup={selectedGroup3}
                  onGroupChange={setGroupId3}
                  metric={metric3}
                  onMetricChange={setMetric3}
                  period={period3}
                  onPeriodChange={setPeriod3}
                />
                <PieChart slices={slices3} />
              </div>
            </section>
          </div>

          <section className="bg-card flex flex-col gap-6 rounded-lg border p-5 shadow-sm">
            <Collapsible
              open={fullWiringExpanded}
              onOpenChange={setFullWiringExpanded}
            >
              <div>
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className="hover:bg-accent -m-1 flex w-full items-center gap-3 rounded-sm p-1 text-left"
                  >
                    <span
                      aria-hidden
                      className="text-muted-foreground text-3xl leading-none"
                    >
                      {fullWiringExpanded ? "▾" : "▸"}
                    </span>
                    <h2 className="text-lg font-bold">Budget Flow Overview</h2>
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className="mt-4 flex flex-col gap-4">
                    <FullWiringOverview
                      categories={categories.data}
                      fundsSpendingWires={fundsSpendingWires.data}
                      sweepWires={sweepWires.data}
                    />
                  </div>
                </CollapsibleContent>
              </div>
            </Collapsible>

            <Separator />

            <div
              className="inline-flex self-start overflow-hidden rounded-md border-2"
              role="group"
              aria-label="Budget/spending display period"
            >
              {BUDGET_VIEW_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`px-3 py-1.5 text-sm font-medium ${
                    budgetView === option.value
                      ? "bg-primary text-primary-foreground"
                      : "bg-background hover:bg-accent"
                  }`}
                  onClick={() => setBudgetView(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-4 pr-1">
              <div className="flex flex-1 flex-wrap items-center justify-center gap-4">
              <div className="flex flex-col items-center gap-1">
                <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                  Bills
                </span>
                <span className="text-foreground text-xl font-bold">
                  {formatMilliunits(
                    billsSubsProvisionsTotals.bills /
                      BUDGET_VIEW_DIVISORS[budgetView],
                  )}
                </span>
              </div>

              <div className="bg-border hidden h-8 w-px sm:block" />

              <div className="flex flex-col items-center gap-1">
                <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                  Subscriptions
                </span>
                <span className="text-foreground text-xl font-bold">
                  {formatMilliunits(
                    billsSubsProvisionsTotals.subscriptions /
                      BUDGET_VIEW_DIVISORS[budgetView],
                  )}
                </span>
              </div>

              <div className="bg-border hidden h-8 w-px sm:block" />

              <div className="flex flex-col items-center gap-1">
                <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                  Provisions
                </span>
                <span className="text-foreground text-xl font-bold">
                  {formatMilliunits(
                    billsSubsProvisionsTotals.provisions /
                      BUDGET_VIEW_DIVISORS[budgetView],
                  )}
                </span>
              </div>

              <div className="bg-border hidden h-8 w-px sm:block" />

              <div className="flex flex-col items-center gap-1">
                <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                  Credit Cards
                </span>
                <span className="text-foreground text-xl font-bold">
                  {formatMilliunits(
                    billsSubsProvisionsTotals.creditCards /
                      BUDGET_VIEW_DIVISORS[budgetView],
                  )}
                </span>
              </div>

              <div className="bg-border hidden h-8 w-px sm:block" />

              <div className="flex flex-col items-center gap-1">
                <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                  Reserves
                </span>
                <span className="text-foreground text-xl font-bold">
                  {formatMilliunits(
                    billsSubsProvisionsTotals.reserves /
                      BUDGET_VIEW_DIVISORS[budgetView],
                  )}
                </span>
              </div>
              </div>

              <div className="bg-border hidden h-8 w-px sm:block" />

              <div className={`flex flex-col items-center gap-1 ${BUDGET_ROW_COL}`}>
                <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                  Scheduled Total
                </span>
                <span className="text-foreground text-xl font-bold">
                  {formatMilliunits(
                    billsSubsProvisionsTotals.total /
                      BUDGET_VIEW_DIVISORS[budgetView],
                  )}
                </span>
              </div>

              <div className="bg-border hidden h-8 w-px sm:block" />

              {/* Scheduled Total + the Spending Budget's Total Adjusted Budget
                  (same figure as in its header: sum of goals × overage
                  multiplier). */}
              <div className={`flex flex-col items-center gap-1 ${BUDGET_ROW_COL}`}>
                <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                  Combined
                </span>
                <span className="text-foreground text-xl font-bold">
                  {formatMilliunits(
                    (billsSubsProvisionsTotals.total +
                      goalBars.reduce((sum, bar) => sum + bar.goal, 0) *
                        (Number(overageScalar) || 1)) /
                      BUDGET_VIEW_DIVISORS[budgetView],
                  )}
                </span>
              </div>
            </div>

            <GoalBarChart
              bars={goalBars}
              onAdjust={setBudgetTargetAdjustment}
              sweepEnabledIds={sweepEnabledIds}
              onToggleSweep={(id, name, enabled) =>
                setSweepEnabled.mutate({
                  spendingCategoryId: id,
                  spendingCategoryNameSnapshot: name,
                  sweepEnabled: enabled,
                })
              }
              sweepAmount={sweepAmount}
              view={budgetView}
              pendingSaveCount={
                changedSpendingBars.length + (hasUnsavedOverageEdit ? 1 : 0)
              }
              saveStatus={saveGoals.status}
              onSaveClick={handleSaveClick}
              overageScalar={overageScalar}
              onOverageScalarChange={setOverageScalarState}
              committedOverageMultiplier={appSettings.data?.budgetOverageMultiplier ?? 1}
            />
          </section>
        </div>
      )}

      <Dialog
        open={confirmUpdates != null}
        onOpenChange={(open) => {
          if (!open) setConfirmUpdates(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save Spending Budget to YNAB?</DialogTitle>
            <DialogDescription>
              This writes real goal amounts to your live YNAB budget — Spending
              categories as weekly targets, and any wired Funds categories
              recomputed from the wiring diagram's own formula (sum of wired
              Spending targets × the Overage Multiplier). This isn't reversible
              from here.
            </DialogDescription>
          </DialogHeader>
          <div className="flex max-h-80 flex-col gap-4 overflow-y-auto text-sm">
            {confirmUpdates &&
              confirmUpdates.filter((u) => u.unit === "weekly").length > 0 && (
                <div className="flex flex-col gap-1">
                  <h4 className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                    Spending — new weekly target
                  </h4>
                  <ul className="flex flex-col gap-1">
                    {confirmUpdates
                      .filter((u) => u.unit === "weekly")
                      .map((u) => (
                        <li
                          key={u.categoryId}
                          className="flex items-center justify-between gap-3"
                        >
                          <span className="truncate">{u.categoryName}</span>
                          <span className="text-muted-foreground shrink-0 tabular-nums">
                            {formatMilliunits(u.previousGoalTargetMilliunits)}
                            /mo →{" "}
                            <span className="text-foreground font-medium">
                              {formatMilliunits(u.goalTargetMilliunits)}/wk
                            </span>
                          </span>
                        </li>
                      ))}
                  </ul>
                </div>
              )}
            {confirmUpdates &&
              confirmUpdates.filter((u) => u.unit === "monthly").length > 0 && (
                <div className="flex flex-col gap-1">
                  <h4 className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                    Funds — recomputed monthly target
                  </h4>
                  <ul className="flex flex-col gap-1">
                    {confirmUpdates
                      .filter((u) => u.unit === "monthly")
                      .map((u) => (
                        <li
                          key={u.categoryId}
                          className="flex items-center justify-between gap-3"
                        >
                          <span className="truncate">{u.categoryName}</span>
                          <span className="text-muted-foreground shrink-0 tabular-nums">
                            {formatMilliunits(u.previousGoalTargetMilliunits)} →{" "}
                            <span className="text-foreground font-medium">
                              {formatMilliunits(u.goalTargetMilliunits)}
                            </span>
                          </span>
                        </li>
                      ))}
                  </ul>
                </div>
              )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmUpdates(null)}>
              Cancel
            </Button>
            <Button onClick={handleConfirmSave} disabled={saveGoals.isPending}>
              {saveGoals.isPending ? "Saving…" : "Confirm & Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
