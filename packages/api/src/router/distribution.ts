import type { TRPCRouterRecord } from "@trpc/server";
import { TRPCError } from "@trpc/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod/v4";

import {
  DirectDistributionSubmissionSchema,
  DistributionSubmissionSchema,
} from "@coinsorter/validators";
import {
  CreateDirectDistributionSchema,
  DirectDistribution,
  DistributionHistory,
  DistributionSplit,
} from "@coinsorter/db/schema";

import {
  applyDirectDistribution,
  deleteDirectDistribution,
  reverseDirectDistribution,
} from "../services/direct-distribution";
import { listDistributionLog } from "../services/distribution-log";
import { applyDistribution, deleteDistribution, reverseDistribution } from "../services/distribution";
import { getCachedCategories, refreshCategoriesCache } from "../services/ynab-cache";
import { publicProcedure } from "../trpc";

export const distributionRouter = {
  categories: {
    /**
     * Cached category groups + goal metadata + Ready-to-Assign — reads our
     * own DB only, NEVER calls YNAB. Returns null until the first refresh.
     * See `refresh` below and HANDOFF.md's rate-limit note.
     */
    list: publicProcedure.query(() => getCachedCategories()),

    /** Explicit user action — the manual "Refresh" button always calls YNAB.
     * See `ynab.refreshIfDue` for the hourly opportunistic trigger instead. */
    refresh: publicProcedure.mutation(() => refreshCategoriesCache()),
  },

  apply: publicProcedure
    .input(DistributionSubmissionSchema)
    .mutation(({ input }) => applyDistribution(input)),

  /**
   * Distributing a transaction directly (currently: the "Distribute" button
   * on the Transactions page) — deliberately separate from `apply`/`history`
   * above, which are keyed to a `PaycheckRuleMatch`. See the schema-file
   * comment on `DirectDistribution` for why.
   */
  direct: {
    list: publicProcedure.query(({ ctx }) => {
      return ctx.db.query.DirectDistribution.findMany({
        orderBy: desc(DirectDistribution.createdAt),
        limit: 200,
      });
    }),

    byId: publicProcedure.input(z.object({ id: z.uuid() })).query(({ ctx, input }) => {
      return ctx.db.query.DirectDistribution.findFirst({
        where: eq(DirectDistribution.id, input.id),
      });
    }),

    /** Idempotent on `ynabTransactionId` — a second call just returns the
     * row already created the first time. No live YNAB call. */
    getOrCreate: publicProcedure
      .input(CreateDirectDistributionSchema)
      .mutation(async ({ ctx, input }) => {
        const existing = await ctx.db.query.DirectDistribution.findFirst({
          where: eq(DirectDistribution.ynabTransactionId, input.ynabTransactionId),
        });
        if (existing) return existing;

        const ynabBudgetId = process.env.YNAB_BUDGET_ID;
        if (!ynabBudgetId) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message:
              "YNAB_BUDGET_ID isn't set — required to create a direct distribution without calling YNAB.",
          });
        }

        const [direct] = await ctx.db
          .insert(DirectDistribution)
          .values({
            ynabTransactionId: input.ynabTransactionId,
            ynabBudgetId,
            payeeNameSnapshot: input.payeeNameSnapshot,
            transactionDate: input.transactionDate,
            totalAmountMilliunits: input.totalAmountMilliunits,
            status: "pending",
          })
          .returning();
        if (!direct) throw new Error("Failed to create direct_distribution row");
        return direct;
      }),

    apply: publicProcedure
      .input(DirectDistributionSubmissionSchema)
      .mutation(({ input }) => applyDirectDistribution(input)),

    /** Undoes a "previewed" direct distribution — see `reverseDirectDistribution`. */
    reverse: publicProcedure
      .input(z.object({ id: z.uuid() }))
      .mutation(({ input }) => reverseDirectDistribution(input.id)),

    /** TESTING ONLY — see `deleteDirectDistribution`. */
    delete: publicProcedure
      .input(z.object({ id: z.uuid() }))
      .mutation(({ input }) => deleteDirectDistribution(input.id)),
  },

  history: {
    list: publicProcedure.query(({ ctx }) => {
      return ctx.db.query.DistributionHistory.findMany({
        orderBy: desc(DistributionHistory.createdAt),
        limit: 50,
      });
    }),

    splitsFor: publicProcedure
      .input(z.object({ id: z.uuid() }))
      .query(({ ctx, input }) => {
        return ctx.db.query.DistributionSplit.findMany({
          where: eq(DistributionSplit.distributionHistoryId, input.id),
        });
      }),

    /** Undoes a "previewed" distribution — see `reverseDistribution`. */
    reverse: publicProcedure
      .input(z.object({ id: z.uuid() }))
      .mutation(({ input }) => reverseDistribution(input.id)),

    /** TESTING ONLY — see `deleteDistribution`. */
    delete: publicProcedure
      .input(z.object({ id: z.uuid() }))
      .mutation(({ input }) => deleteDistribution(input.id)),
  },

  /**
   * The Distribution Log on the Distribution page — every category
   * allocation from either flow above (a rule match's `apply` or a direct
   * "Ready to Assign" `direct.apply`), merged into one reverse-chronological
   * feed. See `listDistributionLog`.
   */
  log: {
    list: publicProcedure.query(() => listDistributionLog()),
  },
} satisfies TRPCRouterRecord;
