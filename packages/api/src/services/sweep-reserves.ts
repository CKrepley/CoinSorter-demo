import type { SweepSplit } from "@coinsorter/db/schema";

import { getCachedCategories } from "./ynab-cache";

/**
 * Each Sweep Budgets split carves this share of the swept amount off into the
 * Reserves group's Emergency and Retirement categories (split evenly between
 * the two) instead of sending all of it to Savings. A code constant, not a
 * setting — changing it needs no migration, and it only ever affects sweeps
 * logged afterwards (earlier entries store what actually happened).
 */
export const SWEEP_RESERVE_PERCENT = 20;

const RESERVES_GROUP_NAME = "Reserves";
/** In this order: the first gets the rounded half, the second the remainder. */
export const RESERVE_CATEGORY_NAMES = ["Emergency", "Retirement"] as const;

/** YNAB amounts are milliunits; a cent is 10 of them. Keep every leg a whole number of cents. */
const roundToCents = (milliunits: number) => Math.round(milliunits / 10) * 10;

export interface ReserveTarget {
  id: string;
  name: string;
  balanceMilliunits: number;
}

/**
 * Finds the Emergency and Retirement categories in the cached "Reserves"
 * group (reads the DB cache only — never calls YNAB). Throws instead of
 * returning a partial answer: a sweep that silently skipped the reserve cut
 * would send 100% to Savings, which is not what was asked for.
 */
export async function resolveReserveTargets(): Promise<ReserveTarget[]> {
  const snapshot = await getCachedCategories();
  const group = snapshot?.categoryGroups.find((g) => !g.hidden && g.name.trim() === RESERVES_GROUP_NAME);
  const targets: ReserveTarget[] = [];
  for (const name of RESERVE_CATEGORY_NAMES) {
    const category = group?.categories.find((c) => !c.hidden && c.name.trim() === name);
    if (!category) {
      throw new Error(
        `Sweep Budgets moves ${SWEEP_RESERVE_PERCENT}% of each sweep into the "${RESERVE_CATEGORY_NAMES.join('" and "')}" categories of the "${RESERVES_GROUP_NAME}" YNAB group, but "${name}" wasn't found in the cached categories. Refresh from YNAB, or fix the category name.`,
      );
    }
    targets.push({ id: category.id, name: category.name, balanceMilliunits: category.balance });
  }
  return targets;
}

/** What a split's Reserves allocations add up to (0 for any entry logged before the cut existed). */
export function reserveTotalOf(split: Pick<SweepSplit, "reserveAllocations">): number {
  return (split.reserveAllocations ?? []).reduce((sum, a) => sum + a.amountMilliunits, 0);
}

/** What Savings actually gains from this split: the swept amount minus its Reserves cut. */
export function savingsAmountOf(split: Pick<SweepSplit, "amountMilliunits" | "reserveAllocations">): number {
  return split.amountMilliunits - reserveTotalOf(split);
}

/**
 * Applies the reserve cut to freshly computed splits: each split's cut is
 * SWEEP_RESERVE_PERCENT of its swept amount, divided between the targets, and
 * its `balanceAfterMilliunits` is recomputed to the Savings balance after
 * only its Savings share. Any `reserveAllocations` already on the input is
 * discarded and recomputed — the server is the only source of truth for it.
 */
export function withReserveAllocations(splits: SweepSplit[], targets: ReserveTarget[]): SweepSplit[] {
  return splits.map((input) => {
    const { reserveAllocations: _discarded, ...split } = input;
    const cut = roundToCents((split.amountMilliunits * SWEEP_RESERVE_PERCENT) / 100);
    if (cut <= 0) return { ...split, balanceAfterMilliunits: split.balanceBeforeMilliunits + split.amountMilliunits };

    const first = roundToCents(cut / targets.length);
    const reserveAllocations = targets
      .map((target, i) => ({
        categoryId: target.id,
        categoryName: target.name,
        balanceBeforeMilliunits: target.balanceMilliunits,
        amountMilliunits: i === 0 ? first : i === targets.length - 1 ? cut - first : first,
      }))
      .filter((a) => a.amountMilliunits > 0);

    return {
      ...split,
      reserveAllocations,
      balanceAfterMilliunits: split.balanceBeforeMilliunits + split.amountMilliunits - cut,
    };
  });
}
