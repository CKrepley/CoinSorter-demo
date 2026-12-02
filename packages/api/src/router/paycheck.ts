import type { TRPCRouterRecord } from "@trpc/server";
import { TRPCError } from "@trpc/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod/v4";

import {
  CheckSettings,
  CreatePaycheckRuleSchema,
  PaycheckRule,
  PaycheckRuleMatch,
  SetPaycheckRuleTemplateSchema,
  UpdatePaycheckRuleSchema,
} from "@coinsorter/db/schema";

import {
  ensureCheckSettings,
} from "../services/check-settings";
import { listPaycheckMatches, runPaycheckCheck } from "../services/paycheck-check";
import { publicProcedure } from "../trpc";

export const paycheckRouter = {
  rules: {
    list: publicProcedure.query(({ ctx }) => {
      return ctx.db.query.PaycheckRule.findMany({
        orderBy: desc(PaycheckRule.createdAt),
      });
    }),

    create: publicProcedure
      .input(CreatePaycheckRuleSchema)
      .mutation(({ ctx, input }) => {
        return ctx.db.insert(PaycheckRule).values(input).returning();
      }),

    update: publicProcedure
      .input(UpdatePaycheckRuleSchema.extend({ id: z.uuid() }))
      .mutation(({ ctx, input }) => {
        const { id, ...rest } = input;
        return ctx.db
          .update(PaycheckRule)
          .set(rest)
          .where(eq(PaycheckRule.id, id))
          .returning();
      }),

    setActive: publicProcedure
      .input(z.object({ id: z.uuid(), isActive: z.boolean() }))
      .mutation(({ ctx, input }) => {
        return ctx.db
          .update(PaycheckRule)
          .set({ isActive: input.isActive })
          .where(eq(PaycheckRule.id, input.id))
          .returning();
      }),

    // Rules are just reusable routine definitions, not history — deleting
    // one always succeeds. Any matches it already produced survive on their
    // own (paycheckRuleId set to null; see the schema comment) rather than
    // being cascaded away or blocking this.
    delete: publicProcedure
      .input(z.object({ id: z.uuid() }))
      .mutation(({ ctx, input }) => {
        return ctx.db
          .delete(PaycheckRule)
          .where(eq(PaycheckRule.id, input.id))
          .returning();
      }),

    /** Replaces a rule's whole template-split set — the pre-fill DistributeForm reads from for a new match of this rule. */
    setTemplate: publicProcedure
      .input(SetPaycheckRuleTemplateSchema)
      .mutation(({ ctx, input }) => {
        return ctx.db
          .update(PaycheckRule)
          .set({
            templateSplits: input.splits,
            hiddenCategoryGroupIds: input.hiddenCategoryGroupIds,
            hiddenCategoryIds: input.hiddenCategoryIds,
          })
          .where(eq(PaycheckRule.id, input.id))
          .returning();
      }),
  },

  matches: {
    list: publicProcedure.query(() => listPaycheckMatches()),

    byId: publicProcedure.input(z.object({ id: z.uuid() })).query(({ ctx, input }) => {
      return ctx.db.query.PaycheckRuleMatch.findFirst({
        where: eq(PaycheckRuleMatch.id, input.id),
      });
    }),

    // Unlike rules, a match IS part of the transactional record — blocked
    // (not cascaded) if it already has distribution history, since that
    // means real money was moved in YNAB. Delete the distribution first
    // (not currently exposed; hasn't been needed yet) if that's really
    // what's wanted.
    delete: publicProcedure
      .input(z.object({ id: z.uuid() }))
      .mutation(async ({ ctx, input }) => {
        try {
          return await ctx.db
            .delete(PaycheckRuleMatch)
            .where(eq(PaycheckRuleMatch.id, input.id))
            .returning();
        } catch {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Can't delete a match that already has distribution history.",
          });
        }
      }),
  },

  /** "Check Rules" — manual trigger for every active rule at once. */
  checkNow: publicProcedure.mutation(() => {
    return runPaycheckCheck({ triggeredBy: "manual" });
  }),

  /** A single rule's own "Check Now" — scoped to just that rule. */
  checkRule: publicProcedure
    .input(z.object({ id: z.uuid() }))
    .mutation(({ input }) => {
      return runPaycheckCheck({ triggeredBy: "manual", ruleId: input.id });
    }),

  /** Called on paycheck-view load; only actually hits YNAB if due per settings. */
  checkIfDue: publicProcedure.query(async () => {
    const settings = await ensureCheckSettings();
    if (!settings.automaticEnabled) return { ranChecks: false as const };
    const dueAt = settings.lastAutomaticCheckAt
      ? settings.lastAutomaticCheckAt.getTime() +
        settings.frequencyMinutes * 60 * 1000
      : 0;
    if (Date.now() < dueAt) return { ranChecks: false as const };
    return runPaycheckCheck({ triggeredBy: "opportunistic" });
  }),

  settings: {
    get: publicProcedure.query(() => ensureCheckSettings()),

    update: publicProcedure
      .input(
        z.object({
          automaticEnabled: z.boolean().optional(),
          frequencyMinutes: z.number().int().min(15).max(43200).optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const settings = await ensureCheckSettings();
        return ctx.db
          .update(CheckSettings)
          .set(input)
          .where(eq(CheckSettings.id, settings.id))
          .returning();
      }),
  },
} satisfies TRPCRouterRecord;
