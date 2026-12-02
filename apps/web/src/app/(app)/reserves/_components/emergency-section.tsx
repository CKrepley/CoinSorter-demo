"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { RouterOutputs } from "@coinsorter/api";
import { Skeleton } from "@coinsorter/ui/skeleton";

import type { PlanListResult } from "../_lib/plan-list";
import type { PrioritySlice } from "./priority-bars";
import { useTRPC } from "~/trpc/react";
import { computePlanAllocation } from "../_lib/plan-list";
import { useCategoryCache } from "../../_components/category-cache";
import {
  dollarsToMilliunits,
  toTwoDecimals,
} from "../../_components/category-split-grid";
import { DragHandle } from "../../_components/drag-handle";
import { useEditMode } from "../../_components/edit-mode-context";
import {
  formatMilliunits,
  goalPeriodAmounts,
  monthlyToGoalTarget,
  recurringGoalMonthly,
} from "../../_components/goal-category-table";
import { useReorderableList } from "../../_hooks/use-reorderable-list";
import { FundedBar } from "./funded-bar";
import { PriorityBars } from "./priority-bars";
import { paletteColor } from "./priority-pie";

/** Fixed order for the Emergency group priority bars, and which group's
 * card shows by default (the first one) — matches the exact YNAB group
 * names, same "literal name, not prefix" convention as
 * `CREDIT_CARD_PAYMENTS_GROUP_NAME` elsewhere in this app. */
const EMERGENCY_GROUP_NAMES = [
  "Credit Card Payments",
  "Bills",
  "Funds",
  "Subscriptions",
  "Spending",
] as const;

const card = "rounded-xl border bg-card shadow-sm";

/** `Map.get` on a `computePlanAllocation` result, for an id that was
 * definitely one of its own input entries — a thrown error instead of a
 * non-null assertion (this repo's lint config forbids `!`), so a real bug
 * (an id mismatch between what was fed in and what's looked up) surfaces
 * immediately instead of silently becoming `undefined`. */
function mustGetPlan(
  results: Map<string, PlanListResult>,
  id: string,
): PlanListResult {
  const result = results.get(id);
  if (!result) {
    throw new Error(`computePlanAllocation has no result for id "${id}"`);
  }
  return result;
}

type CategoryGroups = NonNullable<
  RouterOutputs["distribution"]["categories"]["list"]
>["categoryGroups"];
type Category = CategoryGroups[number]["categories"][number];

interface CategoryRow {
  category: Category;
  /** The enforced (never-over-capacity) %-funded-of-its-own-target this
   * category is actually credited with right now — see `computedGroups`'
   * doc comment for how this always matches `computePlanAllocation`'s
   * output even for the brief window before a needed correction has been
   * persisted back to `ReserveCategoryConfig`. */
  fundedPercent: number;
  /** The highest value this row can currently be dragged/typed to — from
   * the same plan-list pass that produced `fundedPercent`, not recomputed
   * separately against sibling rows' live values. */
  maxFundedPercent: number;
  allocatedMilliunits: number;
  reserveTargetMilliunits: number;
  /** The real monthly baseline behind `reserveTargetMilliunits` (that
   * figure ÷ `monthsFactor`) — see `effectiveMonthlyMilliunits`. Threaded
   * through so `SelectedGroupCard`'s Monthly-$ input has a source of truth
   * to fall back to when it isn't the one actively being typed into. */
  monthlyMilliunits: number;
  /** Always a real 0-1+ ratio, never null — a $0 target (no monthly
   * baseline set) is trivially fully funded, so this reads 1 rather than
   * being an undefined/neutral case. */
  progress: number;
}

function SummaryStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col items-center gap-0.5 text-center">
      <span className="text-muted-foreground text-[10px] font-medium tracking-wide uppercase">
        {label}
      </span>
      <span className="text-base font-semibold tabular-nums">{value}</span>
    </div>
  );
}

/** Funded-progress color — green once at/over the reserve target (a $0
 * target included — "0 of 0" is trivially fully funded, see `CategoryRow`'s
 * doc comment on `progress`), teal while partially funded, red at exactly
 * 0 with a real positive target. */
function fundedColorClass(progress: number): string {
  return progress >= 1
    ? "text-green-600"
    : progress > 0
      ? "text-primary"
      : "text-destructive";
}

function fundedBgColorClass(progress: number): string {
  return progress >= 1
    ? "bg-green-600"
    : progress > 0
      ? "bg-primary"
      : "bg-destructive";
}

/** A single labeled full-width bar — for a snapshot figure (like overall
 * Coverage, or a group's own allocated-vs-target ratio) that's just one
 * fraction-of-a-whole rather than a set of slices to split. */
function SnapshotBar({
  label,
  value,
  fraction,
  colorClass,
}: {
  label: string;
  value: string;
  fraction: number;
  colorClass: string;
}) {
  const widthPercent = Math.min(100, Math.max(0, fraction * 100));
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground text-[10px] font-medium tracking-wide uppercase">
          {label}
        </span>
        <span className="text-sm font-semibold tabular-nums">{value}</span>
      </div>
      <div className="bg-muted h-2.5 w-full overflow-hidden">
        <div
          className={`h-full transition-[width] ${colorClass}`}
          style={{ width: `${widthPercent}%` }}
        />
      </div>
    </div>
  );
}

/** A crossed-out eye — the "hide this row" action button's icon, in place
 * of a text label, so the row stays compact now that every other column is
 * centered. */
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

/** The open-eye counterpart to `EyeOffIcon` — the "restore this row" action
 * icon, in place of a text label. */
function EyeIcon({ className }: { className?: string }) {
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
    </svg>
  );
}

/** A restore strip for whatever's currently hidden — hiding never deletes
 * anything, it just excludes a group/category from the shared-fund split,
 * so there has to be a way back. */
function HiddenList({
  items,
  onRestore,
}: {
  items: { id: string; name: string }[];
  onRestore: (id: string, name: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-t pt-2 text-xs">
      <span className="text-muted-foreground">Hidden:</span>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onRestore(item.id, item.name)}
          className="hover:bg-muted inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5"
          title={`Show ${item.name} again`}
          aria-label={`Show ${item.name} again`}
        >
          {item.name}
          <EyeIcon className="size-3" />
        </button>
      ))}
    </div>
  );
}

/**
 * The `/reserves` page's Emergency section — a two-level version of the same
 * independent-%-funded-with-a-pool-ceiling pattern, rebuilt (2026-09-25) on
 * top of `computePlanAllocation` (see `../_lib/plan-list.ts`) instead of the
 * old per-row "sum of every sibling's live value" ceiling math that kept
 * disagreeing with itself. The chart still works exactly like before from a
 * user's perspective — every group's and every category's own %-funded is
 * still a value set by hand, by dragging its bar or typing a number,
 * independent of its siblings. What changed is only how each row's *ceiling*
 * (the max it can be dragged/typed to) gets computed: a single ordered pass,
 * highest-priority row first, over the group's own `priorityRank` order (and,
 * one level down, each category's own `priorityRank` within its group) —
 * see `computedGroups` below.
 *
 * At the top, a `PriorityBars` chart lets each *group* independently set its
 * own %-funded-of-its-own-reserve-target, capped by whatever share of the
 * real Emergency balance isn't already claimed by every *higher-priority*
 * group (not "every other group" symmetrically — see the plan-list module's
 * own doc comment for why that distinction is the actual fix). That group's
 * enforced pool is then exactly what its *categories* independently draw
 * from one level down, via `FundedBar`s in `SelectedGroupCard`, same
 * priority-ordered ceiling one level down. Both levels also support hiding a
 * group/category out of the split entirely (persisted per-row `hidden` flag
 * on `ReserveGroupWeight`/`ReserveCategoryConfig`) — a hidden row's own
 * capacity is never reserved and never counts against a visible sibling's
 * ceiling.
 *
 * Every category's own reserve target is `monthly baseline × monthsFactor`
 * — `monthsFactor` defaults to 6 ("6-Month Target") but is itself editable
 * in Edit Mode (see the "X-Month Target" stat below), so the whole section
 * can be re-pointed at, say, a 1-month target instead without touching any
 * of the per-category monthly baselines underneath it.
 *
 * Nothing here is ever written back to YNAB — `ReserveGroupWeight`/
 * `ReserveCategoryConfig` are CoinSorter-local planning tables.
 */
export function EmergencySection() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { editMode } = useEditMode();
  const { categories } = useCategoryCache();
  const groupWeights = useQuery(trpc.reserves.groupWeights.list.queryOptions());
  const categoryConfig = useQuery(
    trpc.reserves.categoryConfig.list.queryOptions(),
  );
  const appSettings = useQuery(trpc.appSettings.get.queryOptions());

  // How many months of the monthly baseline each category's (and therefore
  // each group's, and the whole section's) reserve target is built from —
  // an Edit-Mode-only editable factor, persisted in
  // `AppSettings.reservesMonthsFactor`.
  const setMonthsFactorMutation = useMutation(
    trpc.appSettings.setReservesMonthsFactor.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries(trpc.appSettings.get.queryFilter()),
    }),
  );
  // Derived straight from the saved setting (a local override only covers
  // the gap between an edit and its refetch) — NOT seeded into state by an
  // effect, which left one render on the hardcoded default 6 after the data
  // arrived. Every target/pool below scales with this factor but the
  // Emergency balance doesn't, so a wrong factor there made the plan list
  // clamp, and the reconciliation effect persist, wrong %-funded values.
  const [monthsFactorOverride, setMonthsFactorOverride] = useState<
    number | null
  >(null);
  const monthsFactor =
    monthsFactorOverride ?? appSettings.data?.reservesMonthsFactor ?? 6;
  function setMonthsFactor(next: number) {
    setMonthsFactorOverride(next);
    setMonthsFactorMutation.mutate({ value: next });
  }
  const [editingMonthsFactor, setEditingMonthsFactor] = useState<string | null>(
    null,
  );

  const [selectedGroupName, setSelectedGroupName] = useState<string>(
    EMERGENCY_GROUP_NAMES[0],
  );
  // categoryId -> dollar-string currently being typed into that category's
  // Monthly-$ field — a pure editing buffer, NOT the source of truth for
  // any target/pool math below (see `effectiveMonthlyMilliunits`).
  const [editingAmounts, setEditingAmounts] = useState<Record<string, string>>(
    {},
  );

  const invalidateConfig = () =>
    queryClient.invalidateQueries(
      trpc.reserves.categoryConfig.list.queryFilter(),
    );
  const invalidateGroupWeights = () =>
    queryClient.invalidateQueries(
      trpc.reserves.groupWeights.list.queryFilter(),
    );
  const setMonthlyAmount = useMutation(
    trpc.reserves.categoryConfig.setMonthlyAmount.mutationOptions({
      onSuccess: invalidateConfig,
    }),
  );
  // Monthly $ and the category's YNAB goal are one number: editing Monthly $
  // also writes the goal target (a REAL YNAB write, same mutation the
  // Schedule page's Target edits use — "Local Testing" still diverts it).
  const setGoalTarget = useMutation(
    trpc.ynab.setCategoryGoalTargets.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries(trpc.distribution.categories.list.queryFilter()),
    }),
  );
  const setCategoryWeights = useMutation(
    trpc.reserves.categoryConfig.setWeights.mutationOptions({
      onSuccess: invalidateConfig,
    }),
  );
  const setCategoryHidden = useMutation(
    trpc.reserves.categoryConfig.setHidden.mutationOptions({
      onSuccess: invalidateConfig,
    }),
  );
  const setGroupWeights = useMutation(
    trpc.reserves.groupWeights.setAll.mutationOptions({
      onSuccess: invalidateGroupWeights,
    }),
  );
  const setGroupHidden = useMutation(
    trpc.reserves.groupWeights.setHidden.mutationOptions({
      onSuccess: invalidateGroupWeights,
    }),
  );
  const reorderGroups = useMutation(
    trpc.reserves.groupWeights.reorder.mutationOptions({
      onSuccess: invalidateGroupWeights,
    }),
  );
  const reorderCategories = useMutation(
    trpc.reserves.categoryConfig.reorder.mutationOptions({
      onSuccess: invalidateConfig,
    }),
  );

  const groups = useMemo(
    () =>
      EMERGENCY_GROUP_NAMES.map((name, fallbackIndex) => {
        const group = categories.data?.categoryGroups.find(
          (g) => !g.hidden && g.name === name,
        );
        return {
          name,
          group,
          visibleCategories: (group?.categories ?? []).filter((c) => !c.hidden),
          fallbackIndex,
        };
      }),
    [categories.data],
  );

  const configByCategoryId = useMemo(
    () =>
      new Map((categoryConfig.data ?? []).map((row) => [row.categoryId, row])),
    [categoryConfig.data],
  );

  /** The real monthly baseline a category's reserve target is built from —
   * a recurring YNAB goal's monthly amount if it has one (the goal and this
   * baseline are kept as one number, so a goal changed in YNAB carries
   * here), else its saved `ReserveCategoryConfig` row, else any other goal's
   * amortized monthly amount, else $0. A pure function of already-loaded
   * query data, recomputed fresh every render: no local state, no seeding
   * effect, no window where it can show a stale or empty value. */
  function effectiveMonthlyMilliunits(cat: Category): number {
    const saved = configByCategoryId.get(cat.id)?.monthlyAmountMilliunits;
    return recurringGoalMonthly(cat) ?? saved ?? goalPeriodAmounts(cat)?.monthly ?? 0;
  }

  const reservesGroup = categories.data?.categoryGroups.find(
    (g) => !g.hidden && g.name === "Reserves",
  );
  const emergencyCategory = reservesGroup?.categories.find(
    (c) => c.name === "Emergency",
  );
  const emergencyTotal = emergencyCategory?.balance ?? 0;

  const groupWeightByGroupId = useMemo(
    () =>
      new Map(
        (groupWeights.data ?? []).map((row) => [row.categoryGroupId, row]),
      ),
    [groupWeights.data],
  );

  // Edit-Mode drag-to-reorder position, falling back to `EMERGENCY_GROUP_
  // NAMES`'s own fixed order for a group nobody's ever dragged — same
  // nullable-until-touched convention as `weightPercent`. This order is what
  // decides priority for the plan-list allocation below: index 0 is highest
  // priority (first claim on the Emergency balance), not just a display
  // order layered on top of separately-computed math.
  const orderedGroups = useMemo(
    () =>
      [...groups].sort((a, b) => {
        const rankA =
          (a.group && groupWeightByGroupId.get(a.group.id)?.priorityRank) ??
          a.fallbackIndex;
        const rankB =
          (b.group && groupWeightByGroupId.get(b.group.id)?.priorityRank) ??
          b.fallbackIndex;
        return rankA - rankB;
      }),
    [groups, groupWeightByGroupId],
  );

  // A plain `!!entry.group` filter predicate doesn't narrow away the
  // `| undefined` for TypeScript, which is exactly what invited the old
  // file's `group!.id` non-null assertions — this type guard does the
  // narrowing for real, once, so nothing downstream needs one.
  function hasGroup<T extends { group: CategoryGroups[number] | undefined }>(
    entry: T,
  ): entry is T & { group: CategoryGroups[number] } {
    return !!entry.group;
  }

  // Hidden groups/categories are fully excluded below — from the priority
  // split (their share is simply never entered into the plan list at all)
  // and from every downstream total, not just hidden from view.
  const visibleGroups = orderedGroups
    .filter(hasGroup)
    .filter(({ group }) => !groupWeightByGroupId.get(group.id)?.hidden);
  const hiddenGroups = orderedGroups
    .filter(hasGroup)
    .filter(({ group }) => !!groupWeightByGroupId.get(group.id)?.hidden);

  // ---- Pass 1: each visible group's own raw figures, straight from its
  // stored config — not yet checked against anyone else's claim on the
  // Emergency balance. `groupPriorityRank` is this group's position in
  // `visibleGroups`' own already-correctly-ordered array (see
  // `orderedGroups` above), which is what feeds the plan list below. ----
  const rawGroups = visibleGroups.map(
    ({ name, group, visibleCategories }, groupPriorityRank) => {
      // Edit-Mode drag-to-reorder position within this group's own table,
      // falling back to the category's original YNAB order — same
      // nullable-until-touched convention as the group-level ordering above.
      const nonHiddenCategories = visibleCategories
        .filter((cat) => !configByCategoryId.get(cat.id)?.hidden)
        .map((cat, fallbackIndex) => ({ cat, fallbackIndex }))
        .sort((a, b) => {
          const rankA =
            configByCategoryId.get(a.cat.id)?.priorityRank ?? a.fallbackIndex;
          const rankB =
            configByCategoryId.get(b.cat.id)?.priorityRank ?? b.fallbackIndex;
          return rankA - rankB;
        })
        .map(({ cat }) => cat);

      const rawRows = nonHiddenCategories.map((cat, rowPriorityRank) => {
        // Directly the stored value — unset categories start at 0% (not yet
        // funded), not an equal-split default.
        const fundedPercent = Math.max(
          0,
          Math.min(100, configByCategoryId.get(cat.id)?.weightPercent ?? 0),
        );
        const monthlyMilliunits = effectiveMonthlyMilliunits(cat);
        const reserveTargetMilliunits = monthlyMilliunits * monthsFactor;
        const allocatedMilliunits =
          reserveTargetMilliunits * (fundedPercent / 100);
        return {
          category: cat,
          priorityRank: rowPriorityRank,
          fundedPercent,
          allocatedMilliunits,
          reserveTargetMilliunits,
          monthlyMilliunits,
        };
      });

      const groupTarget = rawRows.reduce(
        (s, r) => s + r.reserveTargetMilliunits,
        0,
      );
      const groupFundedPercent = Math.max(
        0,
        Math.min(100, groupWeightByGroupId.get(group.id)?.weightPercent ?? 0),
      );
      const groupPoolMilliunits = groupTarget * (groupFundedPercent / 100);

      return {
        name,
        group,
        priorityRank: groupPriorityRank,
        rawRows,
        groupTarget,
        groupFundedPercent,
        groupPoolMilliunits,
      };
    },
  );

  // ---- Pass 2: the group-level plan list — one ordered pass over every
  // visible group, highest priority first — decides each group's real
  // ceiling and enforced (never-over-capacity) pool against the actual
  // Emergency balance. See `computePlanAllocation`'s own doc comment. ----
  const groupPlanResults = computePlanAllocation(
    rawGroups.map((g) => ({
      id: g.group.id,
      priorityRank: g.priorityRank,
      targetMilliunits: g.groupTarget,
      currentPoolMilliunits: g.groupPoolMilliunits,
    })),
    emergencyTotal,
  );

  // Any group whose stored %-funded came out clamped gets queued here for
  // the reconciliation effect below to actually persist the corrected
  // value — e.g. a higher-priority group grew and ate into a lower-priority
  // group's claim, or the Emergency balance itself shrank.
  const groupFixes: {
    categoryGroupId: string;
    groupNameSnapshot: string;
    weightPercent: number;
  }[] = [];
  // Same idea, one level down — e.g. a group's pool shrank (directly, or
  // because Pass 2 just clamped it) below what its categories already
  // claim, so those categories need to shrink or zero out to fit back
  // inside it, per the section's "bound fashion" rule.
  const categoryFixes: {
    categoryId: string;
    categoryGroupId: string;
    categoryNameSnapshot: string;
    weightPercent: number;
  }[] = [];

  // ---- Pass 3: each group's own category-level plan list, run against
  // that group's *enforced* pool from Pass 2 (never its raw, possibly
  // over-capacity one) — so categories are always bounded by what's truly
  // available, even in the render before Pass 2's own fix (if any) has
  // been persisted. ----
  const computedGroups = rawGroups.map((g) => {
    const groupId = g.group.id;
    const groupPlan = mustGetPlan(groupPlanResults, groupId);
    if (groupPlan.wasClamped) {
      groupFixes.push({
        categoryGroupId: groupId,
        groupNameSnapshot: g.name,
        weightPercent: groupPlan.clampedFundedPercent,
      });
    }

    const categoryPlanResults = computePlanAllocation(
      g.rawRows.map((r) => ({
        id: r.category.id,
        priorityRank: r.priorityRank,
        targetMilliunits: r.reserveTargetMilliunits,
        currentPoolMilliunits: r.allocatedMilliunits,
      })),
      groupPlan.clampedPoolMilliunits,
    );

    const rows: CategoryRow[] = g.rawRows.map((r) => {
      const catPlan = mustGetPlan(categoryPlanResults, r.category.id);
      if (catPlan.wasClamped) {
        categoryFixes.push({
          categoryId: r.category.id,
          categoryGroupId: groupId,
          categoryNameSnapshot: r.category.name,
          weightPercent: catPlan.clampedFundedPercent,
        });
      }
      // A $0 target (no monthly baseline set) is trivially fully funded —
      // "0 of 0" is 100%, not 0%, so this reads as complete/green rather
      // than looking stuck/unfunded (see the % Funded cell in
      // `SelectedGroupCard`, which renders a static 100% badge in this case
      // instead of a draggable bar).
      const progress =
        r.reserveTargetMilliunits > 0
          ? catPlan.clampedPoolMilliunits / r.reserveTargetMilliunits
          : 1;
      return {
        category: r.category,
        fundedPercent: catPlan.clampedFundedPercent,
        maxFundedPercent: catPlan.maxFundedPercent,
        allocatedMilliunits: catPlan.clampedPoolMilliunits,
        reserveTargetMilliunits: r.reserveTargetMilliunits,
        monthlyMilliunits: r.monthlyMilliunits,
        progress,
      };
    });

    return {
      name: g.name,
      group: g.group,
      rows,
      groupTarget: g.groupTarget,
      groupFundedPercent: groupPlan.clampedFundedPercent,
      groupMaxFundedPercent: groupPlan.maxFundedPercent,
      groupPoolMilliunits: groupPlan.clampedPoolMilliunits,
    };
  });

  // The single place any cross-row consequence of an edit actually gets
  // written back — replacing the old per-handler "if the pool shrank,
  // manually rescale every category" special case. Whatever Pass 2/3 above
  // determined needs correcting (at either level, for any reason: a group
  // drag, a category drag, a reorder, a hide/restore, even the Emergency
  // balance itself changing) gets persisted here in one place, and the
  // resulting refetch feeds back into Pass 1-3 with nothing left to fix.
  const groupFixesKey = JSON.stringify(groupFixes);
  const categoryFixesKey = JSON.stringify(categoryFixes);
  const fixInFlightRef = useRef(false);
  useEffect(() => {
    if (fixInFlightRef.current) return;
    if (setGroupWeights.isPending || setCategoryWeights.isPending) return;
    // Never reconcile against partially-loaded inputs — a missing query
    // reads as empty/default, which can look like over-capacity.
    if (
      categories.isLoading ||
      groupWeights.isLoading ||
      categoryConfig.isLoading ||
      appSettings.isLoading
    )
      return;
    if (groupFixes.length === 0 && categoryFixes.length === 0) return;
    fixInFlightRef.current = true;
    void Promise.all([
      groupFixes.length > 0
        ? setGroupWeights.mutateAsync(groupFixes)
        : Promise.resolve(),
      categoryFixes.length > 0
        ? setCategoryWeights.mutateAsync(categoryFixes)
        : Promise.resolve(),
    ]).finally(() => {
      fixInFlightRef.current = false;
    });
    // Keyed on the JSON-serialized fix lists (primitive strings, stable
    // across renders once nothing actually needs fixing) rather than the
    // freshly-created arrays themselves, so this only re-fires when the
    // *content* of what needs correcting changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    groupFixesKey,
    categoryFixesKey,
    categories.isLoading,
    groupWeights.isLoading,
    categoryConfig.isLoading,
    appSettings.isLoading,
  ]);

  const groupSlices: PrioritySlice[] = computedGroups.map((g) => {
    const categoriesAllocated = g.rows.reduce(
      (s, r) => s + r.allocatedMilliunits,
      0,
    );
    const categoriesAllocatedPercent =
      g.groupTarget > 0
        ? Math.max(
            0,
            Math.min(100, (categoriesAllocated / g.groupTarget) * 100),
          )
        : 0;
    return {
      id: g.group.id,
      name: g.name,
      fundedPercent: g.groupFundedPercent,
      maxFundedPercent: g.groupMaxFundedPercent,
      valueLabel:
        g.groupTarget > 0
          ? `${formatMilliunits(g.groupPoolMilliunits)}: ${formatMilliunits(g.groupTarget)}`
          : formatMilliunits(g.groupPoolMilliunits),
      categoriesAllocatedPercent:
        g.groupTarget > 0 ? categoriesAllocatedPercent : undefined,
      // No visible category in this group has a monthly baseline set (or
      // computable from its own YNAB goal) — `maxFundedPercent` is
      // permanently 0, so render the same static "nothing to allocate"
      // badge `SelectedGroupCard`'s category rows use instead of a bar that
      // would snap back to 0% on every attempt to move it.
      hasTarget: g.groupTarget > 0,
    };
  });

  // Edit-Mode drag-to-reorder for the "Group Priority" chart — persists as
  // each group's own `priorityRank` (0-based index in the dropped-to order).
  // `useReorderableList`'s own `order` only refreshes when the *set of ids*
  // changes (see its own doc comment on `itemsKey`) — a %-funded drag never
  // adds/removes/reorders a group, so rendering `groupReorder.order`
  // directly would keep showing a frozen pre-drag snapshot of every value
  // until something else (a hide/show, a real reorder, or a remount)
  // happened to change the id sequence. `groupSlicesById` below re-maps the
  // hook's own order (positions only) onto the fresh, freshly-computed
  // `groupSlices` (values), every render.
  const groupReorder = useReorderableList(
    groupSlices,
    (s) => s.id,
    (orderedIds) => {
      reorderGroups.mutate(
        orderedIds.map((id, index) => ({
          categoryGroupId: id,
          groupNameSnapshot: groupSlices.find((s) => s.id === id)?.name ?? "",
          priorityRank: index,
        })),
      );
    },
  );
  const groupSlicesById = new Map(groupSlices.map((s) => [s.id, s]));
  // The hook's own order (drag positions), with every slice's actual values
  // swapped back in fresh — see `groupReorder`'s own doc comment above.
  const displayGroupSlices = groupReorder.order.map(
    (s) => groupSlicesById.get(s.id) ?? s,
  );

  // If the currently-selected group just got hidden, fall back to whatever
  // visible group is first rather than showing a dead selection.
  const effectiveSelectedName = visibleGroups.some(
    (g) => g.name === selectedGroupName,
  )
    ? selectedGroupName
    : (visibleGroups[0]?.name ?? selectedGroupName);

  const selectedGroupEntry = visibleGroups.find(
    (g) => g.name === effectiveSelectedName,
  );
  const hiddenCategoriesInSelectedGroup = (
    selectedGroupEntry?.visibleCategories ?? []
  )
    .filter((cat) => configByCategoryId.get(cat.id)?.hidden)
    .map((cat) => ({ id: cat.id, name: cat.name }));

  const totalTarget = computedGroups.reduce(
    (sum, g) => sum + g.rows.reduce((s, r) => s + r.reserveTargetMilliunits, 0),
    0,
  );
  // The sum of every group's own enforced pool (its "Group Priority" bar),
  // not a sum of its categories' individual allocations — a group can have
  // money assigned to it before any of its categories have their own
  // %-funded set, and this total should reflect that immediately.
  const totalAllocated = computedGroups.reduce(
    (s, g) => s + g.groupPoolMilliunits,
    0,
  );

  // `isLoading` (not `isPending`) — true only on the genuine first fetch,
  // not on background refetches — so a mutation invalidating these queries
  // (e.g. dragging a bar, or the reconciliation effect's own fix) doesn't
  // blank the section back out.
  if (
    categories.isLoading ||
    groupWeights.isLoading ||
    categoryConfig.isLoading ||
    appSettings.isLoading
  ) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (!categories.data) {
    return (
      <p className="text-muted-foreground text-sm">
        No cached data yet — use the settings menu (top right) to refresh from
        YNAB.
      </p>
    );
  }
  if (!reservesGroup || !emergencyCategory) {
    return (
      <p className="text-muted-foreground text-sm">
        No "Emergency" category found in the "Reserves" YNAB group.
      </p>
    );
  }

  const selectedComputedGroup = computedGroups.find(
    (g) => g.name === effectiveSelectedName,
  );

  return (
    <div className="animate-in fade-in-0 flex flex-col gap-4 duration-300">
      <div className={`${card} grid grid-cols-2 gap-3 p-3 sm:grid-cols-4`}>
        <SummaryStat
          label="Emergency Total"
          value={formatMilliunits(emergencyTotal)}
        />
        <div className="flex flex-col items-center gap-0.5 text-center">
          <span className="text-muted-foreground flex items-center justify-center gap-1 text-[10px] font-medium tracking-wide uppercase">
            {editMode ? (
              <>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={editingMonthsFactor ?? String(monthsFactor)}
                  onFocus={() => setEditingMonthsFactor(String(monthsFactor))}
                  onChange={(event) =>
                    setEditingMonthsFactor(event.target.value)
                  }
                  onBlur={(event) => {
                    setEditingMonthsFactor(null);
                    const value = Math.round(Number(event.target.value));
                    if (Number.isFinite(value) && value > 0)
                      setMonthsFactor(value);
                  }}
                  className="border-input bg-background focus:border-primary w-8 [appearance:textfield] rounded border px-1 py-0.5 text-center text-[10px] normal-case shadow-sm focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  aria-label="Reserve target, in months of the monthly baseline"
                  title="How many months of the monthly baseline this section's targets are built from"
                />
                -Month Target
              </>
            ) : (
              `${monthsFactor}-Month Target`
            )}
          </span>
          <span className="text-base font-semibold tabular-nums">
            {formatMilliunits(totalTarget)}
          </span>
        </div>
        <SummaryStat
          label="Allocated"
          value={formatMilliunits(totalAllocated)}
        />
        <SummaryStat
          label="Coverage"
          value={
            totalTarget > 0
              ? `${Math.round((emergencyTotal / totalTarget) * 100)}%`
              : "—"
          }
        />
        {totalTarget > 0 && (
          <div className="col-span-2 sm:col-span-4">
            <SnapshotBar
              label={`Overall Coverage — Emergency Balance vs. ${monthsFactor}-Month Target`}
              value={`${formatMilliunits(emergencyTotal)} / ${formatMilliunits(totalTarget)}`}
              fraction={emergencyTotal / totalTarget}
              colorClass={fundedBgColorClass(emergencyTotal / totalTarget)}
            />
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className={`${card} flex flex-col gap-3 p-3 lg:col-span-1`}>
          <PriorityBars
            title="Group Priority"
            showTitle={false}
            slices={displayGroupSlices}
            reorder={editMode ? groupReorder : undefined}
            selectedSliceId={selectedGroupEntry?.group.id}
            onSelectSlice={(id) => {
              const match = groupSlices.find((s) => s.id === id);
              if (match) setSelectedGroupName(match.name);
            }}
            onToggleHidden={(id) => {
              const match = visibleGroups.find((g) => g.group.id === id);
              if (match?.group)
                setGroupHidden.mutate({
                  categoryGroupId: id,
                  groupNameSnapshot: match.name,
                  hidden: true,
                });
            }}
            onCommit={(id, fundedPercent) => {
              // Just persist what the user dragged/typed to, already
              // clamped to this row's own ceiling by `PriorityBars` itself.
              // Any knock-on effect on this group's own categories, or on a
              // lower-priority sibling group, is the reconciliation effect's
              // job (Pass 2/3 above), not this handler's.
              setGroupWeights.mutate([
                {
                  categoryGroupId: id,
                  groupNameSnapshot:
                    groupSlices.find((s) => s.id === id)?.name ?? "",
                  weightPercent: fundedPercent,
                },
              ]);
            }}
          />
          <HiddenList
            items={hiddenGroups.map(({ name, group }) => ({
              id: group.id,
              name,
            }))}
            onRestore={(id, name) =>
              setGroupHidden.mutate({
                categoryGroupId: id,
                groupNameSnapshot: name,
                hidden: false,
              })
            }
          />
        </section>

        <div className="lg:col-span-2">
          {!selectedComputedGroup?.group ||
          selectedComputedGroup.rows.length === 0 ? (
            <div className={`${card} p-3`}>
              <h3 className="text-sm font-semibold">{effectiveSelectedName}</h3>
              <p className="text-muted-foreground text-xs">
                No visible categories in "{effectiveSelectedName}" —
                everything's hidden, or none were found in the cached YNAB data.
              </p>
            </div>
          ) : (
            <SelectedGroupCard
              name={selectedComputedGroup.name}
              rows={selectedComputedGroup.rows}
              groupPoolMilliunits={selectedComputedGroup.groupPoolMilliunits}
              editingAmounts={editingAmounts}
              hiddenCategories={hiddenCategoriesInSelectedGroup}
              onAmountChange={(categoryId, value) =>
                setEditingAmounts((prev) => ({ ...prev, [categoryId]: value }))
              }
              onAmountCommit={(categoryId, categoryName, dollars) => {
                // An empty field never commits (see the input's own `onBlur`
                // in `SelectedGroupCard`) — this only ever runs with a real
                // typed value.
                setEditingAmounts((prev) => {
                  const next = { ...prev };
                  delete next[categoryId];
                  return next;
                });
                const reformatted = toTwoDecimals(dollars);
                const monthlyAmountMilliunits = dollarsToMilliunits(reformatted);
                setMonthlyAmount.mutate({
                  categoryId,
                  categoryGroupId: selectedGroupEntry?.group.id ?? "",
                  categoryNameSnapshot: categoryName,
                  monthlyAmountMilliunits,
                });
                // Carry it to the category's YNAB goal too — only when it
                // already has a recurring goal (nothing to safely write
                // into a goal-less/target-balance/one-time category).
                const cat = categories.data?.categoryGroups
                  .flatMap((g) => g.categories)
                  .find((c) => c.id === categoryId);
                const goalTargetMilliunits = cat
                  ? monthlyToGoalTarget(cat, monthlyAmountMilliunits)
                  : null;
                if (cat && goalTargetMilliunits != null && goalTargetMilliunits !== cat.goalTarget) {
                  setGoalTarget.mutate([
                    { categoryId, goalType: cat.goalType, goalTargetMilliunits },
                  ]);
                }
              }}
              onCategoryFundedCommit={(
                categoryId,
                categoryName,
                fundedPercent,
              ) =>
                setCategoryWeights.mutate([
                  {
                    categoryId,
                    categoryGroupId: selectedGroupEntry?.group.id ?? "",
                    categoryNameSnapshot: categoryName,
                    weightPercent: fundedPercent,
                  },
                ])
              }
              onHideCategory={(categoryId, categoryName) =>
                setCategoryHidden.mutate({
                  categoryId,
                  categoryGroupId: selectedGroupEntry?.group.id ?? "",
                  categoryNameSnapshot: categoryName,
                  hidden: true,
                })
              }
              onRestoreCategory={(categoryId, categoryName) =>
                setCategoryHidden.mutate({
                  categoryId,
                  categoryGroupId: selectedGroupEntry?.group.id ?? "",
                  categoryNameSnapshot: categoryName,
                  hidden: false,
                })
              }
              onReorderCategories={(orderedIds) => {
                const rowById = new Map(
                  selectedComputedGroup.rows.map((r) => [r.category.id, r]),
                );
                reorderCategories.mutate(
                  orderedIds.map((id, index) => ({
                    categoryId: id,
                    categoryGroupId: selectedGroupEntry?.group.id ?? "",
                    categoryNameSnapshot: rowById.get(id)?.category.name ?? "",
                    priorityRank: index,
                  })),
                );
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/** The focused group's card — Category/Balance/% Funded/Goal table. % Funded
 * is a `FundedBar` set independently per category — dragging one never
 * rescales another's balance. What keeps categories from collectively
 * over-claiming the group's real dollar pool (`groupPoolMilliunits` — this
 * group's own enforced pool from `EmergencySection`'s Pass 2) is each row's
 * own `maxFundedPercent`, already computed one level up by the same
 * priority-ordered plan list that produced the group's own ceiling — not
 * recomputed here from a live sum of sibling rows. Goal combines the reserve
 * target (read-only here — always `monthly baseline × EmergencySection`'s
 * `monthsFactor`) with the monthly-$ input — the only place that baseline is
 * set, persisted per-category via `categoryConfig.setMonthlyAmount` on blur,
 * and (per explicit request) only actually an editable input in Edit Mode;
 * otherwise it's a plain read-only figure. The header row carries this
 * group's own allocated-vs-target ratio as a bar, between the name and the
 * existing numeric figure. */
function SelectedGroupCard({
  name,
  rows,
  editingAmounts,
  hiddenCategories,
  groupPoolMilliunits,
  onAmountChange,
  onAmountCommit,
  onCategoryFundedCommit,
  onHideCategory,
  onRestoreCategory,
  onReorderCategories,
}: {
  name: string;
  rows: CategoryRow[];
  /** categoryId -> dollar-string currently being typed, only while that
   * category's Monthly-$ field has focus — see `EmergencySection`'s own
   * doc comment on this same state. Falls back to each row's own
   * `monthlyMilliunits` (the real, always-correct source of truth) when
   * absent. */
  editingAmounts: Record<string, string>;
  hiddenCategories: { id: string; name: string }[];
  groupPoolMilliunits: number;
  onAmountChange: (categoryId: string, value: string) => void;
  onAmountCommit: (
    categoryId: string,
    categoryName: string,
    dollars: string,
  ) => void;
  onCategoryFundedCommit: (
    categoryId: string,
    categoryName: string,
    fundedPercent: number,
  ) => void;
  onHideCategory: (categoryId: string, categoryName: string) => void;
  onRestoreCategory: (categoryId: string, categoryName: string) => void;
  /** Edit-Mode drag-to-reorder for this group's own table — persists as
   * each category's own `priorityRank` (0-based index in the dropped-to
   * order), scoped to just this group (a drag never crosses group
   * boundaries since it only ever reorders within one rendered table). */
  onReorderCategories: (orderedIds: string[]) => void;
}) {
  const { editMode } = useEditMode();
  // Same fix as `groupReorder` in `EmergencySection` — the hook's own
  // `order` only refreshes when the *set of ids* changes, so a %-funded
  // drag (which never adds/removes/reorders a category) would otherwise
  // keep rendering a frozen pre-drag snapshot of every row's values until
  // something else changed the id sequence (or the component remounted).
  // `displayRows` re-maps the hook's order (positions only) onto the
  // fresh `rows` (values), every render.
  const reorder = useReorderableList(
    rows,
    (r) => r.category.id,
    onReorderCategories,
  );
  const rowsById = new Map(rows.map((r) => [r.category.id, r]));
  const displayRows = reorder.order.map(
    (r) => rowsById.get(r.category.id) ?? r,
  );
  // Sum of the categories' own individual (already-enforced) allocations —
  // purely informational here now that each row's own ceiling arrives
  // precomputed; used for the header bar's split.
  const categoriesAllocated = rows.reduce(
    (s, r) => s + r.allocatedMilliunits,
    0,
  );
  const groupTarget = rows.reduce((s, r) => s + r.reserveTargetMilliunits, 0);
  // The header figure/bar reflects this group's own assigned pool (set on
  // the "Group Priority" chart), not `categoriesAllocated` — money assigned
  // at the group level should show here even before any category's own
  // %-funded has been set to draw from it.
  const groupRatio = groupTarget > 0 ? groupPoolMilliunits / groupTarget : null;
  // Split that same bar into what's actually reached a category
  // (`categoriesAllocated`, already computed above) vs. what's been handed
  // to the group but is still sitting unassigned above it — the gap between
  // the group's own pool and what its categories have actually claimed.
  const categoriesAllocatedRatio =
    groupTarget > 0 ? categoriesAllocated / groupTarget : 0;
  const poolUnspentMilliunits = Math.max(
    0,
    groupPoolMilliunits - categoriesAllocated,
  );
  const poolUnspentRatio =
    groupTarget > 0 ? poolUnspentMilliunits / groupTarget : 0;

  const [editingWeight, setEditingWeight] = useState<Record<string, string>>(
    {},
  );

  return (
    <div className={`${card} flex flex-col gap-3 p-3`}>
      <div className="flex items-center gap-3">
        <h3 className="shrink-0 text-sm font-semibold">{name}</h3>
        {groupRatio != null && (
          <div className="min-w-0 flex-1">
            <div className="bg-muted flex h-2 w-full overflow-hidden">
              <div
                className={`h-full ${fundedBgColorClass(categoriesAllocatedRatio)}`}
                style={{
                  width: `${Math.min(100, Math.max(0, categoriesAllocatedRatio * 100))}%`,
                }}
                title={`Allocated to categories: ${formatMilliunits(categoriesAllocated)}`}
              />
              {poolUnspentMilliunits > 0 && (
                <div
                  className="bg-muted-foreground/30 h-full"
                  style={{
                    width: `${Math.min(100, Math.max(0, poolUnspentRatio * 100))}%`,
                  }}
                  title={`Given to the group, not yet assigned to a category: ${formatMilliunits(poolUnspentMilliunits)}`}
                />
              )}
            </div>
          </div>
        )}
        <span className="text-muted-foreground shrink-0 text-[11px] tabular-nums">
          {formatMilliunits(groupPoolMilliunits)} /{" "}
          {formatMilliunits(groupTarget)} target
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-muted-foreground border-b text-left text-[10px] font-medium tracking-wide uppercase">
              <th className="py-1 pr-1 font-medium">Category</th>
              <th className="py-1 pr-1 text-center font-medium">Balance</th>
              <th className="py-1 pr-1 text-center font-medium">% Funded</th>
              <th className="py-1 pr-1 text-center font-medium">Monthly</th>
              <th className="py-1 pr-1 text-center font-medium">Goal</th>
              <th className="py-1 pl-1 text-center font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {displayRows.map(
              (
                {
                  category: cat,
                  fundedPercent,
                  maxFundedPercent,
                  allocatedMilliunits,
                  reserveTargetMilliunits,
                  monthlyMilliunits,
                  progress,
                },
                i,
              ) => {
                function commitFunded(next: number) {
                  onCategoryFundedCommit(
                    cat.id,
                    cat.name,
                    Math.max(0, Math.min(maxFundedPercent, next)),
                  );
                }

                return (
                  <tr
                    key={cat.id}
                    ref={reorder.registerRow(cat.id)}
                    {...(editMode ? reorder.rowHandlers(cat.id) : {})}
                    className={`border-b last:border-0 ${reorder.draggingId === cat.id ? "opacity-50" : ""}`}
                  >
                    <td
                      className="max-w-[130px] truncate py-1 pr-1 whitespace-nowrap"
                      title={cat.name}
                    >
                      <span className="flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="size-2.5 shrink-0 rounded-sm"
                          style={{ backgroundColor: paletteColor(i) }}
                        />
                        <span className="truncate">{cat.name}</span>
                      </span>
                    </td>
                    <td className="py-1 pr-1 text-center">
                      <span
                        className={`font-medium whitespace-nowrap tabular-nums ${fundedColorClass(progress)}`}
                        title={`${Math.round(progress * 100)}% funded`}
                      >
                        {formatMilliunits(allocatedMilliunits)}
                      </span>
                    </td>
                    <td className="py-1 pr-1">
                      {reserveTargetMilliunits > 0 ? (
                        <div className="flex min-w-[260px] items-center justify-center gap-1.5">
                          <FundedBar
                            value={fundedPercent}
                            max={maxFundedPercent}
                            color={paletteColor(i)}
                            onCommit={commitFunded}
                          />
                          <span className="relative inline-block shrink-0">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step={0.1}
                              className="border-input bg-background focus:border-primary w-14 [appearance:textfield] rounded-md border py-1 pr-4 pl-1.5 text-right text-xs shadow-sm focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                              value={
                                editingWeight[cat.id] ??
                                fundedPercent.toFixed(1)
                              }
                              onFocus={() =>
                                setEditingWeight((prev) => ({
                                  ...prev,
                                  [cat.id]: fundedPercent.toFixed(1),
                                }))
                              }
                              onChange={(event) =>
                                setEditingWeight((prev) => ({
                                  ...prev,
                                  [cat.id]: event.target.value,
                                }))
                              }
                              onBlur={(event) => {
                                const value = Number(event.target.value);
                                setEditingWeight((prev) => {
                                  const next = { ...prev };
                                  delete next[cat.id];
                                  return next;
                                });
                                if (Number.isFinite(value)) {
                                  commitFunded(value);
                                }
                              }}
                            />
                            <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-1.5 flex items-center text-[11px]">
                              %
                            </span>
                          </span>
                        </div>
                      ) : (
                        // No monthly baseline set yet, so the target is $0 —
                        // "0 of 0" is trivially fully funded (see `progress`
                        // above), and there's nothing to drag against, so this
                        // shows a static complete badge instead of a bar that
                        // would jump to 0% on the first click (its `max` would
                        // otherwise clamp to 0 the moment anyone touches it).
                        <div
                          className="flex min-w-[260px] items-center justify-center gap-1.5"
                          title="No monthly baseline set — 0 of a $0 target is fully funded"
                        >
                          <div className="bg-muted relative h-4 w-full overflow-hidden">
                            <div className="absolute inset-y-0 left-0 h-full w-full bg-green-600" />
                          </div>
                          <span className="text-muted-foreground w-14 shrink-0 text-right text-[11px] tabular-nums">
                            100%
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="py-1 pr-1 text-center">
                      {editMode ? (
                        <span className="relative inline-block">
                          <span className="text-muted-foreground pointer-events-none absolute inset-y-0 left-1.5 flex items-center text-[11px]">
                            $
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            className="border-input bg-background focus:border-primary w-[88px] [appearance:textfield] rounded-md border py-1 pr-1.5 pl-4 text-right text-xs shadow-sm focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            value={
                              editingAmounts[cat.id] ??
                              (monthlyMilliunits / 1000).toFixed(2)
                            }
                            onFocus={() =>
                              onAmountChange(
                                cat.id,
                                (monthlyMilliunits / 1000).toFixed(2),
                              )
                            }
                            onChange={(event) =>
                              onAmountChange(cat.id, event.target.value)
                            }
                            onBlur={(event) => {
                              // An empty field must never commit — it means
                              // "nothing typed yet" (e.g. cleared then
                              // blurred without retyping), not "$0 target."
                              if (event.target.value.trim() === "") return;
                              onAmountCommit(
                                cat.id,
                                cat.name,
                                event.target.value,
                              );
                            }}
                            placeholder="0.00"
                          />
                        </span>
                      ) : (
                        <span className="text-muted-foreground tabular-nums">
                          {formatMilliunits(monthlyMilliunits)}
                        </span>
                      )}
                    </td>
                    <td className="text-muted-foreground py-1 pr-1 text-center whitespace-nowrap tabular-nums">
                      {formatMilliunits(reserveTargetMilliunits)}
                    </td>
                    <td className="py-1 pl-1 text-center">
                      <span className="flex items-center justify-center gap-1">
                        {reorder.isReordering && <DragHandle active />}
                        <button
                          type="button"
                          onClick={() => onHideCategory(cat.id, cat.name)}
                          className="text-muted-foreground hover:text-foreground inline-flex items-center justify-center rounded-sm p-1"
                          title={`Hide ${cat.name} from this group's split`}
                          aria-label={`Hide ${cat.name} from this group's split`}
                        >
                          <EyeOffIcon className="size-3.5" />
                        </button>
                      </span>
                    </td>
                  </tr>
                );
              },
            )}
          </tbody>
        </table>
      </div>
      <HiddenList items={hiddenCategories} onRestore={onRestoreCategory} />
    </div>
  );
}
