"use client";

import { useLayoutEffect, useRef, useState } from "react";

import type { RouterOutputs } from "@coinsorter/api";

import type { Category, GoalAmountPeriod } from "./goal-category-table";
import {
  computeWiredGoalByHubId,
  formatMilliunits,
  goalAmountForPeriod,
  useBudgetAdaptationLayer,
  useSetBudgetOverageMultiplier,
} from "./goal-category-table";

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

/** The hub footer node's accent (its dot and chips) — the palette's red. */
const HUB_FOOTER_COLOR = "#ef4444";

function paletteColor(index: number): string {
  return PALETTE[index % PALETTE.length] ?? "var(--primary)";
}

function compareNames(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

const GOAL_PERIOD_OPTIONS: {
  value: GoalAmountPeriod;
  label: string;
  suffix: string;
}[] = [
  { value: "weekly", label: "Weekly", suffix: "/wk" },
  { value: "biweekly", label: "Bi-Weekly", suffix: "/2wk" },
  { value: "monthly", label: "Monthly", suffix: "/mo" },
];

// A superset of the plain `{id, name}` shape — carries the real goal fields
// too, so `showGoals` can compute a monthly figure without a second lookup.
type WireCategory = Category;

interface WirePath {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  /** Signed horizontal reach (px). When set the wire is a square bracket —
   * straight lines and 90° corners only — that leaves and re-enters on the
   * same side (x1 ≈ x2) instead of a curve crossing between columns; used for
   * the hub footer node's wires. */
  bulge?: number;
}

/** A custom node pinned under the hub column, wired from every hub that has
 * at least one wire — e.g. Sweep's "Reserves" node, where each Savings
 * destination gives up a cut. Purely presentational. */
export interface HubFooter {
  name: string;
  subLabel?: string;
  subLabelTitle?: string;
  chips: string[];
}

/**
 * One saved wire, shared shape between `reservoir.wires` (Funds ↔ Spending)
 * and `savingsSweep.wires` (Spending ↔ Savings) — both tables are
 * structurally identical (`spendingCategoryId` unique / one wire,
 * `savingsCategoryId` the "many" side a left-column node can back several
 * of). Named after the original Funds/Spending usage; for the Savings-left
 * usage `savingsCategoryId` is the real left-column (Savings) category and
 * `spendingCategoryId` the real right-column (Spending) category — same as
 * before, just a different real YNAB group backing the left column.
 */
export interface Wire {
  spendingCategoryId: string;
  spendingCategoryNameSnapshot: string;
  savingsCategoryId: string;
  savingsCategoryNameSnapshot: string;
}

/**
 * A generic "labeled scalar" field — Edit Mode only editable, a plain
 * read-only figure otherwise. Two independent usages share this shape:
 * the Funds column's "Funds Multiplier" (the same shared value the Budget
 * page's own "Overage Multiplier" field edits) and the Spending column's
 * own "Spending Multiplier" (the Funds Day Transfer rule's own
 * `scalarPercent`, a completely different number that just happens to look
 * the same in the UI) — each caller owns its own value/commit handler,
 * this component only renders.
 */
export function ScalarField({
  label,
  editMode,
  value,
  editingValue,
  onFocus,
  onChange,
  onBlur,
  title,
}: {
  label: string;
  editMode: boolean;
  value: number;
  editingValue: string | null;
  onFocus: () => void;
  onChange: (value: string) => void;
  onBlur: (value: string) => void;
  title: string;
}) {
  return editMode ? (
    <label className="text-muted-foreground flex shrink-0 items-center gap-1.5 text-[11px] font-medium normal-case">
      {label}
      <input
        type="number"
        step="0.01"
        min="0"
        className="border-input bg-background focus:border-primary text-foreground w-16 [appearance:textfield] rounded-md border px-1.5 py-1 text-right text-xs shadow-sm focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        aria-label={label}
        title={title}
        value={editingValue ?? value.toFixed(2)}
        onFocus={onFocus}
        onChange={(event) => onChange(event.target.value)}
        onBlur={(event) => onBlur(event.target.value)}
      />
    </label>
  ) : (
    <span
      className="text-muted-foreground flex shrink-0 items-center gap-1.5 text-[11px] font-medium normal-case"
      title={`${title} Switch to Edit Mode to change it.`}
    >
      {label}
      <span className="text-foreground tabular-nums">{value.toFixed(2)}</span>
    </span>
  );
}

function LeftNode({
  category,
  color,
  armed,
  editable,
  wiredNames,
  computedGoalLabel,
  computedGoalTitle,
  nodeRef,
  onClick,
}: {
  category: WireCategory;
  color: string;
  armed: boolean;
  editable: boolean;
  wiredNames: string[];
  /** A computed sub-label shown between the category name and its wired-name
   * chips — either the `showGoals` sum-of-wired-goals figure (Funds Day
   * Transfer's own usage), or a caller-supplied `leftSubLabelByCategoryId`
   * value (Sweep's own "sum coming from wired Spending categories" usage) —
   * see `WiringDiagram`'s doc comment on each. Null when there's nothing to
   * show for this node. */
  computedGoalLabel?: string | null;
  /** Tooltip for `computedGoalLabel` — only meaningful together with it.
   * Falls back to the `showGoals` sum's own generic explanation when the
   * label came from that path instead of `leftSubLabelByCategoryId`. */
  computedGoalTitle?: string;
  nodeRef: (el: HTMLElement | null) => void;
  onClick: () => void;
}) {
  return (
    <button
      ref={nodeRef}
      type="button"
      disabled={!editable}
      onClick={onClick}
      className={`flex flex-col gap-1.5 rounded-md border px-3 py-2 text-left text-sm transition-colors disabled:cursor-default ${
        armed
          ? "border-primary bg-primary/10 ring-primary ring-1"
          : editable
            ? "hover:border-primary/50 hover:bg-accent/50"
            : ""
      }`}
    >
      <span className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="size-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: color }}
        />
        <span className="font-medium">{category.name}</span>
      </span>
      {computedGoalLabel && (
        <span
          className="text-muted-foreground pl-[18px] text-[11px] font-medium italic"
          title={
            computedGoalTitle ??
            "Computed — the sum of this category's wired Spending categories' own Budget page targets (their real YNAB goal, or a Budget Targets what-if adjustment if one's been made), scaled by the Budget page's Overage Multiplier. Not this category's own YNAB goal. Read-only for now, never written back to YNAB."
          }
        >
          ≈ {computedGoalLabel}
        </span>
      )}
      {wiredNames.length > 0 && (
        <span className="flex flex-wrap gap-1">
          {wiredNames.map((name) => (
            <span
              key={name}
              className="rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap"
              style={{ backgroundColor: `${color}1a`, color }}
            >
              {name}
            </span>
          ))}
        </span>
      )}
    </button>
  );
}

function RightNode({
  category,
  wiredToName,
  wiredColor,
  wirable,
  editable,
  monthlyGoalLabel,
  monthlyGoalTitle,
  nodeRef,
  onClick,
  onUnwire,
}: {
  category: WireCategory;
  wiredToName: string | null;
  wiredColor: string | null;
  wirable: boolean;
  editable: boolean;
  /** This category's own goal amortized to the selected period (e.g.
   * "$80.00/mo"), or a caller-supplied `rightSubLabelByCategoryId` value
   * (e.g. Sweep's own "what would transfer to its wired Savings category"
   * figure) — see `WiringDiagram`'s own doc comment on each. Null when
   * there's nothing to show for this node. */
  monthlyGoalLabel?: string | null;
  /** Tooltip for `monthlyGoalLabel` — only meaningful together with it. */
  monthlyGoalTitle?: string;
  nodeRef: (el: HTMLElement | null) => void;
  onClick: () => void;
  onUnwire: () => void;
}) {
  return (
    <div
      ref={nodeRef}
      role={wirable ? "button" : undefined}
      tabIndex={wirable ? 0 : undefined}
      onClick={wirable ? onClick : undefined}
      className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm transition-colors ${
        wirable ? "border-primary/50 hover:bg-accent/50 cursor-pointer" : ""
      }`}
    >
      <span className="flex min-w-0 flex-col">
        <span className="font-medium">{category.name}</span>
        {monthlyGoalLabel && (
          <span
            className="text-muted-foreground text-[11px] font-medium"
            title={monthlyGoalTitle}
          >
            {monthlyGoalLabel}
          </span>
        )}
      </span>
      {wiredToName && wiredColor ? (
        <span
          className="flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap"
          style={{ backgroundColor: `${wiredColor}1a`, color: wiredColor }}
        >
          {wiredToName}
          {editable && (
            <button
              type="button"
              aria-label={`Disconnect ${category.name} from ${wiredToName}`}
              onClick={(e) => {
                e.stopPropagation();
                onUnwire();
              }}
              className="hover:text-destructive"
            >
              ×
            </button>
          )}
        </span>
      ) : (
        <span className="text-muted-foreground shrink-0 text-xs italic">
          Not wired
        </span>
      )}
    </div>
  );
}

/**
 * ER-diagram-style wiring: left-column categories (from `leftGroupName`)
 * connected to right-column "Spending" categories by SVG "wires". Click a
 * left node to arm it, then click a spending node to wire it (caller
 * upserts via `onSetWire` — `spendingCategoryId` is unique per wire, so
 * wiring a spending category that's already wired elsewhere just re-points
 * it). One left-column category can back any number of spending
 * categories. Purely presentational/interactive over the `wires` prop —
 * the caller owns the actual query/mutations (different tRPC routers for
 * Funds↔Spending vs. Spending↔Savings), extracted out of `budget/page.tsx`
 * so both usages share this canvas instead of a second hand-copied one.
 */
export function WiringDiagram({
  categories,
  editMode,
  leftGroupName,
  rightGroupName,
  priorityLeftNames = [],
  wires,
  onSetWire,
  onRemoveWire,
  reverseLayout = false,
  showGoals = false,
  middleHeaderExtra,
  rightHeaderExtra,
  rightOverageScalar,
  leftSubLabelByCategoryId,
  leftSubLabelTitle,
  rightSubLabelByCategoryId,
  rightSubLabelTitle,
  hubFooter,
}: {
  categories: RouterOutputs["distribution"]["categories"]["list"];
  editMode: boolean;
  leftGroupName: string;
  /** A single category group name (every current usage), or several
   * merged into one right column.
   * Categories from every listed group are pooled together (sorted the same
   * as a single group would be); the header and "not found" messaging join
   * the names with " + "/", " for the array case. */
  rightGroupName: string | string[];
  /** Left-column categories that should always lead the column (with their
   * own wired right-column categories immediately following, alphabetically)
   * regardless of the default most-connected-first ordering below. */
  priorityLeftNames?: string[];
  wires: Wire[] | undefined;
  onSetWire: (wire: Wire) => void;
  onRemoveWire: (spendingCategoryId: string) => void;
  /** Swap which physical side each column renders on, without touching the
   * hub (`leftGroupName`, armed/many) vs. unique (`rightGroupName`,
   * wirable/one) semantics baked into `onSetWire`'s field names — those stay
   * tied to `leftGroupName`/`rightGroupName` regardless of layout. */
  reverseLayout?: boolean;
  /** Shows each right-column category's own YNAB goal (amortized to a
   * user-picked Weekly/Bi-weekly/Monthly period, via a small toggle rendered
   * above the columns), and — on left/hub nodes — a *computed* stand-in
   * goal instead of the hub's own real YNAB goal: the sum of every wired
   * right-column category's own goal for that same period, substituting a
   * Budget page "what-if" adjustment (`readBudgetTargetAdjustments`) for any
   * category that has one, then scaled by the Budget page's Overage
   * Multiplier (`AppSettings.budgetOverageMultiplier`, via
   * `useBudgetAdaptationLayer`'s `scalar`) — e.g. a "Food" hub wired to
   * Groceries ($200/mo adjusted) and Restaurants & Lunch ($100/mo real goal)
   * with a 1.5x multiplier shows "≈$450/mo ($300/mo x 1.50)" (Food's own real
   * YNAB goal, if it even has one, is deliberately not read here at all).
   * This is a temporary, read-only adaptation layer: the eventual plan is to
   * optionally write this computed sum back to YNAB as the hub's real goal,
   * but nothing here writes to YNAB yet. Off by default since it's only
   * meaningful for the Funds⇄Spending usage — not Spending⇄Savings. */
  showGoals?: boolean;
  /** Rendered in the middle of the top row, alongside the Weekly/Bi-Weekly/
   * Monthly period toggle (when `showGoals` is on) — e.g. Funds Day
   * Transfer's/Sweep's own "Next run" schedule control. That row renders
   * whenever either this or `showGoals` is given, so a caller with no
   * period toggle to show (Sweep) still gets the row for this alone. */
  middleHeaderExtra?: React.ReactNode;
  /** Rendered at the far right of the Spending (right) column's own header
   * row, next to its label — e.g. Funds Day Transfer's own per-rule
   * Overage Scalar (`TransferRule.scalarPercent`), a different number from
   * the Funds column's shared Overage Multiplier above, despite looking
   * similar. Caller-owned entirely; this component only renders it. */
  rightHeaderExtra?: React.ReactNode;
  /** When given (and not 1), each right-column category's own goal label
   * gets a `(scaled)` parenthetical showing that goal × this scalar — e.g.
   * Funds Day Transfer's own Overage Scalar applied per Spending category,
   * not the Funds column's shared Overage Multiplier. Only meaningful
   * together with `showGoals`. */
  rightOverageScalar?: number;
  /** Per-left-category-id pre-formatted sub-label, shown in the same slot
   * `showGoals`'s own computed-goal sum would otherwise use (between the
   * category name and its wired-name chips) — takes priority over that
   * computation when both are present. Sweep's own usage: the sum actually
   * coming from each Savings category's wired Spending categories, which
   * isn't a goal figure at all, so it can't reuse `showGoals`'s own
   * goal-sum math. */
  leftSubLabelByCategoryId?: Map<string, string>;
  /** Tooltip for `leftSubLabelByCategoryId`'s values — shared across every
   * node using that map, since they all mean the same thing here. */
  leftSubLabelTitle?: string;
  /** Same idea as `leftSubLabelByCategoryId`, for the right (Spending)
   * column instead — takes priority over `showGoals`'s own per-category
   * goal label when both are present. Sweep's own usage: what would
   * actually transfer to this specific category's own wired Savings
   * destination right now (or "$0.00" if nothing would), not a goal
   * figure. */
  rightSubLabelByCategoryId?: Map<string, string>;
  /** Tooltip for `rightSubLabelByCategoryId`'s values. */
  rightSubLabelTitle?: string;
  /** A red custom node under the hub column, with a bracket wire from every
   * hub that has a wire down to it. Sweep's own usage: "Reserves". */
  hubFooter?: HubFooter;
}) {
  const [goalPeriod, setGoalPeriod] = useState<GoalAmountPeriod>("monthly");
  const goalPeriodSuffix =
    GOAL_PERIOD_OPTIONS.find((o) => o.value === goalPeriod)?.suffix ?? "/mo";
  // The Budget page's "what-if" adjusted monthly targets and Overage
  // Multiplier, kept live for as long as this diagram stays mounted (not
  // just read once) — see `useBudgetAdaptationLayer`'s doc comment for why a
  // single mount-time read isn't enough. Only fetched for the Funds⇄Spending
  // usage (`showGoals`) — meaningless for Spending⇄Savings.
  const { overrideMonthlyById: budgetOverrides, scalar: overageMultiplier } =
    useBudgetAdaptationLayer(showGoals);
  const setOverageMultiplier = useSetBudgetOverageMultiplier();
  // Free-typing buffer for the Funds Multiplier editor below (Edit Mode
  // only) — commits via `setOverageMultiplier` on blur, same "local string
  // state, commit on blur" idiom as every other dollar/percent input in this
  // app. `null` means "not currently focused," so the field falls back to
  // displaying the live `overageMultiplier` from the shared adaptation
  // layer.
  const [editingScalar, setEditingScalar] = useState<string | null>(null);
  // Funds Multiplier must always sit at least 0.1 above the Spending
  // Multiplier (`rightOverageScalar` — Funds Day Transfer's own per-rule
  // scalar) — a floor, not a fixed gap, so it can be more than 0.1 above,
  // just never less. Only meaningful for the Funds⇄Spending usage
  // (`showGoals`); `rightOverageScalar` is undefined for Spending⇄Savings.
  function commitOverageMultiplier(raw: string) {
    setEditingScalar(null);
    let value = Number(raw);
    if (Number.isFinite(value) && rightOverageScalar != null) {
      const floor = Math.round((rightOverageScalar + 0.1) * 100) / 100;
      value = Math.max(value, floor);
    }
    if (Number.isFinite(value) && value > 0)
      setOverageMultiplier.mutate({ value });
  }
  const [rawArmedLeftId, setArmedLeftId] = useState<string | null>(null);
  // Leaving edit mode cancels any in-progress arm — can't finish wiring a
  // right-column category to it once the controls are locked again. Derived
  // rather than synced via an effect, so there's no separate "reset" state
  // transition to get out of sync.
  const armedLeftId = editMode ? rawArmedLeftId : null;
  const [paths, setPaths] = useState<WirePath[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const leftRefs = useRef(new Map<string, HTMLElement>());
  const rightRefs = useRef(new Map<string, HTMLElement>());

  const rightGroupNames = Array.isArray(rightGroupName) ? rightGroupName : [rightGroupName];
  const rightGroupLabel = rightGroupNames.join(" + ");

  const leftGroup = categories?.categoryGroups.find(
    (g) => !g.hidden && g.name === leftGroupName,
  );
  const rightGroups = categories?.categoryGroups.filter(
    (g) => !g.hidden && rightGroupNames.includes(g.name),
  );
  const leftCategories: WireCategory[] =
    leftGroup?.categories.filter((c) => !c.hidden) ?? [];
  const rightCategories: WireCategory[] = (rightGroups ?? []).flatMap(
    (g) => g.categories.filter((c) => !c.hidden),
  );

  const wireBySpendingId = new Map(
    (wires ?? []).map((w) => [w.spendingCategoryId, w]),
  );
  const wiredNamesByLeftId = new Map<string, string[]>();
  for (const w of wires ?? []) {
    const names = wiredNamesByLeftId.get(w.savingsCategoryId) ?? [];
    names.push(w.spendingCategoryNameSnapshot);
    wiredNamesByLeftId.set(w.savingsCategoryId, names);
  }
  const leftColorById = new Map(
    leftCategories.map((c, i) => [c.id, paletteColor(i)]),
  );

  const leftById = new Map(leftCategories.map((c) => [c.id, c]));
  const rightById = new Map(rightCategories.map((c) => [c.id, c]));

  // Per hub, the sum of every wired right-column category's own goal for the
  // selected period — only built when `showGoals` is on. A wired category
  // with no goal of its own contributes nothing (skipped, not counted as
  // $0), since a real $0 goal and "no goal" aren't the same thing. A wired
  // category with a Budget page "what-if" adjustment uses that instead of
  // its real goal (`budgetOverrides`); the hub's summed total is then scaled
  // by the Overage Multiplier. `baseGoalByLeftId` is the same sum *before*
  // that scalar, shown in parentheses next to the final total when the
  // multiplier isn't 1 (no "x scalar" factor shown anymore — just the
  // original sum, per explicit request).
  const baseGoalByLeftId = showGoals
    ? computeWiredGoalByHubId(wires, rightById, goalPeriod, {
        overrideMonthlyById: budgetOverrides,
      })
    : new Map<string, number>();
  const wiredGoalByLeftId = showGoals
    ? computeWiredGoalByHubId(wires, rightById, goalPeriod, {
        overrideMonthlyById: budgetOverrides,
        scalar: overageMultiplier,
      })
    : new Map<string, number>();

  const priorityLeftCategories = priorityLeftNames
    .map((name) => leftCategories.find((c) => c.name === name))
    .filter((c): c is WireCategory => c != null);
  const priorityLeftIds = new Set(priorityLeftCategories.map((c) => c.id));
  const priorityRightCategories = priorityLeftCategories.flatMap((leftCat) =>
    (wires ?? [])
      .filter((w) => w.savingsCategoryId === leftCat.id)
      .map((w) => rightById.get(w.spendingCategoryId))
      .filter((c): c is WireCategory => c != null)
      .sort((a, b) => compareNames(a.name, b.name)),
  );

  // Re-sorted after every wire event (this whole block is a pure function of
  // `wires`, recomputed on every render). A wire whose left side backs
  // exactly one right-column category (not a "hub" shared by several) gets
  // its pair placed at the same row index in both columns, so that wire
  // renders as a straight horizontal line instead of a diagonal — those
  // single-connection pairs come next, ordered alphabetically by left name
  // for a stable order. Everything else (hub left categories with 2+ wires,
  // and unwired categories) follows after: hubs by most-connected-first /
  // name, and — see `remainingRight` below — each hub's own right-column
  // targets are grouped into one contiguous block in that same left-to-right
  // order, so no two different hubs' wires ever cross.
  const alignedPairs = (wires ?? [])
    .filter(
      (w) =>
        wiredNamesByLeftId.get(w.savingsCategoryId)?.length === 1 &&
        !priorityLeftIds.has(w.savingsCategoryId),
    )
    .map((w) => ({
      left: leftById.get(w.savingsCategoryId),
      right: rightById.get(w.spendingCategoryId),
    }))
    .filter(
      (p): p is { left: WireCategory; right: WireCategory } =>
        p.left != null && p.right != null,
    )
    .sort((a, b) => compareNames(a.left.name, b.left.name));
  const alignedLeftIds = new Set(alignedPairs.map((p) => p.left.id));
  const alignedRightIds = new Set(alignedPairs.map((p) => p.right.id));
  const priorityRightIds = new Set(priorityRightCategories.map((c) => c.id));

  const remainingLeft = leftCategories
    .filter((c) => !alignedLeftIds.has(c.id) && !priorityLeftIds.has(c.id))
    .sort((a, b) => {
      const countDiff =
        (wiredNamesByLeftId.get(b.id)?.length ?? 0) -
        (wiredNamesByLeftId.get(a.id)?.length ?? 0);
      return countDiff !== 0 ? countDiff : compareNames(a.name, b.name);
    });

  const sortedLeftCategories = [
    ...priorityLeftCategories,
    ...alignedPairs.map((p) => p.left),
    ...remainingLeft,
  ];
  // A hub left category with 2+ wires (so it didn't qualify for the
  // straight-line `alignedPairs` treatment above) still shouldn't have its
  // own wires crossing another hub's — so the remaining right-column
  // categories are grouped into contiguous blocks by their wire's hub, in
  // the same top-to-bottom order that hub ends up in on the left (unwired
  // categories, with no hub to align to, sort last).
  const leftRankById = new Map(sortedLeftCategories.map((c, i) => [c.id, i]));
  const remainingRight = rightCategories
    .filter((c) => !alignedRightIds.has(c.id) && !priorityRightIds.has(c.id))
    .sort((a, b) => {
      const rankA =
        leftRankById.get(wireBySpendingId.get(a.id)?.savingsCategoryId ?? "") ??
        Infinity;
      const rankB =
        leftRankById.get(wireBySpendingId.get(b.id)?.savingsCategoryId ?? "") ??
        Infinity;
      return rankA !== rankB ? rankA - rankB : compareNames(a.name, b.name);
    });
  const sortedRightCategories = [
    ...priorityRightCategories,
    ...alignedPairs.map((p) => p.right),
    ...remainingRight,
  ];

  // Recomputes wire endpoints from live node positions — runs after every
  // commit that could move a node (a wire added/removed, or categories
  // reloaded) and on window resize. Reads `wires`/`categories` (stable
  // react-query references from the caller) rather than the
  // `leftCategories`/`rightCategories` arrays above, which are freshly
  // `.map()`'d every render and would otherwise re-trigger this effect
  // every render.
  useLayoutEffect(() => {
    function recompute() {
      const container = containerRef.current;
      if (!container || !wires) return;
      const containerRect = container.getBoundingClientRect();
      const next: WirePath[] = [];
      for (const wire of wires) {
        const leftEl = leftRefs.current.get(wire.savingsCategoryId);
        const rightEl = rightRefs.current.get(wire.spendingCategoryId);
        if (!leftEl || !rightEl) continue;
        const leftRect = leftEl.getBoundingClientRect();
        const rightRect = rightEl.getBoundingClientRect();
        // Anchor to whichever edge of each node actually faces the other
        // column — the hub column's inner edge when it's rendered on the
        // physical left (its right edge) vs. on the physical right (its
        // left edge), and the mirror image for the unique column.
        next.push({
          id: wire.spendingCategoryId,
          x1:
            (reverseLayout ? leftRect.left : leftRect.right) -
            containerRect.left,
          y1: leftRect.top + leftRect.height / 2 - containerRect.top,
          x2:
            (reverseLayout ? rightRect.right : rightRect.left) -
            containerRect.left,
          y2: rightRect.top + rightRect.height / 2 - containerRect.top,
          color: leftColorById.get(wire.savingsCategoryId) ?? "var(--primary)",
        });
      }
      // Bracket wires from each wired hub down to the footer node, on the hub
      // column's outer side (the side away from the other column).
      const footerEl = footerRef.current;
      if (footerEl) {
        const footRect = footerEl.getBoundingClientRect();
        const hubs = [...new Set(wires.map((w) => w.savingsCategoryId))]
          .flatMap((hubId) => {
            const el = leftRefs.current.get(hubId);
            return el ? [{ hubId, rect: el.getBoundingClientRect() }] : [];
          })
          .sort((a, b) => a.rect.top - b.rect.top);
        // Each wire runs down its own vertical lane: the higher a node sits,
        // the further out its lane, so a lower node's horizontal never cuts
        // through a higher node's vertical.
        const laneStep = hubs.length > 1 ? Math.min(5, 18 / (hubs.length - 1)) : 0;
        hubs.forEach(({ hubId, rect }, rank) => {
          const reach = 10 + (hubs.length - 1 - rank) * laneStep;
          next.push({
            id: `footer-${hubId}`,
            x1: (reverseLayout ? rect.right : rect.left) - containerRect.left,
            y1: rect.top + rect.height / 2 - containerRect.top,
            x2: (reverseLayout ? footRect.right : footRect.left) - containerRect.left,
            y2: footRect.top + footRect.height / 2 - containerRect.top,
            color: leftColorById.get(hubId) ?? "var(--primary)",
            bulge: reverseLayout ? reach : -reach,
          });
        });
      }
      setPaths(next);
    }

    recompute();
    window.addEventListener("resize", recompute);
    return () => window.removeEventListener("resize", recompute);
    // `leftColorById` is deterministically derived from `categories`
    // (already a dep) — safe to read from the closure without retriggering
    // this effect on every render the way including it directly would.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wires, categories, reverseLayout, hubFooter != null]);

  if (!leftGroup) {
    return (
      <p className="text-muted-foreground text-sm">
        No "{leftGroupName}" category group found in the cached YNAB data.
      </p>
    );
  }
  if (!rightGroups || rightGroups.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        {rightGroupNames.length > 1
          ? `None of the ${rightGroupNames.map((n) => `"${n}"`).join(", ")} category groups were found in the cached YNAB data.`
          : `No "${rightGroupLabel}" category group found in the cached YNAB data.`}
      </p>
    );
  }
  if (rightCategories.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        No categories in the {rightGroupLabel} group{rightGroupNames.length > 1 ? "s" : ""}.
      </p>
    );
  }

  const armedLeft = leftCategories.find((c) => c.id === armedLeftId);

  return (
    <div className="flex flex-col gap-3">
      {(showGoals || middleHeaderExtra) && (
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="justify-self-start">
            {showGoals && (
              <div className="flex items-center gap-2 rounded-md border p-0.5">
                {GOAL_PERIOD_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setGoalPeriod(option.value)}
                    className={`rounded-sm px-2.5 py-1 text-xs font-medium transition-colors ${
                      goalPeriod === option.value
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-accent"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="justify-self-center">{middleHeaderExtra}</div>
          <div />
        </div>
      )}
      <div ref={containerRef} className="relative flex justify-between gap-16">
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          {paths.map((path) => {
            const midX = (path.x1 + path.x2) / 2;
            return (
              <path
                key={path.id}
                d={
                  path.bulge != null
                    ? `M ${path.x1} ${path.y1} H ${path.x1 + path.bulge} V ${path.y2} H ${path.x2}`
                    : `M ${path.x1} ${path.y1} C ${midX} ${path.y1}, ${midX} ${path.y2}, ${path.x2} ${path.y2}`
                }
                stroke={path.color}
                strokeWidth={2}
                fill="none"
                opacity={0.7}
              />
            );
          })}
        </svg>

        {(() => {
          const hubColumn = (
            <div
              key="hub"
              className={`relative z-10 flex min-w-56 max-w-72 shrink-0 flex-col gap-2 ${
                // Room on the outer side for the footer node's bracket wires.
                hubFooter ? (reverseLayout ? "pr-8" : "pl-8") : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                  {leftGroupName}
                </h3>
                {showGoals && (
                  <ScalarField
                    label="Funds Multiplier"
                    editMode={editMode}
                    value={overageMultiplier}
                    editingValue={editingScalar}
                    onFocus={() =>
                      setEditingScalar(overageMultiplier.toFixed(2))
                    }
                    onChange={setEditingScalar}
                    onBlur={commitOverageMultiplier}
                    title="Multiplier applied to every hub's wired-Spending sum above — same shared value as the Budget page's Overage Multiplier. Must stay at least 0.1 above the Spending Multiplier."
                  />
                )}
              </div>
              {sortedLeftCategories.length === 0 && (
                <p className="text-muted-foreground text-sm">
                  No categories in the {leftGroupName} group.
                </p>
              )}
              {sortedLeftCategories.map((category) => {
                const subLabel = leftSubLabelByCategoryId?.get(category.id);
                const linkedTotal = wiredGoalByLeftId.get(category.id);
                const baseTotal = baseGoalByLeftId.get(category.id);
                const computedGoalLabel =
                  subLabel ??
                  (linkedTotal == null
                    ? null
                    : overageMultiplier !== 1 &&
                        baseTotal != null &&
                        baseTotal !== linkedTotal
                      ? `${formatMilliunits(linkedTotal)}${goalPeriodSuffix} (${formatMilliunits(baseTotal)})`
                      : `${formatMilliunits(linkedTotal)}${goalPeriodSuffix}`);
                return (
                  <LeftNode
                    key={category.id}
                    category={category}
                    color={leftColorById.get(category.id) ?? "var(--primary)"}
                    armed={armedLeftId === category.id}
                    editable={editMode}
                    wiredNames={wiredNamesByLeftId.get(category.id) ?? []}
                    computedGoalLabel={computedGoalLabel}
                    computedGoalTitle={
                      subLabel != null ? leftSubLabelTitle : undefined
                    }
                    nodeRef={(el) => {
                      if (el) leftRefs.current.set(category.id, el);
                      else leftRefs.current.delete(category.id);
                    }}
                    onClick={() =>
                      setArmedLeftId((prev) =>
                        prev === category.id ? null : category.id,
                      )
                    }
                  />
                );
              })}
              {hubFooter && (
                // `mt-auto` pins it to the bottom of the chart's full height
                // (the columns stretch to the tallest one), not just under
                // the last hub node.
                <div className="mt-auto pt-3">
                  {/* Same card as `LeftNode` — plain border, normal text —
                      with only the dot and the chips in red. */}
                  <div
                    ref={footerRef}
                    className="flex flex-col gap-1.5 rounded-md border px-3 py-2 text-left text-sm"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: HUB_FOOTER_COLOR }}
                      />
                      <span className="font-medium">{hubFooter.name}</span>
                    </span>
                    {hubFooter.subLabel && (
                      <span
                        className="text-muted-foreground pl-[18px] text-[11px] font-medium italic"
                        title={hubFooter.subLabelTitle}
                      >
                        {hubFooter.subLabel}
                      </span>
                    )}
                    <span className="flex flex-wrap gap-1">
                      {hubFooter.chips.map((chip) => (
                        <span
                          key={chip}
                          className="rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap"
                          style={{
                            backgroundColor: `${HUB_FOOTER_COLOR}1a`,
                            color: HUB_FOOTER_COLOR,
                          }}
                        >
                          {chip}
                        </span>
                      ))}
                    </span>
                  </div>
                </div>
              )}
            </div>
          );

          const uniqueColumn = (
            <div
              key="unique"
              className="relative z-10 flex min-w-56 max-w-72 shrink-0 flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                  {rightGroupLabel}
                </h3>
                {rightHeaderExtra}
              </div>
              {sortedRightCategories.map((category) => {
                const wire = wireBySpendingId.get(category.id);
                const subLabel = rightSubLabelByCategoryId?.get(category.id);
                const ownGoal = showGoals
                  ? goalAmountForPeriod(category, goalPeriod)
                  : null;
                return (
                  <RightNode
                    key={category.id}
                    category={category}
                    wiredToName={wire?.savingsCategoryNameSnapshot ?? null}
                    wiredColor={
                      wire
                        ? (leftColorById.get(wire.savingsCategoryId) ?? null)
                        : null
                    }
                    wirable={armedLeftId != null}
                    editable={editMode}
                    monthlyGoalLabel={
                      subLabel ??
                      (ownGoal == null
                        ? null
                        : rightOverageScalar != null && rightOverageScalar !== 1
                          ? `${formatMilliunits(ownGoal)}${goalPeriodSuffix} (${formatMilliunits(Math.round(ownGoal * rightOverageScalar))})`
                          : `${formatMilliunits(ownGoal)}${goalPeriodSuffix}`)
                    }
                    monthlyGoalTitle={
                      subLabel != null ? rightSubLabelTitle : undefined
                    }
                    nodeRef={(el) => {
                      if (el) rightRefs.current.set(category.id, el);
                      else rightRefs.current.delete(category.id);
                    }}
                    onClick={() => {
                      if (!armedLeft) return;
                      onSetWire({
                        spendingCategoryId: category.id,
                        spendingCategoryNameSnapshot: category.name,
                        savingsCategoryId: armedLeft.id,
                        savingsCategoryNameSnapshot: armedLeft.name,
                      });
                    }}
                    onUnwire={() => onRemoveWire(category.id)}
                  />
                );
              })}
            </div>
          );

          return reverseLayout ? (
            <>
              {uniqueColumn}
              {hubColumn}
            </>
          ) : (
            <>
              {hubColumn}
              {uniqueColumn}
            </>
          );
        })()}
      </div>
    </div>
  );
}
