import type { TRPCRouterRecord } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod/v4";

import {
  ReservoirCheckSettings,
  ReservoirRule,
  SetReservoirWireSchema,
} from "@coinsorter/db/schema";

import { ensureReservoirCheckSettings } from "../services/reservoir-settings";
import { publicProcedure } from "../trpc";

export const reservoirRouter = {
  wires: {
    list: publicProcedure.query(({ ctx }) => {
      return ctx.db.query.ReservoirRule.findMany();
    }),

    /** Upserts by `spendingCategoryId` — a spending category has at most one wire. */
    set: publicProcedure
      .input(SetReservoirWireSchema)
      .mutation(({ ctx, input }) => {
        return ctx.db
          .insert(ReservoirRule)
          .values(input)
          .onConflictDoUpdate({
            target: ReservoirRule.spendingCategoryId,
            set: {
              spendingCategoryNameSnapshot: input.spendingCategoryNameSnapshot,
              savingsCategoryId: input.savingsCategoryId,
              savingsCategoryNameSnapshot: input.savingsCategoryNameSnapshot,
            },
          })
          .returning();
      }),

    remove: publicProcedure
      .input(z.object({ spendingCategoryId: z.string().min(1) }))
      .mutation(({ ctx, input }) => {
        return ctx.db
          .delete(ReservoirRule)
          .where(eq(ReservoirRule.spendingCategoryId, input.spendingCategoryId))
          .returning();
      }),
  },

  settings: {
    get: publicProcedure.query(() => ensureReservoirCheckSettings()),

    update: publicProcedure
      .input(
        z.object({
          automaticEnabled: z.boolean().optional(),
          frequencyMinutes: z.number().int().min(15).max(43200).optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const settings = await ensureReservoirCheckSettings();
        return ctx.db
          .update(ReservoirCheckSettings)
          .set(input)
          .where(eq(ReservoirCheckSettings.id, settings.id))
          .returning();
      }),
  },
} satisfies TRPCRouterRecord;
