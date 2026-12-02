import type { TRPCRouterRecord } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod/v4";

import {
  ReserveCategoryConfig,
  ReserveGroupWeight,
  RetirementSettings,
  SetReserveCategoryHiddenSchema,
  SetReserveCategoryMonthlyAmountSchema,
  SetReserveCategoryOrderSchema,
  SetReserveCategoryWeightSchema,
  SetReserveGroupHiddenSchema,
  SetReserveGroupOrderSchema,
  SetReserveGroupWeightSchema,
  UpdateRetirementSettingsSchema,
} from "@coinsorter/db/schema";

import { ensureRetirementSettings } from "../services/retirement-settings";
import { publicProcedure } from "../trpc";

/**
 * Backs the `/reserves` page's "Emergency" row — CoinSorter-local priority
 * weights (group-level, then category-level within a group) and per-category
 * monthly dollar baselines. Purely planning math: nothing here is ever
 * written to YNAB. See the schema-file comment on `ReserveGroupWeight`/
 * `ReserveCategoryConfig` for why the weight columns are nullable.
 */
export const reservesRouter = {
  /** The Retirement calculator's saved inputs (singleton row, lazily created). */
  retirement: {
    get: publicProcedure.query(() => ensureRetirementSettings()),

    update: publicProcedure
      .input(UpdateRetirementSettingsSchema)
      .mutation(async ({ ctx, input }) => {
        const settings = await ensureRetirementSettings();
        const [updated] = await ctx.db
          .update(RetirementSettings)
          .set(input)
          .where(eq(RetirementSettings.id, settings.id))
          .returning();
        return updated;
      }),
  },

  groupWeights: {
    list: publicProcedure.query(({ ctx }) => {
      return ctx.db.query.ReserveGroupWeight.findMany();
    }),

    /** Upserts each given row independently — the "Group Priority" chart
     * now sends just the one group being edited (each group sets its own
     * %-funded-of-its-own-target directly, no more redistributing a
     * shared weight-of-100 across siblings), but the endpoint still accepts
     * a batch for callers that do want to write several at once. Sequential
     * upserts, not a transaction — `neon-http` (this app's driver, see
     * `client.ts`) doesn't support transactions, same as every other router
     * here. */
    setAll: publicProcedure
      .input(z.array(SetReserveGroupWeightSchema))
      .mutation(async ({ ctx, input }) => {
        const results = [];
        for (const row of input) {
          const [result] = await ctx.db
            .insert(ReserveGroupWeight)
            .values(row)
            .onConflictDoUpdate({
              target: ReserveGroupWeight.categoryGroupId,
              set: {
                groupNameSnapshot: row.groupNameSnapshot,
                weightPercent: row.weightPercent,
              },
            })
            .returning();
          results.push(result);
        }
        return results;
      }),

    /** Toggles one group out of (or back into) the priority split — a
     * single-row partial upsert, independent of `setAll`, same idiom as
     * `categoryConfig.setMonthlyAmount` below. Hiding also resets this
     * group's own %-funded to 0 AND every one of its categories' own
     * %-funded (any `ReserveCategoryConfig` row already sharing this
     * `categoryGroupId`), so restoring the group later doesn't silently
     * bring back a whole set of stale category weights underneath it —
     * same reasoning as `categoryConfig.setHidden`'s own single-category
     * reset, just cascaded down a level. Restoring the group leaves every
     * weight alone (already 0 from the hide). */
    setHidden: publicProcedure.input(SetReserveGroupHiddenSchema).mutation(async ({ ctx, input }) => {
      const [result] = await ctx.db
        .insert(ReserveGroupWeight)
        .values(input)
        .onConflictDoUpdate({
          target: ReserveGroupWeight.categoryGroupId,
          set: {
            groupNameSnapshot: input.groupNameSnapshot,
            hidden: input.hidden,
            ...(input.hidden ? { weightPercent: 0 } : {}),
          },
        })
        .returning();
      if (input.hidden) {
        await ctx.db
          .update(ReserveCategoryConfig)
          .set({ weightPercent: 0 })
          .where(eq(ReserveCategoryConfig.categoryGroupId, input.categoryGroupId));
      }
      return result;
    }),

    /** Edit-Mode drag-to-reorder for the "Group Priority" chart — same
     * "upsert each given row independently" idiom as `setAll`, just writing
     * `priorityRank` (the row's new index in the dragged-to order) instead
     * of `weightPercent`. */
    reorder: publicProcedure
      .input(z.array(SetReserveGroupOrderSchema))
      .mutation(async ({ ctx, input }) => {
        const results = [];
        for (const row of input) {
          const [result] = await ctx.db
            .insert(ReserveGroupWeight)
            .values(row)
            .onConflictDoUpdate({
              target: ReserveGroupWeight.categoryGroupId,
              set: {
                groupNameSnapshot: row.groupNameSnapshot,
                priorityRank: row.priorityRank,
              },
            })
            .returning();
          results.push(result);
        }
        return results;
      }),
  },

  categoryConfig: {
    list: publicProcedure.query(({ ctx }) => {
      return ctx.db.query.ReserveCategoryConfig.findMany();
    }),

    /** Upserts just the monthly-$-baseline column for one category — fired
     * on blur from the Emergency row's card grid, independent of the weight
     * pies. */
    setMonthlyAmount: publicProcedure
      .input(SetReserveCategoryMonthlyAmountSchema)
      .mutation(({ ctx, input }) => {
        return ctx.db
          .insert(ReserveCategoryConfig)
          .values(input)
          .onConflictDoUpdate({
            target: ReserveCategoryConfig.categoryId,
            set: {
              categoryGroupId: input.categoryGroupId,
              categoryNameSnapshot: input.categoryNameSnapshot,
              monthlyAmountMilliunits: input.monthlyAmountMilliunits,
            },
          })
          .returning();
      }),

    /** Same "upsert each given row independently" idea as
     * `groupWeights.setAll` — each category sets its own %-funded-of-its-own-
     * target directly, with no sibling redistribution. */
    setWeights: publicProcedure
      .input(z.array(SetReserveCategoryWeightSchema))
      .mutation(async ({ ctx, input }) => {
        const results = [];
        for (const row of input) {
          const [result] = await ctx.db
            .insert(ReserveCategoryConfig)
            .values(row)
            .onConflictDoUpdate({
              target: ReserveCategoryConfig.categoryId,
              set: {
                categoryGroupId: row.categoryGroupId,
                categoryNameSnapshot: row.categoryNameSnapshot,
                weightPercent: row.weightPercent,
              },
            })
            .returning();
          results.push(result);
        }
        return results;
      }),

    /** Toggles one category out of (or back into) its group's priority
     * split — see `groupWeights.setHidden` above, including the same
     * hide-resets-%-funded-to-0 behavior. */
    setHidden: publicProcedure.input(SetReserveCategoryHiddenSchema).mutation(({ ctx, input }) => {
      return ctx.db
        .insert(ReserveCategoryConfig)
        .values(input)
        .onConflictDoUpdate({
          target: ReserveCategoryConfig.categoryId,
          set: {
            categoryGroupId: input.categoryGroupId,
            categoryNameSnapshot: input.categoryNameSnapshot,
            hidden: input.hidden,
            ...(input.hidden ? { weightPercent: 0 } : {}),
          },
        })
        .returning();
    }),

    /** Edit-Mode drag-to-reorder for a group's own category table — same
     * "upsert each given row independently" idiom as `setWeights`, just
     * writing `priorityRank` instead of `weightPercent`. The caller only
     * ever sends the categories of *one* group at a time (a drag never
     * crosses group boundaries), but nothing here enforces that — it just
     * writes whatever rows it's given. */
    reorder: publicProcedure
      .input(z.array(SetReserveCategoryOrderSchema))
      .mutation(async ({ ctx, input }) => {
        const results = [];
        for (const row of input) {
          const [result] = await ctx.db
            .insert(ReserveCategoryConfig)
            .values(row)
            .onConflictDoUpdate({
              target: ReserveCategoryConfig.categoryId,
              set: {
                categoryGroupId: row.categoryGroupId,
                categoryNameSnapshot: row.categoryNameSnapshot,
                priorityRank: row.priorityRank,
              },
            })
            .returning();
          results.push(result);
        }
        return results;
      }),
  },
} satisfies TRPCRouterRecord;
