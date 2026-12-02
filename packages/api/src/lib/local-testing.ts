import { db } from "@coinsorter/db/client";

import { isDemoMode } from "./demo-mode";

/**
 * The "Local Testing" firewall's read side (Settings menu toggle). Any
 * service that would otherwise perform a REAL write to YNAB (goal targets,
 * a future assignment/budget-delta write, a future transaction write, etc.)
 * must check this first and, if true, divert into a local-only simulation
 * instead of calling `@coinsorter/ynab-client` with `allowWrites: true` —
 * see `set-category-goal-targets.ts` for the reference pattern. Defaults to
 * false (real writes) when no settings row exists yet, same as
 * `AppSettings.localTestingEnabled`'s own column default.
 *
 * Deliberately NOT consulted by the `/test` page's dedicated write buttons
 * (`testAssignDollarToMiscellaneous`, `testSetFundsPersonalGoal`) — those
 * stay real regardless of this toggle, by explicit user decision.
 */
export async function isLocalTestingEnabled(): Promise<boolean> {
  const settings = await db.query.AppSettings.findFirst();
  // Demo mode: no settings row yet => simulate writes locally, not on fake YNAB.
  return settings?.localTestingEnabled ?? isDemoMode();
}
