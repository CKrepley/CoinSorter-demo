"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { RouterOutputs } from "@coinsorter/api";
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

import type { LogSplitRow, LogSplitSection } from "./log-entry-card";
import type { Wire } from "./wiring-diagram";
import { useTRPC } from "~/trpc/react";
import { useLocalTestingStatus } from "../../_components/settings-menu";
import { useCategoryCache } from "./category-cache";
import { useEditMode } from "./edit-mode-context";
import { EnabledSwitch } from "./enabled-switch";
import { formatMilliunits } from "./goal-category-table";
import { LogEntryCard } from "./log-entry-card";
import { WiringDiagram } from "./wiring-diagram";

interface SweepSplit {
  spendingCategoryId: string;
  spendingCategoryName: string;
  savingsCategoryId: string;
  savingsCategoryName: string;
  amountMilliunits: number;
  balanceBeforeMilliunits: number;
  balanceAfterMilliunits: number;
  spendingBalanceBeforeMilliunits: number;
}

type SweepHistoryEntry =
  RouterOutputs["savingsSweep"]["history"]["list"][number];

/** What a split's Reserves cut adds up to — 0 for every entry logged before the cut existed. */
function reserveTotalOf(split: {
  reserveAllocations?: { amountMilliunits: number }[];
}): number {
  return (split.reserveAllocations ?? []).reduce(
    (sum, a) => sum + a.amountMilliunits,
    0,
  );
}

/** Groups a logged sweep's splits by their end Savings category (alphabetical),
 * one labeled section per destination listing the Spending categories that fed
 * it. Each split stored the Savings balance as of logging, so several sources
 * into one destination all carry the same "before" — rows are made cumulative
 * here (each row starts where the previous one ended) and the header gets the
 * destination's true before/total/after rather than a sum of the rows. Rows and
 * the header show only what Savings actually received; a sweep that carved a
 * Reserves cut off each split lists that cut as extra "→ Reserves › …" rows
 * under the destination, so the section still adds up to the swept amount.
 * Entries from before the cut have none and render as they always did. */
function sectionsBySavings(
  splits: SweepHistoryEntry["splits"],
  /** Current goal target per Spending category id (null when unknown) — only
   * used to reconstruct the balance for entries logged before it was stored. */
  goalTargetOf: (categoryId: string) => number | null,
): LogSplitSection[] {
  // Reserves balances run across the whole log (every group adds to the same
  // two categories), so each row starts where the previous group left off.
  const reserveRunning = new Map<string, number>();
  const groups = new Map<string, { name: string; splits: typeof splits }>();
  for (const s of splits) {
    const group = groups.get(s.savingsCategoryId);
    if (group) group.splits.push(s);
    else
      groups.set(s.savingsCategoryId, {
        name: s.savingsCategoryName,
        splits: [s],
      });
  }

  return [...groups]
    .sort(([, a], [, b]) => a.name.localeCompare(b.name))
    .map(([savingsCategoryId, group]) => {
      const base = group.splits[0]?.balanceBeforeMilliunits ?? null;
      // Line items are the Spending categories the money came out of, so they
      // are subtractive: the full swept amount leaves each one.
      const rows: LogSplitRow[] = group.splits.map((s) => {
        // Entries logged before the Spending balance was stored: a sweep
        // leaves a category at its goal, so before = goal + swept amount
        // (accurate unless the goal has changed since).
        const goal = goalTargetOf(s.spendingCategoryId);
        const before =
          s.spendingBalanceBeforeMilliunits ??
          (goal == null ? null : goal + s.amountMilliunits);
        return {
          key: s.spendingCategoryId,
          label: s.spendingCategoryName,
          balanceBeforeMilliunits: before,
          amountMilliunits: -s.amountMilliunits,
          balanceAfterMilliunits:
            before == null ? null : before - s.amountMilliunits,
        };
      });
      const amount = group.splits.reduce(
        (sum, s) => sum + s.amountMilliunits - reserveTotalOf(s),
        0,
      );

      // This destination's Reserves cut, summed per Reserves category.
      const reserveByCategory = new Map<
        string,
        { name: string; amount: number; before: number | null }
      >();
      for (const s of group.splits) {
        for (const a of s.reserveAllocations ?? []) {
          const existing = reserveByCategory.get(a.categoryId);
          if (existing) existing.amount += a.amountMilliunits;
          else
            reserveByCategory.set(a.categoryId, {
              name: a.categoryName,
              amount: a.amountMilliunits,
              before: a.balanceBeforeMilliunits ?? null,
            });
        }
      }
      const reserveRows: LogSplitRow[] = [...reserveByCategory].map(
        ([categoryId, r]) => {
          const before = reserveRunning.get(categoryId) ?? r.before;
          const after = before == null ? null : before + r.amount;
          if (after != null) reserveRunning.set(categoryId, after);
          return {
            key: `reserve-${categoryId}`,
            label: `→ Reserves › ${r.name}`,
            balanceBeforeMilliunits: before,
            amountMilliunits: r.amount,
            balanceAfterMilliunits: after,
          };
        },
      );

      return {
        key: savingsCategoryId,
        label: group.name,
        totals: {
          before: base,
          amount,
          after: base == null ? null : base + amount,
        },
        splits: [...rows, ...reserveRows],
      };
    });
}

/** One logged Sweep Budgets preview — same card/collapsible-splits/
 * Reverse+Delete design as the Distribution Log (`LogEntryCard`), mirroring
 * `TransferHistoryRow` in transfer-section.tsx. Splits are bucketed by end
 * Savings category (`sectionsBySavings`). There's no rule name to title this
 * with (Sweep has no rule concept, unlike Transfer), so it uses a fixed
 * title. */
function SweepHistoryRow({ row }: { row: SweepHistoryEntry }) {
  const trpc = useTRPC();
  const { categories } = useCategoryCache();
  const goalTargetOf = (categoryId: string): number | null => {
    for (const group of categories.data?.categoryGroups ?? []) {
      const cat = group.categories.find((c) => c.id === categoryId);
      if (cat) return cat.goalTarget ?? 0;
    }
    return null;
  };
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [reverseConfirmed, setReverseConfirmed] = useState(false);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);

  const invalidate = () =>
    queryClient.invalidateQueries(trpc.savingsSweep.history.list.queryFilter());
  const reverseMutation = useMutation(
    trpc.savingsSweep.history.reverse.mutationOptions({
      onSuccess: invalidate,
      onError: (err) => {
        setError(err.message);
        setReverseConfirmed(false);
      },
    }),
  );
  const deleteMutation = useMutation(
    trpc.savingsSweep.history.delete.mutationOptions({
      onSuccess: invalidate,
      onError: (err) => {
        setError(err.message);
        setDeleteConfirmed(false);
      },
    }),
  );

  // Reverse + Delete are one user action for Sweep's own log — undo the
  // local record, then immediately remove the entry, rather than the
  // Distribution Log's two separate buttons/steps. Only valid for
  // "previewed": nothing real ever happened, so there's nothing to keep.
  const handleReverseAndDelete = () => {
    setError(null);
    if (
      !confirm(
        `Reverse and delete this sweep (${formatMilliunits(row.totalMilliunits)})? This only undoes our own record — it never touched real YNAB — then permanently removes the log entry.`,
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

  // Standalone Reverse (no delete) for an "applied"/"failed"/"applying"
  // sweep — a real write happened; reversing issues the opposite real YNAB
  // writes for whatever actually applied, and the row stays as history.
  const handleReverseOnly = () => {
    setError(null);
    if (
      !confirm(
        `Reverse this sweep (${formatMilliunits(row.totalMilliunits)})? This issues the opposite real write(s) in YNAB for whatever was actually applied.`,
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
        `Permanently delete this log entry (${formatMilliunits(row.totalMilliunits)})? This is a testing-only shortcut and cannot be undone.`,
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
      title="Sweep Budgets"
      timestamp={new Date(row.createdAt)}
      totalAmountMilliunits={row.totalMilliunits}
      status={row.status}
      splitsCount={row.splits.length}
      sections={sectionsBySavings(row.splits, goalTargetOf)}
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

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

const CADENCE_LABELS: Record<string, string> = {
  weekly: "Weekly",
  biweekly: "Bi-Weekly",
  monthly: "Monthly",
};

/** The configured monthly run days, earliest first, without duplicates. */
function monthDays(settings: {
  dayOfMonth: number | null;
  secondDayOfMonth: number | null;
}): number[] {
  const days = [settings.dayOfMonth, settings.secondDayOfMonth].filter(
    (day): day is number => day != null,
  );
  return [...new Set(days)].sort((a, b) => a - b);
}

function cadenceLabel(settings: {
  cadence: string;
  dayOfWeek: number | null;
  dayOfMonth: number | null;
  secondDayOfMonth: number | null;
}): string {
  const label = CADENCE_LABELS[settings.cadence] ?? settings.cadence;
  if (settings.cadence === "weekly" || settings.cadence === "biweekly") {
    return `${label} · ${settings.dayOfWeek != null ? WEEKDAY_NAMES[settings.dayOfWeek] : "—"}`;
  }
  const days = monthDays(settings);
  return `${label} · ${days.length > 0 ? days.map(ordinal).join(" & ") : "—"}`;
}

/** Next date this cadence points to — display only; the daily cron (see
 * `runScheduledMoneyMoves`) is what actually fires against weekly/monthly.
 * Today counts as "next" if it's already the right day. Biweekly reuses the
 * same weekly math (next matching weekday) — there's no anchor date stored
 * to know *which* of the two weeks is "on", so it's the one cadence the
 * cron never auto-runs, unlike weekly/monthly. */
function nextOccurrence(settings: {
  cadence: string;
  dayOfWeek: number | null;
  dayOfMonth: number | null;
  secondDayOfMonth: number | null;
}): Date | null {
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  );
  if (
    (settings.cadence === "weekly" || settings.cadence === "biweekly") &&
    settings.dayOfWeek != null
  ) {
    const diff = (settings.dayOfWeek - startOfToday.getDay() + 7) % 7;
    const next = new Date(startOfToday);
    next.setDate(next.getDate() + diff);
    return next;
  }
  if (settings.cadence === "monthly") {
    const upcoming = monthDays(settings).map((day) => {
      const thisMonth = new Date(now.getFullYear(), now.getMonth(), day);
      return thisMonth < startOfToday
        ? new Date(now.getFullYear(), now.getMonth() + 1, day)
        : thisMonth;
    });
    return upcoming.sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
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

/** The wiring diagram's middle-header "Next run" control — same idea as
 * Transfer's own `NextRunControl`, just with Sweep's 3-way weekly/biweekly/
 * monthly cadence instead of Transfer's 2-way one. Edit Mode shows the
 * editable Frequency/Day-of-X inputs; otherwise a plain readout combining
 * the cadence, next date, and this sweep's current total — no longer a
 * dropdown toggle itself, since the same line-item breakdown now only ever
 * appears inside the Manually Trigger confirmation dialog. */
function SweepNextRunControl({
  editMode,
  settings,
  next,
  total,
  onUpdateSettings,
}: {
  editMode: boolean;
  settings: {
    cadence: string;
    dayOfWeek: number | null;
    dayOfMonth: number | null;
    secondDayOfMonth: number | null;
  };
  next: Date | null;
  total: number;
  onUpdateSettings: (patch: {
    cadence?: "weekly" | "biweekly" | "monthly";
    dayOfWeek?: number;
    dayOfMonth?: number;
    secondDayOfMonth?: number | null;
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
            value={settings.cadence}
            onChange={(e) =>
              onUpdateSettings({
                cadence: e.target.value as "weekly" | "biweekly" | "monthly",
              })
            }
          >
            <option value="weekly">Weekly</option>
            <option value="biweekly">Bi-Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
        </label>
        {settings.cadence === "weekly" || settings.cadence === "biweekly" ? (
          <label className="flex flex-col gap-1 text-[11px]">
            <span className="text-muted-foreground font-medium tracking-wide uppercase">
              Day of week
            </span>
            <select
              className="border-input bg-background hover:border-primary focus:border-primary rounded-md border-2 px-2 py-1 text-xs font-medium shadow-sm focus:outline-none"
              value={settings.dayOfWeek ?? ""}
              onChange={(e) =>
                onUpdateSettings({ dayOfWeek: Number(e.target.value) })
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
              value={settings.dayOfMonth ?? ""}
              onChange={(e) =>
                onUpdateSettings({
                  dayOfMonth: Math.max(
                    1,
                    Math.min(31, Number(e.target.value) || 1),
                  ),
                })
              }
            />
          </label>
        )}
        {settings.cadence === "monthly" && (
          <label className="flex flex-col gap-1 text-[11px]">
            <span className="text-muted-foreground font-medium tracking-wide uppercase">
              Second day
            </span>
            <input
              className="border-input bg-background focus:border-primary w-16 rounded-md border-2 px-2 py-1 text-xs font-medium shadow-sm focus:outline-none"
              type="number"
              min={1}
              max={31}
              placeholder="None"
              value={settings.secondDayOfMonth ?? ""}
              onChange={(e) =>
                onUpdateSettings({
                  secondDayOfMonth:
                    e.target.value === ""
                      ? null
                      : Math.max(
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
        {cadenceLabel(settings)}
        {next && ` · ${formatDate(next)}`}
      </span>
      <span className="font-semibold tabular-nums">
        - {formatMilliunits(total)}
      </span>
    </div>
  );
}

/**
 * Distribution page's Sweep section — every Spending category that's both
 * `sweepEnabled` (toggled on the Budget page) and wired to a Savings
 * destination (edited right here via `WiringDiagram`) sweeps whatever its
 * real balance sits *above* its own real YNAB goal target — literally
 * `balance - goalTarget`, not a manufactured overage. Which category group
 * is searched for those categories, and the cadence this preview is meant
 * to be run on, are both configurable via `SweepSettings` (see
 * `savingsSweep.settings`) instead of the "Spending" group being hardcoded.
 * "Manually Trigger" logs the computed splits as history — a real YNAB
 * write unless the "Local Testing" firewall is on. The same computation
 * also runs automatically once a day, gated by "Enabled" above and the
 * cadence/day below, via the `/api/cron/run-scheduled-money-moves` Vercel
 * Cron (see `runScheduledMoneyMoves`) — biweekly excepted, see
 * `SweepSettings`'s own doc comment.
 */
export function SweepSection() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { categories } = useCategoryCache();
  const { editMode } = useEditMode();
  const [confirmTriggerOpen, setConfirmTriggerOpen] = useState(false);
  const [sectionOpen, setSectionOpen] = useState(false);
  const localTesting = useLocalTestingStatus();
  const wires = useQuery(trpc.savingsSweep.wires.list.queryOptions());
  const history = useQuery(trpc.savingsSweep.history.list.queryOptions());
  const settings = useQuery(trpc.savingsSweep.settings.get.queryOptions());
  const reserveRule = useQuery(trpc.savingsSweep.reserveRule.queryOptions());
  const updateSettings = useMutation(
    trpc.savingsSweep.settings.update.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries(
          trpc.savingsSweep.settings.get.queryFilter(),
        ),
    }),
  );

  const logHistory = useMutation(
    trpc.savingsSweep.history.log.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries(
          trpc.savingsSweep.history.list.queryFilter(),
        ),
    }),
  );

  const invalidateWires = () =>
    queryClient.invalidateQueries(trpc.savingsSweep.wires.list.queryFilter());
  const setWire = useMutation(
    trpc.savingsSweep.wires.set.mutationOptions({ onSuccess: invalidateWires }),
  );
  const removeWire = useMutation(
    trpc.savingsSweep.wires.remove.mutationOptions({
      onSuccess: invalidateWires,
    }),
  );
  // `WiringDiagram` only draws a wire once it's fully wired — a row that's
  // just `sweepEnabled` from the Budget page's own checkbox (no Savings
  // destination yet) has no line to draw here.
  const wiredWires: Wire[] = (wires.data ?? []).flatMap((w) =>
    w.savingsCategoryId && w.savingsCategoryNameSnapshot
      ? [
          {
            spendingCategoryId: w.spendingCategoryId,
            spendingCategoryNameSnapshot: w.spendingCategoryNameSnapshot,
            savingsCategoryId: w.savingsCategoryId,
            savingsCategoryNameSnapshot: w.savingsCategoryNameSnapshot,
          },
        ]
      : [],
  );

  // Always "Spending" — there's no real use case for sweeping a different
  // group, so the picker that used to let this vary was removed.
  const targetGroupName = "Spending";
  const spendingGroup = categories.data?.categoryGroups.find(
    (g) => !g.hidden && g.name === targetGroupName,
  );
  const spendingById = new Map(
    (spendingGroup?.categories ?? []).map((c) => [c.id, c]),
  );
  const savingsGroup = categories.data?.categoryGroups.find(
    (g) => !g.hidden && g.name === "Savings",
  );
  const savingsById = new Map(
    (savingsGroup?.categories ?? []).map((c) => [c.id, c]),
  );

  const sweepEnabled = settings.data?.enabled ?? true;

  const splits: SweepSplit[] = !sweepEnabled
    ? []
    : (wires.data ?? []).flatMap((wire) => {
        if (
          !wire.sweepEnabled ||
          !wire.savingsCategoryId ||
          !wire.savingsCategoryNameSnapshot
        )
          return [];
        const spendingCat = spendingById.get(wire.spendingCategoryId);
        const savingsCat = savingsById.get(wire.savingsCategoryId);
        if (!spendingCat || !savingsCat) return [];
        const goalTarget = spendingCat.goalTarget ?? 0;
        const excess = Math.max(0, spendingCat.balance - goalTarget);
        if (excess <= 0) return [];
        return [
          {
            spendingCategoryId: spendingCat.id,
            spendingCategoryName: spendingCat.name,
            savingsCategoryId: wire.savingsCategoryId,
            savingsCategoryName: wire.savingsCategoryNameSnapshot,
            amountMilliunits: excess,
            // Savings is the side that actually gains the swept amount —
            // same "track the receiving side" convention as Transfer's
            // splits (see `computeTransferSplits` in transfer-section.tsx).
            balanceBeforeMilliunits: savingsCat.balance,
            balanceAfterMilliunits: savingsCat.balance + excess,
            spendingBalanceBeforeMilliunits: spendingCat.balance,
          },
        ];
      });
  const total = splits.reduce((sum, s) => sum + s.amountMilliunits, 0);

  // What the sweep will really do once the Reserves cut is applied — computed
  // by the server with the same code that logs it. Feeds both the confirm
  // dialog and each Savings card's "(to Savings | to Reserves)" figure.
  const reservePreview = useQuery({
    ...trpc.savingsSweep.history.preview.queryOptions(splits),
    enabled: splits.length > 0,
  });
  const previewSplits = reservePreview.data?.splits ?? [];
  // One column per Reserves category, in the order the server lists them.
  const reserveColumns = [
    ...new Set(
      previewSplits.flatMap((s) =>
        (s.reserveAllocations ?? []).map((a) => a.categoryName),
      ),
    ),
  ];
  const reserveOf = (split: (typeof previewSplits)[number], name: string) =>
    split.reserveAllocations?.find((a) => a.categoryName === name)
      ?.amountMilliunits ?? 0;
  const next = settings.data ? nextOccurrence(settings.data) : null;
  const lastRan = (history.data ?? []).reduce<Date | null>((latest, row) => {
    const at = new Date(row.createdAt);
    return !latest || at > latest ? at : latest;
  }, null);
  const currentSettings = settings.data;

  // Per-Savings-category sum of what's currently sweepable from its own
  // wired Spending categories — shown as a sub-label on the diagram's
  // Savings nodes (below the name, above the wired-name chips), per
  // explicit request. Not a goal figure (Sweep has none), so it can't reuse
  // `WiringDiagram`'s own `showGoals` computation — every wired Savings
  // category gets an entry even at $0, so a genuinely-wired-but-currently-
  // nothing-to-sweep pair still reads as "$0.00" rather than blank.
  const sweptTotalsBySavingsId = new Map<string, number>();
  for (const split of splits) {
    sweptTotalsBySavingsId.set(
      split.savingsCategoryId,
      (sweptTotalsBySavingsId.get(split.savingsCategoryId) ?? 0) +
        split.amountMilliunits,
    );
  }
  for (const wire of wiredWires) {
    if (!sweptTotalsBySavingsId.has(wire.savingsCategoryId)) {
      sweptTotalsBySavingsId.set(wire.savingsCategoryId, 0);
    }
  }
  // "<swept> (<to Savings> | <to Reserves>)" once the server's post-cut
  // preview is in; just the swept amount while it loads or if it can't be
  // computed (e.g. the Reserves categories aren't in the cached YNAB data).
  const sweepSumBySavingsId = new Map(
    [...sweptTotalsBySavingsId].map(([id, amount]) => {
      if (!reservePreview.data && splits.length > 0) {
        return [id, formatMilliunits(amount)];
      }
      const toReserves = previewSplits
        .filter((s) => s.savingsCategoryId === id)
        .reduce((sum, s) => sum + reserveTotalOf(s), 0);
      return [
        id,
        `${formatMilliunits(amount)} (${formatMilliunits(amount - toReserves)} | ${formatMilliunits(toReserves)})`,
      ];
    }),
  );

  // The diagram's Reserves node: the total this sweep moves into Reserves and
  // what each Reserves category gets of it (from the same server preview as
  // the cards above). While that preview is loading — or can't be computed —
  // the chips show just the category names.
  const reserveAmountByName = new Map<string, number>();
  for (const s of previewSplits) {
    for (const a of s.reserveAllocations ?? []) {
      const name = a.categoryName.trim();
      reserveAmountByName.set(
        name,
        (reserveAmountByName.get(name) ?? 0) + a.amountMilliunits,
      );
    }
  }
  const reservePreviewReady = !!reservePreview.data || splits.length === 0;
  const reservesNode = reserveRule.data
    ? {
        name: "Reserves",
        subLabel: reservePreviewReady
          ? formatMilliunits(
              [...reserveAmountByName.values()].reduce((sum, v) => sum + v, 0),
            )
          : undefined,
        subLabelTitle:
          "The total this sweep moves into Reserves, and how much of it goes to each Reserves category.",
        chips: reserveRule.data.categoryNames.map((name) =>
          reservePreviewReady
            ? `${name} ${formatMilliunits(reserveAmountByName.get(name) ?? 0)}`
            : name,
        ),
      }
    : undefined;

  // Per-Spending-category amount that would actually transfer to its own
  // wired Savings connection right now (or "$0.00" for one that's not
  // wired, not sweep-enabled, or has no excess above its goal) — shown as a
  // sub-label on the diagram's Spending nodes, per explicit request. Every
  // real Spending category gets an entry, not just ones currently in
  // `splits` (which only lists positive amounts).
  const sweepAmountBySpendingId = new Map<string, string>();
  for (const category of spendingById.values()) {
    sweepAmountBySpendingId.set(category.id, formatMilliunits(0));
  }
  for (const split of splits) {
    sweepAmountBySpendingId.set(
      split.spendingCategoryId,
      formatMilliunits(split.amountMilliunits),
    );
  }

  const handleConfirmTrigger = () => {
    logHistory.mutate(
      { splits, totalMilliunits: total },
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
              <h2 className="text-xl font-semibold">Sweep Budgets</h2>
            </button>
          </CollapsibleTrigger>
          {currentSettings && (
            <div className="flex flex-1 flex-wrap items-center justify-center gap-6">
              <SweepNextRunControl
                editMode={editMode}
                settings={currentSettings}
                next={next}
                total={total}
                onUpdateSettings={(patch) => updateSettings.mutate(patch)}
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
          {currentSettings && (
            <div className="flex items-center gap-3">
              <EnabledSwitch
                enabled={currentSettings.enabled}
                onToggle={() =>
                  updateSettings.mutate({ enabled: !currentSettings.enabled })
                }
              />
              {editMode && (
                <Button
                  size="sm"
                  disabled={
                    !sweepEnabled || splits.length === 0 || logHistory.isPending
                  }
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

          {categories.data && currentSettings && (
            <div className="animate-in fade-in-0 flex flex-col gap-3 duration-300">
              <WiringDiagram
                categories={categories.data}
                editMode={editMode}
                leftGroupName="Savings"
                rightGroupName="Spending"
                reverseLayout
                wires={wiredWires}
                onSetWire={(wire) => setWire.mutate(wire)}
                onRemoveWire={(spendingCategoryId) =>
                  removeWire.mutate({ spendingCategoryId })
                }
                leftSubLabelByCategoryId={sweepSumBySavingsId}
                leftSubLabelTitle="Computed — currently swept from this category's wired Spending categories (balance above their own goal), then (amount that stays in this Savings category | amount that goes to Reserves). Not a goal figure; read-only, never written back to YNAB."
                rightSubLabelByCategoryId={sweepAmountBySpendingId}
                hubFooter={reservesNode}
                rightSubLabelTitle="What would actually transfer to this category's own wired Savings connection right now (balance above its own goal) — $0.00 if it's not wired, not sweep-enabled, or has nothing above goal. Read-only, never written back to YNAB."
              />
            </div>
          )}

          {!categories.isLoading && !categories.data && (
            <p className="text-muted-foreground text-sm">
              No cached categories yet — use the settings menu (top right) to
              refresh from YNAB.
            </p>
          )}
          {categories.data && currentSettings && !sweepEnabled && (
            <p className="text-muted-foreground text-sm">
              Sweep is disabled — flip "Enabled" above to resume previewing.
            </p>
          )}
          <hr className="border-border" />
        </CollapsibleContent>

        {currentSettings && (
          <Dialog
            open={confirmTriggerOpen}
            onOpenChange={(open) => {
              if (!open) setConfirmTriggerOpen(false);
            }}
          >
            <DialogContent className="sm:max-w-3xl">
              <DialogHeader>
                <DialogTitle>Manually Trigger Sweep Budgets?</DialogTitle>
                <DialogDescription>
                  {localTesting.data?.localTestingEnabled
                    ? "Local Testing is on — this logs the sweep locally and applies it to the local-only category overlay; nothing is written to real YNAB."
                    : "This moves the amounts below directly in your real YNAB budget."}
                  {reservePreview.data &&
                    ` ${reservePreview.data.reservePercent}% of each sweep goes to Reserves instead of Savings.`}
                </DialogDescription>
              </DialogHeader>
              <div className="max-h-[40rem] overflow-y-auto rounded-md border">
                {splits.length === 0 ? (
                  <p className="text-muted-foreground p-4 text-sm">
                    No sweep-enabled, wired category currently has a balance
                    above its goal.
                  </p>
                ) : reservePreview.error ? (
                  <p className="text-destructive p-4 text-sm">
                    {reservePreview.error.message}
                  </p>
                ) : !reservePreview.data ? (
                  <p className="text-muted-foreground p-4 text-sm">
                    Working out the Reserves split…
                  </p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-muted-foreground border-b text-left text-xs font-medium tracking-wide uppercase">
                        <th className="px-3 py-1.5">Spending Category</th>
                        <th className="px-3 py-1.5">Savings Destination</th>
                        <th className="px-3 py-1.5 text-right">To Savings</th>
                        {reserveColumns.map((name) => (
                          <th
                            key={name}
                            className="px-3 py-1.5 text-right whitespace-nowrap"
                          >
                            {name}
                          </th>
                        ))}
                        <th className="px-3 py-1.5 text-right">Sweep Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewSplits.map((split) => (
                        <tr
                          key={split.spendingCategoryId}
                          className="border-b last:border-0"
                        >
                          <td className="px-3 py-1.5">
                            {split.spendingCategoryName}
                          </td>
                          <td className="px-3 py-1.5">
                            {split.savingsCategoryName}
                          </td>
                          <td className="px-3 py-1.5 text-right font-medium text-green-600 tabular-nums">
                            {formatMilliunits(
                              split.amountMilliunits - reserveTotalOf(split),
                            )}
                          </td>
                          {reserveColumns.map((name) => (
                            <td
                              key={name}
                              className="text-primary px-3 py-1.5 text-right font-medium tabular-nums"
                            >
                              {formatMilliunits(reserveOf(split, name))}
                            </td>
                          ))}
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
                        <td className="px-3 py-1.5 text-right text-green-600 tabular-nums">
                          {formatMilliunits(
                            total -
                              previewSplits.reduce(
                                (sum, s) => sum + reserveTotalOf(s),
                                0,
                              ),
                          )}
                        </td>
                        {reserveColumns.map((name) => (
                          <td
                            key={name}
                            className="text-primary px-3 py-1.5 text-right tabular-nums"
                          >
                            {formatMilliunits(
                              previewSplits.reduce(
                                (sum, s) => sum + reserveOf(s, name),
                                0,
                              ),
                            )}
                          </td>
                        ))}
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
                  disabled={
                    splits.length === 0 ||
                    logHistory.isPending ||
                    !reservePreview.data
                  }
                >
                  {logHistory.isPending ? "Logging…" : "Confirm & Trigger"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}

        {!sectionOpen && history.data?.[0] && (
          <div className="flex flex-col gap-2">
            <h2 className="text-xl font-semibold">Sweep Log</h2>
            <ul className="flex flex-col gap-2">
              <SweepHistoryRow row={history.data[0]} />
            </ul>
          </div>
        )}

        <CollapsibleContent>
          <div className="flex flex-col gap-2">
            <h2 className="text-xl font-semibold">Sweep Log</h2>
            {history.isLoading && (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            )}
            {!history.isLoading && (history.data ?? []).length === 0 && (
              <p className="text-muted-foreground text-sm">
                No sweeps logged yet.
              </p>
            )}
            {(history.data ?? []).length > 0 && (
              <ul className="flex flex-col gap-2">
                {(history.data ?? []).map((row) => (
                  <SweepHistoryRow key={row.id} row={row} />
                ))}
              </ul>
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}
