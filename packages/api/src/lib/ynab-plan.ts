import type { YnabClient } from "@coinsorter/ynab-client";

/**
 * Resolves which YNAB "plan" (what YNAB's own product UI still calls a
 * "budget" — see packages/ynab-client's header comment for why the API
 * itself now says "plan") to operate on.
 *
 * `YNAB_BUDGET_ID` is optional: if unset, we call `listPlans()` and use the
 * first result, warning if there's more than one so the user knows to pin it.
 */
export async function resolvePlanId(ynab: YnabClient): Promise<string> {
  const envPlanId = process.env.YNAB_BUDGET_ID;
  if (envPlanId) return envPlanId;

  const plans = await ynab.listPlans();
  if (plans.length === 0) {
    throw new Error("No YNAB plans/budgets are accessible with this token.");
  }
  if (plans.length > 1) {
    console.warn(
      `[ynab] Multiple plans found; defaulting to "${plans[0]?.name}". ` +
        "Set YNAB_BUDGET_ID to pin a specific one.",
    );
  }
  const first = plans[0];
  if (!first) throw new Error("No YNAB plans/budgets are accessible with this token.");
  return first.id;
}
