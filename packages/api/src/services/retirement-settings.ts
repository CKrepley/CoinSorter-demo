import { db } from "@coinsorter/db/client";
import { RetirementSettings } from "@coinsorter/db/schema";

/**
 * RetirementSettings is a singleton — single-user app, one row, created
 * lazily on first access. Mirrors `ensureMortgageSettings`.
 */
export async function ensureRetirementSettings() {
  const existing = await db.query.RetirementSettings.findFirst();
  if (existing) return existing;

  const [created] = await db.insert(RetirementSettings).values({}).returning();
  if (!created) throw new Error("Failed to create retirement_settings row");
  return created;
}
