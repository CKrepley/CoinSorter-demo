import { db } from "@coinsorter/db/client";
import { CheckSettings } from "@coinsorter/db/schema";

/**
 * CheckSettings is a singleton — CoinSorter is single-user, so there's
 * exactly one settings row, created lazily on first access.
 */
export async function ensureCheckSettings() {
  const existing = await db.query.CheckSettings.findFirst();
  if (existing) return existing;

  const [created] = await db.insert(CheckSettings).values({}).returning();
  if (!created) throw new Error("Failed to create check_settings row");
  return created;
}

export async function isAutomaticCheckDue(): Promise<boolean> {
  const settings = await ensureCheckSettings();
  if (!settings.automaticEnabled) return false;
  if (!settings.lastAutomaticCheckAt) return true;

  const dueAt =
    settings.lastAutomaticCheckAt.getTime() +
    settings.frequencyMinutes * 60 * 1000;
  return Date.now() >= dueAt;
}
