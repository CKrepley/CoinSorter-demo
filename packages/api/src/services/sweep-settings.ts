import { db } from "@coinsorter/db/client";
import { SweepSettings } from "@coinsorter/db/schema";

/**
 * SweepSettings is a singleton — CoinSorter is single-user, so there's
 * exactly one settings row, created lazily on first access. Mirrors
 * `ensureCheckSettings` in check-settings.ts.
 */
export async function ensureSweepSettings() {
  const existing = await db.query.SweepSettings.findFirst();
  if (existing) return existing;

  const [created] = await db.insert(SweepSettings).values({}).returning();
  if (!created) throw new Error("Failed to create sweep_settings row");
  return created;
}
