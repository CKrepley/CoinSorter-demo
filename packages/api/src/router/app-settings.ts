import type { TRPCRouterRecord } from "@trpc/server";
import { z } from "zod/v4";

import {
  ensureAppSettings,
  setBudgetOverageMultiplier,
  setLocalTestingEnabled,
  setMonthHistoryMonthsBack,
  setReservesMonthsFactor,
  setYnabAutoRefreshEnabled,
} from "../services/app-settings";
import { publicProcedure } from "../trpc";

/**
 * Site-wide app settings — the "Local Testing" firewall toggle (Settings
 * menu; see `packages/api/src/lib/local-testing.ts` for how write-path
 * services consult this), the Budget page's "Overage Multiplier," and the
 * Reserves page's "X-Month Target" factor. The latter two used to be
 * localStorage-only ("what-if" layers that never touched the backend) —
 * moved here 2026-09-16 so they actually persist across browsers/devices/
 * deploys instead of silently reverting.
 */
export const appSettingsRouter = {
  get: publicProcedure.query(() => ensureAppSettings()),

  setLocalTestingEnabled: publicProcedure
    .input(z.object({ enabled: z.boolean() }))
    .mutation(({ input }) => setLocalTestingEnabled(input.enabled)),

  setBudgetOverageMultiplier: publicProcedure
    .input(z.object({ value: z.number().positive() }))
    .mutation(({ input }) => setBudgetOverageMultiplier(input.value)),

  setReservesMonthsFactor: publicProcedure
    .input(z.object({ value: z.number().int().positive() }))
    .mutation(({ input }) => setReservesMonthsFactor(input.value)),

  setYnabAutoRefreshEnabled: publicProcedure
    .input(z.object({ enabled: z.boolean() }))
    .mutation(({ input }) => setYnabAutoRefreshEnabled(input.enabled)),

  setMonthHistoryMonthsBack: publicProcedure
    .input(z.object({ value: z.number().int().min(1).max(24) }))
    .mutation(({ input }) => setMonthHistoryMonthsBack(input.value)),
} satisfies TRPCRouterRecord;
