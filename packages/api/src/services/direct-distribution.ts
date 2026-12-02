import { eq } from "drizzle-orm";

import type { DirectDistributionSubmission } from "@coinsorter/validators";
import { db } from "@coinsorter/db/client";
import {
  DirectDistribution,
  DirectDistributionSplit,
  YnabApiCallLog,
} from "@coinsorter/db/schema";
import { createYnabClient } from "@coinsorter/ynab-client";

import { applySplitsSequentially } from "../lib/apply-splits-sequentially";
import { isLocalTestingEnabled } from "../lib/local-testing";
import { resolvePlanId } from "../lib/ynab-plan";

function ynabApiCallLogger() {
  return async (endpoint: string) => {
    await db.insert(YnabApiCallLog).values({ endpoint, triggeredBy: "manual" });
  };
}

/**
 * Applies a direct "Ready to Assign" split. Mirrors `applyDistribution` in
 * distribution.ts, but for a `DirectDistribution` row instead of a
 * `PaycheckRuleMatch` — see the schema-file comment on `DirectDistribution`
 * for why these are deliberately separate. Diverts through the "Local
 * Testing" firewall the same way: previewed-only when on, one real
 * `applyCategoryBudgetDelta` PATCH per split (sequential, stop-on-first-
 * failure) when off.
 */
export async function applyDirectDistribution(input: DirectDistributionSubmission) {
  const direct = await db.query.DirectDistribution.findFirst({
    where: eq(DirectDistribution.id, input.directDistributionId),
  });
  if (!direct) throw new Error("Direct distribution not found");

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

  const splitRows = await db
    .insert(DirectDistributionSplit)
    .values(
      input.splits.map((s) => ({
        directDistributionId: direct.id,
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
      .update(DirectDistribution)
      .set({ status: "previewed", ynabMonth: month.month })
      .where(eq(DirectDistribution.id, direct.id));
    return { directDistributionId: direct.id };
  }

  await db
    .update(DirectDistribution)
    .set({ status: "applying", ynabMonth: month.month })
    .where(eq(DirectDistribution.id, direct.id));

  const result = await applySplitsSequentially(splitRows, async (split) => {
    try {
      await ynab.applyCategoryBudgetDelta(planId, month.month, split.ynabCategoryId, split.amountMilliunits);
      await db.update(DirectDistributionSplit).set({ applied: true }).where(eq(DirectDistributionSplit.id, split.id));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await db
        .update(DirectDistributionSplit)
        .set({ appliedError: message })
        .where(eq(DirectDistributionSplit.id, split.id));
      throw err;
    }
  });

  if (result.failedAt == null) {
    await db
      .update(DirectDistribution)
      .set({ status: "applied", appliedAt: new Date() })
      .where(eq(DirectDistribution.id, direct.id));
  } else {
    await db
      .update(DirectDistribution)
      .set({ status: "failed", failureReason: result.error })
      .where(eq(DirectDistribution.id, direct.id));
  }

  return { directDistributionId: direct.id };
}

/**
 * Undoes a direct distribution from the Distribution Log. Mirrors
 * `reverseDistribution` in distribution.ts: a "previewed" entry is a local-
 * only correction; an "applied"/"failed" entry gets its actually-applied
 * splits' real writes reversed for real, and a partial failure there lands
 * on "reverse_failed" rather than being silently marked "reversed". Per the
 * schema-file comment on `DirectDistribution`, this never reopens the source
 * transaction for redistribution either way — it just corrects the record.
 */
export async function reverseDirectDistribution(directDistributionId: string) {
  const direct = await db.query.DirectDistribution.findFirst({
    where: eq(DirectDistribution.id, directDistributionId),
  });
  if (!direct) throw new Error("Direct distribution not found");

  if (direct.status === "previewed") {
    await db
      .update(DirectDistribution)
      .set({ status: "reversed", reversedAt: new Date() })
      .where(eq(DirectDistribution.id, direct.id));
    return { directDistributionId: direct.id };
  }

  if (!["applied", "failed", "applying"].includes(direct.status)) {
    throw new Error(`Can't reverse a direct distribution with status "${direct.status}".`);
  }
  const ynabMonth = direct.ynabMonth;
  if (!ynabMonth) {
    throw new Error("Direct distribution has no recorded YNAB month to reverse against.");
  }

  const ynabPat = process.env.YNAB_PAT;
  if (!ynabPat) throw new Error("Missing YNAB_PAT environment variable");

  const ynab = createYnabClient({
    personalAccessToken: ynabPat,
    allowWrites: true,
    onCall: ynabApiCallLogger(),
  });
  const planId = await resolvePlanId(ynab);

  const allSplits = await db.query.DirectDistributionSplit.findMany({
    where: eq(DirectDistributionSplit.directDistributionId, direct.id),
  });
  const appliedSplits = allSplits.filter((s) => s.applied);

  const result = await applySplitsSequentially(appliedSplits, async (split) => {
    try {
      await ynab.applyCategoryBudgetDelta(planId, ynabMonth, split.ynabCategoryId, -split.amountMilliunits);
      await db.update(DirectDistributionSplit).set({ applied: false }).where(eq(DirectDistributionSplit.id, split.id));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await db
        .update(DirectDistributionSplit)
        .set({ appliedError: message })
        .where(eq(DirectDistributionSplit.id, split.id));
      throw err;
    }
  });

  if (result.failedAt == null) {
    await db
      .update(DirectDistribution)
      .set({ status: "reversed", reversedAt: new Date() })
      .where(eq(DirectDistribution.id, direct.id));
  } else {
    await db
      .update(DirectDistribution)
      .set({ status: "reverse_failed", failureReason: result.error })
      .where(eq(DirectDistribution.id, direct.id));
  }

  return { directDistributionId: direct.id };
}

/**
 * TESTING ONLY — hard-deletes a `direct_distribution` row (its splits go
 * with it via cascade) instead of just marking it "reversed". Refuses unless
 * the row is "previewed" or "reversed" — same reasoning as
 * `deleteDistribution` in distribution.ts.
 */
export async function deleteDirectDistribution(directDistributionId: string) {
  const direct = await db.query.DirectDistribution.findFirst({
    where: eq(DirectDistribution.id, directDistributionId),
  });
  if (!direct) throw new Error("Direct distribution not found");
  if (!["previewed", "reversed"].includes(direct.status)) {
    throw new Error(
      `Can't delete a direct distribution with status "${direct.status}" — reverse it first.`,
    );
  }

  await db.delete(DirectDistribution).where(eq(DirectDistribution.id, direct.id));

  return { directDistributionId: direct.id };
}
