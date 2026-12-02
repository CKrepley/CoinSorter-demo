import { pgTable } from "drizzle-orm/pg-core";

/**
 * Singleton settings row for the hybrid automatic-check system (see
 * HANDOFF.md). `frequencyMinutes` governs the opportunistic check-if-due
 * logic on every trigger path; only the daily Vercel Cron backstop is
 * additionally capped by the Hobby-plan cron ceiling (once/day).
 */
export const CheckSettings = pgTable("check_settings", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  automaticEnabled: t.boolean().notNull().default(false),
  // Default 1440 = once/day, matching the Hobby-plan cron ceiling.
  frequencyMinutes: t.integer().notNull().default(1440),
  lastAutomaticCheckAt: t.timestamp(),
  updatedAt: t
    .timestamp({ mode: "date", withTimezone: true })
    .$onUpdateFn(() => new Date()),
}));

/**
 * Append-only log of every call made to YNAB, used to compute rolling
 * hourly usage against YNAB's 200 requests/hour rate limit.
 */
export const YnabApiCallLog = pgTable("ynab_api_call_log", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  calledAt: t.timestamp().defaultNow().notNull(),
  endpoint: t.text().notNull(),
  triggeredBy: t
    .varchar({ length: 32, enum: ["manual", "automatic", "opportunistic"] })
    .notNull(),
  paycheckRuleId: t.uuid(),
}));
