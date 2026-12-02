import { eq } from "drizzle-orm";

import type { DistributionSubmission } from "@coinsorter/validators";
import { db } from "@coinsorter/db/client";
import {
  DistributionHistory,
  DistributionSplit,
  PaycheckRuleMatch,
  YnabApiCallLog,
} from "@coinsorter/db/schema";
import { createYnabClient } from "@coinsorter/ynab-client";

import { applySplitsSequentially } from "../lib/apply-splits-sequentially";
import { isLocalTestingEnabled } from "../lib/local-testing";
import { resolvePlanId } from "../lib/ynab-plan";

/**
 * "Processed - YYYYMMDDHHSSA" — Year, Month, Day, 12-hour Hour, Second, then
 * AM/PM, all zero-padded except the meridian. This is the memo we WOULD
 * write to the real YNAB transaction if that were ever in scope — it isn't
 * (see PLAN.md: YNAB's transaction data stays read-only regardless of the
 * "Local Testing" firewall, which only covers category/budget writes) — so
 * it's only ever stored on our own `PaycheckRuleMatch` row.
 */
function formatProcessedMemo(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const hours24 = date.getHours();
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const meridian = hours24 >= 12 ? "PM" : "AM";
  return `Processed - ${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}${pad(hours12)}${pad(date.getSeconds())}${meridian}`;
}

function ynabApiCallLogger(triggeredBy: "manual" = "manual") {
  return async (endpoint: string) => {
    await db.insert(YnabApiCallLog).values({ endpoint, triggeredBy });
  };
}

/**
 * Applies a matched paycheck's split across YNAB categories. Diverts through
 * the "Local Testing" firewall (see `packages/api/src/lib/local-testing.ts`):
 * when on, this only ever logs the submission to `distribution_history`/
 * `distribution_split` with status "previewed" — no `applyCategoryBudgetDelta`
 * call. When off, it does the same logging AND performs one real
 * `applyCategoryBudgetDelta` PATCH per split, sequentially, stopping at the
 * first failure so a partial application is never silently reported as
 * complete (see `DistributionSplit.applied`/`appliedError`).
 */
export async function applyDistribution(input: DistributionSubmission) {
  const match = await db.query.PaycheckRuleMatch.findFirst({
    where: eq(PaycheckRuleMatch.id, input.paycheckRuleMatchId),
  });
  if (!match) throw new Error("Paycheck rule match not found");

  const ynabPat = process.env.YNAB_PAT;
  if (!ynabPat) throw new Error("Missing YNAB_PAT environment variable");

  const localTesting = await isLocalTestingEnabled();

  const ynab = createYnabClient({
    personalAccessToken: ynabPat,
    allowWrites: !localTesting,
    onCall: ynabApiCallLogger(),
  });

  const planId = await resolvePlanId(ynab);
  const month = await ynab.getMonth(planId, "current");

  const [historyRow] = await db
    .insert(DistributionHistory)
    .values({
      paycheckRuleMatchId: match.id,
      ynabBudgetId: planId,
      ynabMonth: month.month,
      totalAmountMilliunits: input.totalAmountMilliunits,
      status: localTesting ? "previewed" : "applying",
    })
    .returning();
  if (!historyRow) throw new Error("Failed to create distribution_history row");

  const splitRows = await db
    .insert(DistributionSplit)
    .values(
      input.splits.map((s) => ({
        distributionHistoryId: historyRow.id,
        ynabCategoryId: s.ynabCategoryId,
        ynabCategoryGroupId: s.ynabCategoryGroupId,
        categoryNameSnapshot: s.categoryNameSnapshot,
        amountMilliunits: s.amountMilliunits,
        balanceBeforeMilliunits: s.balanceBeforeMilliunits,
        balanceAfterMilliunits: s.balanceAfterMilliunits,
      })),
    )
    .returning();

  if (localTesting) {
    await db
      .update(PaycheckRuleMatch)
      .set({ status: "previewed", processedMemo: formatProcessedMemo(new Date()) })
      .where(eq(PaycheckRuleMatch.id, match.id));
    return { distributionHistoryId: historyRow.id };
  }

  const result = await applySplitsSequentially(splitRows, async (split) => {
    try {
      await ynab.applyCategoryBudgetDelta(planId, month.month, split.ynabCategoryId, split.amountMilliunits);
      await db.update(DistributionSplit).set({ applied: true }).where(eq(DistributionSplit.id, split.id));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await db.update(DistributionSplit).set({ appliedError: message }).where(eq(DistributionSplit.id, split.id));
      throw err;
    }
  });

  if (result.failedAt == null) {
    await db
      .update(DistributionHistory)
      .set({ status: "applied", appliedAt: new Date() })
      .where(eq(DistributionHistory.id, historyRow.id));
    await db
      .update(PaycheckRuleMatch)
      .set({ status: "distributed", processedMemo: formatProcessedMemo(new Date()) })
      .where(eq(PaycheckRuleMatch.id, match.id));
  } else {
    await db
      .update(DistributionHistory)
      .set({ status: "failed", failureReason: result.error })
      .where(eq(DistributionHistory.id, historyRow.id));
    await db.update(PaycheckRuleMatch).set({ status: "error" }).where(eq(PaycheckRuleMatch.id, match.id));
  }

  return { distributionHistoryId: historyRow.id };
}

/**
 * Undoes a distribution from the Distribution Log. For a "previewed" entry
 * (Local Testing was on when it applied), this is purely a local bookkeeping
 * correction, same as always. For an "applied"/"failed" entry (a real write
 * happened, fully or partially), this issues the opposite real
 * `applyCategoryBudgetDelta` PATCH for every split that actually succeeded
 * — never for one that didn't — so the real YNAB budget and the local record
 * stay in sync. If that real undo itself fails partway, the row is marked
 * "reverse_failed" (never silently "reversed") and the match is left as-is,
 * since the underlying real distribution wasn't actually undone.
 */
export async function reverseDistribution(distributionHistoryId: string) {
  const history = await db.query.DistributionHistory.findFirst({
    where: eq(DistributionHistory.id, distributionHistoryId),
  });
  if (!history) throw new Error("Distribution history not found");

  if (history.status === "previewed") {
    await db
      .update(DistributionHistory)
      .set({ status: "reversed", reversedAt: new Date() })
      .where(eq(DistributionHistory.id, history.id));
    await db
      .update(PaycheckRuleMatch)
      .set({ status: "matched", processedMemo: null })
      .where(eq(PaycheckRuleMatch.id, history.paycheckRuleMatchId));
    return { distributionHistoryId: history.id };
  }

  if (!["applied", "failed", "applying"].includes(history.status)) {
    throw new Error(`Can't reverse a distribution with status "${history.status}".`);
  }

  const ynabPat = process.env.YNAB_PAT;
  if (!ynabPat) throw new Error("Missing YNAB_PAT environment variable");

  const ynab = createYnabClient({
    personalAccessToken: ynabPat,
    allowWrites: true,
    onCall: ynabApiCallLogger(),
  });
  const planId = await resolvePlanId(ynab);

  const allSplits = await db.query.DistributionSplit.findMany({
    where: eq(DistributionSplit.distributionHistoryId, history.id),
  });
  const appliedSplits = allSplits.filter((s) => s.applied);

  const result = await applySplitsSequentially(appliedSplits, async (split) => {
    try {
      await ynab.applyCategoryBudgetDelta(planId, history.ynabMonth, split.ynabCategoryId, -split.amountMilliunits);
      await db.update(DistributionSplit).set({ applied: false }).where(eq(DistributionSplit.id, split.id));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await db.update(DistributionSplit).set({ appliedError: message }).where(eq(DistributionSplit.id, split.id));
      throw err;
    }
  });

  if (result.failedAt == null) {
    await db
      .update(DistributionHistory)
      .set({ status: "reversed", reversedAt: new Date() })
      .where(eq(DistributionHistory.id, history.id));
    await db
      .update(PaycheckRuleMatch)
      .set({ status: "matched", processedMemo: null })
      .where(eq(PaycheckRuleMatch.id, history.paycheckRuleMatchId));
  } else {
    await db
      .update(DistributionHistory)
      .set({ status: "reverse_failed", failureReason: result.error })
      .where(eq(DistributionHistory.id, history.id));
  }

  return { distributionHistoryId: history.id };
}

/**
 * TESTING ONLY — hard-deletes a `distribution_history` row (its splits go
 * with it via cascade) instead of just marking it "reversed". Refuses unless
 * the row is "previewed" or "reversed" — an "applied"/"failed"/
 * "reverse_failed" row is the only record that real money moved (or partially
 * moved) in YNAB and must not be destroyable without first dealing with that
 * (see the schema-file comment on `DistributionHistory`).
 */
export async function deleteDistribution(distributionHistoryId: string) {
  const history = await db.query.DistributionHistory.findFirst({
    where: eq(DistributionHistory.id, distributionHistoryId),
  });
  if (!history) throw new Error("Distribution history not found");
  if (!["previewed", "reversed"].includes(history.status)) {
    throw new Error(
      `Can't delete a distribution with status "${history.status}" — reverse it first.`,
    );
  }

  await db.delete(DistributionHistory).where(eq(DistributionHistory.id, history.id));

  await db
    .update(PaycheckRuleMatch)
    .set({ status: "matched", processedMemo: null })
    .where(eq(PaycheckRuleMatch.id, history.paycheckRuleMatchId));

  return { distributionHistoryId: history.id };
}
