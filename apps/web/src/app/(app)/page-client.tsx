"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";

import { Button } from "@coinsorter/ui/button";
import { Skeleton } from "@coinsorter/ui/skeleton";

import { useTRPC } from "~/trpc/react";
import { useCategoryCache } from "./_components/category-cache";
import {
  DistributeReadyToAssignButton,
  isDistributableInflow,
} from "./_components/distribute-ready-to-assign-button";
import { formatMilliunits } from "./_components/goal-category-table";
import { PP_COLORS } from "./exchange/_lib/colors";
import { SplitDetailsCell } from "./transactions/_components/split-details-cell";
import {
  accountTypeLabel,
  formatSignedUsd,
  formatUsd,
} from "./investments/_lib/format";
import { DEFAULT_MORTGAGE_VALUES } from "./mortgage/_lib/defaults";

// --- Shared section chrome ---------------------------------------------------

const CARD = "bg-card rounded-xl border p-4 shadow-sm";
const SECTION_HEADING =
  "text-sm font-semibold uppercase tracking-wide text-muted-foreground";

/** Stacked full-width bars standing in for table rows or list items while a
 * section's query is still loading (first load only — `isLoading`, not
 * `isFetching`, so a background refetch of already-loaded data never
 * re-triggers this and pops the real content back out). */
function RowsSkeleton({
  rows = 4,
  className = "",
}: {
  rows?: number;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-6 w-full" />
      ))}
    </div>
  );
}

function Section({
  title,
  leading,
  aside,
  children,
}: {
  title?: string;
  /** Optional content on the left, alongside (or instead of) `title` — e.g.
   * an action button a text-only `title` string can't carry. */
  leading?: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className={`${CARD} flex h-full flex-col gap-3`}>
      <div
        className={`flex flex-wrap items-center gap-2 ${
          title || leading ? "justify-between" : "justify-end"
        }`}
      >
        <div className="flex items-center gap-2">
          {leading}
          {title && <h2 className={SECTION_HEADING}>{title}</h2>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

// --- Categories, rolled up to one card per group ----------------------------
// One card per category group, summing that group's categories — not one
// card per category — so the panel stays short no matter how many
// categories exist underneath.

/** Red for a negative amount, green otherwise — same convention as
 * `AmountCell` on the Schedule page and the amount column on Transactions,
 * applied here to the Categories table's Budgeted/Activity/Balance figures
 * (not the Avg columns, which are already deliberately muted as a
 * secondary/derived stat). */
function financeColor(value: number): string {
  return value < 0 ? "text-destructive" : "text-green-600";
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** The current calendar month's first/last date, in the `YYYY-MM-DD` form
 * the Transactions page's date filters expect — what a category row's
 * Activity cell deep-links into (its Avg Activity cell links to the same
 * category with no date range, since an average isn't scoped to one
 * month). */
function currentMonthRange(): { from: string; to: string } {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { from: toIsoDate(from), to: toIsoDate(to) };
}

/** Builds the `/transactions` deep-link for a category's Activity/Avg
 * Activity cells — always the category filter, plus a from/to date range
 * scoped to the current month when `scopeToMonth` is true. */
function transactionsLinkForCategory(
  categoryName: string,
  scopeToMonth: boolean,
): string {
  const params = new URLSearchParams({ category: categoryName });
  if (scopeToMonth) {
    const { from, to } = currentMonthRange();
    params.set("from", from);
    params.set("to", to);
  }
  return `/transactions?${params.toString()}`;
}

/** Per-month average of a category's figures across every cached past month
 * (current month excluded) — null when the category has no history yet. */
interface HistoryAverages {
  budgeted: number;
  activity: number;
  balance: number;
}

interface HomeCategory {
  id: string;
  name: string;
  budgeted: number;
  activity: number;
  balance: number;
  avg: HistoryAverages | null;
}

interface HomeGroup {
  id: string;
  name: string;
  categoryCount: number;
  budgeted: number;
  activity: number;
  balance: number;
  /** Sum of the group's categories' averages (i.e. the average monthly
   * group total) — null when none of its categories has history. */
  avg: HistoryAverages | null;
  categories: HomeCategory[];
}

/** Sums averages, treating categories without history as contributing
 * nothing; null only when none of them has any. */
function sumAverages(list: (HistoryAverages | null)[]): HistoryAverages | null {
  const present = list.filter((a): a is HistoryAverages => a !== null);
  if (present.length === 0) return null;
  return {
    budgeted: present.reduce((sum, a) => sum + a.budgeted, 0),
    activity: present.reduce((sum, a) => sum + a.activity, 0),
    balance: present.reduce((sum, a) => sum + a.balance, 0),
  };
}

function formatAvg(value: number | undefined): string {
  return value === undefined ? "—" : formatMilliunits(value);
}

/** Fixed display order for the home page's Categories table — any group not
 * listed here (present in the live YNAB budget but not one of these named
 * groups) trails after, alphabetically. */
const CATEGORY_GROUP_ORDER = [
  "Credit Card Payments",
  "Bills",
  "Subscriptions",
  "Provisions",
  "Reserves",
  "Spending",
  "Funds",
  "Savings",
];

/** A request from `BudgetPieSection` to jump the table straight to one
 * group, expanded — `token` changes on every click (even re-clicking the
 * same slice) so the effect below always re-fires, not just on a group-id
 * change. */
interface GroupFocusRequest {
  groupId: string;
  token: number;
}

function CategoriesPanel({
  focusRequest,
}: {
  focusRequest?: GroupFocusRequest | null;
}) {
  const trpc = useTRPC();
  const { categories } = useCategoryCache();
  const transactionsSnapshot = useQuery(
    trpc.ynab.transactions.list.queryOptions(),
  );
  const directDistributions = useQuery(
    trpc.distribution.direct.list.queryOptions(),
  );
  const monthHistory = useQuery(trpc.ynab.monthHistory.list.queryOptions());
  const [expandedGroupIds, setExpandedGroupIds] = useState<Set<string>>(
    new Set(),
  );
  // Whether the group rows themselves show at all — collapsed to just the
  // Totals row by default, since that's the figure most worth a glance;
  // `expandedGroupIds` above is a level below this (which visible group's
  // own categories are broken out) and only matters once this is true.
  const [rowsVisible, setRowsVisible] = useState(false);
  // Scrolled to and expanded whenever the pie chart above requests a group —
  // this table lives below the card row, so the click needs to bring it
  // into view rather than just silently expanding off-screen.
  const containerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusRequest) return;
    // Reacting to an external request that just arrived (a new `token` on
    // every click, even re-clicking the same group), not a derived value
    // React already has.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRowsVisible(true);
    setExpandedGroupIds((prev) => new Set(prev).add(focusRequest.groupId));
    containerRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, [focusRequest]);

  const directByTransactionId = useMemo(
    () =>
      new Map(
        (directDistributions.data ?? []).map((d) => [d.ynabTransactionId, d]),
      ),
    [directDistributions.data],
  );
  // The most recent still-undistributed "Inflow: Ready to Assign" transaction
  // — what the Distribute button below actually opens a form for. There can
  // be more than one; this page only surfaces a quick shortcut to the latest,
  // the Transactions page is where every eligible one can be seen/acted on.
  const distributableTransaction = useMemo(() => {
    const eligible = (transactionsSnapshot.data?.transactions ?? [])
      .filter(isDistributableInflow)
      .filter(
        (t) =>
          (directByTransactionId.get(t.id)?.status ?? "pending") === "pending",
      );
    return (
      eligible.sort((a, b) =>
        a.date < b.date ? 1 : a.date > b.date ? -1 : 0,
      )[0] ?? null
    );
  }, [transactionsSnapshot.data, directByTransactionId]);

  // Per-category mean of budgeted/activity/balance over every cached past
  // month the category appears in (a category created later averages only
  // over the months it existed).
  const averagesByCategoryId = useMemo(() => {
    const totals = new Map<string, HistoryAverages & { months: number }>();
    for (const month of monthHistory.data?.months ?? []) {
      for (const c of month.categories) {
        const t = totals.get(c.id) ?? {
          budgeted: 0,
          activity: 0,
          balance: 0,
          months: 0,
        };
        t.budgeted += c.budgeted;
        t.activity += c.activity;
        t.balance += c.balance;
        t.months += 1;
        totals.set(c.id, t);
      }
    }
    return new Map<string, HistoryAverages>(
      [...totals].map(([id, t]) => [
        id,
        {
          budgeted: t.budgeted / t.months,
          activity: t.activity / t.months,
          balance: t.balance / t.months,
        },
      ]),
    );
  }, [monthHistory.data]);

  // Biggest balance first, so the groups most worth a glance land up front.
  const groups = useMemo<HomeGroup[]>(
    () =>
      (categories.data?.categoryGroups ?? [])
        .filter((g) => !g.hidden && g.name !== "Internal Master Category")
        .map((g) => {
          const visible = g.categories.filter((c) => !c.hidden);
          return {
            id: g.id,
            name: g.name,
            categoryCount: visible.length,
            budgeted: visible.reduce((sum, c) => sum + c.budgeted, 0),
            activity: visible.reduce((sum, c) => sum + c.activity, 0),
            balance: visible.reduce((sum, c) => sum + c.balance, 0),
            avg: sumAverages(
              visible.map((c) => averagesByCategoryId.get(c.id) ?? null),
            ),
            categories: visible
              .map((c) => ({
                id: c.id,
                name: c.name,
                budgeted: c.budgeted,
                activity: c.activity,
                balance: c.balance,
                avg: averagesByCategoryId.get(c.id) ?? null,
              }))
              .sort((a, b) => a.name.localeCompare(b.name)),
          };
        })
        .filter((g) => g.categoryCount > 0)
        .sort((a, b) => {
          const aIndex = CATEGORY_GROUP_ORDER.indexOf(a.name);
          const bIndex = CATEGORY_GROUP_ORDER.indexOf(b.name);
          if (aIndex === -1 && bIndex === -1)
            return a.name.localeCompare(b.name);
          if (aIndex === -1) return 1;
          if (bIndex === -1) return -1;
          return aIndex - bIndex;
        }),
    [categories.data, averagesByCategoryId],
  );

  const totalAvg = sumAverages(groups.map((g) => g.avg));
  const totalBudgeted = groups.reduce((sum, g) => sum + g.budgeted, 0);
  const totalActivity = groups.reduce((sum, g) => sum + g.activity, 0);
  const totalBalance = groups.reduce((sum, g) => sum + g.balance, 0);

  const allGroupsExpanded =
    groups.length > 0 && groups.every((g) => expandedGroupIds.has(g.id));

  function toggleAllExpanded() {
    setExpandedGroupIds(
      allGroupsExpanded ? new Set() : new Set(groups.map((g) => g.id)),
    );
  }

  function toggleExpanded(id: string) {
    setExpandedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div ref={containerRef}>
      <Section
        leading={
          groups.length > 0 && (
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={() => setRowsVisible((v) => !v)}>
                {rowsVisible ? "Collapse to Totals" : "Expand"}
              </Button>
              {rowsVisible && (
                <Button size="sm" onClick={toggleAllExpanded}>
                  {allGroupsExpanded
                    ? "Collapse Categories"
                    : "Expand Categories"}
                </Button>
              )}
            </div>
          )
        }
        aside={
          categories.isLoading ? (
            <Skeleton className="h-9 w-40" />
          ) : (
            categories.data && (
              <div className="flex flex-col items-end gap-1.5">
                <span className="text-muted-foreground text-sm">
                  Ready to Assign:{" "}
                  <span className="text-foreground font-medium">
                    {formatMilliunits(categories.data.toBeBudgeted)}
                  </span>
                </span>
                {distributableTransaction && (
                  <DistributeReadyToAssignButton
                    transaction={distributableTransaction}
                    existingDirect={directByTransactionId.get(
                      distributableTransaction.id,
                    )}
                  />
                )}
              </div>
            )
          )
        }
      >
        {categories.isLoading ? (
          <RowsSkeleton rows={5} />
        ) : !categories.data ? (
          <p className="text-muted-foreground text-sm">
            No cached data yet — use the settings menu (top right) to refresh
            from YNAB.
          </p>
        ) : groups.length === 0 ? (
          <p className="text-muted-foreground text-sm">No categories found.</p>
        ) : (
          <div className="animate-in fade-in-0 duration-300">
            {/* Right-aligned once individual group/category rows are showing
              (so figures line up in a column of numbers); centered instead
              while collapsed to just the Total row, since each column then
              reads as its own standalone label+value stat rather than part
              of a table of rows. */}
            <table className="w-full text-base">
              <thead>
                <tr className="text-muted-foreground bg-card border-b text-xs font-medium tracking-wide uppercase">
                  <th className="py-1.5 text-left"></th>
                  <th
                    className={`py-1.5 ${rowsVisible ? "text-right" : "text-center"}`}
                  >
                    Balance
                  </th>
                  <th
                    className={`py-1.5 ${rowsVisible ? "text-right" : "text-center"}`}
                  >
                    Activity
                  </th>
                  <th
                    className={`py-1.5 ${rowsVisible ? "text-right" : "text-center"}`}
                  >
                    Assigned
                  </th>
                  <th
                    className={`py-1.5 ${rowsVisible ? "text-right" : "text-center"}`}
                  >
                    Avg Balance
                  </th>
                  <th
                    className={`py-1.5 ${rowsVisible ? "text-right" : "text-center"}`}
                  >
                    Avg Activity
                  </th>
                  <th
                    className={`py-1.5 ${rowsVisible ? "text-right" : "text-center"}`}
                  >
                    Avg Assigned
                  </th>
                </tr>
              </thead>
              {/* Banding is pure CSS over the rendered rows: collapsed
                groups/categories simply aren't in the DOM, so :nth-child
                re-stripes the visible rows on every expand/collapse. Only
                category rows are banded (in a primary-colored tint); group
                rows stay plain. */}
              <tbody>
                {rowsVisible &&
                  groups.map((group) => {
                    const expanded = expandedGroupIds.has(group.id);
                    return (
                      <Fragment key={group.id}>
                        <tr
                          className="hover:bg-accent/50 cursor-pointer border-b last:border-0"
                          onClick={() => toggleExpanded(group.id)}
                        >
                          <td className="py-1.5">
                            <span className="flex items-center gap-1.5">
                              <span
                                aria-hidden
                                className="text-muted-foreground w-3 shrink-0 text-[10px]"
                              >
                                {expanded ? "▾" : "▸"}
                              </span>
                              {group.name}
                            </span>
                          </td>
                          <td
                            className={`py-1.5 text-right font-semibold tabular-nums ${financeColor(group.balance)}`}
                          >
                            {formatMilliunits(group.balance)}
                          </td>
                          <td
                            className={`py-1.5 text-right tabular-nums ${financeColor(group.activity)}`}
                          >
                            {formatMilliunits(group.activity)}
                          </td>
                          <td
                            className={`py-1.5 text-right tabular-nums ${financeColor(group.budgeted)}`}
                          >
                            {formatMilliunits(group.budgeted)}
                          </td>
                          <td className="text-muted-foreground py-1.5 text-right tabular-nums">
                            {formatAvg(group.avg?.balance)}
                          </td>
                          <td className="text-muted-foreground py-1.5 text-right tabular-nums">
                            {formatAvg(group.avg?.activity)}
                          </td>
                          <td className="text-muted-foreground py-1.5 text-right tabular-nums">
                            {formatAvg(group.avg?.budgeted)}
                          </td>
                        </tr>
                        {expanded &&
                          group.categories.map((cat) => (
                            <tr
                              key={cat.id}
                              className="odd:bg-primary/[0.04] even:bg-primary/10 border-b last:border-0"
                            >
                              <td className="text-muted-foreground py-1 pl-5">
                                {cat.name}
                              </td>
                              <td
                                className={`py-1 text-right tabular-nums ${financeColor(cat.balance)}`}
                              >
                                {formatMilliunits(cat.balance)}
                              </td>
                              <td
                                className={`py-1 text-right tabular-nums ${financeColor(cat.activity)}`}
                              >
                                <Link
                                  href={transactionsLinkForCategory(
                                    cat.name,
                                    true,
                                  )}
                                  className="hover:underline"
                                  title={`View ${cat.name} transactions for this month`}
                                >
                                  {formatMilliunits(cat.activity)}
                                </Link>
                              </td>
                              <td
                                className={`py-1 text-right tabular-nums ${financeColor(cat.budgeted)}`}
                              >
                                {formatMilliunits(cat.budgeted)}
                              </td>
                              <td className="text-muted-foreground py-1 text-right tabular-nums">
                                {formatAvg(cat.avg?.balance)}
                              </td>
                              <td className="text-muted-foreground py-1 text-right tabular-nums">
                                <Link
                                  href={transactionsLinkForCategory(
                                    cat.name,
                                    false,
                                  )}
                                  className="hover:underline"
                                  title={`View all ${cat.name} transactions`}
                                >
                                  {formatAvg(cat.avg?.activity)}
                                </Link>
                              </td>
                              <td className="text-muted-foreground py-1 text-right tabular-nums">
                                {formatAvg(cat.avg?.budgeted)}
                              </td>
                            </tr>
                          ))}
                      </Fragment>
                    );
                  })}
              </tbody>
              <tfoot>
                <tr className="bg-card border-t text-[1.2em] font-semibold">
                  <td className="py-1.5">Total</td>
                  <td
                    className={`py-1.5 tabular-nums ${rowsVisible ? "text-right" : "text-center"} ${financeColor(totalBalance)}`}
                  >
                    {formatMilliunits(totalBalance)}
                  </td>
                  <td
                    className={`py-1.5 tabular-nums ${rowsVisible ? "text-right" : "text-center"} ${financeColor(totalActivity)}`}
                  >
                    {formatMilliunits(totalActivity)}
                  </td>
                  <td
                    className={`py-1.5 tabular-nums ${rowsVisible ? "text-right" : "text-center"} ${financeColor(totalBudgeted)}`}
                  >
                    {formatMilliunits(totalBudgeted)}
                  </td>
                  <td
                    className={`text-muted-foreground py-1.5 font-normal tabular-nums ${rowsVisible ? "text-right" : "text-center"}`}
                  >
                    {formatAvg(totalAvg?.balance)}
                  </td>
                  <td
                    className={`text-muted-foreground py-1.5 font-normal tabular-nums ${rowsVisible ? "text-right" : "text-center"}`}
                  >
                    {formatAvg(totalAvg?.activity)}
                  </td>
                  <td
                    className={`text-muted-foreground py-1.5 font-normal tabular-nums ${rowsVisible ? "text-right" : "text-center"}`}
                  >
                    {formatAvg(totalAvg?.budgeted)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}

// --- Pie chart (styled after the Budget page's pie chart) -------------------

const PALETTE = [
  "#6366f1",
  "#22c55e",
  "#f59e0b",
  "#ec4899",
  "#06b6d4",
  "#a855f7",
  "#ef4444",
  "#84cc16",
  "#0ea5e9",
  "#f97316",
];

interface Slice {
  id: string;
  name: string;
  value: number;
  color: string;
}

function arcPath(
  cx: number,
  cy: number,
  radius: number,
  startFrac: number,
  endFrac: number,
): string {
  const toXY = (frac: number) => {
    const angle = 2 * Math.PI * frac - Math.PI / 2;
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
  };
  const [x1, y1] = toXY(startFrac);
  const [x2, y2] = toXY(endFrac);
  const largeArc = endFrac - startFrac > 0.5 ? 1 : 0;
  return `M ${cx},${cy} L ${x1},${y1} A ${radius},${radius} 0 ${largeArc} 1 ${x2},${y2} Z`;
}

function PieChart({
  slices,
  hoveredId,
  onHoverEnter,
  onHoverLeave,
  onSliceClick,
}: {
  slices: Slice[];
  hoveredId: string | null;
  onHoverEnter: (id: string) => void;
  onHoverLeave: (id: string) => void;
  onSliceClick: (id: string) => void;
}) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  if (total <= 0)
    return (
      <p className="text-muted-foreground text-sm">Nothing to chart yet.</p>
    );

  const size = 140;
  const radius = size / 2 - 4;
  const cx = size / 2;
  const cy = size / 2;

  const { arcs } = slices.reduce<{
    running: number;
    arcs: { slice: Slice; startFrac: number; endFrac: number }[];
  }>(
    (state, slice) => {
      const startFrac = state.running / total;
      const running = state.running + slice.value;
      return {
        running,
        arcs: [...state.arcs, { slice, startFrac, endFrac: running / total }],
      };
    },
    { running: 0, arcs: [] },
  );

  return (
    <div className="flex flex-col items-center gap-3">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label="Breakdown by category group"
        className="shrink-0"
      >
        {arcs
          .filter(({ slice }) => slice.value > 0)
          .map(({ slice, startFrac, endFrac }) => (
          <path
            key={slice.id}
            d={arcPath(cx, cy, radius, startFrac, endFrac)}
            fill={slice.color}
            opacity={hoveredId == null || hoveredId === slice.id ? 1 : 0.4}
            className="cursor-pointer transition-opacity"
            onMouseEnter={() => onHoverEnter(slice.id)}
            onMouseLeave={() => onHoverLeave(slice.id)}
            onClick={() => onSliceClick(slice.id)}
          />
        ))}
      </svg>
    </div>
  );
}

/** Rounds each value's share of the total to a whole percent so the
 * displayed labels always sum to exactly 100 — rounding each slice's share
 * independently (e.g. plain `.toFixed(0)`) can drift the visible total a
 * couple points off 100 either way. Largest-remainder method: floor every
 * share, then hand the leftover points to whichever entries had the
 * biggest fractional remainder. */
function percentagesSummingTo100(values: number[]): number[] {
  const total = values.reduce((sum, v) => sum + v, 0);
  if (total <= 0) return values.map(() => 0);

  const raw = values.map((v) => (v / total) * 100);
  const floors = raw.map(Math.floor);
  const remainder = 100 - floors.reduce((sum, f) => sum + f, 0);

  const byRemainder = raw
    .map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((a, b) => b.frac - a.frac);

  const result = [...floors];
  for (let i = 0; i < remainder; i++) {
    const entry = byRemainder[i];
    if (entry) result[entry.index] = (result[entry.index] ?? 0) + 1;
  }
  return result;
}

/** The pie's slices listed out beside it — every group's swatch, name, and
 * share of the total at a glance, since the chart itself only reveals one
 * slice's figures at a time on hover. Hovering a row highlights the matching
 * wedge (and vice versa, via the `hoveredId` state shared from
 * `BudgetPieSection`), so the two stay linked. */
function Legend({
  slices,
  hoveredId,
  onHoverEnter,
  onHoverLeave,
  onSliceClick,
}: {
  slices: Slice[];
  hoveredId: string | null;
  onHoverEnter: (id: string) => void;
  onHoverLeave: (id: string) => void;
  onSliceClick: (id: string) => void;
}) {
  if (slices.length === 0) return null;
  const percentages = percentagesSummingTo100(
    slices.map((slice) => slice.value),
  );

  return (
    <ul className="flex min-w-0 flex-1 flex-col gap-1.5 text-xs">
      {slices.map((slice, index) => (
        <li
          key={slice.id}
          className="flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 transition-opacity"
          style={{
            opacity: hoveredId == null || hoveredId === slice.id ? 1 : 0.4,
          }}
          onMouseEnter={() => onHoverEnter(slice.id)}
          onMouseLeave={() => onHoverLeave(slice.id)}
          onClick={() => onSliceClick(slice.id)}
        >
          <span
            aria-hidden
            className="inline-block size-2.5 shrink-0 rounded-sm"
            style={{ backgroundColor: slice.color }}
          />
          <span className="min-w-0 flex-1 truncate">{slice.name}</span>
          <span className="text-muted-foreground shrink-0 tabular-nums">
            {percentages[index] ?? 0}%
          </span>
        </li>
      ))}
    </ul>
  );
}

type PieMetric = "balance" | "budgeted" | "activity";

const PIE_METRIC_OPTIONS: { value: PieMetric; label: string }[] = [
  { value: "balance", label: "Balance" },
  { value: "budgeted", label: "Assigned" },
  { value: "activity", label: "Activity" },
];

function BudgetPieSection({
  onSelectGroup,
}: {
  onSelectGroup: (groupId: string) => void;
}) {
  const { categories } = useCategoryCache();
  const [metric, setMetric] = useState<PieMetric>("balance");
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const handleHoverEnter = (id: string) => setHoveredId(id);
  const handleHoverLeave = (id: string) =>
    setHoveredId((current) => (current === id ? null : current));

  // Biggest slice first, both visually (starting at 12 o'clock) and in the legend.
  const slices = useMemo<Slice[]>(() => {
    const groups = (categories.data?.categoryGroups ?? []).filter(
      (g) =>
        !g.hidden &&
        g.name !== "Internal Master Category" &&
        g.name !== "Hidden Categories",
    );
    return groups
      .map((group) => ({
        id: group.id,
        name: group.name,
        value: group.categories
          .filter((c) => !c.hidden)
          .reduce((sum, c) => sum + Math.max(0, Math.abs(c[metric])), 0),
      }))
      // Assigned/Activity keep zero-value groups so the legend still lists
      // every group when nothing was assigned/spent; Balance drops them.
      .filter((slice) => metric !== "balance" || slice.value > 0)
      .sort((a, b) => b.value - a.value)
      .map((slice, index) => ({
        ...slice,
        color: PALETTE[index % PALETTE.length] ?? "#6366f1",
      }));
  }, [categories.data, metric]);

  return (
    <Section
      title="Groups Breakdown"
      aside={
        categories.isLoading ? (
          <Skeleton className="h-7 w-36" />
        ) : (
          categories.data && (
            <select
              className="border-input bg-background hover:border-primary focus:border-primary rounded-md border px-2 py-1 text-xs font-medium shadow-sm focus:outline-none"
              style={{ marginRight: "8%" }}
              value={metric}
              onChange={(e) => setMetric(e.target.value as PieMetric)}
            >
              {PIE_METRIC_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )
        )
      }
    >
      {categories.isLoading ? (
        <div className="flex items-center gap-4">
          <Skeleton className="size-36 shrink-0 rounded-full" />
          <RowsSkeleton rows={4} className="flex-1" />
        </div>
      ) : !categories.data ? (
        <p className="text-muted-foreground text-sm">
          No cached data yet — use the settings menu (top right) to refresh from
          YNAB.
        </p>
      ) : (
        <div className="animate-in fade-in-0 flex items-center gap-4 duration-300">
          <PieChart
            slices={slices}
            hoveredId={hoveredId}
            onHoverEnter={handleHoverEnter}
            onHoverLeave={handleHoverLeave}
            onSliceClick={onSelectGroup}
          />
          <Legend
            slices={slices}
            hoveredId={hoveredId}
            onHoverEnter={handleHoverEnter}
            onHoverLeave={handleHoverLeave}
            onSliceClick={onSelectGroup}
          />
        </div>
      )}
    </Section>
  );
}

// --- Accounts (open YNAB accounts + investment accounts, summarized) --------

/** Fixed display order for credit card accounts in the home page's Accounts
 * card — any account not listed here trails after, alphabetically. */
const CREDIT_CARD_ORDER = [
  "Chase Credit",
  "Care Credit",
  "Wells Fargo Credit",
  "Amazon Credit",
];

function AccountsSection() {
  const trpc = useTRPC();
  const snapshot = useQuery(trpc.ynab.transactions.list.queryOptions());
  const portfolio = useQuery(trpc.investments.portfolio.queryOptions());

  let body: React.ReactNode;
  if (snapshot.isLoading) {
    body = <RowsSkeleton rows={5} />;
  } else if (!snapshot.data) {
    body = (
      <p className="text-muted-foreground text-sm">
        No cached data yet — use the settings menu (top right) to refresh from
        YNAB.
      </p>
    );
  } else {
    const ynabAccounts = snapshot.data.accounts.filter((a) => !a.closed);
    const nonCreditCardAccounts = ynabAccounts.filter(
      (a) => a.type !== "creditCard",
    );
    const creditCardAccounts = ynabAccounts
      .filter((a) => a.type === "creditCard")
      .sort((a, b) => {
        const aIndex = CREDIT_CARD_ORDER.indexOf(a.name);
        const bIndex = CREDIT_CARD_ORDER.indexOf(b.name);
        if (aIndex === -1 && bIndex === -1) return a.name.localeCompare(b.name);
        if (aIndex === -1) return 1;
        if (bIndex === -1) return -1;
        return aIndex - bIndex;
      });
    const investmentAccounts = portfolio.data?.accounts ?? [];
    const ynabTotalDollars =
      ynabAccounts.reduce((sum, a) => sum + a.balance, 0) / 1000;
    const investmentTotalDollars = investmentAccounts.reduce(
      (sum, a) => sum + a.liquidationValue,
      0,
    );
    const grandTotalDollars = ynabTotalDollars + investmentTotalDollars;

    body =
      ynabAccounts.length === 0 && investmentAccounts.length === 0 ? (
        <p className="text-muted-foreground text-sm">No open accounts.</p>
      ) : (
        <div className="animate-in fade-in-0 flex h-full flex-col gap-2 duration-300">
          <div className="flex-1 space-y-1">
            {nonCreditCardAccounts.map((account) => (
              <div
                key={account.id}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <span className="truncate">{account.name}</span>
                <span
                  className={`shrink-0 font-medium tabular-nums ${financeColor(account.balance)}`}
                >
                  {formatMilliunits(account.balance)}
                </span>
              </div>
            ))}
            {investmentAccounts.map((account) => (
              <div
                key={`${account.type}-${account.accountNumberSuffix}`}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <span className="truncate">
                  {accountTypeLabel(account.type)} ••
                  {account.accountNumberSuffix}
                </span>
                <span
                  className={`shrink-0 font-medium tabular-nums ${financeColor(account.liquidationValue)}`}
                >
                  {formatUsd(account.liquidationValue)}
                </span>
              </div>
            ))}
            {creditCardAccounts.length > 0 && (
              <>
                <div className="my-1 border-t" />
                {creditCardAccounts.map((account, i) => (
                  <Fragment key={account.id}>
                    {i > 0 &&
                      creditCardAccounts[i - 1]?.name === "Care Credit" &&
                      account.name === "Wells Fargo Credit" && (
                        <div className="my-1 border-t" />
                      )}
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate">{account.name}</span>
                      <span
                        className={`shrink-0 font-medium tabular-nums ${financeColor(account.balance)}`}
                      >
                        {formatMilliunits(account.balance)}
                      </span>
                    </div>
                  </Fragment>
                ))}
              </>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 border-t pt-2 text-sm font-semibold">
            <span>Total</span>
            <span className={`tabular-nums ${financeColor(grandTotalDollars)}`}>
              {formatUsd(grandTotalDollars)}
            </span>
          </div>
        </div>
      );
  }

  return <Section title="Accounts">{body}</Section>;
}

// --- Mortgage snapshot (facts only — no scenarios, no early payoff) ---------
// Reads the same persisted `mortgage.settings` row the /mortgage form saves
// to, so this can't drift out of sync with what the user actually entered.
// Falls back to DEFAULT_MORTGAGE_VALUES only until that row loads (or on a
// fresh DB, before it's ever been saved once).

function mortgageSnapshotFrom(values: {
  homeValue: number;
  originalLoanAmount: number;
  currentBalance: number;
  remainingYears: number;
}) {
  return {
    homeValue: values.homeValue,
    originalLoanAmount: Math.max(0, values.originalLoanAmount),
    currentBalance: values.currentBalance,
    remainingYears: values.remainingYears,
  };
}

/** Single label/value fact row — shared by Mortgage and Exchange's
 * row-style figures (as opposed to `Stat`'s stacked label-over-value form,
 * used where the value is the headline). */
function DetailRow({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: string;
  tone?: "positive" | "negative" | "neutral";
}) {
  return (
    <div className="flex items-center justify-between gap-2 text-base">
      <span className="text-muted-foreground truncate">{label}</span>
      <span
        className={`shrink-0 font-medium whitespace-nowrap tabular-nums ${
          tone === "positive"
            ? "text-green-600"
            : tone === "negative"
              ? "text-destructive"
              : ""
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function MortgageSection() {
  const trpc = useTRPC();
  const settings = useQuery(trpc.mortgage.settings.get.queryOptions());
  const marketRates = useQuery(trpc.mortgage.marketRates.queryOptions());
  const m = mortgageSnapshotFrom(settings.data ?? DEFAULT_MORTGAGE_VALUES);
  const currentRate = (settings.data ?? DEFAULT_MORTGAGE_VALUES)
    .annualRatePercent;
  const market30 = marketRates.data?.mortgage30?.rate ?? null;
  const prime = marketRates.data?.prime?.rate ?? null;
  const helocEst =
    prime === null
      ? null
      : prime + (marketRates.data?.helocMarginPercent ?? 0);
  // Green = cheaper than the rate you already have, red = costlier.
  const vsCurrent = (rate: number | null) =>
    rate === null || rate === currentRate
      ? "neutral"
      : rate < currentRate
        ? "positive"
        : "negative";
  const formatRate = (rate: number | null) =>
    rate === null ? "—" : `${rate.toFixed(2)}%`;
  const scheduledMonths = Math.max(1, Math.round(m.remainingYears * 12));
  const scheduledPayoffDate = new Date();
  scheduledPayoffDate.setDate(1);
  scheduledPayoffDate.setMonth(
    scheduledPayoffDate.getMonth() + scheduledMonths,
  );
  const gains = m.homeValue - m.currentBalance;
  const equityDollars = m.originalLoanAmount - m.currentBalance;
  const equityPercent =
    m.originalLoanAmount > 0 ? (equityDollars / m.originalLoanAmount) * 100 : 0;

  return (
    <Section title="Mortgage">
      {settings.isLoading ? (
        <RowsSkeleton rows={6} />
      ) : (
        <div className="animate-in fade-in-0 flex h-full flex-col justify-between gap-2 duration-300">
          <DetailRow
            label="Equity"
            value={`(${equityPercent.toFixed(1)}%) ${formatUsd(equityDollars)}`}
            tone={equityDollars > 0 ? "positive" : "neutral"}
          />
          <DetailRow
            label="Loan"
            value={`${formatUsd(m.originalLoanAmount)} / ${formatUsd(m.currentBalance)}`}
          />
          <DetailRow label="House value" value={formatUsd(m.homeValue)} />
          <DetailRow
            label="Gains"
            value={formatSignedUsd(gains)}
            tone={gains > 0 ? "positive" : gains < 0 ? "negative" : "neutral"}
          />
          <DetailRow
            label="Scheduled payoff"
            value={scheduledPayoffDate.toLocaleDateString(undefined, {
              month: "short",
              year: "numeric",
            })}
          />
          <div className="grid grid-cols-3 gap-2 border-t pt-2 text-center">
            {[
              { label: "30-yr", rate: market30, tone: vsCurrent(market30) },
              { label: "Prime", rate: prime, tone: "neutral" },
              {
                label: "HELOC est.",
                rate: helocEst,
                tone: vsCurrent(helocEst),
              },
            ].map(({ label, rate, tone }) => (
              <div key={label} className="flex min-w-0 flex-col">
                <span className="text-muted-foreground text-xs whitespace-nowrap">
                  {label}
                </span>
                <span
                  className={`text-base font-medium whitespace-nowrap tabular-nums ${
                    tone === "positive"
                      ? "text-green-600"
                      : tone === "negative"
                        ? "text-destructive"
                        : ""
                  }`}
                >
                  {formatRate(rate)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Section>
  );
}

// --- Exchange: funds summary + purchasing-power capsules, not an item
// list — mirrors the Exchange page's own "Totals" capsule row
// (exchange/_components/capsule-badge.tsx, _lib/colors.ts PP_COLORS).
// Each capsule count is how many items could actually be bought under that
// strategy given available funds, not a listing of the items themselves.

const PP_ROWS: { key: keyof typeof PP_COLORS; icon: string; label: string }[] =
  [
    { key: "mostExpensive", icon: "$", label: "Price" },
    { key: "maxItems", icon: "#", label: "Quantity" },
    { key: "priority", icon: "★", label: "Priority" },
  ];

function FundExchangeSection() {
  const trpc = useTRPC();
  const board = useQuery(trpc.fundExchange.board.get.queryOptions());
  const { categories } = useCategoryCache();
  const sweepWires = useQuery(trpc.savingsSweep.wires.list.queryOptions());

  // Same formula as the Distribution page's Sweep section and the Budget
  // page's own "Sweep Amount" stat: every sweep-enabled, wired-to-a-Savings
  // category's balance above its own goal — what would actually be swept
  // if Sweep ran right now.
  const sweepAmount = useMemo(() => {
    const spendingGroup = categories.data?.categoryGroups.find(
      (g) => !g.hidden && g.name === "Spending",
    );
    const byId = new Map(
      (spendingGroup?.categories ?? []).map((c) => [c.id, c]),
    );
    return (sweepWires.data ?? []).reduce((sum, wire) => {
      if (!wire.sweepEnabled || !wire.savingsCategoryId) return sum;
      const category = byId.get(wire.spendingCategoryId);
      if (!category) return sum;
      return sum + Math.max(0, category.balance - (category.goalTarget ?? 0));
    }, 0);
  }, [categories.data, sweepWires.data]);

  if (!board.data) {
    return (
      <Section title="Exchange">
        {board.isLoading ? (
          <RowsSkeleton rows={5} />
        ) : (
          <p className="text-muted-foreground text-sm">
            Couldn't load Exchange data.
          </p>
        )}
      </Section>
    );
  }

  const totalFunds = board.data.sharedFunds.reduce(
    (sum, f) => sum + (f.amountMilliunits ?? 0),
    0,
  );
  const totalAllocated = board.data.sharedFunds.reduce(
    (sum, f) => sum + f.allocated,
    0,
  );
  const totalRemaining = totalFunds - totalAllocated;
  const { totals } = board.data;

  return (
    <Section title="Exchange">
      <div className="animate-in fade-in-0 flex h-full flex-col justify-between gap-3 duration-300">
        <div className="flex flex-col gap-2">
          <DetailRow
            label="Sweep Amount"
            value={formatMilliunits(sweepAmount)}
          />
          <DetailRow label="Total Funds" value={formatMilliunits(totalFunds)} />
          <DetailRow
            label="Allocated"
            value={formatMilliunits(totalAllocated)}
          />
          <DetailRow
            label="Remaining"
            value={formatMilliunits(totalRemaining)}
            tone={totalRemaining < 0 ? "negative" : "neutral"}
          />
        </div>
        <div className="flex gap-3">
          {PP_ROWS.map((row) => (
            <Link
              key={row.key}
              href={`/exchange?filter=${row.key}`}
              className="flex flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-2.5 py-2.5 text-white transition hover:brightness-110 active:scale-[0.96] active:brightness-95"
              style={{ backgroundColor: PP_COLORS[row.key] }}
            >
              <span className="text-center text-2xl leading-none font-bold">
                {row.icon}
              </span>
              <span className="text-center text-[10px] leading-tight font-semibold tracking-wide uppercase">
                {row.label}
              </span>
              <span className="text-lg font-bold tabular-nums">
                {totals[row.key]}
              </span>
            </Link>
          ))}
        </div>
      </div>
    </Section>
  );
}

/** A YNAB inter-account transfer almost always lands in "Uncategorized" by
 * default (transfers don't need a spending category), which reads as noise
 * rather than signal in a transaction list — blank it out for that one
 * specific combination (payee names a transfer AND the category is
 * literally "Uncategorized") instead of showing the category as-is. */
function categoryDisplay(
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

// --- Unreconciled transactions (full-width row — a quick glance at what's
// still cleared/uncleared, not a filtered copy of the whole Transactions
// table) -----------------------------------------------------------------

/** Cleared = solid green dot, uncleared = empty grey ring — this table only
 * ever shows those two (reconciled ones are filtered out below). Mirrors
 * `StatusIcon` in `transactions/_components/status-icon.tsx` (kept as its
 * own local copy rather than a cross-route import — that file's leading
 * underscore marks it private to the Transactions route). */
function UnreconciledStatusIcon({ cleared }: { cleared: boolean }) {
  if (cleared) {
    return (
      <svg viewBox="0 0 24 24" width={16} height={16} role="img" aria-label="Cleared">
        <title>Cleared</title>
        <circle cx={12} cy={12} r={8} className="fill-green-600" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} role="img" aria-label="Uncleared">
      <title>Uncleared</title>
      <circle
        cx={12}
        cy={12}
        r={8}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        className="text-muted-foreground"
      />
    </svg>
  );
}

function UnreconciledTransactionsSection() {
  const trpc = useTRPC();
  const snapshot = useQuery(trpc.ynab.transactions.list.queryOptions());

  const accountsById = useMemo(
    () => new Map((snapshot.data?.accounts ?? []).map((a) => [a.id, a])),
    [snapshot.data],
  );

  // Same closed-account exclusion as the Transactions page — a closed
  // account's transactions can't be reconciled from YNAB anymore, so
  // surfacing them here would just be noise.
  const unreconciled = useMemo(
    () =>
      (snapshot.data?.transactions ?? [])
        .filter((t) => t.cleared !== "reconciled")
        .filter((t) => !accountsById.get(t.accountId)?.closed)
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
    [snapshot.data, accountsById],
  );

  return (
    <Section
      title={
        unreconciled.length > 0
          ? `Unreconciled Transactions (${unreconciled.length})`
          : "Unreconciled Transactions"
      }
      aside={
        <Link
          href="/transactions"
          className="text-primary text-sm underline decoration-dotted underline-offset-2"
        >
          View all
        </Link>
      }
    >
      {snapshot.isLoading ? (
        <RowsSkeleton rows={6} />
      ) : !snapshot.data ? (
        <p className="text-muted-foreground text-sm">
          No cached data yet — use the settings menu (top right) to refresh from
          YNAB.
        </p>
      ) : unreconciled.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Everything's reconciled.
        </p>
      ) : (
        <div className="animate-in fade-in-0 overflow-x-auto duration-300">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground border-b text-left text-xs font-medium tracking-wide uppercase">
                <th className="py-1.5 pr-3">Date</th>
                <th className="py-1.5 pr-3">Account</th>
                <th className="py-1.5 pr-3">Payee</th>
                <th className="py-1.5 pr-3">Category</th>
                <th className="py-1.5 pr-3 text-center">Status</th>
                <th className="py-1.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {unreconciled.map((t) => (
                <tr key={t.id} className="border-b last:border-0">
                  <td className="text-muted-foreground py-1.5 pr-3 whitespace-nowrap">
                    {t.date}
                  </td>
                  <td className="py-1.5 pr-3">
                    {accountsById.get(t.accountId)?.name ?? t.accountName}
                  </td>
                  <td className="py-1.5 pr-3">{t.payeeName ?? "—"}</td>
                  <td className="text-muted-foreground py-1.5 pr-3">
                    {t.categoryName === "Split" ? (
                      <SplitDetailsCell transaction={t} />
                    ) : (
                      categoryDisplay(t.payeeName, t.categoryName)
                    )}
                  </td>
                  <td className="text-muted-foreground py-1.5 pr-3">
                    <div className="flex items-center justify-center">
                      <UnreconciledStatusIcon cleared={t.cleared === "cleared"} />
                    </div>
                  </td>
                  <td
                    className={`py-1.5 text-right font-medium tabular-nums ${
                      t.amount < 0 ? "text-destructive" : "text-green-600"
                    }`}
                  >
                    {formatMilliunits(t.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t font-semibold">
                <td className="py-1.5 pr-3" colSpan={5}>
                  Total
                </td>
                <td
                  className={`py-1.5 text-right tabular-nums ${financeColor(
                    unreconciled.reduce((sum, t) => sum + t.amount, 0),
                  )}`}
                >
                  {formatMilliunits(
                    unreconciled.reduce((sum, t) => sum + t.amount, 0),
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </Section>
  );
}

// --- Scheduled transactions (full-width row — every recurring
// scheduled-transaction template's next occurrence, a separate YNAB
// resource from posted transactions so it's never covered by
// `UnreconciledTransactionsSection` above) --------------------------------

const SCHEDULED_PREVIEW_LIMIT = 10;

function ScheduledTransactionsSection() {
  const trpc = useTRPC();
  const snapshot = useQuery(trpc.ynab.transactions.list.queryOptions());

  const accountsById = useMemo(
    () => new Map((snapshot.data?.accounts ?? []).map((a) => [a.id, a])),
    [snapshot.data],
  );

  // Soonest first — unlike `unreconciled` above, these are upcoming, not
  // past, so ascending is the useful order.
  const scheduled = useMemo(
    () =>
      (snapshot.data?.scheduledTransactions ?? [])
        .filter((s) => !accountsById.get(s.accountId)?.closed)
        .sort((a, b) =>
          a.dateNext < b.dateNext ? -1 : a.dateNext > b.dateNext ? 1 : 0,
        ),
    [snapshot.data, accountsById],
  );

  return (
    <Section
      title={
        scheduled.length > 0
          ? `Scheduled Transactions (${scheduled.length})`
          : "Scheduled Transactions"
      }
    >
      {snapshot.isLoading ? (
        <RowsSkeleton rows={6} />
      ) : !snapshot.data ? (
        <p className="text-muted-foreground text-sm">
          No cached data yet — use the settings menu (top right) to refresh from
          YNAB.
        </p>
      ) : scheduled.length === 0 ? (
        <p className="text-muted-foreground text-sm">Nothing scheduled.</p>
      ) : (
        <div className="animate-in fade-in-0 overflow-x-auto duration-300">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground border-b text-left text-xs font-medium tracking-wide uppercase">
                <th className="py-1.5 pr-3">Date</th>
                <th className="py-1.5 pr-3">Account</th>
                <th className="py-1.5 pr-3">Payee</th>
                <th className="py-1.5 pr-3">Category</th>
                <th className="py-1.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {scheduled.slice(0, SCHEDULED_PREVIEW_LIMIT).map((s) => (
                <tr key={s.id} className="border-b last:border-0">
                  <td className="text-muted-foreground py-1.5 pr-3 whitespace-nowrap">
                    {s.dateNext}
                  </td>
                  <td className="py-1.5 pr-3">
                    {accountsById.get(s.accountId)?.name ?? s.accountName}
                  </td>
                  <td className="py-1.5 pr-3">{s.payeeName ?? "—"}</td>
                  <td className="text-muted-foreground py-1.5 pr-3">
                    {categoryDisplay(s.payeeName, s.categoryName)}
                  </td>
                  <td
                    className={`py-1.5 text-right font-medium tabular-nums ${
                      s.amount < 0 ? "text-destructive" : "text-green-600"
                    }`}
                  >
                    {formatMilliunits(s.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t font-semibold">
                <td className="py-1.5 pr-3" colSpan={4}>
                  Total
                </td>
                <td
                  className={`py-1.5 text-right tabular-nums ${financeColor(
                    scheduled.reduce((sum, s) => sum + s.amount, 0),
                  )}`}
                >
                  {formatMilliunits(
                    scheduled.reduce((sum, s) => sum + s.amount, 0),
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
          {scheduled.length > SCHEDULED_PREVIEW_LIMIT && (
            <p className="text-muted-foreground pt-2 text-xs">
              +{scheduled.length - SCHEDULED_PREVIEW_LIMIT} more upcoming.
            </p>
          )}
        </div>
      )}
    </Section>
  );
}

// --- Page --------------------------------------------------------------------
// Budget pie, Exchange, Accounts, and Mortgage each get exactly one card
// in the top row — headline and detail together, not split across two
// places on the page. Categories (rolled up to a per-group table, so height
// stays bounded) gets its own full-width row below that.

export default function HomePage() {
  // A click on a pie slice/legend row asks the Categories table (below) to
  // scroll to and expand that group — see `CategoriesPanel`'s
  // `GroupFocusRequest` effect.
  const [groupFocusRequest, setGroupFocusRequest] =
    useState<GroupFocusRequest | null>(null);

  return (
    <main className="container mx-auto flex max-w-[1500px] flex-col gap-4 px-4 py-8">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <BudgetPieSection
          onSelectGroup={(groupId) =>
            setGroupFocusRequest({ groupId, token: Date.now() })
          }
        />
        <FundExchangeSection />
        <AccountsSection />
        <MortgageSection />
      </div>

      <CategoriesPanel focusRequest={groupFocusRequest} />

      <UnreconciledTransactionsSection />

      <ScheduledTransactionsSection />
    </main>
  );
}
