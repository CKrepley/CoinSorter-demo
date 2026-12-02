"use client";

import { useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@coinsorter/ui/dialog";

import { formatMilliunits } from "../../_components/goal-category-table";
import type { Subtransaction, Transaction } from "../_lib/types";

interface ConsolidatedSplitLine {
  key: string;
  categoryName: string | null;
  amount: number;
  memos: string[];
  /** How many raw YNAB subtransaction lines were merged into this one —
   * a recurring split (e.g. this payee's scheduled transfer) often books
   * several separate lines against the same category (three "Miscellaneous"
   * lines, two "Emergency" lines, …); those are combined into one row here. */
  count: number;
}

/** Sums subtransaction lines that share a category into a single line —
 * a split can legitimately book the same category more than once (YNAB
 * doesn't merge them), which reads as noise rather than useful detail. */
function consolidateByCategory(
  subtransactions: Subtransaction[],
): ConsolidatedSplitLine[] {
  const byKey = new Map<string, ConsolidatedSplitLine>();
  for (const s of subtransactions) {
    const key = s.categoryId ?? s.categoryName ?? s.id;
    const line = byKey.get(key) ?? {
      key,
      categoryName: s.categoryName,
      amount: 0,
      memos: [],
      count: 0,
    };
    line.amount += s.amount;
    line.count += 1;
    if (s.memo && !line.memos.includes(s.memo)) line.memos.push(s.memo);
    byKey.set(key, line);
  }
  return [...byKey.values()];
}

/** YNAB reports a split transaction's own `categoryName` as the literal
 * placeholder "Split" and puts the real per-line breakdown in
 * `subtransactions` — shown here as a modal rather than inline since a split
 * can run to many lines and the table row has no room for them. Every line
 * shares the parent transaction's date (YNAB subtransactions don't carry
 * their own), shown explicitly per row rather than only once in the header. */
export function SplitDetailsCell({ transaction }: { transaction: Transaction }) {
  const [open, setOpen] = useState(false);
  const subtransactions: Subtransaction[] = transaction.subtransactions ?? [];

  if (subtransactions.length === 0) {
    return (
      <span
        className="text-muted-foreground italic"
        title="No cached breakdown for this split — refresh from YNAB (settings menu) to load it"
      >
        Split
      </span>
    );
  }

  const lines = consolidateByCategory(subtransactions);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="text-primary underline decoration-dotted underline-offset-2"
        >
          Split ({lines.length})
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {transaction.payeeName ?? "Split transaction"}
          </DialogTitle>
        </DialogHeader>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-muted-foreground border-b text-left text-xs font-medium tracking-wide uppercase">
              <th className="py-1.5 pr-3">Date</th>
              <th className="py-1.5 pr-3">Category</th>
              <th className="py-1.5 pr-3">Memo</th>
              <th className="py-1.5 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.key} className="border-b last:border-0">
                <td className="text-muted-foreground py-2 pr-3 whitespace-nowrap">
                  {transaction.date}
                </td>
                <td className="py-2 pr-3 font-medium">
                  {line.categoryName ?? "Uncategorized"}
                  {line.count > 1 && (
                    <span className="text-muted-foreground ml-1 text-xs font-normal">
                      ({line.count} lines)
                    </span>
                  )}
                </td>
                <td className="text-muted-foreground py-2 pr-3">
                  {line.memos.join(", ")}
                </td>
                <td
                  className={`py-2 text-right font-medium tabular-nums ${line.amount < 0 ? "text-destructive" : "text-green-600"}`}
                >
                  {formatMilliunits(line.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="text-muted-foreground flex items-center justify-between border-t pt-2 text-sm font-medium">
          <span>Total</span>
          <span className="tabular-nums">
            {formatMilliunits(transaction.amount)}
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
