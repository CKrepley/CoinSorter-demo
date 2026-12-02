"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { formatMilliunits } from "../../_components/goal-category-table";
import type { AssignmentLogEntry, Snapshot, Transaction } from "../_lib/types";
import { categoryDisplay, CLEARED_LABEL } from "../_lib/types";
import { AssignmentStatusIcon } from "./assignment-status-icon";
import { EyeOffIcon, LockIcon, SwapIcon } from "./filter-icons";
import { SplitDetailsCell } from "./split-details-cell";
import { StatusIcon } from "./status-icon";

/** One display row — either a real YNAB transaction or a logged assignment
 * entry (Distribution/Direct Distribution/Transfer/Sweep — see
 * `assignment-log.ts`). `date` is hoisted out of `data` so both kinds sort
 * and date-filter the same way without a kind check at every comparison
 * site. */
type Row =
  | { kind: "transaction"; date: string; data: Transaction }
  | { kind: "assignment"; date: string; data: AssignmentLogEntry };

export function TransactionsTable({
  accounts,
  transactions,
  assignmentLog,
}: Pick<Snapshot, "accounts" | "transactions"> & {
  assignmentLog: AssignmentLogEntry[];
}) {
  const [accountFilter, setAccountFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<
    Transaction["cleared"] | "all"
  >("all");
  const [hideReconciled, setHideReconciled] = useState(false);
  const [hideAssignments, setHideAssignments] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");

  // Lets the home page's category Activity/Avg Activity cells deep-link
  // straight into this page's filters (?category=…&from=…&to=…) instead of
  // landing here unfiltered — mirrors the Exchange page's `?filter=` deep
  // link. One-time, like that seed.
  const hasAppliedUrlFilter = useRef(false);
  useEffect(() => {
    if (hasAppliedUrlFilter.current) return;
    hasAppliedUrlFilter.current = true;
    const url = new URL(window.location.href);
    const categoryParam = url.searchParams.get("category");
    const fromParam = url.searchParams.get("from");
    const toParam = url.searchParams.get("to");
    if (categoryParam || fromParam || toParam) {
      // One-time seed from URL params that only just arrived — not a
      // derived value React already has.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (categoryParam) setCategoryFilter(categoryParam);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (fromParam) setDateFrom(fromParam);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (toParam) setDateTo(toParam);
      url.searchParams.delete("category");
      url.searchParams.delete("from");
      url.searchParams.delete("to");
      window.history.replaceState({}, "", url.toString());
    }
  }, []);

  const accountsById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts],
  );

  // Closed accounts stay in YNAB's history but shouldn't clutter this page —
  // same for categories the user has manually marked "(closed)" by name
  // (YNAB has no first-class "closed" flag for categories).
  const openAccounts = useMemo(
    () => accounts.filter((a) => !a.closed),
    [accounts],
  );

  const categoryOptions = useMemo(() => {
    const names = new Set<string>();
    for (const t of transactions) {
      if (accountsById.get(t.accountId)?.closed) continue;
      if (!t.categoryName || t.categoryName.toLowerCase().includes("(closed)"))
        continue;
      names.add(t.categoryName);
    }
    for (const entry of assignmentLog) {
      for (const name of entry.categoryNames) names.add(name);
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [transactions, accountsById, assignmentLog]);

  // Real transactions and logged assignment entries (Distribution/Direct
  // Distribution/Transfer/Sweep), combined into one row set so they can be
  // filtered/sorted/searched together — see `Row` above.
  const rows = useMemo<Row[]>(
    () => [
      ...transactions.map(
        (t): Row => ({ kind: "transaction", date: t.date, data: t }),
      ),
      ...assignmentLog.map(
        (e): Row => ({ kind: "assignment", date: e.date, data: e }),
      ),
    ],
    [transactions, assignmentLog],
  );

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return rows
      .filter((row) => {
        if (row.kind === "transaction") {
          const t = row.data;
          if (accountsById.get(t.accountId)?.closed) return false;
          if (t.categoryName?.toLowerCase().includes("(closed)")) return false;
          if (accountFilter !== "all" && t.accountId !== accountFilter) return false;
          if (categoryFilter !== "all" && t.categoryName !== categoryFilter) return false;
          if (statusFilter !== "all" && t.cleared !== statusFilter) return false;
          if (hideReconciled && t.cleared === "reconciled") return false;
          return true;
        }
        // Assignment entries have no account or cleared-status of their
        // own — an account filter or status filter narrower than "all"
        // simply doesn't apply to them, so they drop out rather than
        // matching everything.
        if (hideAssignments) return false;
        if (accountFilter !== "all") return false;
        if (statusFilter !== "all") return false;
        if (
          categoryFilter !== "all" &&
          !row.data.categoryNames.includes(categoryFilter)
        )
          return false;
        return true;
      })
      .filter((row) => !dateFrom || row.date >= dateFrom)
      .filter((row) => !dateTo || row.date <= dateTo)
      .filter((row) => {
        if (!needle) return true;
        if (row.kind === "transaction") {
          const t = row.data;
          return [t.payeeName, t.categoryName, t.memo, t.accountName].some(
            (field) => field?.toLowerCase().includes(needle),
          );
        }
        const e = row.data;
        return [e.title, e.detail, ...e.categoryNames].some((field) =>
          field.toLowerCase().includes(needle),
        );
      })
      // Stable sort ascending, then reverse — same-day ties end up in the
      // exact mirror of chronological order, matching runningBalanceById's
      // ordering so adjacent-row balance deltas equal that row's amount.
      // (Sorting "descending" directly would keep ties in original order
      // instead of reversing them, since a stable sort's tiebreak doesn't
      // flip with comparator direction — that mismatch was the running
      // balance bug.)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
      .reverse();
  }, [
    rows,
    accountsById,
    accountFilter,
    categoryFilter,
    statusFilter,
    hideReconciled,
    hideAssignments,
    dateFrom,
    dateTo,
    search,
  ]);

  const showRunningBalance = accountFilter !== "all";
  // The true running balance for the account — computed from EVERY one of
  // its transactions, not the display-filtered `filtered` set, so toggling
  // "Hide reconciled" (or any other filter: category, status, date, search)
  // never changes the number and it always matches the real account
  // balance. Chronological order for the running sum, then looked up by id
  // for display in the table's own newest-first order.
  const runningBalanceById = useMemo(() => {
    if (!showRunningBalance) return null;
    const chronological = transactions
      .filter((t) => t.accountId === accountFilter)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const balances = new Map<string, number>();
    let balance = 0;
    for (const t of chronological) {
      balance += t.amount;
      balances.set(t.id, balance);
    }
    return balances;
  }, [transactions, accountFilter, showRunningBalance]);

  // A second, distinct running balance — the cumulative sum of just the
  // currently-filtered rows, shown whenever any filter other than Account is
  // narrowing the list (category, status, hide-reconciled, date range, or
  // search). Unlike `runningBalanceById` above (always the real account
  // balance, unaffected by these filters), this one is *of* the filtered
  // set, so it's meaningless — and hidden — once nothing but Account is
  // filtering. `filtered` is already stable-sorted ascending then reversed,
  // so reversing it back is exactly the chronological order to sum over.
  // Assignment rows never contribute to this sum (they're not real account
  // activity) — they're skipped in the running total, and their own cell
  // just shows a dash.
  const showFilteredBalance =
    categoryFilter !== "all" ||
    statusFilter !== "all" ||
    hideReconciled ||
    dateFrom !== "" ||
    dateTo !== "" ||
    search.trim() !== "";
  const filteredBalanceById = useMemo(() => {
    if (!showFilteredBalance) return null;
    const balances = new Map<string, number>();
    let balance = 0;
    for (const row of [...filtered].reverse()) {
      if (row.kind !== "transaction") continue;
      balance += row.data.amount;
      balances.set(row.data.id, balance);
    }
    return balances;
  }, [filtered, showFilteredBalance]);

  if (openAccounts.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">No open accounts found.</p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <select
          className="border-input bg-background hover:border-primary focus:border-primary rounded-md border-2 px-3 py-1.5 text-sm font-medium shadow-sm focus:outline-none"
          value={accountFilter}
          onChange={(event) => setAccountFilter(event.target.value)}
        >
          <option value="all">All accounts</option>
          {openAccounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
        <select
          className="border-input bg-background hover:border-primary focus:border-primary rounded-md border-2 px-3 py-1.5 text-sm font-medium shadow-sm focus:outline-none"
          value={categoryFilter}
          onChange={(event) => setCategoryFilter(event.target.value)}
        >
          <option value="all">All categories</option>
          {categoryOptions.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <select
          className="border-input bg-background hover:border-primary focus:border-primary rounded-md border-2 px-3 py-1.5 text-sm font-medium shadow-sm focus:outline-none"
          value={statusFilter}
          onChange={(event) =>
            setStatusFilter(
              event.target.value as Transaction["cleared"] | "all",
            )
          }
        >
          <option value="all">All statuses</option>
          {Object.entries(CLEARED_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <label
          className="hover:border-primary flex items-center gap-1.5 rounded-md border-2 border-transparent px-1.5 py-1"
          title="Hide reconciled"
        >
          <input
            type="checkbox"
            checked={hideReconciled}
            onChange={(event) => setHideReconciled(event.target.checked)}
            aria-label="Hide reconciled"
          />
          <span className="flex items-center gap-0.5" aria-hidden>
            <EyeOffIcon />
            <LockIcon />
          </span>
        </label>
        <label
          className="hover:border-primary flex items-center gap-1.5 rounded-md border-2 border-transparent px-1.5 py-1"
          title="Hide assignment log entries"
        >
          <input
            type="checkbox"
            checked={hideAssignments}
            onChange={(event) => setHideAssignments(event.target.checked)}
            aria-label="Hide assignment log entries"
          />
          <span className="flex items-center gap-0.5" aria-hidden>
            <EyeOffIcon />
            <span className="text-primary">
              <SwapIcon />
            </span>
          </span>
        </label>
        <input
          type="date"
          aria-label="From date"
          value={dateFrom}
          onChange={(event) => setDateFrom(event.target.value)}
          className="border-input bg-background focus:border-primary rounded-md border px-3 py-1.5 text-sm shadow-sm focus:outline-none"
        />
        <span className="text-muted-foreground text-sm">to</span>
        <input
          type="date"
          aria-label="To date"
          value={dateTo}
          onChange={(event) => setDateTo(event.target.value)}
          className="border-input bg-background focus:border-primary rounded-md border px-3 py-1.5 text-sm shadow-sm focus:outline-none"
        />
        <div className="ml-auto flex flex-1 items-center justify-end gap-3">
          <div className="relative w-64 min-w-0">
            <input
              type="text"
              placeholder="Search payee, category, memo…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="border-input bg-background focus:border-primary w-full rounded-md border px-3 py-1.5 pr-8 text-sm shadow-sm focus:outline-none"
            />
            {search !== "" && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch("")}
                className="text-muted-foreground hover:text-foreground absolute inset-y-0 right-0 flex w-8 items-center justify-center"
              >
                ✕
              </button>
            )}
          </div>
          <p className="text-muted-foreground shrink-0 text-sm">
            {filtered.length} result{filtered.length === 1 ? "" : "s"}
          </p>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="text-muted-foreground text-sm">No results match.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted text-muted-foreground border-b text-left text-xs font-medium tracking-wide uppercase">
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Account</th>
                <th className="px-3 py-2">Payee</th>
                <th className="min-w-32 px-3 py-2">Category</th>
                <th className="min-w-32 px-3 py-2">Memo</th>
                <th className="px-3 py-2 text-center align-middle">Status</th>
                <th className="px-3 py-2 text-right">Amount</th>
                {showRunningBalance && (
                  <th className="px-3 py-2 text-right">Balance</th>
                )}
                {showFilteredBalance && (
                  <th className="px-3 py-2 text-right">Filtered Balance</th>
                )}
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) =>
                row.kind === "transaction" ? (
                  <tr key={`t-${row.data.id}`} className="border-b last:border-0">
                    <td className="px-3 py-2 whitespace-nowrap">{row.data.date}</td>
                    <td className="px-3 py-2">
                      {accountsById.get(row.data.accountId)?.name ?? row.data.accountName}
                    </td>
                    <td className="px-3 py-2">{row.data.payeeName ?? "—"}</td>
                    <td className="px-3 py-2">
                      {row.data.categoryName === "Split" ? (
                        <SplitDetailsCell transaction={row.data} />
                      ) : (
                        categoryDisplay(row.data.payeeName, row.data.categoryName)
                      )}
                    </td>
                    <td className="text-muted-foreground px-3 py-2">
                      {row.data.memo ?? ""}
                    </td>
                    <td className="text-muted-foreground px-3 py-2 text-xs">
                      <div className="flex items-center justify-center">
                        <StatusIcon status={row.data.cleared} />
                      </div>
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-medium tabular-nums ${row.data.amount < 0 ? "text-destructive" : "text-green-600"}`}
                    >
                      {formatMilliunits(row.data.amount)}
                    </td>
                    {showRunningBalance && (
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatMilliunits(runningBalanceById?.get(row.data.id) ?? 0)}
                      </td>
                    )}
                    {showFilteredBalance && (
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatMilliunits(filteredBalanceById?.get(row.data.id) ?? 0)}
                      </td>
                    )}
                  </tr>
                ) : (
                  <tr key={`a-${row.data.id}`} className="bg-muted/40 border-b last:border-0">
                    <td className="px-3 py-2 whitespace-nowrap">{row.data.date}</td>
                    <td className="text-muted-foreground px-3 py-2">—</td>
                    <td className="px-3 py-2">{row.data.title}</td>
                    <td className="px-3 py-2">{row.data.detail}</td>
                    <td className="text-muted-foreground px-3 py-2">
                      {row.data.categoryNames.length > 1
                        ? row.data.categoryNames.join(", ")
                        : ""}
                    </td>
                    <td className="text-muted-foreground px-3 py-2 text-xs">
                      <div className="flex items-center justify-center">
                        <AssignmentStatusIcon status={row.data.status} />
                      </div>
                    </td>
                    <td className="text-primary px-3 py-2 text-right font-medium tabular-nums">
                      {formatMilliunits(row.data.totalAmountMilliunits)}
                    </td>
                    {showRunningBalance && (
                      <td className="text-muted-foreground px-3 py-2 text-right tabular-nums">—</td>
                    )}
                    {showFilteredBalance && (
                      <td className="text-muted-foreground px-3 py-2 text-right tabular-nums">—</td>
                    )}
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
