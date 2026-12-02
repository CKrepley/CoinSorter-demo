import { eq, inArray } from "drizzle-orm";

import { db } from "@coinsorter/db/client";
import type { CachedCategory, CachedCategoryGroup } from "@coinsorter/db/schema";
import {
  DirectDistribution,
  DirectDistributionSplit,
  DistributionHistory,
  DistributionSplit,
  SweepHistory,
  TransferHistory,
  YnabApiCallLog,
  YnabCategoryCache,
} from "@coinsorter/db/schema";
import { createYnabClient } from "@coinsorter/ynab-client";

import { isLocalTestingEnabled } from "../lib/local-testing";
import { resolvePlanId } from "../lib/ynab-plan";

export interface CategoryCacheSnapshot {
  categoryGroups: CachedCategoryGroup[];
  toBeBudgeted: number;
  fetchedAt: Date;
}

/**
 * DEV-ONLY DISPLAY SIMULATION — per the standing read-only constraint (see
 * PLAN.md), nothing here ever writes to real YNAB, so none of these actions'
 * category amounts ever actually land in the numbers YNAB reports. This
 * layers together every still-"previewed" (not reversed) split from all four
 * local-only actions — paycheck distribution, direct distribution, Funds Day
 * Transfer, and Sweep Budgets — grouped by category, so `getCachedCategories`
 * below can apply it on top of the last real fetch. That's what makes each
 * action's "Log Preview" *actually move* the local numbers (Home page,
 * category grids, wiring diagrams) the way a real YNAB write would, and what
 * makes "Reverse" *actually undo* it — a reversed row's status is no longer
 * "previewed", so it simply drops out of this sum on the next read. Computed
 * fresh on every read, never persisted onto the `ynab_category_cache` row
 * itself, so a real "Refresh from YNAB" and this overlay never fight over the
 * same storage.
 *
 * Distribution/direct-distribution assign money *from* Ready to Assign into
 * one category, so their total also comes off `toBeBudgeted` (`rtaTotal`
 * below). Transfer and Sweep instead *move* money between
 * two categories that already have their own budgeted amounts —
 * Funds→Spending and Spending→Savings respectively — so they only shift the
 * two categories' own budgeted/balance and leave `toBeBudgeted` untouched.
 */
async function getLocalDistributionOverlay(): Promise<{
  byCategoryId: Map<string, number>;
  rtaTotal: number;
}> {
  const [ruleHistory, directHistory, transferHistory, sweepHistory] = await Promise.all([
    db.query.DistributionHistory.findMany({
      where: eq(DistributionHistory.status, "previewed"),
    }),
    db.query.DirectDistribution.findMany({
      where: eq(DirectDistribution.status, "previewed"),
    }),
    db.query.TransferHistory.findMany({
      where: eq(TransferHistory.status, "previewed"),
    }),
    db.query.SweepHistory.findMany({
      where: eq(SweepHistory.status, "previewed"),
    }),
  ]);

  const ruleHistoryIds = ruleHistory.map((h) => h.id);
  const directHistoryIds = directHistory.map((h) => h.id);

  const [ruleSplits, directSplits] = await Promise.all([
    ruleHistoryIds.length
      ? db.query.DistributionSplit.findMany({
          where: inArray(DistributionSplit.distributionHistoryId, ruleHistoryIds),
        })
      : Promise.resolve([]),
    directHistoryIds.length
      ? db.query.DirectDistributionSplit.findMany({
          where: inArray(DirectDistributionSplit.directDistributionId, directHistoryIds),
        })
      : Promise.resolve([]),
  ]);

  const byCategoryId = new Map<string, number>();
  const addDelta = (categoryId: string, delta: number) => {
    byCategoryId.set(categoryId, (byCategoryId.get(categoryId) ?? 0) + delta);
  };

  let rtaTotal = 0;
  for (const split of [...ruleSplits, ...directSplits]) {
    addDelta(split.ynabCategoryId, split.amountMilliunits);
    rtaTotal += split.amountMilliunits;
  }

  for (const history of transferHistory) {
    for (const split of history.splits) {
      addDelta(split.fundsCategoryId, -split.amountMilliunits);
      addDelta(split.spendingCategoryId, split.amountMilliunits);
    }
  }

  for (const history of sweepHistory) {
    for (const split of history.splits) {
      addDelta(split.spendingCategoryId, -split.amountMilliunits);
      addDelta(split.savingsCategoryId, split.amountMilliunits);
    }
  }

  return { byCategoryId, rtaTotal };
}

/**
 * Simulated goal writes made while "Local Testing" was on (see
 * `set-category-goal-targets.ts`'s `simulateCategoryGoalTargets`), keyed by
 * categoryId. Only read here while Local Testing is CURRENTLY on — see the
 * schema-file comment on `LocalTestingCategoryGoalOverride` for why turning
 * the toggle back off reverts to the real cached values instead of leaving
 * simulated goals visible.
 */
async function getLocalTestingGoalOverlay(): Promise<
  Map<string, { goalType: string | null; goalTarget: number }>
> {
  if (!(await isLocalTestingEnabled())) return new Map();

  const rows = await db.query.LocalTestingCategoryGoalOverride.findMany();
  return new Map(rows.map((r) => [r.categoryId, { goalType: r.goalType, goalTarget: r.goalTarget }]));
}

/**
 * Reads the cached YNAB category snapshot — never calls YNAB. This is the
 * ONLY way category data reaches the UI; the live YNAB call only happens
 * inside `refreshCategoriesCache`, either via an explicit "Refresh" click or
 * `refreshYnabCacheIfDue`'s (ynab-auto-refresh.ts) hourly opportunistic
 * trigger. See HANDOFF.md: YNAB's rate limit is 200 calls/hour and a 429 bans
 * the token for an hour — the opportunistic trigger respects the same
 * rolling-hour safety margin `runPaycheckCheck` uses, and fires at most once
 * an hour regardless, so this still isn't page-load polling.
 *
 * Layers `getLocalDistributionOverlay` on top of the raw cached snapshot —
 * see its doc comment — so a category touched by a previewed distribution,
 * direct distribution, Funds Day Transfer, or Sweep Budgets
 * shows the resulting bump/reduction in "Assigned"/"Balance" (and Ready to Assign
 * shrinks for the two RTA-sourced actions), even though nothing was actually
 * written to YNAB. Also layers `getLocalTestingGoalOverlay` so a goal saved
 * while the "Local Testing" firewall was on shows its simulated
 * goalType/goalTarget instead of the real cached one.
 */
export async function getCachedCategories(): Promise<CategoryCacheSnapshot | null> {
  const row = await db.query.YnabCategoryCache.findFirst();
  if (!row) return null;

  const [overlay, goalOverlay] = await Promise.all([
    getLocalDistributionOverlay(),
    getLocalTestingGoalOverlay(),
  ]);

  if (overlay.byCategoryId.size === 0 && goalOverlay.size === 0) {
    return {
      categoryGroups: row.categoryGroups,
      toBeBudgeted: row.toBeBudgeted,
      fetchedAt: row.fetchedAt,
    };
  }

  const categoryGroups = row.categoryGroups.map((group) => ({
    ...group,
    categories: group.categories.map((category) => {
      const delta = overlay.byCategoryId.get(category.id);
      const goal = goalOverlay.get(category.id);
      if (!delta && !goal) return category;
      return {
        ...category,
        ...(delta ? { budgeted: category.budgeted + delta, balance: category.balance + delta } : {}),
        ...(goal
          ? { goalType: goal.goalType as CachedCategory["goalType"], goalTarget: goal.goalTarget }
          : {}),
      };
    }),
  }));

  return {
    categoryGroups,
    toBeBudgeted: row.toBeBudgeted - overlay.rtaTotal,
    fetchedAt: row.fetchedAt,
  };
}

/**
 * Calls YNAB (2 requests: categories + current month) and overwrites the
 * singleton cache row. The only code path in the app that fetches category
 * data live — called either in direct response to a user clicking "Refresh"
 * (`triggeredBy: "manual"`, the default) or by `refreshYnabCacheIfDue`'s
 * (ynab-auto-refresh.ts) hourly opportunistic check (`"opportunistic"`).
 */
export async function refreshCategoriesCache(
  triggeredBy: "manual" | "opportunistic" = "manual",
): Promise<CategoryCacheSnapshot> {
  const ynabPat = process.env.YNAB_PAT;
  if (!ynabPat) throw new Error("Missing YNAB_PAT environment variable");

  const ynab = createYnabClient({
    personalAccessToken: ynabPat,
    onCall: async (endpoint) => {
      await db.insert(YnabApiCallLog).values({ endpoint, triggeredBy });
    },
  });

  const planId = await resolvePlanId(ynab);
  const [categoryGroups, month] = await Promise.all([
    ynab.getCategories(planId),
    ynab.getMonth(planId, "current"),
  ]);

  const fetchedAt = new Date();
  const existing = await db.query.YnabCategoryCache.findFirst();
  if (existing) {
    await db
      .update(YnabCategoryCache)
      .set({ categoryGroups, toBeBudgeted: month.toBeBudgeted, fetchedAt })
      .where(eq(YnabCategoryCache.id, existing.id));
  } else {
    await db
      .insert(YnabCategoryCache)
      .values({ categoryGroups, toBeBudgeted: month.toBeBudgeted, fetchedAt });
  }

  return { categoryGroups, toBeBudgeted: month.toBeBudgeted, fetchedAt };
}

/** Every `CachedCategory` field that YNAB's goal PATCH response can change. */
export type CachedCategoryGoalFields = Pick<
  CachedCategory,
  | "goalType"
  | "goalCadence"
  | "goalCadenceFrequency"
  | "goalTarget"
  | "goalTargetMonth"
  | "goalPercentageComplete"
  | "goalMonthsToBudget"
  | "goalUnderFunded"
  | "goalOverallFunded"
  | "goalOverallLeft"
>;

/**
 * Patches the goal fields of one or more already-cached categories in
 * place, from values a real YNAB write already returned — used by
 * `setCategoryGoalTargets` so a real-write caller doesn't have to burn
 * another rate-limited `refreshCategoriesCache` round trip (2 YNAB requests)
 * just to reflect a PATCH response the app already has. A no-op if the cache
 * hasn't been populated yet (nothing to patch — the next explicit "Refresh"
 * will pull the real values in fresh).
 *
 * Patches every goal-related field the response returns, not just
 * `goalType`/`goalTarget` — `goalOverallLeft` in particular is what
 * `goalPeriodAmounts` amortizes a by-date goal against (e.g. the Funds Day
 * Transfer's computed amount), so leaving it un-patched made a by-date
 * goal's transfer amount go stale the moment its target changed, even
 * though `goalTarget` itself looked current.
 */
export async function patchCachedCategoryGoal(
  updates: (CachedCategoryGoalFields & { categoryId: string })[],
): Promise<void> {
  const existing = await db.query.YnabCategoryCache.findFirst();
  if (!existing) return;

  const byId = new Map(updates.map((u) => [u.categoryId, u] as const));
  const categoryGroups = existing.categoryGroups.map((group) => ({
    ...group,
    categories: group.categories.map((category) => {
      const update = byId.get(category.id);
      if (!update) return category;
      const { categoryId: _categoryId, ...fields } = update;
      return { ...category, ...fields };
    }),
  }));

  await db
    .update(YnabCategoryCache)
    .set({ categoryGroups })
    .where(eq(YnabCategoryCache.id, existing.id));
}
