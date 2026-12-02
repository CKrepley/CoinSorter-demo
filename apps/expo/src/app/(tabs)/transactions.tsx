import { useMemo, useState } from "react";
import {
  FlatList,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useQuery } from "@tanstack/react-query";

import type { RouterOutputs } from "@coinsorter/api";

import {
  EmptyState,
  ErrorState,
  formatMilliunits,
  RowsSkeleton,
  ScreenContainer,
} from "~/components/section-chrome";
import {
  categoryDisplay,
  StatusDot,
} from "~/components/unreconciled-transactions-section";
import { trpc } from "~/utils/api";

type Snapshot = NonNullable<RouterOutputs["ynab"]["transactions"]["list"]>;
type Transaction = Snapshot["transactions"][number];
type AssignmentLogEntry =
  RouterOutputs["ynab"]["transactions"]["assignmentLog"][number];

type StatusFilter = "all" | "cleared" | "uncleared" | "reconciled";

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "cleared", label: "Cleared" },
  { value: "uncleared", label: "Uncleared" },
  { value: "reconciled", label: "Reconciled" },
];

/** Mirrors `statusLabel`/`statusColorClass` in the web Transactions page's
 * `assignment-status-icon.tsx` — kept as its own local copy, same as that
 * file does relative to the Distribution Log's card. */
function assignmentStatusLabel(status: string): string {
  if (status === "previewed") return "Previewed";
  if (status === "applying") return "Applying…";
  if (status === "applied") return "Applied";
  if (status === "failed") return "Failed";
  if (status === "reversed") return "Reversed";
  if (status === "reverse_failed") return "Reverse failed";
  return status;
}

function assignmentStatusColorClassName(status: string): string {
  if (status === "previewed") return "text-amber-600";
  if (status === "applied") return "text-green-600";
  if (status === "failed" || status === "reverse_failed")
    return "text-destructive";
  return "text-muted-foreground";
}

/** One display row — either a real YNAB transaction or a logged assignment
 * entry (Distribution/Direct Distribution/Transfer/Sweep) — same union the
 * web Transactions page uses, so both kinds can be sorted/filtered together. */
type Row =
  | { kind: "transaction"; date: string; data: Transaction }
  | { kind: "assignment"; date: string; data: AssignmentLogEntry };

function FilterChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      className={`rounded-full border px-3 py-1.5 ${
        active ? "bg-primary border-primary" : "border-border bg-card"
      }`}
    >
      <Text
        className={`text-xs font-medium ${
          active ? "text-primary-foreground" : "text-muted-foreground"
        }`}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Mobile reinterpretation of the web Transactions page's filter toolbar
 * (apps/web/.../transactions/_components/transactions-table.tsx): account,
 * category and status pick from chip rows instead of `<select>`s (no native
 * dropdown here), search and date range are plain text inputs. Now also pulls
 * in the assignment log (Distribution/Direct Distribution/Transfer/Sweep),
 * shown as distinct muted rows, with the same "Hide assignment log entries"
 * toggle as the web page — this screen used to skip that feed entirely.
 */
export default function TransactionsScreen() {
  const snapshot = useQuery(trpc.ynab.transactions.list.queryOptions());
  const assignmentLog = useQuery(
    trpc.ynab.transactions.assignmentLog.queryOptions(),
  );

  const [accountFilter, setAccountFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [hideReconciled, setHideReconciled] = useState(false);
  const [hideAssignments, setHideAssignments] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");

  const accountsById = useMemo(
    () => new Map((snapshot.data?.accounts ?? []).map((a) => [a.id, a])),
    [snapshot.data],
  );

  const openAccounts = useMemo(
    () => (snapshot.data?.accounts ?? []).filter((a) => !a.closed),
    [snapshot.data],
  );

  const categoryOptions = useMemo(() => {
    const names = new Set(
      (snapshot.data?.transactions ?? [])
        .map((t) => t.categoryName)
        .filter((name): name is string => !!name),
    );
    for (const entry of assignmentLog.data ?? []) {
      for (const name of entry.categoryNames) names.add(name);
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [snapshot.data, assignmentLog.data]);

  const rows = useMemo<Row[]>(
    () => [
      ...(snapshot.data?.transactions ?? []).map((t): Row => ({
        kind: "transaction",
        date: t.date,
        data: t,
      })),
      ...(assignmentLog.data ?? []).map((e): Row => ({
        kind: "assignment",
        date: e.date,
        data: e,
      })),
    ],
    [snapshot.data, assignmentLog.data],
  );

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return rows
      .filter((row) => {
        if (row.kind === "transaction") {
          const t = row.data;
          if (accountsById.get(t.accountId)?.closed) return false;
          if (accountFilter !== "all" && t.accountId !== accountFilter)
            return false;
          if (categoryFilter !== "all" && t.categoryName !== categoryFilter)
            return false;
          if (statusFilter !== "all" && t.cleared !== statusFilter)
            return false;
          if (hideReconciled && t.cleared === "reconciled") return false;
          return true;
        }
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
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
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

  const toolbar = (
    <View className="gap-3 pb-3">
      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search payee, category, memo…"
        placeholderTextColor="#71717A"
        className="border-border bg-card text-foreground rounded-md border px-3 py-2 text-sm"
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View className="flex-row gap-1.5">
          {STATUS_OPTIONS.map((opt) => (
            <FilterChip
              key={opt.value}
              label={opt.label}
              active={statusFilter === opt.value}
              onPress={() => setStatusFilter(opt.value)}
            />
          ))}
        </View>
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View className="flex-row gap-1.5">
          <FilterChip
            label="All accounts"
            active={accountFilter === "all"}
            onPress={() => setAccountFilter("all")}
          />
          {openAccounts.map((a) => (
            <FilterChip
              key={a.id}
              label={a.name}
              active={accountFilter === a.id}
              onPress={() => setAccountFilter(a.id)}
            />
          ))}
        </View>
      </ScrollView>
      {categoryOptions.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View className="flex-row gap-1.5">
            <FilterChip
              label="All categories"
              active={categoryFilter === "all"}
              onPress={() => setCategoryFilter("all")}
            />
            {categoryOptions.map((name) => (
              <FilterChip
                key={name}
                label={name}
                active={categoryFilter === name}
                onPress={() => setCategoryFilter(name)}
              />
            ))}
          </View>
        </ScrollView>
      )}
      <View className="flex-row items-center gap-2">
        <TextInput
          value={dateFrom}
          onChangeText={setDateFrom}
          placeholder="From (YYYY-MM-DD)"
          placeholderTextColor="#71717A"
          className="border-border bg-card text-foreground flex-1 rounded-md border px-3 py-2 text-sm"
        />
        <Text className="text-muted-foreground text-sm">to</Text>
        <TextInput
          value={dateTo}
          onChangeText={setDateTo}
          placeholder="To (YYYY-MM-DD)"
          placeholderTextColor="#71717A"
          className="border-border bg-card text-foreground flex-1 rounded-md border px-3 py-2 text-sm"
        />
      </View>
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-2">
          <Switch value={hideReconciled} onValueChange={setHideReconciled} />
          <Text className="text-muted-foreground text-sm">Hide reconciled</Text>
        </View>
        <Text className="text-muted-foreground text-sm">
          {filtered.length} result{filtered.length === 1 ? "" : "s"}
        </Text>
      </View>
      <View className="flex-row items-center gap-2">
        <Switch value={hideAssignments} onValueChange={setHideAssignments} />
        <Text className="text-muted-foreground text-sm">
          Hide assignment log entries
        </Text>
      </View>
    </View>
  );

  return (
    <ScreenContainer>
      {snapshot.isLoading ? (
        <View className="p-4">
          <RowsSkeleton rows={10} />
        </View>
      ) : snapshot.isError ? (
        <View className="p-4">
          <ErrorState onRetry={() => void snapshot.refetch()} />
        </View>
      ) : !snapshot.data ? (
        <View className="p-4">
          <EmptyState message="No data yet — refresh from YNAB on the web dashboard." />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(row) =>
            row.kind === "transaction" ? `t-${row.data.id}` : `a-${row.data.id}`
          }
          contentContainerClassName="gap-2.5 p-4"
          ListHeaderComponent={toolbar}
          ListEmptyComponent={<EmptyState message="No results match." />}
          renderItem={({ item: row }) =>
            row.kind === "transaction" ? (
              <View className="border-border gap-0.5 border-b pb-2.5">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-1 flex-row items-center gap-1.5">
                    <StatusDot cleared={row.data.cleared !== "uncleared"} />
                    <Text
                      className="text-foreground flex-1 text-sm font-medium"
                      numberOfLines={1}
                    >
                      {row.data.payeeName ?? "—"}
                    </Text>
                  </View>
                  <Text
                    className={`text-sm font-medium ${row.data.amount < 0 ? "text-destructive" : "text-green-600"}`}
                  >
                    {formatMilliunits(row.data.amount)}
                  </Text>
                </View>
                <Text
                  className="text-muted-foreground text-xs"
                  numberOfLines={1}
                >
                  {row.data.date} ·{" "}
                  {accountsById.get(row.data.accountId)?.name ??
                    row.data.accountName}{" "}
                  · {categoryDisplay(row.data.payeeName, row.data.categoryName)}
                </Text>
              </View>
            ) : (
              <View className="bg-muted/40 gap-0.5 rounded-md border-b p-2 pb-2.5">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-1 flex-row items-center gap-1.5">
                    <Text
                      className="text-foreground flex-1 text-sm font-medium"
                      numberOfLines={1}
                    >
                      {row.data.title}
                    </Text>
                  </View>
                  <Text className="text-primary text-sm font-medium">
                    {formatMilliunits(row.data.totalAmountMilliunits)}
                  </Text>
                </View>
                <Text
                  className="text-muted-foreground text-xs"
                  numberOfLines={1}
                >
                  {row.data.date} · {row.data.detail}
                </Text>
                <Text
                  className={`text-xs ${assignmentStatusColorClassName(row.data.status)}`}
                >
                  {assignmentStatusLabel(row.data.status)}
                </Text>
              </View>
            )
          }
        />
      )}
    </ScreenContainer>
  );
}
