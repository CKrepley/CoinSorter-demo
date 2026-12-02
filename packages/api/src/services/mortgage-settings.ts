import { db } from "@coinsorter/db/client";
import { MortgageSettings } from "@coinsorter/db/schema";

/**
 * MortgageSettings is a singleton — CoinSorter is single-user, so there's
 * exactly one settings row, created lazily on first access. Mirrors
 * `ensureCheckSettings`/`ensureReservoirCheckSettings`.
 */
export async function ensureMortgageSettings() {
  const existing = await db.query.MortgageSettings.findFirst();
  if (existing) return existing;

  const [created] = await db.insert(MortgageSettings).values({}).returning();
  if (!created) throw new Error("Failed to create mortgage_settings row");
  return created;
}
