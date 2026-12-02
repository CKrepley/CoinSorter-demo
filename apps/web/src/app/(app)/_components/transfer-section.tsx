"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { RouterOutputs } from "@coinsorter/api";
import type { TransferSplit } from "@coinsorter/db/schema";
import { Button } from "@coinsorter/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@coinsorter/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@coinsorter/ui/dialog";
import { Skeleton } from "@coinsorter/ui/skeleton";

import type { Category, GoalAmountPeriod } from "./goal-category-table";
import type { LogSplitSection } from "./log-entry-card";
import { useTRPC } from "~/trpc/react";
import { useLocalTestingStatus } from "../../_components/settings-menu";
import { useCategoryCache } from "./category-cache";
import { useEditMode } from "./edit-mode-context";
import { EnabledSwitch } from "./enabled-switch";
import {
  formatMilliunits,
  goalAmountForPeriod,
  useBudgetAdaptationLayer,
} from "./goal-category-table";
import { LogEntryCard } from "./log-entry-card";
import { ScalarField, WiringDiagram } from "./wiring-diagram";

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

type TransferRule = RouterOutputs["transfer"]["rules"]["list"][number];

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

function cadenceLabel(rule: {
  cadence: string;
  dayOfWeek: number | null;
  dayOfMonth: number | null;
}): string {
  if (rule.cadence === "weekly") {
    return `Weekly · ${rule.dayOfWeek != null ? WEEKDAY_NAMES[rule.dayOfWeek] : "—"}`;
  }
  return `Monthly · ${rule.dayOfMonth != null ? ordinal(rule.dayOfMonth) : "—"}`;
}

/** Next date this move's own schedule config points to — display only; the
 * daily cron (see the doc comment on `TransferRule`) is what actually fires
 * against it. Today counts as "next" if it's already the right day. */
function nextOccurrence(rule: {
  cadence: string;
  dayOfWeek: number | null;
  dayOfMonth: number | null;
}): Date | null {
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  );
  if (rule.cadence === "weekly" && rule.dayOfWeek != null) {
    const diff = (rule.dayOfWeek - startOfToday.getDay() + 7) % 7;
    const next = new Date(startOfToday);
    next.setDate(next.getDate() + diff);
    return next;
  }
  if (rule.cadence === "monthly" && rule.dayOfMonth != null) {
    let next = new Date(now.getFullYear(), now.getMonth(), rule.dayOfMonth);
    if (next < startOfToday)
      next = new Date(now.getFullYear(), now.getMonth() + 1, rule.dayOfMonth);
    return next;
  }
  return null;
}

function formatDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/** Every Funds⇄Spending wire's amount for this move — the wired Spending
 * category's own goal for the move's cadence (weekly/monthly), amortized
 * the same way `goalAmountForPeriod` does everywhere else, times the
 * move's own scalar. Skips a pair with no goal or a non-positive result. */
function computeTransferSplits(
  rule: { cadence: string; scalarPercent: number },
  wires: { savingsCategoryId: string; spendingCategoryId: string }[],
  fundsById: Map<string, Category>,
  spendingById: Map<string, Category>,
): TransferSplit[] {
  const period: GoalAmountPeriod =
    rule.cadence === "weekly" ? "weekly" : "monthly";
  const factor = rule.scalarPercent / 100;
  const splits: TransferSplit[] = [];
  for (const wire of wires) {
    const fundsCat = fundsById.get(wire.savingsCategoryId);
    const spendingCat = spendingById.get(wire.spendingCategoryId);
    if (!fundsCat || !spendingCat) continue;
    const amount = goalAmountForPeriod(spendingCat, period);
    if (amount == null) continue;
    const scaled = Math.round(amount * factor);
    if (scaled <= 0) continue;
    splits.push({
      fundsCategoryId: fundsCat.id,
      fundsCategoryName: fundsCat.name,
      spendingCategoryId: spendingCat.id,
      spendingCategoryName: spendingCat.name,
      amountMilliunits: scaled,
      // Spending is the side that actually gains this move's amount.
      balanceBeforeMilliunits: spendingCat.balance,
      balanceAfterMilliunits: spendingCat.balance + scaled,
    });
  }
  return splits;
}

/**
 * The wiring diagram's middle-header "Next run" control — Edit Mode swaps
 * to the editable Frequency/Day-of-X inputs (the Spending Multiplier moved
 * out to the Spending column's own header instead, via `ScalarField`, since
 * it's a different number from anything schedule-related); outside Edit
 * Mode it's a single plain readout combining the cadence, next date, and
 * this move's current total — no longer a dropdown toggle itself; the same
 * line-item breakdown now only ever appears inside the Manually Trigger
 * confirmation dialog (see `TransferSection`), not as a separate always-
 * available disclosure here.
 */
function NextRunControl({
  editMode,
  rule,
  next,
  total,
  onUpdateRule,
}: {
  editMode: boolean;
  rule: TransferRule;
  next: Date | null;
  total: number;
  onUpdateRule: (patch: {
    cadence?: "weekly" | "monthly";
    dayOfWeek?: number;
    dayOfMonth?: number;
  }) => void;
}) {
  if (editMode) {
    return (
      <div className="flex flex-wrap items-end justify-center gap-2">
        <label className="flex flex-col gap-1 text-[11px]">
          <span className="text-muted-foreground font-medium tracking-wide uppercase">
            Frequency
          </span>
          <select
            className="border-input bg-background hover:border-primary focus:border-primary rounded-md border-2 px-2 py-1 text-xs font-medium shadow-sm focus:outline-none"
            value={rule.cadence}
            onChange={(e) =>
              onUpdateRule({ cadence: e.target.value as "weekly" | "monthly" })
            }
          >
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
        </label>
        {rule.cadence === "weekly" ? (
          <label className="flex flex-col gap-1 text-[11px]">
            <span className="text-muted-foreground font-medium tracking-wide uppercase">
              Day of week
            </span>
            <select
              className="border-input bg-background hover:border-primary focus:border-primary rounded-md border-2 px-2 py-1 text-xs font-medium shadow-sm focus:outline-none"
              value={rule.dayOfWeek ?? ""}
              onChange={(e) =>
                onUpdateRule({ dayOfWeek: Number(e.target.value) })
              }
            >
              <option value="" disabled>
                Select…
              </option>
              {WEEKDAY_NAMES.map((name, i) => (
                <option key={name} value={i}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="flex flex-col gap-1 text-[11px]">
            <span className="text-muted-foreground font-medium tracking-wide uppercase">
              Day of month
            </span>
            <input
              className="border-input bg-background focus:border-primary w-16 rounded-md border-2 px-2 py-1 text-xs font-medium shadow-sm focus:outline-none"
              type="number"
              min={1}
              max={31}
              value={rule.dayOfMonth ?? ""}
              onChange={(e) =>
                onUpdateRule({
                  dayOfMonth: Math.max(
                    1,
                    Math.min(31, Number(e.target.value) || 1),
                  ),
                })
              }
            />
          </label>
        )}
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 p-1 text-sm">
      <span className="text-muted-foreground text-[10px] font-medium tracking-wide uppercase">
        Next run
      </span>
      <span className="font-medium whitespace-nowrap">
        {cadenceLabel(rule)}
        {next && ` · ${formatDate(next)}`}
      </span>
      <span className="font-semibold tabular-nums">
        - {formatMilliunits(total)}
      </span>
    </div>
  );
}

type TransferHistoryEntry =
  RouterOutputs["transfer"]["history"]["list"][number];

/** Groups a logged move's splits by Funds category (alphabetical), one labeled
 * section per Funds category listing the Spending categories it feeds — same
 * layout as the Sweep Log's per-Savings sections. Grouped by Funds rather than
 * Spending because each Spending category has exactly one Funds wire, so
 * grouping by the receiving side would be one row per section. The splits'
 * balances are the Spending side's, which are distinct categories here, so the
 * header's summed before/amount/after (the `LogEntryCard` default) is correct. */
function sectionsByFunds(
  splits: TransferHistoryEntry["splits"],
): LogSplitSection[] {
  const groups = new Map<string, { name: string; splits: typeof splits }>();
  for (const s of splits) {
    const group = groups.get(s.fundsCategoryId);
    if (group) group.splits.push(s);
    else
      groups.set(s.fundsCategoryId, { name: s.fundsCategoryName, splits: [s] });
  }

  return [...groups]
    .sort(([, a], [, b]) => a.name.localeCompare(b.name))
    .map(([fundsCategoryId, group]) => ({
      key: fundsCategoryId,
      label: group.name,
      splits: group.splits.map((s) => ({
        key: s.spendingCategoryId,
        label: s.spendingCategoryName,
        balanceBeforeMilliunits: s.balanceBeforeMilliunits,
        amountMilliunits: s.amountMilliunits,
        balanceAfterMilliunits: s.balanceAfterMilliunits,
      })),
    }));
}

/** One logged Funds Day Transfer preview — same card/collapsible-splits/
 * Reverse+Delete design as the Distribution Log (`LogEntryCard`), per the
 * user's explicit request that this log "copy the same design, details, and
 * style." Splits are bucketed by Funds category (`sectionsByFunds`). */
function TransferHistoryRow({ row }: { row: TransferHistoryEntry }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [reverseConfirmed, setReverseConfirmed] = useState(false);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);

  const invalidate = () =>
    queryClient.invalidateQueries(trpc.transfer.history.list.queryFilter());
  const reverseMutation = useMutation(
    trpc.transfer.history.reverse.mutationOptions({
      onSuccess: invalidate,
      onError: (err) => {
        setError(err.message);
        setReverseConfirmed(false);
      },
    }),
  );
  const deleteMutation = useMutation(
    trpc.transfer.history.delete.mutationOptions({
      onSuccess: invalidate,
      onError: (err) => {
        setError(err.message);
        setDeleteConfirmed(false);
      },
    }),
  );

  // Reverse + Delete are one user action for Transfer's own log — undo the
  // local record, then immediately remove the entry, rather than the
  // Distribution Log's two separate buttons/steps. Only valid for
  // "previewed": nothing real ever happened, so there's nothing to keep.
  const handleReverseAndDelete = () => {
    setError(null);
    if (
      !confirm(
        `Reverse and delete this transfer move (${formatMilliunits(row.totalMilliunits)} — ${row.ruleNameSnapshot})? This only undoes our own record — it never touched real YNAB — then permanently removes the log entry.`,
      )
    ) {
      return;
    }
    setReverseConfirmed(true);
    reverseMutation.mutate(
      { id: row.id },
      { onSuccess: () => deleteMutation.mutate({ id: row.id }) },
    );
  };

  // Standalone Reverse (no delete) for an "applied"/"failed"/"applying" move
  // — a real write happened; reversing issues the opposite real YNAB writes
  // for whatever actually applied, and the row stays as history.
  const handleReverseOnly = () => {
    setError(null);
    if (
      !confirm(
        `Reverse this transfer move (${formatMilliunits(row.totalMilliunits)} — ${row.ruleNameSnapshot})? This issues the opposite real write(s) in YNAB for whatever was actually applied.`,
      )
    ) {
      return;
    }
    setReverseConfirmed(true);
    reverseMutation.mutate(
      { id: row.id },
      { onError: () => setReverseConfirmed(false) },
    );
  };

  const handleDelete = () => {
    setError(null);
    if (
      !confirm(
        `Permanently delete this log entry (${formatMilliunits(row.totalMilliunits)} — ${row.ruleNameSnapshot})? This is a testing-only shortcut and cannot be undone.`,
      )
    ) {
      return;
    }
    setDeleteConfirmed(true);
    deleteMutation.mutate({ id: row.id });
  };

  const isRealPending = ["applied", "failed", "applying"].includes(row.status);

  return (
    <LogEntryCard
      title={row.ruleNameSnapshot}
      timestamp={new Date(row.createdAt)}
      totalAmountMilliunits={row.totalMilliunits}
      status={row.status}
      splitsCount={row.splits.length}
      splitsNounSingular="wire"
      splitsNounPlural="wires"
      sections={sectionsByFunds(row.splits)}
      reverseAndDelete={
        row.status === "previewed" && !reverseConfirmed
          ? {
              onClick: handleReverseAndDelete,
              pending: reverseMutation.isPending || deleteMutation.isPending,
            }
          : null
      }
      reverse={
        isRealPending && !reverseConfirmed
          ? { onClick: handleReverseOnly, pending: reverseMutation.isPending }
          : null
      }
      onDelete={
        row.status === "reversed" && !deleteConfirmed
          ? { onClick: handleDelete, pending: deleteMutation.isPending }
          : null
      }
      error={error ?? row.failureReason}
    />
  );
}

/**
 * Distribution page's Funds Day Transfer section — a single schedule +
 * scalar applied across every Funds⇄Spending wire. No add/edit/delete UI —
 * `TransferRule` the table can technically hold more than one row, but this
 * page only ever reads/writes the first one, auto-creating it on first load
 * if none exists yet (the daily cron, unlike this page, processes *every*
 * active rule — see `runScheduledMoneyMoves` — so a second rule added
 * directly in the database would run on its own schedule without ever
 * showing up here). "Manually Trigger" logs the computed splits as history
 * — a real YNAB write unless the "Local Testing" firewall is on, same as
 * every other write path in this app. The same computation also runs
 * automatically once a day, gated by this rule's own "Enabled" toggle and
 * its cadence/day, via the `/api/cron/run-scheduled-money-moves` Vercel
 * Cron (see the doc comment on `TransferRule`).
 *
 * Layout: Enabled + Manually Trigger sit top-right of the whole section
 * (not tucked into a schedule-config row below); the schedule itself
 * (Frequency/Day-of-X in Edit Mode, or a clickable Next-run+total readout
 * otherwise) lives inside the wiring diagram's own top row, centered
 * alongside its Weekly/Bi-Weekly/Monthly period toggle — see
 * `NextRunControl` and `WiringDiagram`'s `middleHeaderExtra`.
 */
export function TransferSection() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { categories } = useCategoryCache();
  const { editMode } = useEditMode();
  // Live Funds Multiplier value, for enforcing the "Spending Multiplier
  // must stay at least 0.1 below Funds Multiplier" floor when committing an
  // edit to the Spending Multiplier below — see `WiringDiagram`'s own
  // `commitOverageMultiplier` for the matching floor enforced in the other
  // direction.
  const { scalar: fundsMultiplier } = useBudgetAdaptationLayer();
  const rules = useQuery(trpc.transfer.rules.list.queryOptions());
  const wires = useQuery(trpc.reservoir.wires.list.queryOptions());
  const history = useQuery(trpc.transfer.history.list.queryOptions());

  const invalidateWires = () =>
    queryClient.invalidateQueries(trpc.reservoir.wires.list.queryFilter());
  const setWire = useMutation(
    trpc.reservoir.wires.set.mutationOptions({ onSuccess: invalidateWires }),
  );
  const removeWire = useMutation(
    trpc.reservoir.wires.remove.mutationOptions({ onSuccess: invalidateWires }),
  );

  const createRule = useMutation(
    trpc.transfer.rules.create.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries(trpc.transfer.rules.list.queryFilter()),
    }),
  );
  const [autoCreateAttempted, setAutoCreateAttempted] = useState(false);
  useEffect(() => {
    if (!rules.data || rules.data.length > 0 || autoCreateAttempted) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAutoCreateAttempted(true);
    createRule.mutate({
      name: "Funds Day",
      cadence: "weekly",
      dayOfWeek: 5,
      dayOfMonth: null,
      scalarPercent: 100,
    });
    // `createRule` (a fresh `useMutation` object every render) deliberately
    // left out of the deps — this should only ever fire once, guarded by
    // `autoCreateAttempted`, not re-run just because the mutation object's
    // reference changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rules.data, autoCreateAttempted]);

  const invalidateRules = () =>
    queryClient.invalidateQueries(trpc.transfer.rules.list.queryFilter());
  const invalidateHistory = () =>
    queryClient.invalidateQueries(trpc.transfer.history.list.queryFilter());
  const updateRule = useMutation(
    trpc.transfer.rules.update.mutationOptions({ onSuccess: invalidateRules }),
  );
  const logHistory = useMutation(
    trpc.transfer.history.log.mutationOptions({ onSuccess: invalidateHistory }),
  );

  const [confirmTriggerOpen, setConfirmTriggerOpen] = useState(false);
  const [sectionOpen, setSectionOpen] = useState(false);
  const [editingScalar, setEditingScalar] = useState<string | null>(null);
  const localTesting = useLocalTestingStatus();

  const fundsGroup = categories.data?.categoryGroups.find(
    (g) => !g.hidden && g.name === "Funds",
  );
  const spendingGroup = categories.data?.categoryGroups.find(
    (g) => !g.hidden && g.name === "Spending",
  );
  const fundsById = new Map(
    (fundsGroup?.categories ?? []).map((c) => [c.id, c]),
  );
  const spendingById = new Map(
    (spendingGroup?.categories ?? []).map((c) => [c.id, c]),
  );
  const rule = rules.data?.[0];

  const splits = rule
    ? computeTransferSplits(rule, wires.data ?? [], fundsById, spendingById)
    : [];
  const total = splits.reduce((sum, s) => sum + s.amountMilliunits, 0);
  const next = rule ? nextOccurrence(rule) : null;
  const scalarMultiplier = rule ? rule.scalarPercent / 100 : 1;
  const lastRan = (history.data ?? []).reduce<Date | null>((latest, row) => {
    const at = new Date(row.createdAt);
    return !latest || at > latest ? at : latest;
  }, null);

  const handleConfirmTrigger = () => {
    if (!rule) return;
    logHistory.mutate(
      {
        transferRuleId: rule.id,
        ruleNameSnapshot: rule.name,
        scalarPercent: rule.scalarPercent,
        splits,
        totalMilliunits: total,
      },
      { onSuccess: () => setConfirmTriggerOpen(false) },
    );
  };

  return (
    <section className="bg-card flex flex-col gap-3 rounded-lg border p-5 shadow-sm">
      <Collapsible
        open={sectionOpen}
        onOpenChange={setSectionOpen}
        className="flex flex-col gap-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="hover:bg-accent -m-1 flex shrink-0 items-center gap-3 rounded-sm p-1 text-left"
            >
              <span
                aria-hidden
                className="text-muted-foreground text-3xl leading-none"
              >
                {sectionOpen ? "▾" : "▸"}
              </span>
              <h2 className="text-xl font-semibold">Funds Day Transfer</h2>
            </button>
          </CollapsibleTrigger>
          {rule && (
            <div className="flex flex-1 flex-wrap items-center justify-center gap-6">
              <NextRunControl
                editMode={editMode}
                rule={rule}
                next={next}
                total={total}
                onUpdateRule={(patch) =>
                  updateRule.mutate({ id: rule.id, ...patch })
                }
              />
              <span className="text-sm whitespace-nowrap">
                <span className="text-muted-foreground text-[10px] font-medium tracking-wide uppercase">
                  Last ran{" "}
                </span>
                <span className="font-medium">
                  {lastRan ? formatDate(lastRan) : "—"}
                </span>
              </span>
            </div>
          )}
          {rule && (
            <div className="flex items-center gap-3">
              <EnabledSwitch
                enabled={rule.active}
                onToggle={() =>
                  updateRule.mutate({ id: rule.id, active: !rule.active })
                }
                label="this transfer"
              />
              {editMode && (
                <Button
                  size="sm"
                  disabled={splits.length === 0 || logHistory.isPending}
                  onClick={() => setConfirmTriggerOpen(true)}
                >
                  {logHistory.isPending ? "Logging…" : "Manually Trigger"}
                </Button>
              )}
            </div>
          )}
        </div>

        <CollapsibleContent className="flex flex-col gap-3">
          {categories.isLoading && (
            <div className="flex justify-between gap-16">
              <div className="flex w-full flex-col gap-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
              <div className="flex w-full flex-col gap-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            </div>
          )}

          {categories.data && rule && (
            <div className="animate-in fade-in-0 flex flex-col gap-3 duration-300">
              <WiringDiagram
                categories={categories.data}
                editMode={editMode}
                leftGroupName="Funds"
                rightGroupName="Spending"
                priorityLeftNames={["Food", "Business", "Personal"]}
                showGoals
                wires={wires.data}
                onSetWire={(wire) => setWire.mutate(wire)}
                onRemoveWire={(spendingCategoryId) =>
                  removeWire.mutate({ spendingCategoryId })
                }
                rightOverageScalar={scalarMultiplier}
                rightHeaderExtra={
                  <ScalarField
                    label="Spending Multiplier"
                    editMode={editMode}
                    value={scalarMultiplier}
                    editingValue={editingScalar}
                    onFocus={() =>
                      setEditingScalar(scalarMultiplier.toFixed(2))
                    }
                    onChange={setEditingScalar}
                    onBlur={(raw) => {
                      setEditingScalar(null);
                      let multiplier = Number(raw) || 0;
                      const ceiling =
                        Math.round((fundsMultiplier - 0.1) * 100) / 100;
                      multiplier = Math.min(multiplier, ceiling);
                      updateRule.mutate({
                        id: rule.id,
                        scalarPercent: Math.round(multiplier * 100),
                      });
                    }}
                    title="Multiplies each wired category's own goal (1 = exactly the goal, 1.25 = 25% more). Must stay at least 0.1 below the Funds Multiplier."
                  />
                }
              />
            </div>
          )}

          {!categories.isLoading && !categories.data && (
            <p className="text-muted-foreground text-sm">
              No cached categories yet — use the settings menu (top right) to
              refresh from YNAB.
            </p>
          )}
          {categories.data && !rule && (
            <p className="text-muted-foreground text-sm">Setting up…</p>
          )}
          <hr className="border-border" />
        </CollapsibleContent>

        {rule && (
          <Dialog
            open={confirmTriggerOpen}
            onOpenChange={(open) => {
              if (!open) setConfirmTriggerOpen(false);
            }}
          >
            <DialogContent className="sm:max-w-3xl">
              <DialogHeader>
                <DialogTitle>Manually Trigger Funds Day Transfer?</DialogTitle>
                <DialogDescription>
                  {localTesting.data?.localTestingEnabled
                    ? "Local Testing is on — this logs the move locally and applies it to the local-only category overlay; nothing is written to real YNAB."
                    : "This moves the amounts below directly in your real YNAB budget."}
                </DialogDescription>
              </DialogHeader>
              <div className="max-h-[40rem] overflow-y-auto rounded-md border">
                {splits.length === 0 ? (
                  <p className="text-muted-foreground p-4 text-sm">
                    No wired Funds⇄Spending pair has a {rule.cadence} goal to
                    move right now.
                  </p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-muted-foreground border-b text-left text-xs font-medium tracking-wide uppercase">
                        <th className="px-3 py-1.5">Funds Source</th>
                        <th className="px-3 py-1.5">Spending Destination</th>
                        <th className="px-3 py-1.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {splits.map((split) => (
                        <tr
                          key={split.spendingCategoryId}
                          className="border-b last:border-0"
                        >
                          <td className="px-3 py-1.5">
                            {split.fundsCategoryName}
                          </td>
                          <td className="px-3 py-1.5">
                            {split.spendingCategoryName}
                          </td>
                          <td className="px-3 py-1.5 text-right font-medium tabular-nums">
                            {formatMilliunits(split.amountMilliunits)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t font-semibold">
                        <td className="px-3 py-1.5" colSpan={2}>
                          Total
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums">
                          {formatMilliunits(total)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                )}
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setConfirmTriggerOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleConfirmTrigger}
                  disabled={splits.length === 0 || logHistory.isPending}
                >
                  {logHistory.isPending ? "Logging…" : "Confirm & Trigger"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}

        {!sectionOpen && history.data?.[0] && (
          <div className="flex flex-col gap-2">
            <h2 className="text-xl font-semibold">Transfer Log</h2>
            <ul className="flex flex-col gap-2">
              <TransferHistoryRow row={history.data[0]} />
            </ul>
          </div>
        )}

        <CollapsibleContent>
          <div className="flex flex-col gap-2">
            <h2 className="text-xl font-semibold">Transfer Log</h2>
            {history.isLoading && (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            )}
            {!history.isLoading && (history.data ?? []).length === 0 && (
              <p className="text-muted-foreground text-sm">
                No transfer moves logged yet.
              </p>
            )}
            {(history.data ?? []).length > 0 && (
              <ul className="flex flex-col gap-2">
                {(history.data ?? []).map((row) => (
                  <TransferHistoryRow key={row.id} row={row} />
                ))}
              </ul>
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}
