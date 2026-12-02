import type { TRPCRouterRecord } from "@trpc/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod/v4";

import {
  LogSweepHistorySchema,
  SavingsSweepRule,
  SetSavingsSweepWireSchema,
  SetSweepEnabledSchema,
  SweepHistory,
  SweepSettings,
  UpdateSweepSettingsSchema,
} from "@coinsorter/db/schema";

import { publicProcedure } from "../trpc";
import { ensureSweepSettings } from "../services/sweep-settings";
import { logSweep, reverseSweep } from "../services/sweep-history";
import {
  RESERVE_CATEGORY_NAMES,
  resolveReserveTargets,
  SWEEP_RESERVE_PERCENT,
  withReserveAllocations,
} from "../services/sweep-reserves";

export const savingsSweepRouter = {
  wires: {
    list: publicProcedure.query(({ ctx }) => {
      return ctx.db.query.SavingsSweepRule.findMany();
    }),

    /** Upserts by `spendingCategoryId` — a spending category has at most one sweep destination.
     * Only touches the wire fields, so an existing `sweepEnabled` flag survives a re-wire. */
    set: publicProcedure
      .input(SetSavingsSweepWireSchema)
      .mutation(({ ctx, input }) => {
        return ctx.db
          .insert(SavingsSweepRule)
          .values(input)
          .onConflictDoUpdate({
            target: SavingsSweepRule.spendingCategoryId,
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
          .delete(SavingsSweepRule)
          .where(eq(SavingsSweepRule.spendingCategoryId, input.spendingCategoryId))
          .returning();
      }),

    /** The Budget page's per-category "Sweep" checkbox — upserts just the
     * `sweepEnabled` flag, independent of whether a savings wire exists yet
     * (those fields stay null until the category is actually wired on
     * `/reservoir-balance`). Only touches `sweepEnabled`, so an existing
     * wire survives toggling this. */
    setEnabled: publicProcedure
      .input(SetSweepEnabledSchema)
      .mutation(({ ctx, input }) => {
        return ctx.db
          .insert(SavingsSweepRule)
          .values({
            spendingCategoryId: input.spendingCategoryId,
            spendingCategoryNameSnapshot: input.spendingCategoryNameSnapshot,
            sweepEnabled: input.sweepEnabled,
          })
          .onConflictDoUpdate({
            target: SavingsSweepRule.spendingCategoryId,
            set: {
              spendingCategoryNameSnapshot: input.spendingCategoryNameSnapshot,
              sweepEnabled: input.sweepEnabled,
            },
          })
          .returning();
      }),
  },

  /** Which category group Sweep draws its Spending categories from, and the
   * cadence this preview is meant to be run on — see `SweepSettings`. */
  settings: {
    get: publicProcedure.query(() => ensureSweepSettings()),

    update: publicProcedure
      .input(UpdateSweepSettingsSchema)
      .mutation(async ({ ctx, input }) => {
        const settings = await ensureSweepSettings();
        return ctx.db
          .update(SweepSettings)
          .set(input)
          .where(eq(SweepSettings.id, settings.id))
          .returning();
      }),
  },

  /** The Reserves cut's rule — the percent and which Reserves categories share
   * it, split evenly — for the Sweep diagram's Reserves node. Pure constants (no
   * DB/YNAB read), so it can't fail the way `history.preview` can. */
  reserveRule: publicProcedure.query(() => ({
    percent: SWEEP_RESERVE_PERCENT,
    categoryNames: [...RESERVE_CATEGORY_NAMES],
  })),

  history: {
    list: publicProcedure.query(({ ctx }) => {
      return ctx.db.query.SweepHistory.findMany({
        orderBy: desc(SweepHistory.createdAt),
        limit: 20,
      });
    }),

    /** What a sweep of these splits would do once the Reserves cut is applied,
     * computed by the same code `logSweep` runs — for the Manually Trigger
     * confirmation dialog, so it can't disagree with what gets logged. Reads
     * cached categories only; writes nothing. */
    preview: publicProcedure.input(LogSweepHistorySchema.shape.splits).query(async ({ input }) => ({
      reservePercent: SWEEP_RESERVE_PERCENT,
      splits: withReserveAllocations(input, await resolveReserveTargets()),
    })),

    /** Logs a Sweep preview computed client-side (live balance vs. goal) —
     * see `logSweep` for what "logging" actually does now (real YNAB writes
     * when the "Local Testing" firewall is off). */
    log: publicProcedure
      .input(LogSweepHistorySchema)
      .mutation(({ input }) => logSweep(input)),

    /** See `reverseSweep` — a local-only correction for a "previewed"
     * sweep, or a real opposite YNAB write for an "applied"/"failed" one. */
    reverse: publicProcedure
      .input(z.object({ id: z.uuid() }))
      .mutation(({ input }) => reverseSweep(input.id)),

    /** TESTING ONLY — hard-deletes a logged sweep. Refuses unless the row is
     * "previewed" or "reversed" — an "applied"/"failed"/"reverse_failed" row
     * is the only record that real money moved (or partially moved) and
     * must not be destroyable without reversing it first. */
    delete: publicProcedure
      .input(z.object({ id: z.uuid() }))
      .mutation(async ({ ctx, input }) => {
        const history = await ctx.db.query.SweepHistory.findFirst({
          where: eq(SweepHistory.id, input.id),
        });
        if (!history) throw new Error("Sweep history not found");
        if (!["previewed", "reversed"].includes(history.status)) {
          throw new Error(`Can't delete a sweep with status "${history.status}" — reverse it first.`);
        }
        return ctx.db.delete(SweepHistory).where(eq(SweepHistory.id, input.id)).returning();
      }),
  },
} satisfies TRPCRouterRecord;
