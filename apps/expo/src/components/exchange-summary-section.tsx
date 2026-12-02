import { useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";

import { trpc } from "~/utils/api";
import {
  DetailRow,
  EmptyState,
  ErrorState,
  formatMilliunits,
  RowsSkeleton,
  Section,
} from "./section-chrome";

/** Same colors/copy as the web Exchange page's purchasing-power capsules
 * (apps/web/.../exchange/_lib/colors.ts) — copied rather than imported since
 * this app doesn't depend on the web package. */
const PP_COLORS = {
  mostExpensive: "#D32F2F",
  maxItems: "#388E3C",
  priority: "#1976D2",
} as const;

const PP_ROWS: { key: keyof typeof PP_COLORS; icon: string; label: string }[] =
  [
    { key: "mostExpensive", icon: "$", label: "Price" },
    { key: "maxItems", icon: "#", label: "Quantity" },
    { key: "priority", icon: "★", label: "Priority" },
  ];

/** Port of the web dashboard's FundExchangeSection — funds summary +
 * purchasing-power capsules, not the full Exchange board (no drag/drop,
 * no item editing here; that's what the ExchangeWidget's quick-add/edit
 * deep links are for). */
export function ExchangeSummarySection() {
  const router = useRouter();
  const board = useQuery(trpc.fundExchange.board.get.queryOptions());
  const categories = useQuery(trpc.distribution.categories.list.queryOptions());
  const sweepWires = useQuery(trpc.savingsSweep.wires.list.queryOptions());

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
          <RowsSkeleton rows={4} />
        ) : board.isError ? (
          <ErrorState onRetry={() => void board.refetch()} />
        ) : (
          <EmptyState message="No Exchange data yet." />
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
      <View className="gap-2">
        <DetailRow label="Sweep Amount" value={formatMilliunits(sweepAmount)} />
        <DetailRow label="Total Funds" value={formatMilliunits(totalFunds)} />
        <DetailRow label="Allocated" value={formatMilliunits(totalAllocated)} />
        <DetailRow
          label="Remaining"
          value={formatMilliunits(totalRemaining)}
          tone={totalRemaining < 0 ? "negative" : "neutral"}
        />
      </View>
      <View style={{ width: "100%", flexDirection: "row", gap: 8 }}>
        {PP_ROWS.map((row) => (
          <Pressable
            key={row.key}
            // `t` makes every tap a distinct navigation, so tapping the same
            // button twice still re-applies the filter on the Exchange tab.
            onPress={() =>
              router.navigate({
                pathname: "/exchange",
                params: { filter: row.key, t: String(Date.now()) },
              })
            }
            className="rounded-lg"
            style={{
              backgroundColor: PP_COLORS[row.key],
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              gap: 4,
              paddingHorizontal: 8,
              paddingVertical: 20,
            }}
          >
            <Text className="text-2xl leading-none font-bold text-white">
              {row.icon}
            </Text>
            <Text className="text-xs font-semibold tracking-wide text-white uppercase">
              {row.label}
            </Text>
            <Text className="text-2xl font-bold text-white">
              {totals[row.key]}
            </Text>
          </Pressable>
        ))}
      </View>
    </Section>
  );
}
