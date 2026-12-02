import { pgTable } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * A "sweep wire": pairs a Spending category with the Savings category that
 * absorbs its excess (balance above its own YNAB goal target), plus
 * `sweepEnabled` — the Budget page's own per-category checkbox gating
 * whether the Sweep section (`/distribution`) actually includes this
 * category, independent of whether it's wired yet. `spendingCategoryId` is
 * unique — a Spending category sweeps to at most one Savings category — but
 * a Savings category is free to receive sweep from any number of Spending
 * categories (one-to-many from the savings side). Same shape as
 * `ReservoirRule` (see reservoir.ts) but deliberately a separate table: a
 * Spending category is wired to a Funds category (its weekly source, via
 * `ReservoirRule`) *and* a Savings category (its sweep destination, here) at
 * the same time, and `ReservoirRule.spendingCategoryId` is already unique
 * for the Funds-side relationship.
 *
 * `savingsCategoryId`/`savingsCategoryNameSnapshot` are nullable — the
 * Budget page's checkbox can mark a category sweep-*eligible* before it's
 * ever wired to a destination on `/reservoir-balance`'s wiring diagram; the
 * Sweep section only actually includes a category once both `sweepEnabled`
 * is true AND a real wire exists. Purely a static mapping otherwise — no
 * amount/threshold field and no automatic check; the sweep amount is
 * computed live (balance vs. goalTarget) wherever this is previewed, never
 * persisted or written to YNAB (see `SweepHistory` below for the log of
 * those previews).
 */
export const SavingsSweepRule = pgTable("savings_sweep_rule", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  spendingCategoryId: t.text().notNull().unique(),
  spendingCategoryNameSnapshot: t.text().notNull(),
  savingsCategoryId: t.text(),
  savingsCategoryNameSnapshot: t.text(),
  sweepEnabled: t.boolean().notNull().default(false),
  createdAt: t.timestamp().defaultNow().notNull(),
  updatedAt: t
    .timestamp({ mode: "date", withTimezone: true })
    .$onUpdateFn(() => new Date()),
}));

export const SetSavingsSweepWireSchema = createInsertSchema(SavingsSweepRule, {
  spendingCategoryId: z.string().min(1),
  spendingCategoryNameSnapshot: z.string().min(1),
  savingsCategoryId: z.string().min(1),
  savingsCategoryNameSnapshot: z.string().min(1),
}).omit({
  id: true,
  sweepEnabled: true,
  createdAt: true,
  updatedAt: true,
});

export const SetSweepEnabledSchema = z.object({
  spendingCategoryId: z.string().min(1),
  spendingCategoryNameSnapshot: z.string().min(1),
  sweepEnabled: z.boolean(),
});

export interface SweepSplit {
  spendingCategoryId: string;
  spendingCategoryName: string;
  savingsCategoryId: string;
  savingsCategoryName: string;
  amountMilliunits: number;
  // The Savings category's cached balance right before/after this sweep (it's
  // the side that actually gains the excess) — same before/amount/after
  // display convention as `DistributionSplit`, and the same "track the
  // receiving side" convention as `TransferSplit`. `balanceAfter` = before +
  // amount.
  balanceBeforeMilliunits: number;
  balanceAfterMilliunits: number;
  // The Spending category's balance right before this sweep (it loses
  // `amountMilliunits`), so the log can show the line item as subtractive.
  // Absent on entries logged before this field existed.
  spendingBalanceBeforeMilliunits?: number;
  // Whether this split's real YNAB writes (decrement Spending, increment
  // Savings) both succeeded — see `SweepHistory.status`'s doc comment.
  // Optional/absent from the client-computed preview; `logSweep` in
  // `services/sweep-history.ts` fills these in before persisting.
  applied?: boolean;
  appliedError?: string | null;
  // Sweeps logged from the Reserves cut onward carve a share of `amountMilliunits`
  // off into the Reserves group's Emergency/Retirement categories instead of
  // sending all of it to Savings: Savings gains `amountMilliunits` minus the
  // sum of these, and `balanceAfterMilliunits` already reflects that. Absent on
  // every earlier entry, which keeps meaning "all of it went to Savings" — never
  // backfilled. Filled in server-side by `logSweep` (see
  // `services/sweep-reserves.ts`), never trusted from a client.
  reserveAllocations?: {
    categoryId: string;
    categoryName: string;
    amountMilliunits: number;
    // The Reserves category's cached balance when the sweep was logged (before
    // any of this sweep's cuts), so the log can show before/after. Absent on
    // entries logged before this was stored.
    balanceBeforeMilliunits?: number;
  }[];
}

/**
 * A real record of the Sweep section (`/distribution`) being previewed or
 * applied — splits are computed client-side (live balance vs. goal, same as
 * every other preview in this app) and logged here as-is. Whether logging it
 * also writes to real YNAB depends on the "Local Testing" firewall at log
 * time — see `services/sweep-history.ts`. No `SweepRule` to snapshot a name
 * from (unlike `TransferHistory`) — Sweep has no separate rule/schedule
 * concept, just whichever categories are currently `sweepEnabled` and wired.
 */
export const SweepHistory = pgTable("sweep_history", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  splits: t.jsonb().$type<SweepSplit[]>().notNull(),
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

/**
 * Singleton settings for the Sweep process (`/distribution`'s Sweep section) —
 * which category group's categories are eligible to sweep (`targetGroupName`,
 * matched against `CategoryGroup.name` the same way the Budget page's
 * "Spending" group lookup used to be hardcoded), and the cadence this
 * preview is meant to be run on. Created lazily, one row only — mirrors
 * `CheckSettings`/`ReservoirCheckSettings`. The cadence fields mirror
 * `TransferRule`'s, including being run automatically once a day by the
 * `/api/cron/run-scheduled-money-moves` Vercel Cron (see
 * `runScheduledMoneyMoves`) when `enabled` is true and `cadence`/
 * `dayOfWeek`/`dayOfMonth` say today's the day — see the `dayOfWeek`
 * comment below for the one cadence (biweekly) that's exempt from that.
 */
export const SweepSettings = pgTable("sweep_settings", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  // Master on/off for the whole Sweep section — off hides the computed
  // splits and blocks "Log Preview", independent of any individual
  // category's own `SavingsSweepRule.sweepEnabled` checkbox.
  enabled: t.boolean().notNull().default(true),
  targetGroupName: t.text().notNull().default("Spending"),
  cadence: t
    .varchar({ length: 16, enum: ["weekly", "biweekly", "monthly"] })
    .notNull()
    .default("monthly"),
  // 0 (Sunday) – 6 (Saturday); only meaningful when cadence = "weekly" or
  // "biweekly" (biweekly reuses this same field — there's no anchor date to
  // know *which* of the two weeks is "on", so unlike weekly/monthly the
  // cron never auto-runs a biweekly schedule; "next" just resolves to the
  // next matching weekday, same as weekly, for display purposes only).
  dayOfWeek: t.integer(),
  // 1–31; only meaningful when cadence = "monthly".
  dayOfMonth: t.integer(),
  // Optional second monthly run day (e.g. the 14th alongside the 28th); null
  // means once a month. Only meaningful when cadence = "monthly".
  secondDayOfMonth: t.integer(),
  updatedAt: t
    .timestamp({ mode: "date", withTimezone: true })
    .$onUpdateFn(() => new Date()),
}));

export const UpdateSweepSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  targetGroupName: z.string().min(1).optional(),
  cadence: z.enum(["weekly", "biweekly", "monthly"]).optional(),
  dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
  dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
  secondDayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
});

export const LogSweepHistorySchema = z.object({
  splits: z.array(
    z.object({
      spendingCategoryId: z.string().min(1),
      spendingCategoryName: z.string().min(1),
      savingsCategoryId: z.string().min(1),
      savingsCategoryName: z.string().min(1),
      amountMilliunits: z.number().int(),
      balanceBeforeMilliunits: z.number().int(),
      balanceAfterMilliunits: z.number().int(),
      spendingBalanceBeforeMilliunits: z.number().int().optional(),
    }),
  ),
  totalMilliunits: z.number().int(),
});
