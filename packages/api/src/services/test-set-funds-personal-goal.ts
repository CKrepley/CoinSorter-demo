import { db } from "@coinsorter/db/client";
import { YnabApiCallLog } from "@coinsorter/db/schema";
import type { GoalType } from "@coinsorter/ynab-client";
import { createYnabClient } from "@coinsorter/ynab-client";

import { resolvePlanId } from "../lib/ynab-plan";

const FUNDS_GROUP_NAME = "Funds";
const PERSONAL_CATEGORY_NAME = "Personal";

export interface TestSetFundsPersonalGoalInput {
  goalType: GoalType;
  goalTarget?: number | null;
  goalTargetDate?: string | null;
  goalCadence?: number | null;
  goalCadenceFrequency?: number | null;
  goalDay?: number | null;
}

/**
 * Fills in the goal_cadence/goal_cadence_frequency/goal_day/goal_target_date
 * combination each goal type actually needs. Two YNAB gotchas learned the
 * hard way (2026-09-11/12):
 * 1. Leaving goal_cadence `null` on a TBD goal does NOT mean "no cadence" —
 *    it silently defaults to a monthly recurrence, turning a "$100 by 9/12"
 *    TBD goal into a "$100 every month" one. TB/TBD are one-time targets, so
 *    they need cadence explicitly forced to 0; MF is inherently monthly, so
 *    it needs cadence forced to 1/1.
 * 2. `goal_target_month` (what this used to send) is a DEPRECATED, read-only
 *    field per YNAB's OpenAPI spec — the write schema (`SaveCategory`) only
 *    accepts `goal_target_date`. Sending the old field name carried the
 *    target amount through but silently dropped the date every time.
 * Only NEED exposes a real choice: a target date makes it a one-time goal
 * (cadence 0, same as TBD), otherwise it recurs on the given cadence.
 *
 * GROUND TRUTH from directly hammering this budget's PATCH endpoint
 * (2026-09-12, ~10 round trips against the empty "Personal" category, both
 * updating an existing goal and creating fresh from a cleared one — same
 * result either way): despite the above, on THIS budget YNAB silently
 * overrides `goal_type` to `"NEED"` and `goal_cadence`/`goal_cadence_frequency`
 * to `1`/`1` (monthly) no matter what's sent (tried TB, TBD, cadence 0, and
 * weekly cadence 2 — all came back as NEED/monthly). `goal_day` never sticks
 * either (tried 3, 15, 20 — always comes back null). Only `goal_target` and
 * `goal_target_date` are genuinely controllable through this endpoint right
 * now. The type/cadence/day fields are left wired up below (and on the
 * /test page) in case this differs on another budget or a future YNAB API
 * version, but don't expect them to do anything on this one.
 */
function resolveGoalPayload(input: TestSetFundsPersonalGoalInput) {
  if (input.goalType === null) {
    return { goalType: null } as const;
  }

  if (input.goalType === "TB") {
    return {
      goalType: "TB" as const,
      goalTarget: input.goalTarget ?? null,
      goalCadence: 0,
      goalCadenceFrequency: 0,
      goalTargetDate: null,
      goalDay: null,
    };
  }

  if (input.goalType === "TBD") {
    return {
      goalType: "TBD" as const,
      goalTarget: input.goalTarget ?? null,
      goalTargetDate: input.goalTargetDate ?? null,
      goalCadence: 0,
      goalCadenceFrequency: 0,
      goalDay: null,
    };
  }

  if (input.goalType === "MF") {
    return {
      goalType: "MF" as const,
      goalTarget: input.goalTarget ?? null,
      goalCadence: 1,
      goalCadenceFrequency: 1,
      goalTargetDate: null,
      goalDay: null,
    };
  }

  if (input.goalType === "NEED") {
    if (input.goalTargetDate) {
      return {
        goalType: "NEED" as const,
        goalTarget: input.goalTarget ?? null,
        goalTargetDate: input.goalTargetDate,
        goalCadence: 0,
        goalCadenceFrequency: 0,
        goalDay: null,
      };
    }
    return {
      goalType: "NEED" as const,
      goalTarget: input.goalTarget ?? null,
      goalCadence: input.goalCadence ?? 1,
      goalCadenceFrequency: input.goalCadenceFrequency ?? 1,
      goalDay: input.goalDay ?? null,
      goalTargetDate: null,
    };
  }

  // DEBT — normally tied to a debt-payoff account; passed through as
  // entered rather than guessed at, so YNAB's own accept/reject is the
  // source of truth for whether this combination is even valid here.
  return {
    goalType: "DEBT" as const,
    goalTarget: input.goalTarget ?? null,
    goalCadence: input.goalCadence ?? 1,
    goalCadenceFrequency: input.goalCadenceFrequency ?? 1,
    goalDay: input.goalDay ?? null,
    goalTargetDate: input.goalTargetDate ?? null,
  };
}

/**
 * REAL WRITE to the live YNAB budget — explicitly authorized by the user
 * (2026-09-11) as a test of `updateCategoryGoal` end to end. Overwrites the
 * "Personal" category's goal inside the real "Funds" group, triggered only
 * by the /test page's dedicated form.
 *
 * Do NOT copy this `allowWrites: true` pattern into any other feature — the
 * standing policy is YNAB stays read-only unless the user gives the same
 * kind of explicit, in-the-moment go-ahead. See goal-category-table.tsx's
 * `withComputedFundsGoals`, which deliberately stops short of writing back.
 */
export async function testSetFundsPersonalGoal(input: TestSetFundsPersonalGoalInput) {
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
  const categoryGroups = await ynab.getCategories(planId);

  // Exact match only — "Funds - Personal" etc. are separate real groups and
  // must not be confused with the "Funds" group itself (see PLAN.md/HANDOFF.md).
  const group = categoryGroups.find((g) => g.name === FUNDS_GROUP_NAME);
  if (!group) {
    throw new Error(`Could not find the "${FUNDS_GROUP_NAME}" group in the live YNAB categories.`);
  }

  const category = group.categories.find((c) => c.name === PERSONAL_CATEGORY_NAME);
  if (!category) {
    throw new Error(
      `Could not find "${PERSONAL_CATEGORY_NAME}" under "${FUNDS_GROUP_NAME}" in the live YNAB categories.`,
    );
  }

  const sentGoal = resolveGoalPayload(input);
  const { category: updated } = await ynab.updateCategoryGoal(planId, category.id, sentGoal);

  return {
    categoryId: updated.id,
    categoryName: updated.name,
    groupName: FUNDS_GROUP_NAME,
    sentGoal,
    goal: {
      goalType: updated.goalType,
      goalTarget: updated.goalTarget,
      goalTargetDate: updated.goalTargetDate,
      goalCadence: updated.goalCadence,
      goalCadenceFrequency: updated.goalCadenceFrequency,
      goalDay: updated.goalDay,
    },
  };
}
