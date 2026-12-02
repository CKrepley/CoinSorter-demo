import { useMemo } from "react";
import { ScrollView, Text, useColorScheme, View } from "react-native";
import { useQuery } from "@tanstack/react-query";

import {
  EmptyState,
  ErrorState,
  formatMilliunits,
  RowsSkeleton,
  ScreenContainer,
} from "~/components/section-chrome";
import { trpc } from "~/utils/api";
import { computeEmergencyPlan } from "~/utils/reserves-plan";

// Column weights (flex) so the table fits the screen width with no sideways
// scrolling, and every group's rows line up.
const COL = { name: 1.3, allocated: 1, funded: 0.7, goal: 1 } as const;

type Tone = "name" | "allocated" | "muted";

// Raw hex per theme (light, dark), matching tooling/tailwind/theme.css. Text
// colors/alignment/sizes all go in `style`: on this nativewind version the
// color classes don't resolve and a Text with both `style` and `className`
// drops the className (same workaround as the Schedule/Budget tabs).
const TONE_COLOR: Record<Tone, [string, string]> = {
  name: ["#09090B", "#FAFAFA"],
  allocated: ["#009397", "#00B2B3"],
  muted: ["#71717A", "#A1A1AA"],
};

function Cell({
  flex,
  tone,
  bold = false,
  align,
  children,
}: {
  flex: number;
  tone: Tone;
  bold?: boolean;
  align?: "left" | "center";
  children: string;
}) {
  const isDark = useColorScheme() === "dark";
  return (
    <View style={{ flex, paddingHorizontal: 2 }}>
      <Text
        style={{
          fontSize: 12,
          fontWeight: bold ? "600" : "500",
          color: TONE_COLOR[tone][isDark ? 1 : 0],
          textAlign: align ?? (tone === "name" ? "left" : "center"),
        }}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {children}
      </Text>
    </View>
  );
}

function HeaderRow() {
  const isDark = useColorScheme() === "dark";
  const labels: [string, number, "left" | "center"][] = [
    ["Category", COL.name, "left"],
    ["Allocated", COL.allocated, "center"],
    ["% Funded", COL.funded, "center"],
    ["Goal", COL.goal, "center"],
  ];
  return (
    <View className="bg-muted flex-row items-center py-2">
      {labels.map(([label, flex, align]) => (
        <View key={label} style={{ flex, paddingHorizontal: 2 }}>
          <Text
            style={{
              fontSize: 10,
              fontWeight: "500",
              letterSpacing: 0.5,
              textTransform: "uppercase",
              color: isDark ? "#A1A1AA" : "#71717A",
              textAlign: align,
            }}
            numberOfLines={1}
          >
            {label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** A group's header row, on the table's own column grid: the name spans the
 * first two columns (Category + Allocated) and its allocated pool / target
 * spans the last two (% Funded + Goal), centered — like a colspan-2 cell. */
function GroupRow({
  name,
  pool,
  target,
}: {
  name: string;
  pool: number;
  target: number;
}) {
  const isDark = useColorScheme() === "dark";
  const color = isDark ? "#A1A1AA" : "#71717A";
  return (
    <View className="bg-muted/50 border-border flex-row items-center border-b py-1.5">
      <View style={{ flex: COL.name + COL.allocated, paddingHorizontal: 2 }}>
        <Text
          style={{
            fontSize: 10,
            fontWeight: "600",
            letterSpacing: 0.5,
            textTransform: "uppercase",
            color,
          }}
          numberOfLines={1}
        >
          {name}
        </Text>
      </View>
      <View style={{ flex: COL.funded + COL.goal, paddingHorizontal: 2 }}>
        <Text
          style={{
            fontSize: 11,
            fontWeight: "500",
            color,
            textAlign: "center",
          }}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
        >
          {formatMilliunits(pool)} / {formatMilliunits(target)}
        </Text>
      </View>
    </View>
  );
}

/** A label/value summary row spanning the table's full width. */
function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="border-border flex-row items-center border-b py-2">
      <Cell flex={COL.name + COL.allocated} tone="name">
        {label}
      </Cell>
      <Cell flex={COL.funded + COL.goal} tone="allocated" bold>
        {value}
      </Cell>
    </View>
  );
}

function percentLabel(percent: number): string {
  return `${Math.round(percent)}%`;
}

/**
 * Mobile version of the web Reserves page's Emergency section, read-only: the
 * allocated amounts as one table. Each group (Credit Card Payments, Bills,
 * Funds, Subscriptions, Spending) lists its categories' allocated amount,
 * % funded and Goal (monthly baseline × the months factor), computed the
 * same way the web page does — priority-ordered against the Emergency
 * balance. The drag/type %-funded controls, Monthly $ inputs, reordering and
 * hide/restore are web-only.
 */
export default function ReservesScreen() {
  const categories = useQuery(trpc.distribution.categories.list.queryOptions());
  const groupWeights = useQuery(trpc.reserves.groupWeights.list.queryOptions());
  const categoryConfig = useQuery(
    trpc.reserves.categoryConfig.list.queryOptions(),
  );
  const appSettings = useQuery(trpc.appSettings.get.queryOptions());

  const monthsFactor = appSettings.data?.reservesMonthsFactor ?? 6;
  const plan = useMemo(
    () =>
      categories.data
        ? computeEmergencyPlan(
            categories.data.categoryGroups,
            groupWeights.data ?? [],
            categoryConfig.data ?? [],
            monthsFactor,
          )
        : null,
    [categories.data, groupWeights.data, categoryConfig.data, monthsFactor],
  );

  const isLoading =
    categories.isLoading || groupWeights.isLoading || categoryConfig.isLoading;
  const isError =
    categories.isError || groupWeights.isError || categoryConfig.isError;

  return (
    <ScreenContainer>
      {isLoading ? (
        <View className="p-4">
          <RowsSkeleton rows={10} />
        </View>
      ) : isError ? (
        <View className="p-4">
          <ErrorState
            onRetry={() => {
              void categories.refetch();
              void groupWeights.refetch();
              void categoryConfig.refetch();
            }}
          />
        </View>
      ) : !categories.data ? (
        <View className="p-4">
          <EmptyState message="No cached data yet — refresh from YNAB on the web dashboard." />
        </View>
      ) : !plan ? (
        <View className="p-4">
          <EmptyState
            message={`No "Emergency" category found in the "Reserves" YNAB group.`}
          />
        </View>
      ) : (
        <ScrollView contentContainerClassName="p-4">
          <View className="border-border overflow-hidden rounded-lg border">
            <StatRow
              label="Emergency Total"
              value={formatMilliunits(plan.emergencyTotal)}
            />
            <StatRow
              label={`${monthsFactor}-Month Target`}
              value={formatMilliunits(plan.totalTarget)}
            />
            <StatRow
              label="Allocated"
              value={formatMilliunits(plan.totalAllocated)}
            />
            <StatRow
              label="Coverage"
              value={
                plan.totalTarget > 0
                  ? `${Math.round((plan.emergencyTotal / plan.totalTarget) * 100)}%`
                  : "—"
              }
            />

            <HeaderRow />
            {plan.groups.length === 0 ? (
              <View className="p-2">
                <EmptyState message="No visible Emergency groups." />
              </View>
            ) : (
              plan.groups.map((g) => (
                <View key={g.id}>
                  <GroupRow name={g.name} pool={g.pool} target={g.target} />
                  {g.rows.length === 0 ? (
                    <View className="border-border border-b p-2">
                      <EmptyState message="No visible categories." />
                    </View>
                  ) : (
                    g.rows.map((r) => (
                      <View
                        key={r.id}
                        className="border-border flex-row items-center border-b py-2"
                      >
                        <Cell flex={COL.name} tone="name">
                          {r.name}
                        </Cell>
                        <Cell flex={COL.allocated} tone="allocated">
                          {formatMilliunits(r.allocated)}
                        </Cell>
                        <Cell flex={COL.funded} tone="muted">
                          {percentLabel(r.fundedPercent)}
                        </Cell>
                        <Cell flex={COL.goal} tone="muted">
                          {formatMilliunits(r.target)}
                        </Cell>
                      </View>
                    ))
                  )}
                </View>
              ))
            )}
          </View>
        </ScrollView>
      )}
    </ScreenContainer>
  );
}
