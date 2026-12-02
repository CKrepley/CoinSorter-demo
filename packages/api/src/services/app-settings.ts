import { eq } from "drizzle-orm";

import { db } from "@coinsorter/db/client";
import { AppSettings } from "@coinsorter/db/schema";

import { isDemoMode } from "../lib/demo-mode";
import { reverseAndDeleteLocalTestingData } from "./local-testing-cleanup";

/**
 * AppSettings is a singleton — CoinSorter is single-user, so there's exactly
 * one settings row, created lazily on first access. Mirrors
 * `ensureCheckSettings`/`ensureReservoirCheckSettings`.
 */
export async function ensureAppSettings() {
  const existing = await db.query.AppSettings.findFirst();
  if (existing) return existing;

  const [created] = await db
    .insert(AppSettings)
    .values(isDemoMode() ? { localTestingEnabled: true } : {})
    .returning();
  if (!created) throw new Error("Failed to create app_settings row");
  return created;
}

/**
 * Turning the toggle off also sweeps every local-only simulated action the
 * firewall produced — see `reverseAndDeleteLocalTestingData` — so stale test
 * data can never conflict with live YNAB data once testing resumes for real.
 * Turning it on is a plain flip; there's nothing to clean up on the way in.
 */
export async function setLocalTestingEnabled(enabled: boolean) {
  const settings = await ensureAppSettings();
  const [updated] = await db
    .update(AppSettings)
    .set({ localTestingEnabled: enabled })
    .where(eq(AppSettings.id, settings.id))
    .returning();

  if (!enabled) {
    await reverseAndDeleteLocalTestingData();
  }

  return updated;
}

export async function setBudgetOverageMultiplier(value: number) {
  const settings = await ensureAppSettings();
  const [updated] = await db
    .update(AppSettings)
    .set({ budgetOverageMultiplier: value })
    .where(eq(AppSettings.id, settings.id))
    .returning();
  if (!updated) throw new Error("Failed to update app_settings row");
  return updated;
}

export async function setReservesMonthsFactor(value: number) {
  const settings = await ensureAppSettings();
  const [updated] = await db
    .update(AppSettings)
    .set({ reservesMonthsFactor: value })
    .where(eq(AppSettings.id, settings.id))
    .returning();
  if (!updated) throw new Error("Failed to update app_settings row");
  return updated;
}

export async function setYnabAutoRefreshEnabled(enabled: boolean) {
  const settings = await ensureAppSettings();
  const [updated] = await db
    .update(AppSettings)
    .set({ ynabAutoRefreshEnabled: enabled })
    .where(eq(AppSettings.id, settings.id))
    .returning();
  if (!updated) throw new Error("Failed to update app_settings row");
  return updated;
}

export async function setMonthHistoryMonthsBack(value: number) {
  const settings = await ensureAppSettings();
  const [updated] = await db
    .update(AppSettings)
    .set({ monthHistoryMonthsBack: value })
    .where(eq(AppSettings.id, settings.id))
    .returning();
  if (!updated) throw new Error("Failed to update app_settings row");
  return updated;
}
