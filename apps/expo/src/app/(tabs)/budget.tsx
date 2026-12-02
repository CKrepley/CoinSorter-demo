import { useMemo } from "react";
import { ScrollView, Text, useColorScheme, View } from "react-native";
import { useQuery } from "@tanstack/react-query";

import type { Category } from "~/utils/goal-schedule";
import {
  EmptyState,
  ErrorState,
  formatMilliunits,
  RowsSkeleton,
  ScreenContainer,
} from "~/components/section-chrome";
import { trpc } from "~/utils/api";
import { goalPeriodAmounts } from "~/utils/goal-schedule";

/** Same conversion factors as the web Budget page's `BUDGET_VIEW_DIVISORS`:
 * every figure is a monthly amount, so weekly/bi-weekly divide it down. */
const WEEKLY_DIVISOR = 30.44 / 7;
const BIWEEKLY_DIVISOR = 30.44 / 14;

// Column weights (flex) so the table fits the screen width — no sideways
// scrolling — and every row lines up.
const COL = { name: 1.3, weekly: 1, biweekly: 1, monthly: 1 } as const;

type Tone = "name" | "amount" | "muted";

// Raw hex per theme (light, dark), matching tooling/tailwind/theme.css. Text
// colors/alignment/sizes all go in `style`: on this nativewind version the
// color classes don't resolve and a Text with both `style` and `className`
// drops the className (same workaround as the Schedule tab).
const TONE_COLOR: Record<Tone, [string, string]> = {
  name: ["#09090B", "#FAFAFA"],
  amount: ["#009397", "#00B2B3"],
  muted: ["#71717A", "#A1A1AA"],
};

function Cell({
  flex,
  tone,
  bold = false,
  children,
}: {
  flex: number;
  tone: Tone;
  bold?: boolean;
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
          textAlign: tone === "name" ? "left" : "center",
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
    ["Weekly", COL.weekly, "center"],
    ["Bi-Weekly", COL.biweekly, "center"],
    ["Monthly", COL.monthly, "center"],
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

function SectionRow({ title }: { title: string }) {
  const isDark = useColorScheme() === "dark";
  return (
    <View className="bg-muted/50 border-border border-b px-1.5 py-1.5">
      <Text
        style={{
          fontSize: 10,
          fontWeight: "600",
          letterSpacing: 0.5,
          textTransform: "uppercase",
          color: isDark ? "#A1A1AA" : "#71717A",
        }}
      >
        {title}
      </Text>
    </View>
  );
}

/** One label + its monthly amount shown as Weekly / Bi-Weekly / Monthly. */
function AmountRow({
  label,
  monthly,
  bold = false,
  className = "border-border border-b",
}: {
  label: string;
  monthly: number;
  bold?: boolean;
  className?: string;
}) {
  return (
    <View className={`flex-row items-center py-2 ${className}`}>
      <Cell flex={COL.name} tone="name" bold={bold}>
        {label}
      </Cell>
      <Cell flex={COL.weekly} tone="amount" bold={bold}>
        {formatMilliunits(monthly / WEEKLY_DIVISOR)}
      </Cell>
      <Cell flex={COL.biweekly} tone="amount" bold={bold}>
        {formatMilliunits(monthly / BIWEEKLY_DIVISOR)}
      </Cell>
      <Cell flex={COL.monthly} tone="amount" bold={bold}>
        {formatMilliunits(monthly)}
      </Cell>
    </View>
  );
}

function monthlyGoal(category: Category): number {
  return goalPeriodAmounts(category)?.monthly ?? 0;
}

/**
 * Mobile version of the web Budget page, read-only. The three pie charts are
 * left out, and so are the Budget Targets editing controls (sliders, batch
 * adjust, Save, Overage Multiplier field, Sweep toggles) — this is one table
 * of the same figures, each shown Weekly / Bi-Weekly / Monthly: the combined
 * Bills/Subscriptions/Provisions totals, then every Spending category's
 * budget with the Total Budget and the multiplier-adjusted total.
 */
export default function BudgetScreen() {
  const categories = useQuery(trpc.distribution.categories.list.queryOptions());
  const appSettings = useQuery(trpc.appSettings.get.queryOptions());

  const table = useMemo(() => {
    const groups = (categories.data?.categoryGroups ?? []).filter(
      (g) => !g.hidden && g.name !== "Internal Master Category",
    );
    const visible = (groupName: string) =>
      (groups.find((g) => g.name === groupName)?.categories ?? []).filter(
        (c) => !c.hidden,
      );
    const groupTotal = (groupName: string) =>
      visible(groupName).reduce((sum, c) => sum + monthlyGoal(c), 0);

    const bills = groupTotal("Bills");
    const subscriptions = groupTotal("Subscriptions");
    const provisions = groupTotal("Provisions");
    const spending = visible("Spending").map((c) => ({
      id: c.id,
      name: c.name,
      monthly: monthlyGoal(c),
    }));
    return {
      hasGroups: groups.length > 0,
      bills,
      subscriptions,
      provisions,
      combined: bills + subscriptions + provisions,
      spending,
      spendingTotal: spending.reduce((sum, s) => sum + s.monthly, 0),
    };
  }, [categories.data]);

  const overage = appSettings.data?.budgetOverageMultiplier ?? 1;

  return (
    <ScreenContainer>
      {categories.isLoading ? (
        <View className="p-4">
          <RowsSkeleton rows={10} />
        </View>
      ) : categories.isError ? (
        <View className="p-4">
          <ErrorState onRetry={() => void categories.refetch()} />
        </View>
      ) : !categories.data ? (
        <View className="p-4">
          <EmptyState message="No cached data yet — refresh from YNAB on the web dashboard." />
        </View>
      ) : !table.hasGroups ? (
        <View className="p-4">
          <EmptyState message="No category groups found." />
        </View>
      ) : (
        <ScrollView contentContainerClassName="p-4">
          <View className="border-border overflow-hidden rounded-lg border">
            <HeaderRow />

            <SectionRow title="Bills, Subscriptions & Provisions" />
            <AmountRow label="Bills" monthly={table.bills} />
            <AmountRow label="Subscriptions" monthly={table.subscriptions} />
            <AmountRow label="Provisions" monthly={table.provisions} />
            <AmountRow
              label="Combined Total"
              monthly={table.combined}
              bold
              className="bg-muted/30 border-border border-b"
            />

            <SectionRow title="Spending Budget" />
            {table.spending.length === 0 ? (
              <View className="p-2">
                <EmptyState message="No Spending categories." />
              </View>
            ) : (
              table.spending.map((s) => (
                <AmountRow key={s.id} label={s.name} monthly={s.monthly} />
              ))
            )}
            <AmountRow
              label="Total Budget"
              monthly={table.spendingTotal}
              bold
              className="bg-muted/30 border-border border-b"
            />
            <AmountRow
              label={`Adjusted (×${overage.toFixed(2)})`}
              monthly={table.spendingTotal * overage}
              bold
              className="bg-muted"
            />
          </View>
        </ScrollView>
      )}
    </ScreenContainer>
  );
}
