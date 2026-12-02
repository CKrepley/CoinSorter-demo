import type { TRPCRouterRecord } from "@trpc/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod/v4";

import {
  CreateTransferRuleSchema,
  LogTransferHistorySchema,
  TransferHistory,
  TransferRule,
  UpdateTransferRuleSchema,
} from "@coinsorter/db/schema";

import { logTransfer, reverseTransfer } from "../services/transfer-history";
import { publicProcedure } from "../trpc";

export const transferRouter = {
  rules: {
    list: publicProcedure.query(({ ctx }) => {
      return ctx.db.query.TransferRule.findMany({
        orderBy: (rule, { asc }) => [asc(rule.createdAt)],
      });
    }),

    create: publicProcedure
      .input(CreateTransferRuleSchema)
      .mutation(({ ctx, input }) => {
        return ctx.db.insert(TransferRule).values(input).returning();
      }),

    update: publicProcedure
      .input(UpdateTransferRuleSchema)
      .mutation(({ ctx, input }) => {
        const { id, ...set } = input;
        return ctx.db
          .update(TransferRule)
          .set(set)
          .where(eq(TransferRule.id, id))
          .returning();
      }),

    /** Rules are disposable routines, not history — deletion always
     * succeeds. `TransferHistory.transferRuleId` is `ON DELETE SET NULL`
     * with its own name snapshot, so past previews survive independent of
     * the rule (see PLAN.md's "Rules vs. history" decision). */
    remove: publicProcedure
      .input(z.object({ id: z.uuid() }))
      .mutation(({ ctx, input }) => {
        return ctx.db.delete(TransferRule).where(eq(TransferRule.id, input.id)).returning();
      }),
  },

  history: {
    list: publicProcedure.query(({ ctx }) => {
      return ctx.db.query.TransferHistory.findMany({
        orderBy: desc(TransferHistory.createdAt),
        limit: 20,
      });
    }),

    /** Logs a preview computed client-side (live goals × the move's own
     * scalar) — see `logTransfer` for what "logging" actually does now
     * (real YNAB writes when the "Local Testing" firewall is off). */
    log: publicProcedure
      .input(LogTransferHistorySchema)
      .mutation(({ input }) => logTransfer(input)),

    /** See `reverseTransfer` — a local-only correction for a "previewed"
     * move, or a real opposite YNAB write for an "applied"/"failed" one. */
    reverse: publicProcedure
      .input(z.object({ id: z.uuid() }))
      .mutation(({ input }) => reverseTransfer(input.id)),

    /** TESTING ONLY — hard-deletes a logged move. Refuses unless the row is
     * "previewed" or "reversed" — an "applied"/"failed"/"reverse_failed" row
     * is the only record that real money moved (or partially moved) and
     * must not be destroyable without reversing it first. */
    delete: publicProcedure
      .input(z.object({ id: z.uuid() }))
      .mutation(async ({ ctx, input }) => {
        const history = await ctx.db.query.TransferHistory.findFirst({
          where: eq(TransferHistory.id, input.id),
        });
        if (!history) throw new Error("Transfer history not found");
        if (!["previewed", "reversed"].includes(history.status)) {
          throw new Error(`Can't delete a transfer with status "${history.status}" — reverse it first.`);
        }
        return ctx.db.delete(TransferHistory).where(eq(TransferHistory.id, input.id)).returning();
      }),
  },
} satisfies TRPCRouterRecord;
