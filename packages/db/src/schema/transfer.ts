import { pgTable } from "drizzle-orm/pg-core";
import { createInsertSchema, createUpdateSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * A "move" — the Distribution page's Transfer section. A schedule + scalar
 * applied uniformly across every Funds⇄Spending wire already defined on
 * the Budget page (`reservoir.wires`) — this table deliberately doesn't
 * duplicate that mapping, it only says *when* and *how much extra*. A
 * disposable routine, same "rules vs. history" split as `PaycheckRule` (see
 * PLAN.md) — deleting a move never touches `TransferHistory`, its rows just
 * snapshot the rule's name and go orphaned.
 *
 * When previewed (client-side, in `TransferSection`), each wired pair's
 * amount is the wired Spending category's own goal for this rule's cadence
 * (weekly/monthly), amortized the same way `goalPeriodAmounts` does
 * elsewhere in the app, times `scalarPercent` — e.g. 125 sends 25% more
 * than the category's own goal calls for. Also run automatically once a
 * day by the `/api/cron/run-scheduled-money-moves` Vercel Cron (see
 * `runScheduledMoneyMoves` in `services/scheduled-money-moves.ts`), which
 * ports this same computation server-side — `active` gates whether a rule
 * runs at all (same "Enabled" toggle shown on the Distribution page), and
 * `cadence`/`dayOfWeek`/`dayOfMonth` gate whether *today* is its day.
 */
export const TransferRule = pgTable("transfer_rule", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  name: t.varchar({ length: 256 }).notNull(),
  cadence: t.varchar({ length: 16, enum: ["weekly", "monthly"] }).notNull(),
  // 0 (Sunday) – 6 (Saturday); only meaningful when cadence = "weekly".
  dayOfWeek: t.integer(),
  // 1–31; only meaningful when cadence = "monthly".
  dayOfMonth: t.integer(),
  // 100 = exactly the goal amount; 125 = 25% more than necessary, etc.
  scalarPercent: t.integer().notNull().default(100),
  active: t.boolean().notNull().default(true),
  createdAt: t.timestamp().defaultNow().notNull(),
  updatedAt: t
    .timestamp({ mode: "date", withTimezone: true })
    .$onUpdateFn(() => new Date()),
}));

export interface TransferSplit {
  fundsCategoryId: string;
  fundsCategoryName: string;
  spendingCategoryId: string;
  spendingCategoryName: string;
  amountMilliunits: number;
  // The Spending category's cached balance right before/after this move (it's
  // the side that actually gains the amount) — same before/amount/after
  // display convention as `DistributionSplit`.
  balanceBeforeMilliunits: number;
  balanceAfterMilliunits: number;
  // Whether this split's real YNAB writes (decrement Funds, increment
  // Spending) both succeeded — see `TransferHistory.status`'s doc comment.
  // Optional/absent from the client-computed preview (`computeTransferSplits`
  // in transfer-section.tsx never sets these); `logTransfer` in
  // `services/transfer-history.ts` fills them in before persisting.
  applied?: boolean;
  appliedError?: string | null;
}

/**
 * A real record of a Transfer move being previewed or applied — splits are
 * computed client-side (live goals × the move's own scalar, same as every
 * other preview in this app) and logged here as-is. Whether logging it also
 * writes to real YNAB depends on the "Local Testing" firewall at log time —
 * see `services/transfer-history.ts`. `transferRuleId` nullable +
 * `ruleNameSnapshot` — same orphan-on-delete pattern as
 * `PaycheckRuleMatch.paycheckRuleId` / `ReservoirTransferHistory` before it,
 * so deleting a move never blocks on or loses its history.
 */
export const TransferHistory = pgTable("transfer_history", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  transferRuleId: t.uuid().references(() => TransferRule.id, { onDelete: "set null" }),
  ruleNameSnapshot: t.text().notNull(),
  scalarPercent: t.integer().notNull(),
  splits: t.jsonb().$type<TransferSplit[]>().notNull(),
  totalMilliunits: t.bigint({ mode: "number" }).notNull(),
  // Set only when a real write was attempted (status other than "previewed")
  // — the YNAB budget month the writes targeted, so a later reversal PATCHes
  // that exact month rather than whatever "current" happens to be by then.
  ynabMonth: t.date(),
  // Mirrors `DistributionHistory.status` — see its doc comment in
  // distributions.ts for what each value means. Pure varchar, so widening
  // this list needed no migration.
  status: t
    .varchar({
      length: 16,
      enum: ["previewed", "applying", "applied", "failed", "reversed", "reverse_failed"],
    })
    .notNull()
    .default("previewed"),
  appliedAt: t.timestamp(),
  reversedAt: t.timestamp(),
  failureReason: t.text(),
  createdAt: t.timestamp().defaultNow().notNull(),
}));

export const CreateTransferRuleSchema = createInsertSchema(TransferRule, {
  name: z.string().min(1).max(256),
  cadence: z.enum(["weekly", "monthly"]),
  dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
  dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
  scalarPercent: z.number().int().min(0).max(1000),
}).omit({ id: true, active: true, createdAt: true, updatedAt: true });

export const UpdateTransferRuleSchema = createUpdateSchema(TransferRule, {
  name: z.string().min(1).max(256).optional(),
  cadence: z.enum(["weekly", "monthly"]).optional(),
  dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
  dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
  scalarPercent: z.number().int().min(0).max(1000).optional(),
  active: z.boolean().optional(),
}).extend({ id: z.uuid() }).omit({ createdAt: true, updatedAt: true });

export const LogTransferHistorySchema = z.object({
  transferRuleId: z.uuid().nullable(),
  ruleNameSnapshot: z.string().min(1),
  scalarPercent: z.number().int(),
  splits: z.array(
    z.object({
      fundsCategoryId: z.string().min(1),
      fundsCategoryName: z.string().min(1),
      spendingCategoryId: z.string().min(1),
      spendingCategoryName: z.string().min(1),
      amountMilliunits: z.number().int(),
      balanceBeforeMilliunits: z.number().int(),
      balanceAfterMilliunits: z.number().int(),
    }),
  ),
  totalMilliunits: z.number().int(),
});
