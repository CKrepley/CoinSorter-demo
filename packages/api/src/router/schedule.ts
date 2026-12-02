import type { TRPCRouterRecord } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod/v4";

import { ScheduleHiddenCategory, SetScheduleCategoryHiddenSchema } from "@coinsorter/db/schema";

import { publicProcedure } from "../trpc";

/**
 * Backs `/schedule`'s per-category hide/unhide (Edit Mode only) — purely a
 * CoinSorter-local display filter, categories only (not groups). See the
 * schema-file comment on `ScheduleHiddenCategory` for why a row's mere
 * existence is the hidden flag, rather than a boolean column.
 */
export const scheduleRouter = {
  hiddenCategories: {
    list: publicProcedure.query(({ ctx }) => {
      return ctx.db.query.ScheduleHiddenCategory.findMany();
    }),

    hide: publicProcedure.input(SetScheduleCategoryHiddenSchema).mutation(({ ctx, input }) => {
      return ctx.db
        .insert(ScheduleHiddenCategory)
        .values(input)
        .onConflictDoNothing({ target: ScheduleHiddenCategory.categoryId })
        .returning();
    }),

    unhide: publicProcedure
      .input(z.object({ categoryId: z.string().min(1) }))
      .mutation(({ ctx, input }) => {
        return ctx.db
          .delete(ScheduleHiddenCategory)
          .where(eq(ScheduleHiddenCategory.categoryId, input.categoryId))
          .returning();
      }),
  },
} satisfies TRPCRouterRecord;
