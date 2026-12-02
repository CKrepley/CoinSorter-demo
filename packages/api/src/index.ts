import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";

import type { AppRouter } from "./root";

/**
 * Inference helpers for input types
 * @example
 * type PostByIdInput = RouterInputs['post']['byId']
 *      ^? { id: number }
 */
type RouterInputs = inferRouterInputs<AppRouter>;

/**
 * Inference helpers for output types
 * @example
 * type AllPostsOutput = RouterOutputs['post']['all']
 *      ^? Post[]
 */
type RouterOutputs = inferRouterOutputs<AppRouter>;

export { type AppRouter, appRouter } from "./root";
export { createTRPCContext } from "./trpc";
export type { RouterInputs, RouterOutputs };

// Exposed for the cron route handler, which calls the orchestration service
// directly rather than going through tRPC (see apps/web's
// api/cron/check-paychecks route and HANDOFF.md).
export { isDemoMode } from "./lib/demo-mode";
export { ensureCheckSettings } from "./services/check-settings";
export { runPaycheckCheck } from "./services/paycheck-check";

// Exposed for the cron route handler that runs the two automatic
// money-move engines (Funds Day Transfer, Sweep Budgets) —
// see apps/web's api/cron/run-scheduled-money-moves route.
export { runScheduledMoneyMoves } from "./services/scheduled-money-moves";

// Exposed for the Schwab OAuth callback route handler, which calls this
// directly rather than going through tRPC (there's no user session yet to
// authenticate a tRPC call with at that point) — see
// apps/web/src/app/api/schwab/callback/route.ts.
export { completeSchwabAuthorization } from "./services/schwab-tokens";
