import { db } from "@coinsorter/db/client";
import { YnabApiCallLog } from "@coinsorter/db/schema";
import { createYnabClient } from "@coinsorter/ynab-client";

import { resolvePlanId } from "../lib/ynab-plan";

const SPENDING_GROUP_NAME = "Spending";
const MISCELLANEOUS_CATEGORY_NAME = "Miscellaneous";
const TEST_ASSIGN_AMOUNT_MILLIUNITS = 1000; // $1

/**
 * REAL WRITE to the live YNAB budget — explicitly authorized by the user
 * (2026-09-02) as a one-off proof that `applyCategoryBudgetDelta` executes
 * end to end. Moves $1 out of Ready to Assign into Spending > Miscellaneous,
 * triggered only by the /test page's dedicated button.
 *
 * Do NOT copy this `allowWrites: true` pattern into any other feature — the
 * standing policy is YNAB stays read-only unless the user gives the same
 * kind of explicit, in-the-moment go-ahead. See distribution.ts/
 * direct-distribution.ts, which deliberately stop short of this call.
 */
export async function testAssignDollarToMiscellaneous() {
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
  const [categoryGroups, month] = await Promise.all([
    ynab.getCategories(planId),
    ynab.getMonth(planId, "current"),
  ]);

  const group = categoryGroups.find((g) => g.name === SPENDING_GROUP_NAME);
  const category = group?.categories.find(
    (c) => c.name === MISCELLANEOUS_CATEGORY_NAME,
  );
  if (!category) {
    throw new Error(
      `Could not find "${MISCELLANEOUS_CATEGORY_NAME}" under "${SPENDING_GROUP_NAME}" in the live YNAB categories.`,
    );
  }

  const { newBudgeted } = await ynab.applyCategoryBudgetDelta(
    planId,
    month.month,
    category.id,
    TEST_ASSIGN_AMOUNT_MILLIUNITS,
  );

  return {
    categoryId: category.id,
    categoryName: category.name,
    groupName: SPENDING_GROUP_NAME,
    month: month.month,
    newBudgeted,
  };
}
