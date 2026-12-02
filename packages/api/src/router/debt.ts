import type { TRPCRouterRecord } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod/v4";

import { CreateDebtSchema, Debt, UpdateDebtSchema } from "@coinsorter/db/schema";

import {
  getDebtWithLiveBalance,
  listDebtsWithLiveBalance,
  listImportCandidates,
} from "../services/debt";
import { publicProcedure } from "../trpc";

export const debtRouter = {
  list: publicProcedure.query(() => listDebtsWithLiveBalance()),

  byId: publicProcedure
    .input(z.object({ id: z.uuid() }))
    .query(({ input }) => getDebtWithLiveBalance(input.id)),

  create: publicProcedure.input(CreateDebtSchema).mutation(({ ctx, input }) => {
    return ctx.db.insert(Debt).values(input).returning();
  }),

  update: publicProcedure
    .input(UpdateDebtSchema.extend({ id: z.uuid() }))
    .mutation(({ ctx, input }) => {
      const { id, ...rest } = input;
      return ctx.db.update(Debt).set(rest).where(eq(Debt.id, id)).returning();
    }),

  // Debt is a plain tracked record, not history like PaycheckRuleMatch/
  // DistributionHistory — there's no payment-log table in this pass that
  // could depend on it, so deleting always succeeds.
  delete: publicProcedure
    .input(z.object({ id: z.uuid() }))
    .mutation(({ ctx, input }) => {
      return ctx.db.delete(Debt).where(eq(Debt.id, input.id)).returning();
    }),

  /** Candidates for the Add-Debt "Import" step. */
  importSources: {
    list: publicProcedure.query(() => listImportCandidates()),
  },
} satisfies TRPCRouterRecord;
