import type { RouterOutputs } from "@coinsorter/api";

import type { Category, CategoryGroup } from "./goal-schedule";
import { goalPeriodAmounts } from "./goal-schedule";

/**
 * Read-only port of the web Reserves page's Emergency allocation math
 * (`apps/web/src/app/(app)/reserves/_lib/plan-list.ts` and the "Pass 1-3"
 * section of `_components/emergency-section.tsx`) — a local copy, since those
 * are `"use client"` web modules. Nothing here writes anything: the web page
 * also persists corrections when a stored %-funded overshoots its ceiling;
 * this only displays the already-clamped, enforced values.
 */

type GroupWeightRow = RouterOutputs["reserves"]["groupWeights"]["list"][number];
type CategoryConfigRow =
  RouterOutputs["reserves"]["categoryConfig"]["list"][number];

/** Fixed order for the Emergency groups — same literal YNAB group names as
 * the web page's `EMERGENCY_GROUP_NAMES`. */
const EMERGENCY_GROUP_NAMES = [
  "Credit Card Payments",
  "Bills",
  "Funds",
  "Subscriptions",
  "Spending",
] as const;

interface PlanEntry {
  id: string;
  priorityRank: number;
  targetMilliunits: number;
  currentPoolMilliunits: number;
}

/** One ordered pass, highest priority first: each entry's ceiling is what's
 * left of the pool after every earlier entry took its own clamped share. */
function computePlanAllocation(
  entries: PlanEntry[],
  poolMilliunits: number,
): Map<string, { clampedPool: number; clampedPercent: number }> {
  const ordered = [...entries].sort((a, b) => a.priorityRank - b.priorityRank);
  const results = new Map<
    string,
    { clampedPool: number; clampedPercent: number }
  >();
  let remaining = Math.max(0, poolMilliunits);
  for (const entry of ordered) {
    const ceiling = Math.max(0, Math.min(entry.targetMilliunits, remaining));
    const clampedPool = Math.max(
      0,
      Math.min(entry.currentPoolMilliunits, ceiling),
    );
    results.set(entry.id, {
      clampedPool,
      clampedPercent:
        entry.targetMilliunits > 0
          ? (clampedPool / entry.targetMilliunits) * 100
          : 0,
    });
    remaining = Math.max(0, remaining - clampedPool);
  }
  return results;
}

export interface EmergencyRow {
  id: string;
  name: string;
  allocated: number;
  target: number;
  /** 0-100; a $0 target reads 100 ("0 of 0" is trivially fully funded). */
  fundedPercent: number;
}

export interface EmergencyGroup {
  id: string;
  name: string;
  pool: number;
  target: number;
  rows: EmergencyRow[];
}

export interface EmergencyPlan {
  emergencyTotal: number;
  totalTarget: number;
  totalAllocated: number;
  groups: EmergencyGroup[];
}

/** Null when the "Reserves" group or its "Emergency" category isn't in the
 * cached data (the web page shows a "not found" message in that case). */
export function computeEmergencyPlan(
  categoryGroups: CategoryGroup[],
  groupWeights: GroupWeightRow[],
  categoryConfig: CategoryConfigRow[],
  monthsFactor: number,
): EmergencyPlan | null {
  const emergencyCategory = categoryGroups
    .find((g) => !g.hidden && g.name === "Reserves")
    ?.categories.find((c) => c.name === "Emergency");
  if (!emergencyCategory) return null;
  const emergencyTotal = emergencyCategory.balance;

  const weightByGroupId = new Map(
    groupWeights.map((r) => [r.categoryGroupId, r]),
  );
  const configByCategoryId = new Map(
    categoryConfig.map((r) => [r.categoryId, r]),
  );
  const monthlyFor = (cat: Category): number =>
    configByCategoryId.get(cat.id)?.monthlyAmountMilliunits ??
    goalPeriodAmounts(cat)?.monthly ??
    0;

  // Pass 1: each visible group's raw figures from its stored config, groups
  // ordered by stored priority rank (falling back to the fixed name order).
  const rawGroups = EMERGENCY_GROUP_NAMES.map((name, fallbackIndex) => ({
    name,
    fallbackIndex,
    group: categoryGroups.find((g) => !g.hidden && g.name === name),
  }))
    .filter(
      (e): e is typeof e & { group: CategoryGroup } =>
        !!e.group && !weightByGroupId.get(e.group.id)?.hidden,
    )
    .sort(
      (a, b) =>
        (weightByGroupId.get(a.group.id)?.priorityRank ?? a.fallbackIndex) -
        (weightByGroupId.get(b.group.id)?.priorityRank ?? b.fallbackIndex),
    )
    .map(({ name, group }, groupPriorityRank) => {
      const rows = group.categories
        .filter((c) => !c.hidden && !configByCategoryId.get(c.id)?.hidden)
        .map((cat, fallbackIndex) => ({ cat, fallbackIndex }))
        .sort(
          (a, b) =>
            (configByCategoryId.get(a.cat.id)?.priorityRank ??
              a.fallbackIndex) -
            (configByCategoryId.get(b.cat.id)?.priorityRank ?? b.fallbackIndex),
        )
        .map(({ cat }, rowPriorityRank) => {
          const fundedPercent = Math.max(
            0,
            Math.min(100, configByCategoryId.get(cat.id)?.weightPercent ?? 0),
          );
          const target = monthlyFor(cat) * monthsFactor;
          return {
            cat,
            priorityRank: rowPriorityRank,
            target,
            pool: target * (fundedPercent / 100),
          };
        });
      const groupTarget = rows.reduce((s, r) => s + r.target, 0);
      const groupFundedPercent = Math.max(
        0,
        Math.min(100, weightByGroupId.get(group.id)?.weightPercent ?? 0),
      );
      return {
        name,
        id: group.id,
        priorityRank: groupPriorityRank,
        rows,
        groupTarget,
        groupPool: groupTarget * (groupFundedPercent / 100),
      };
    });

  // Pass 2: the group-level plan against the real Emergency balance.
  const groupPlan = computePlanAllocation(
    rawGroups.map((g) => ({
      id: g.id,
      priorityRank: g.priorityRank,
      targetMilliunits: g.groupTarget,
      currentPoolMilliunits: g.groupPool,
    })),
    emergencyTotal,
  );

  // Pass 3: each group's category-level plan against that group's *enforced*
  // pool.
  const groups: EmergencyGroup[] = rawGroups.map((g) => {
    const pool = groupPlan.get(g.id)?.clampedPool ?? 0;
    const categoryPlan = computePlanAllocation(
      g.rows.map((r) => ({
        id: r.cat.id,
        priorityRank: r.priorityRank,
        targetMilliunits: r.target,
        currentPoolMilliunits: r.pool,
      })),
      pool,
    );
    return {
      id: g.id,
      name: g.name,
      pool,
      target: g.groupTarget,
      rows: g.rows.map((r) => {
        const allocated = categoryPlan.get(r.cat.id)?.clampedPool ?? 0;
        return {
          id: r.cat.id,
          name: r.cat.name,
          allocated,
          target: r.target,
          fundedPercent: r.target > 0 ? (allocated / r.target) * 100 : 100,
        };
      }),
    };
  });

  return {
    emergencyTotal,
    totalTarget: groups.reduce((s, g) => s + g.target, 0),
    // The sum of each group's own enforced pool, not its categories' — same
    // as the web page's "Allocated" stat.
    totalAllocated: groups.reduce((s, g) => s + g.pool, 0),
    groups,
  };
}
