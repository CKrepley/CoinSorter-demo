"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { RouterOutputs } from "@coinsorter/api";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@coinsorter/ui/collapsible";
import { Skeleton } from "@coinsorter/ui/skeleton";

import type { LogSplitSection } from "./log-entry-card";
import { useTRPC } from "~/trpc/react";
import { formatMilliunits } from "./goal-category-table";
import { LogEntryCard } from "./log-entry-card";

type LogEntry = RouterOutputs["distribution"]["log"]["list"][number];
type LogSplit = LogEntry["splits"][number];

/** An entry's splits, bucketed by category group and alphabetized both
 * within and across groups — the flat per-category list is hard to scan
 * once a distribution touches more than a couple of groups. Each bucket
 * carries its own subtotal (via `LogEntryCard`'s own section-totals math). */
function groupSplits(splits: LogSplit[]): LogSplitSection[] {
  const byGroup = new Map<string, LogSplit[]>();
  for (const split of splits) {
    const group = byGroup.get(split.categoryGroupName) ?? [];
    group.push(split);
    byGroup.set(split.categoryGroupName, group);
  }
  return [...byGroup.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([groupName, groupSplits]) => ({
      key: groupName,
      label: groupName,
      splits: [...groupSplits]
        .sort((a, b) =>
          a.categoryNameSnapshot.localeCompare(b.categoryNameSnapshot),
        )
        .map((s) => ({
          key: s.ynabCategoryId,
          label: s.categoryNameSnapshot,
          balanceBeforeMilliunits: s.balanceBeforeMilliunits,
          amountMilliunits: s.amountMilliunits,
          balanceAfterMilliunits: s.balanceAfterMilliunits,
        })),
    }));
}

function LogEntryRow({ entry }: { entry: LogEntry }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  // Flipped the instant the confirm dialog is accepted so the button can't
  // flash back to enabled in the gap between the mutation resolving and the
  // invalidated log query actually refetching with the new "reversed"/gone
  // status — reset on error so a failed attempt can be retried.
  const [reverseConfirmed, setReverseConfirmed] = useState(false);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);

  const invalidate = () => {
    void queryClient.invalidateQueries(
      trpc.distribution.log.list.queryFilter(),
    );
    void queryClient.invalidateQueries(
      trpc.paycheck.matches.list.queryFilter(),
    );
    void queryClient.invalidateQueries(
      trpc.distribution.direct.list.queryFilter(),
    );
    // The category cache's Assigned/Balance figures include a local-only
    // overlay of previewed distributions (see `getCachedCategories`) — a
    // reverse/delete here removes this entry's contribution to that overlay,
    // so refetch so the category views update to match.
    void queryClient.invalidateQueries(
      trpc.distribution.categories.list.queryFilter(),
    );
  };

  const reverseRule = useMutation(
    trpc.distribution.history.reverse.mutationOptions({
      onSuccess: invalidate,
      onError: (err) => {
        setError(err.message);
        setReverseConfirmed(false);
      },
    }),
  );
  const reverseDirect = useMutation(
    trpc.distribution.direct.reverse.mutationOptions({
      onSuccess: invalidate,
      onError: (err) => {
        setError(err.message);
        setReverseConfirmed(false);
      },
    }),
  );

  // TESTING ONLY — hard-deletes the log row (and, for a rule match, resets
  // it back to "matched") so demo data can be wiped between runs. Remove
  // this once the app-side demo flow doesn't need repeated resets.
  const deleteRule = useMutation(
    trpc.distribution.history.delete.mutationOptions({
      onSuccess: invalidate,
      onError: (err) => {
        setError(err.message);
        setDeleteConfirmed(false);
      },
    }),
  );
  const deleteDirect = useMutation(
    trpc.distribution.direct.delete.mutationOptions({
      onSuccess: invalidate,
      onError: (err) => {
        setError(err.message);
        setDeleteConfirmed(false);
      },
    }),
  );

  const reversePending =
    entry.source === "rule" ? reverseRule.isPending : reverseDirect.isPending;
  const deletePending =
    entry.source === "rule" ? deleteRule.isPending : deleteDirect.isPending;

  // Reverse + Delete are one user action for a still-"previewed" entry — undo
  // the local record, then immediately remove the entry — mirroring Transfer/
  // Sweep's own logs (see `SweepHistoryRow`/`TransferHistoryRow`). Only valid
  // for "previewed": nothing real ever happened, so there's nothing to keep.
  const handleReverseAndDelete = () => {
    setError(null);
    if (
      !confirm(
        `Reverse and delete this distribution (${formatMilliunits(entry.totalAmountMilliunits)} — ${entry.title})? This only undoes our own record — it never touched real YNAB — then permanently removes the log entry.`,
      )
    ) {
      return;
    }
    setReverseConfirmed(true);
    if (entry.source === "rule") {
      reverseRule.mutate(
        { id: entry.id },
        { onSuccess: () => deleteRule.mutate({ id: entry.id }) },
      );
    } else {
      reverseDirect.mutate(
        { id: entry.id },
        { onSuccess: () => deleteDirect.mutate({ id: entry.id }) },
      );
    }
  };

  // Standalone Reverse (no delete) for an "applied"/"failed"/"applying"
  // entry — a real write happened (fully or partially); reversing it issues
  // the opposite real YNAB write for whatever actually applied, and the row
  // stays as the historical record (now "reversed" or, on partial failure,
  // "reverse_failed") rather than being deleted.
  const handleReverseOnly = () => {
    setError(null);
    if (
      !confirm(
        `Reverse this distribution (${formatMilliunits(entry.totalAmountMilliunits)} — ${entry.title})? This issues the opposite real write(s) in YNAB for whatever was actually applied.`,
      )
    ) {
      return;
    }
    setReverseConfirmed(true);
    if (entry.source === "rule") {
      reverseRule.mutate(
        { id: entry.id },
        { onError: () => setReverseConfirmed(false) },
      );
    } else {
      reverseDirect.mutate(
        { id: entry.id },
        { onError: () => setReverseConfirmed(false) },
      );
    }
  };

  // TESTING ONLY — see the deleteRule/deleteDirect mutations above. Only
  // offered once an entry is fully "reversed" (real or simulated) — a real,
  // not-yet-reversed entry is the only record that real money moved.
  const handleDelete = () => {
    setError(null);
    if (
      !confirm(
        `Permanently delete this log entry (${formatMilliunits(entry.totalAmountMilliunits)} — ${entry.title})? This is a testing-only shortcut and cannot be undone.`,
      )
    ) {
      return;
    }
    setDeleteConfirmed(true);
    if (entry.source === "rule") {
      deleteRule.mutate({ id: entry.id });
    } else {
      deleteDirect.mutate({ id: entry.id });
    }
  };

  const isRealPending = ["applied", "failed", "applying"].includes(
    entry.status,
  );

  return (
    <LogEntryCard
      title={entry.title}
      timestamp={new Date(entry.createdAt)}
      totalAmountMilliunits={entry.totalAmountMilliunits}
      status={entry.status}
      sections={groupSplits(entry.splits)}
      splitsCount={entry.splits.length}
      reverseAndDelete={
        entry.status === "previewed" && !reverseConfirmed
          ? {
              onClick: handleReverseAndDelete,
              pending: reversePending || deletePending,
            }
          : null
      }
      reverse={
        isRealPending && !reverseConfirmed
          ? { onClick: handleReverseOnly, pending: reversePending }
          : null
      }
      onDelete={
        entry.status === "reversed" && !deleteConfirmed
          ? { onClick: handleDelete, pending: deletePending }
          : null
      }
      error={error ?? entry.failureReason}
    />
  );
}

/**
 * Every category allocation ever previewed, from either distribution flow:
 * a paycheck rule match (`DistributeForm`, triggered manually from the
 * Distribution page or off a match a scheduled/manual rule check produced)
 * or a direct "Ready to Assign" split (`DirectDistributeForm` on the Home
 * page). Each entry lists the categories it allocated to and, while still
 * "previewed", a combined Reverse & Delete button — see `reverseDistribution`
 * / `reverseDirectDistribution` for what reversing actually does (a local
 * bookkeeping undo only; nothing here ever wrote to real YNAB) — followed by
 * a hard delete of the log entry once that succeeds.
 */
export function DistributionLog() {
  const [open, setOpen] = useState(false);
  const trpc = useTRPC();
  const log = useQuery(trpc.distribution.log.list.queryOptions());

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div className="flex flex-col gap-3">
        <div className="border-b pb-3">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="hover:bg-accent -m-1 flex shrink-0 items-center gap-3 rounded-sm p-1 text-left"
            >
              <span
                aria-hidden
                className="text-muted-foreground text-3xl leading-none"
              >
                {open ? "▾" : "▸"}
              </span>
              <h2 className="text-xl font-semibold">Distribution Log</h2>
            </button>
          </CollapsibleTrigger>
        </div>
        {!open && log.data && log.data[0] && (
          <ul className="flex flex-col gap-2">
            <LogEntryRow entry={log.data[0]} />
          </ul>
        )}
        <CollapsibleContent className="flex flex-col gap-3">
          {log.isLoading && (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          )}
          {!log.isLoading && log.data?.length === 0 && (
            <p className="text-muted-foreground text-sm">
              No distributions logged yet.
            </p>
          )}
          {log.data && log.data.length > 0 && (
            <ul className="animate-in fade-in-0 flex flex-col gap-2 duration-300">
              {log.data.map((entry) => (
                <LogEntryRow
                  key={`${entry.source}-${entry.id}`}
                  entry={entry}
                />
              ))}
            </ul>
          )}
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}
