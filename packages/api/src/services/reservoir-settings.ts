import { db } from "@coinsorter/db/client";
import { ReservoirCheckSettings } from "@coinsorter/db/schema";

/**
 * ReservoirCheckSettings is a singleton — CoinSorter is single-user, so
 * there's exactly one settings row, created lazily on first access. Mirrors
 * `ensureCheckSettings` in check-settings.ts.
 */
export async function ensureReservoirCheckSettings() {
  const existing = await db.query.ReservoirCheckSettings.findFirst();
  if (existing) return existing;

  const [created] = await db
    .insert(ReservoirCheckSettings)
    .values({})
    .returning();
  if (!created)
    throw new Error("Failed to create reservoir_check_settings row");
  return created;
}
