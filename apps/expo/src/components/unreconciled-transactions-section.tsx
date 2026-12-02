import { useMemo } from "react";
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";

import { trpc } from "~/utils/api";
import {
  EmptyState,
  ErrorState,
  formatMilliunits,
  RowsSkeleton,
  Section,
} from "./section-chrome";

/** A YNAB inter-account transfer almost always lands in "Uncategorized" by
 * default — blank it out for that one combination, same as the web dashboard. */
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

/** Filled green dot = cleared, empty outlined dot = uncleared — mobile
 * reinterpretation of the web dashboard's inline SVG status icon. */
export function StatusDot({ cleared }: { cleared: boolean }) {
  return (
    <View
      className={
        cleared
          ? "h-2.5 w-2.5 rounded-full bg-green-600"
          : "border-muted-foreground h-2.5 w-2.5 rounded-full border"
      }
    />
  );
}

/** Mobile reinterpretation of the web dashboard's wide transactions table:
 * stacked row-cards instead of horizontally-scrolled columns. */
export function UnreconciledTransactionsSection() {
  const snapshot = useQuery(trpc.ynab.transactions.list.queryOptions());

  const accountsById = useMemo(
    () => new Map((snapshot.data?.accounts ?? []).map((a) => [a.id, a])),
    [snapshot.data],
  );

  const unreconciled = useMemo(
    () =>
      (snapshot.data?.transactions ?? [])
        .filter((t) => t.cleared !== "reconciled")
        .filter((t) => !accountsById.get(t.accountId)?.closed)
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
    [snapshot.data, accountsById],
  );

  const title =
    unreconciled.length > 0
      ? `Unreconciled Transactions (${unreconciled.length})`
      : "Unreconciled Transactions";

  if (snapshot.isLoading) {
    return (
      <Section title={title}>
        <RowsSkeleton rows={6} />
      </Section>
    );
  }

  if (snapshot.isError) {
    return (
      <Section title={title}>
        <ErrorState onRetry={() => void snapshot.refetch()} />
      </Section>
    );
  }

  if (!snapshot.data) {
    return (
      <Section title={title}>
        <EmptyState message="No data yet." />
      </Section>
    );
  }

  if (unreconciled.length === 0) {
    return (
      <Section title={title}>
        <EmptyState message="Everything's reconciled." />
      </Section>
    );
  }

  return (
    <Section title={title}>
      <View className="gap-2.5">
        {unreconciled.map((t) => (
          <View
            key={t.id}
            className="border-border gap-0.5 border-b pb-2.5 last:border-0 last:pb-0"
          >
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-1 flex-row items-center gap-1.5">
                <StatusDot cleared={t.cleared === "cleared"} />
                <Text
                  className="text-foreground flex-1 text-sm font-medium"
                  numberOfLines={1}
                >
                  {t.payeeName ?? "—"}
                </Text>
              </View>
              <Text
                className={`text-sm font-medium ${t.amount < 0 ? "text-destructive" : "text-green-600"}`}
              >
                {formatMilliunits(t.amount)}
              </Text>
            </View>
            <Text className="text-muted-foreground text-xs" numberOfLines={1}>
              {t.date} · {accountsById.get(t.accountId)?.name ?? t.accountName}{" "}
              · {categoryDisplay(t.payeeName, t.categoryName)}
            </Text>
          </View>
        ))}
      </View>
    </Section>
  );
}
