import type { RouterOutputs } from "@coinsorter/api";

export type Snapshot = NonNullable<RouterOutputs["ynab"]["transactions"]["list"]>;
export type Transaction = Snapshot["transactions"][number];
export type Subtransaction = NonNullable<Transaction["subtransactions"]>[number];
export type AssignmentLogEntry = RouterOutputs["ynab"]["transactions"]["assignmentLog"][number];

export const CLEARED_LABEL: Record<Transaction["cleared"], string> = {
  cleared: "Cleared",
  uncleared: "Uncleared",
  reconciled: "Reconciled",
};

/** A YNAB inter-account transfer almost always lands in "Uncategorized" by
 * default (transfers don't need a spending category), which reads as noise
 * rather than signal in a transaction list — blank it out for that one
 * specific combination (payee names a transfer AND the category is
 * literally "Uncategorized") instead of showing the category as-is. Mirrors
 * `categoryDisplay` in the home page's `page-client.tsx` (kept as its own
 * local copy rather than a shared import — small enough that duplicating it
 * is simpler than a cross-route module for 8 lines). */
export function categoryDisplay(
  payeeName: string | null,
  categoryName: string | null,
): string {
  if (
    categoryName === "Uncategorized" &&
    payeeName?.toLowerCase().includes("transfer")
  ) {
    return "Transfer";
  }
  return categoryName ?? "—";
}
