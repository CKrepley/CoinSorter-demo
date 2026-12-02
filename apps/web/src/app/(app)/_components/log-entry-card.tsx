"use client";

import { useState } from "react";

import { Button } from "@coinsorter/ui/button";

import { useEditMode } from "./edit-mode-context";
import { formatMilliunits } from "./goal-category-table";

export interface LogSplitRow {
  key: string;
  label: string;
  /** Null for a split logged before these columns existed. */
  balanceBeforeMilliunits: number | null;
  amountMilliunits: number;
  balanceAfterMilliunits: number | null;
}

/** A bucket of `LogSplitRow`s under a shared header — a YNAB category group
 * for the Distribution Log, or left `undefined` for a log with no natural
 * grouping (Transfer/Sweep's splits are single pairs, not multiple categories
 * per group) to render one flat list with no group header/subtotal row. */
export interface LogSplitSection {
  key: string;
  label?: string;
  splits: LogSplitRow[];
  /** Overrides the header's summed before/amount/after. Needed when rows
   * aren't independent categories — e.g. several sources feeding one
   * destination, where summing each row's before/after would double-count the
   * destination's own balance. */
  totals?: { before: number | null; amount: number; after: number | null };
}

function statusLabel(status: string): string {
  if (status === "previewed") return "Previewed (simulated)";
  if (status === "applying") return "Applying…";
  if (status === "applied") return "Applied";
  if (status === "failed") return "Failed";
  if (status === "reversed") return "Reversed";
  if (status === "reverse_failed") return "Reverse failed";
  return status;
}

/** "previewed" reads as an intentionally distinct, muted-amber "this was
 * simulated" marker (matching the Local Testing badge's own color in
 * `top-nav.tsx`); "applied" is green (real, done); "failed"/"reverse_failed"
 * are the app's destructive red; "reversed" stays neutral grey. */
function statusColor(status: string): string {
  if (status === "previewed") return "text-amber-600";
  if (status === "applied") return "text-green-600";
  if (status === "failed" || status === "reverse_failed") return "text-destructive";
  if (status === "reversed") return "text-muted-foreground";
  return "text-muted-foreground";
}

/** One category name/pair-label column, then 3 uniform-width right-aligned
 * amount columns (before/amount/after) — shared by every split row AND every
 * section's own subtotal row so they line up vertically. No column labels.
 * Before stays neutral grey (the starting point, not itself a change);
 * amount is teal (the app's brand color, marking the change being applied);
 * after is green (the resulting balance). */
const ROW_GRID = "grid grid-cols-[1fr_repeat(3,minmax(5.5rem,auto))] items-baseline gap-x-3";
const CELL_BASE = "text-right tabular-nums";
const BEFORE_CELL = `${CELL_BASE} text-muted-foreground`;
const AMOUNT_CELL = `${CELL_BASE} text-primary`;
const AFTER_CELL = `${CELL_BASE} text-green-600`;

/** Label followed by a dotted leader running out to the amount columns, so the
 * eye can follow a row across the gap. The label truncates first; the leader
 * takes whatever space is left and is decorative only. */
function LeaderLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex min-w-0 items-baseline gap-1.5">
      <span className="truncate">{children}</span>
      <span
        aria-hidden
        className="border-muted-foreground/40 min-w-3 flex-1 translate-y-[-0.2em] border-b-2 border-dotted"
      />
    </span>
  );
}

function formatOrDash(value: number | null): string {
  return value == null ? "—" : formatMilliunits(value);
}

function sectionTotals(splits: LogSplitRow[]): {
  before: number | null;
  amount: number;
  after: number | null;
} {
  let before = 0;
  let after = 0;
  let hasNull = false;
  for (const s of splits) {
    if (s.balanceBeforeMilliunits == null || s.balanceAfterMilliunits == null) {
      hasNull = true;
      continue;
    }
    before += s.balanceBeforeMilliunits;
    after += s.balanceAfterMilliunits;
  }
  const amount = splits.reduce((sum, s) => sum + s.amountMilliunits, 0);
  return { before: hasNull ? null : before, amount, after: hasNull ? null : after };
}

/**
 * One logged entry — a paycheck/direct distribution, a Funds Day Transfer
 * move, or a Sweep Budgets preview. All 3 render through this one component
 * so they share the exact same card, collapsible-splits, before/amount/after
 * column layout, and Reverse/Delete button behavior (Transfer/Sweep logs
 * deliberately mirror the Distribution Log's design).
 */
export function LogEntryCard({
  title,
  timestamp,
  totalAmountMilliunits,
  status,
  sections,
  splitsCount,
  splitsNounSingular = "category",
  splitsNounPlural = "categories",
  reverse,
  onDelete,
  reverseAndDelete,
  error,
}: {
  title: string;
  timestamp: Date;
  totalAmountMilliunits: number;
  status: string;
  sections: LogSplitSection[];
  splitsCount: number;
  splitsNounSingular?: string;
  splitsNounPlural?: string;
  /** Omit/null to hide the Reverse button entirely (e.g. already reversed).
   * Ignored when `reverseAndDelete` is given. */
  reverse?: { onClick: () => void; pending: boolean } | null;
  /** Null hides the Delete button (e.g. just confirmed, awaiting refetch).
   * Ignored when `reverseAndDelete` is given. */
  onDelete: { onClick: () => void; pending: boolean } | null;
  /** When given, replaces the separate Reverse and Delete buttons with one
   * combined "Reverse & Delete" button — Transfer/Sweep's own logs use this
   * (reverse the local record, then immediately delete the entry, as one
   * user action) while the Distribution Log keeps the two separate buttons
   * via `reverse`/`onDelete` above. */
  reverseAndDelete?: { onClick: () => void; pending: boolean } | null;
  error?: string | null;
}) {
  const [splitsOpen, setSplitsOpen] = useState(false);
  // Reverse / Reverse & Delete / Delete are destructive — only offered in Edit Mode.
  const { editMode } = useEditMode();

  return (
    <li className="bg-background flex flex-col gap-2 rounded-md border p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium">{title}</p>
          <p className="text-muted-foreground text-xs">{timestamp.toLocaleString()}</p>
        </div>
        <span className="text-sm font-semibold tabular-nums">
          Total Amount: {formatMilliunits(totalAmountMilliunits)}
        </span>
        <div className="flex shrink-0 items-center gap-2">
          <span className={`text-xs font-medium ${statusColor(status)}`}>
            {statusLabel(status)}
          </span>
          {editMode && reverseAndDelete && (
            <Button
              variant="destructive"
              size="sm"
              onClick={reverseAndDelete.onClick}
              disabled={reverseAndDelete.pending}
            >
              {reverseAndDelete.pending ? "Reversing & Deleting…" : "Reverse & Delete"}
            </Button>
          )}
          {editMode && !reverseAndDelete && reverse && (
            <Button variant="destructive" size="sm" onClick={reverse.onClick} disabled={reverse.pending}>
              {reverse.pending ? "Reversing…" : "Reverse"}
            </Button>
          )}
          {editMode && !reverseAndDelete && onDelete && (
            <Button variant="destructive" size="sm" onClick={onDelete.onClick} disabled={onDelete.pending}>
              {onDelete.pending ? "Deleting…" : "Delete"}
            </Button>
          )}
        </div>
      </div>

      <div className="border-t pt-2">
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground flex items-center gap-1.5 text-xs font-medium"
          onClick={() => setSplitsOpen((v) => !v)}
        >
          <span aria-hidden className="w-3 shrink-0 text-[10px]">
            {splitsOpen ? "▾" : "▸"}
          </span>
          {splitsCount} {splitsCount === 1 ? splitsNounSingular : splitsNounPlural}
        </button>
        {splitsOpen && (
          <div className="mt-2 flex flex-col gap-3 pl-4">
            {sections.map((section) => {
              const totals = section.totals ?? sectionTotals(section.splits);
              return (
                <div key={section.key} className="flex flex-col gap-1">
                  {section.label && (
                    <div className={`${ROW_GRID} text-[0.9625rem] font-semibold`}>
                      <LeaderLabel>{section.label}</LeaderLabel>
                      <span className={BEFORE_CELL}>{formatOrDash(totals.before)}</span>
                      <span className={AMOUNT_CELL}>{formatMilliunits(totals.amount)}</span>
                      <span className={AFTER_CELL}>{formatOrDash(totals.after)}</span>
                    </div>
                  )}
                  <ul
                    className={`flex flex-col gap-1 text-sm ${
                      section.label ? "border-border border-l pl-3" : ""
                    }`}
                  >
                    {section.splits.map((split) => (
                      <li key={split.key} className={ROW_GRID}>
                        <LeaderLabel>{split.label}</LeaderLabel>
                        <span className={BEFORE_CELL}>
                          {formatOrDash(split.balanceBeforeMilliunits)}
                        </span>
                        <span className={AMOUNT_CELL}>
                          {formatMilliunits(split.amountMilliunits)}
                        </span>
                        <span className={AFTER_CELL}>
                          {formatOrDash(split.balanceAfterMilliunits)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {error && <p className="text-destructive text-xs">{error}</p>}
    </li>
  );
}
