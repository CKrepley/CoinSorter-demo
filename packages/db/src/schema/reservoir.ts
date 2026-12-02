import { pgTable } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * A "wire": pairs a spending category with the savings category that backs
 * it up. `spendingCategoryId` is unique — a spending category has at most
 * one savings backup — but a savings category is free to back any number of
 * spending categories (one-to-many from the savings side). Purely a static
 * mapping now; there is no amount/threshold field and no automatic check
 * that moves money based on it (that logic was removed 2026-08-25 — see
 * PLAN.md — along with `ReservoirTransferHistory`'s write path). Like
 * `PaycheckRule`, this is a disposable config row, not history.
 */
export const ReservoirRule = pgTable("reservoir_rule", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  spendingCategoryId: t.text().notNull().unique(),
  // Denormalized so the wiring UI reads without a live YNAB call.
  spendingCategoryNameSnapshot: t.text().notNull(),
  savingsCategoryId: t.text().notNull(),
  savingsCategoryNameSnapshot: t.text().notNull(),
  createdAt: t.timestamp().defaultNow().notNull(),
  updatedAt: t
    .timestamp({ mode: "date", withTimezone: true })
    .$onUpdateFn(() => new Date()),
}));

export const SetReservoirWireSchema = createInsertSchema(ReservoirRule, {
  spendingCategoryId: z.string().min(1),
  spendingCategoryNameSnapshot: z.string().min(1),
  savingsCategoryId: z.string().min(1),
  savingsCategoryNameSnapshot: z.string().min(1),
}).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

/**
 * Singleton settings row for the reservoir engine's future automatic-check
 * schedule — same shape/rationale as `CheckSettings` (see check-settings.ts /
 * HANDOFF.md). Config-only for now: nothing currently reads this to run a
 * check (see the schema-file comment on `ReservoirRule` above) — it exists so
 * the schedule the user wants is already captured whenever a check engine is
 * reintroduced.
 */
export const ReservoirCheckSettings = pgTable(
  "reservoir_check_settings",
  (t) => ({
    id: t.uuid().notNull().primaryKey().defaultRandom(),
    automaticEnabled: t.boolean().notNull().default(false),
    // Default 1440 = once/day, matching the Hobby-plan cron ceiling.
    frequencyMinutes: t.integer().notNull().default(1440),
    lastAutomaticCheckAt: t.timestamp(),
    updatedAt: t
      .timestamp({ mode: "date", withTimezone: true })
      .$onUpdateFn(() => new Date()),
  }),
);
