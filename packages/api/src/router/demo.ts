import { TRPCError } from "@trpc/server";

import { db } from "@coinsorter/db/client";
import { seedDemo } from "@coinsorter/db/seed-demo";
import { resetDemoYnabState } from "@coinsorter/ynab-client";

import { isDemoMode } from "../lib/demo-mode";
import { createTRPCRouter, publicProcedure } from "../trpc";

export const demoRouter = createTRPCRouter({
  /**
   * DEMO MODE ONLY. Rolls the demo back to its initial state: re-seeds the
   * app's own tables (wipe + insert) and resets the fake YNAB's in-memory
   * state. Hard-refuses outside demo mode, and the seed itself refuses to
   * wipe a database whose app_settings doesn't have Local Testing on.
   */
  reset: publicProcedure.mutation(async () => {
    if (!isDemoMode()) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Reset is only available in demo mode." });
    }
    await seedDemo(db);
    resetDemoYnabState();
    return { ok: true as const };
  }),
});
