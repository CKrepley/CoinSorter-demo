import { db } from "@coinsorter/db/client";
import { LocalTestingCategoryGoalOverride, YnabApiCallLog } from "@coinsorter/db/schema";
import type { GoalType } from "@coinsorter/ynab-client";
import { createYnabClient } from "@coinsorter/ynab-client";

import { isLocalTestingEnabled } from "../lib/local-testing";
import { resolvePlanId } from "../lib/ynab-plan";
import type { CachedCategoryGoalFields } from "./ynab-cache";
import { getCachedCategories, patchCachedCategoryGoal } from "./ynab-cache";

export interface SetCategoryGoalTargetInput {
  categoryId: string;
  /** The category's own current goal type — `goal_type` is required by
   * YNAB's PATCH endpoint even though only the amount is actually being
   * changed here. Null (no existing goal) falls back to "NEED" so a fresh
   * goal can be created from a category that didn't have one. */
  goalType: GoalType | null;
  goalTargetMilliunits: number;
}

/**
 * "Local Testing" firewall path — used instead of a real PATCH whenever
 * `isLocalTestingEnabled()` is true. Upserts each input into
 * `LocalTestingCategoryGoalOverride` (keyed by categoryId) rather than
 * calling YNAB; `getCachedCategories()`'s overlay then layers these back
 * onto the cached snapshot so the UI reacts exactly as if the write had
 * gone through. Never touches `ynab_api_call_log` since no YNAB call was
 * made.
 */
async function simulateCategoryGoalTargets(inputs: SetCategoryGoalTargetInput[]) {
  const cached = await getCachedCategories();
  const categoriesById = new Map(
    (cached?.categoryGroups ?? []).flatMap((g) => g.categories.map((c) => [c.id, c] as const)),
  );

  const results: { categoryId: string; goalTarget: number | null }[] = [];
  for (const input of inputs) {
    const goalType = input.goalType ?? "NEED";
    await db
      .insert(LocalTestingCategoryGoalOverride)
      .values({
        categoryId: input.categoryId,
        categoryNameSnapshot: categoriesById.get(input.categoryId)?.name ?? input.categoryId,
        goalType,
        goalTarget: input.goalTargetMilliunits,
      })
      .onConflictDoUpdate({
        target: LocalTestingCategoryGoalOverride.categoryId,
        set: {
          categoryNameSnapshot: categoriesById.get(input.categoryId)?.name ?? input.categoryId,
          goalType,
          goalTarget: input.goalTargetMilliunits,
          simulatedAt: new Date(),
        },
      });
    results.push({ categoryId: input.categoryId, goalTarget: input.goalTargetMilliunits });
  }
  return results;
}

/**
 * REAL WRITE to the live YNAB budget — explicitly authorized by the user
 * (2026-09-12) for the Budget page's Budget Targets "Save" button. Only
 * `goal_target` is meaningfully changed here (per `updateCategoryGoal`'s
 * ground-truth findings, `goal_type` is required on the request but YNAB
 * ignores it on this budget anyway) — date/cadence/day are never touched.
 * Writes sequentially, one PATCH per category, to stay a good citizen of
 * YNAB's rate limit.
 *
 * **"Local Testing" firewall (2026-09-15)**: when the Settings menu's Local
 * Testing toggle is on, this diverts to `simulateCategoryGoalTargets` above
 * instead — no network call to YNAB happens at all. Any future real-write
 * service (an assignment/budget-delta write, a transaction write, etc.)
 * should check `isLocalTestingEnabled()` the same way before constructing an
 * `allowWrites: true` client.
 *
 * Also shared by the Schedule page's inline Target-cell edits (2026-09-16),
 * one category at a time instead of a batch. After a successful write, this
 * patches the cached category snapshot directly from YNAB's own PATCH
 * response (`patchCachedCategoryGoal`) instead of triggering a full
 * `refreshCategoriesCache` — the Schedule page can fire this once per field
 * blur, and a full refresh per edit would burn through YNAB's 200/hour cap
 * far faster than the Budget page's one-shot batch Save.
 *
 * The PATCH response's every goal field (not just `goalType`/`goalTarget`)
 * gets forwarded into the cache patch — YNAB recomputes `goalOverallLeft`
 * (and friends) server-side as soon as the target changes, and a by-date
 * goal's amortized amount (e.g. the Funds Day Transfer's computed split) is
 * derived from `goalOverallLeft`, not `goalTarget`, directly (see
 * `goalPeriodAmounts`). Only forwarding `goalTarget` left that figure stale
 * until the next explicit "Refresh from YNAB" even though the edit itself
 * had already gone through.
 */
export async function setCategoryGoalTargets(inputs: SetCategoryGoalTargetInput[]) {
  if (await isLocalTestingEnabled()) {
    return simulateCategoryGoalTargets(inputs);
  }

  const ynabPat = process.env.YNAB_PAT;
  if (!ynabPat) throw new Error("Missing YNAB_PAT environment variable");

  const ynab = createYnabClient({
    personalAccessToken: ynabPat,
    allowWrites: true,
    onCall: async (endpoint) => {
      await db.insert(YnabApiCallLog).values({ endpoint, triggeredBy: "manual" });
    },
  });

  const planId = await resolvePlanId(ynab);

  const results: { categoryId: string; goalTarget: number | null }[] = [];
  const cacheUpdates: (CachedCategoryGoalFields & { categoryId: string })[] = [];
  for (const input of inputs) {
    const { category } = await ynab.updateCategoryGoal(planId, input.categoryId, {
      goalType: input.goalType ?? "NEED",
      goalTarget: input.goalTargetMilliunits,
    });
    results.push({ categoryId: category.id, goalTarget: category.goalTarget });
    cacheUpdates.push({
      categoryId: category.id,
      goalType: category.goalType,
      goalCadence: category.goalCadence,
      goalCadenceFrequency: category.goalCadenceFrequency,
      goalTarget: category.goalTarget,
      goalTargetMonth: category.goalTargetMonth,
      goalPercentageComplete: category.goalPercentageComplete,
      goalMonthsToBudget: category.goalMonthsToBudget,
      goalUnderFunded: category.goalUnderFunded,
      goalOverallFunded: category.goalOverallFunded,
      goalOverallLeft: category.goalOverallLeft,
    });
  }
  await patchCachedCategoryGoal(cacheUpdates);
  return results;
}
