import type { TRPCRouterRecord } from "@trpc/server";
import { eq } from "drizzle-orm";

import { MortgageSettings, UpdateMortgageSettingsSchema } from "@coinsorter/db/schema";

import { isDemoMode } from "../lib/demo-mode";
import { getMarketRates } from "../services/market-rates";
import { ensureMortgageSettings } from "../services/mortgage-settings";
import { publicProcedure } from "../trpc";

export const mortgageRouter = {
  marketRates: publicProcedure.query(() => getMarketRates()),

  /**
   * Where the user looks up their home value by hand (the Home value field is
   * manually entered — nothing auto-fills it). The URL comes from the
   * `HOME_VALUE_URL` server env var, NOT source code: it contains the user's
   * street address. Null when unset, and always null in demo mode (the demo
   * must never point at a real address).
   */
  homeValueLookup: publicProcedure.query(() => ({
    url: isDemoMode() ? null : (process.env.HOME_VALUE_URL ?? null),
  })),

  settings: {
    get: publicProcedure.query(() => ensureMortgageSettings()),

    update: publicProcedure
      .input(UpdateMortgageSettingsSchema)
      .mutation(async ({ ctx, input }) => {
        const settings = await ensureMortgageSettings();
        const [updated] = await ctx.db
          .update(MortgageSettings)
          .set(input)
          .where(eq(MortgageSettings.id, settings.id))
          .returning();
        return updated;
      }),
  },
} satisfies TRPCRouterRecord;
