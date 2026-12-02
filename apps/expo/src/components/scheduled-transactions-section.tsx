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
import { categoryDisplay } from "./unreconciled-transactions-section";

const SCHEDULED_PREVIEW_LIMIT = 10;

/** Mobile reinterpretation of the web dashboard's Scheduled Transactions
 * table — same row-card pattern as Unreconciled, minus the status dot
 * (nothing to clear yet on a not-yet-posted transaction). */
export function ScheduledTransactionsSection() {
  const snapshot = useQuery(trpc.ynab.transactions.list.queryOptions());

  const accountsById = useMemo(
    () => new Map((snapshot.data?.accounts ?? []).map((a) => [a.id, a])),
    [snapshot.data],
  );

  const scheduled = useMemo(
    () =>
      (snapshot.data?.scheduledTransactions ?? [])
        .filter((s) => !accountsById.get(s.accountId)?.closed)
        .sort((a, b) =>
          a.dateNext < b.dateNext ? -1 : a.dateNext > b.dateNext ? 1 : 0,
        ),
    [snapshot.data, accountsById],
  );

  const title =
    scheduled.length > 0
      ? `Scheduled Transactions (${scheduled.length})`
      : "Scheduled Transactions";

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

  if (scheduled.length === 0) {
    return (
      <Section title={title}>
        <EmptyState message="Nothing scheduled." />
      </Section>
    );
  }

  const preview = scheduled.slice(0, SCHEDULED_PREVIEW_LIMIT);

  return (
    <Section title={title}>
      <View className="gap-2.5">
        {preview.map((s) => (
          <View
            key={s.id}
            className="border-border gap-0.5 border-b pb-2.5 last:border-0 last:pb-0"
          >
            <View className="flex-row items-center justify-between gap-2">
              <Text
                className="text-foreground flex-1 text-sm font-medium"
                numberOfLines={1}
              >
                {s.payeeName ?? "—"}
              </Text>
              <Text
                className={`text-sm font-medium ${s.amount < 0 ? "text-destructive" : "text-green-600"}`}
              >
                {formatMilliunits(s.amount)}
              </Text>
            </View>
            <Text className="text-muted-foreground text-xs" numberOfLines={1}>
              {s.dateNext} ·{" "}
              {accountsById.get(s.accountId)?.name ?? s.accountName} ·{" "}
              {categoryDisplay(s.payeeName, s.categoryName)}
            </Text>
          </View>
        ))}
      </View>
      {scheduled.length > SCHEDULED_PREVIEW_LIMIT && (
        <Text className="text-muted-foreground text-xs">
          +{scheduled.length - SCHEDULED_PREVIEW_LIMIT} more upcoming.
        </Text>
      )}
    </Section>
  );
}
