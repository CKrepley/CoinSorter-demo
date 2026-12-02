import { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  useColorScheme,
  View,
} from "react-native";
import { useQuery } from "@tanstack/react-query";

import type { Category, Totals } from "~/utils/goal-schedule";
import {
  EmptyState,
  ErrorState,
  RowsSkeleton,
  ScreenContainer,
} from "~/components/section-chrome";
import { trpc } from "~/utils/api";
import {
  computeTotals,
  goalPeriodAmounts,
  goalTargetTotal,
  groupByTimeframe,
  scheduleLabel,
  withComputedFundsGoals,
} from "~/utils/goal-schedule";

// Same groups/order as the web Schedule page, each its own section.
const SECTIONS: { title: string; groupName: string }[] = [
  { title: "Credit Cards", groupName: "Credit Card Payments" },
  { title: "Bills", groupName: "Bills" },
  { title: "Subscriptions", groupName: "Subscriptions" },
  { title: "Provisions", groupName: "Provisions" },
  { title: "Reserves", groupName: "Reserves" },
  { title: "Funds", groupName: "Funds" },
];

const ALL_TAB = "all";

/** One tab in the single-row switcher. Each chip's share of the row is
 * weighted by its label length (plus fixed padding), so a short label like
 * "All" doesn't take as much room as "Provisions"; the label shrinks slightly
 * rather than wrapping if a chip is ever too tight. The flex lives on the
 * wrapping View — a Pressable with both `style` and `className` drops the
 * className on this nativewind version. */
function TabChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <View style={{ flexGrow: label.length + 3, flexBasis: 0 }}>
      <Pressable
        onPress={onPress}
        className={`items-center rounded-md px-0.5 py-2 ${active ? "bg-primary" : "bg-muted"}`}
      >
        <Text
          className={`text-[10px] font-medium ${active ? "text-primary-foreground" : "text-foreground"}`}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
        >
          {label}
        </Text>
      </Pressable>
    </View>
  );
}

// Whole dollars only — six money/text columns have to fit a phone's width.
function orDash(value: number | null | undefined): string {
  return value
    ? (value / 1000).toLocaleString(undefined, {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
      })
    : "—";
}

// Column weights (flex), so the table always fits the screen width — no
// sideways scrolling — and every section's rows still line up.
const COL = {
  name: 1.35,
  target: 0.95,
  schedule: 1.6,
  weekly: 0.85,
  monthly: 0.85,
  yearly: 0.9,
} as const;

type Tone = "name" | "target" | "schedule" | "period";

// Raw hex per theme (light, dark), matching tooling/tailwind/theme.css — the
// `text-foreground`/`text-primary` class colors rendered near-invisible on
// dark here, same raw-style workaround as the tab bar in `_layout.tsx`.
const TONE_COLOR: Record<Tone, [string, string]> = {
  name: ["#09090B", "#FAFAFA"],
  target: ["#2563EB", "#3B82F6"],
  schedule: ["#71717A", "#A1A1AA"],
  period: ["#009397", "#00B2B3"],
};

/** One flex-weighted cell. The flex lives on the wrapping View, not the Text
 * (a Text with both a `style` width and a color `className` drops the color
 * on this nativewind version). */
function Cell({
  width,
  tone,
  bold = false,
  children,
}: {
  width: number;
  tone: Tone;
  bold?: boolean;
  children: string;
}) {
  const isDark = useColorScheme() === "dark";
  return (
    <View style={{ flex: width, paddingHorizontal: 2 }}>
      <Text
        // Everything in `style`: a Text with both `style` and `className`
        // drops the className on this nativewind version (and `text-center`/
        // color classes don't apply anyway).
        style={{
          fontSize: 11,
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
    ["Target", COL.target, "center"],
    ["Schedule", COL.schedule, "center"],
    ["Weekly", COL.weekly, "center"],
    ["Monthly", COL.monthly, "center"],
    ["Yearly", COL.yearly, "center"],
  ];
  return (
    <View className="bg-muted flex-row items-center py-2">
      {labels.map(([label, width, align]) => (
        <View key={label} style={{ flex: width, paddingHorizontal: 2 }}>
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

function CategoryRow({ category }: { category: Category }) {
  const goal = goalPeriodAmounts(category);
  return (
    <View className="border-border flex-row items-center border-b py-2">
      <Cell width={COL.name} tone="name">
        {category.name}
      </Cell>
      <Cell width={COL.target} tone="target">
        {orDash(goalTargetTotal(category))}
      </Cell>
      <Cell width={COL.schedule} tone="schedule">
        {category.goalType ? scheduleLabel(category) : "—"}
      </Cell>
      <Cell width={COL.weekly} tone="period">
        {orDash(goal?.weekly)}
      </Cell>
      <Cell width={COL.monthly} tone="period">
        {orDash(goal?.monthly)}
      </Cell>
      <Cell width={COL.yearly} tone="period">
        {orDash(goal?.yearly)}
      </Cell>
    </View>
  );
}

/** Subtotal/Total row — same columns, bold, muted background. */
function TotalsRow({
  label,
  totals,
  showTarget,
  className,
}: {
  label: string;
  totals: Totals;
  showTarget: boolean;
  className: string;
}) {
  return (
    <View className={`flex-row items-center py-2 ${className}`}>
      <Cell width={COL.name} tone="name" bold>
        {label}
      </Cell>
      <Cell width={COL.target} tone="target" bold>
        {showTarget ? orDash(totals.target) : ""}
      </Cell>
      <Cell width={COL.schedule} tone="schedule">
        {""}
      </Cell>
      <Cell width={COL.weekly} tone="period" bold>
        {orDash(totals.weekly)}
      </Cell>
      <Cell width={COL.monthly} tone="period" bold>
        {orDash(totals.monthly)}
      </Cell>
      <Cell width={COL.yearly} tone="period" bold>
        {orDash(totals.yearly)}
      </Cell>
    </View>
  );
}

function SectionTable({
  title,
  categories,
}: {
  title: string;
  categories: Category[];
}) {
  const buckets = useMemo(() => groupByTimeframe(categories), [categories]);
  const totals = useMemo(() => computeTotals(categories), [categories]);

  return (
    <View className="gap-1">
      <Text className="text-foreground px-1.5 text-base font-semibold">
        {title}
      </Text>
      {categories.length === 0 ? (
        <View className="px-1.5">
          <EmptyState message="No categories." />
        </View>
      ) : (
        <View className="border-border overflow-hidden rounded-lg border">
          <HeaderRow />
          {buckets.map((bucket) => (
            <View key={bucket.label}>
              <View className="bg-muted/50 border-border border-b px-1.5 py-1.5">
                <Text className="text-muted-foreground text-[10px] font-semibold tracking-wide uppercase">
                  {bucket.label}
                </Text>
              </View>
              {bucket.categories.map((c) => (
                <CategoryRow key={c.id} category={c} />
              ))}
              {/* A subtotal only means something with more than one bucket —
                  otherwise it just repeats the Total below — and more than
                  one row in this bucket, else it just repeats that row. */}
              {buckets.length > 1 && bucket.categories.length > 1 && (
                <TotalsRow
                  label="Subtotal"
                  totals={computeTotals(bucket.categories)}
                  showTarget
                  className="bg-muted/30 border-border border-b"
                />
              )}
            </View>
          ))}
          <TotalsRow
            label="Total"
            totals={totals}
            showTarget={false}
            className="bg-muted"
          />
        </View>
      )}
    </View>
  );
}

/**
 * Mobile version of the web Schedule page: the same six category groups as
 * per-section cards (sub-grouped by goal time frame) with Target, Schedule,
 * and amortized Weekly/Monthly/Yearly. Assigned/Activity/Balance/% Complete
 * are deliberately left off, and it's read-only — no Edit Mode (target
 * edits write real YNAB goals; hide/unhide is applied but not editable here).
 */
export default function ScheduleScreen() {
  const categories = useQuery(trpc.distribution.categories.list.queryOptions());
  const wires = useQuery(trpc.reservoir.wires.list.queryOptions());
  const appSettings = useQuery(trpc.appSettings.get.queryOptions());
  const hiddenQuery = useQuery(
    trpc.schedule.hiddenCategories.list.queryOptions(),
  );
  const [activeTab, setActiveTab] = useState<string>(ALL_TAB);

  const hiddenIds = useMemo(
    () => new Set((hiddenQuery.data ?? []).map((h) => h.categoryId)),
    [hiddenQuery.data],
  );

  const sections = useMemo(() => {
    const groups = categories.data
      ? withComputedFundsGoals(
          categories.data.categoryGroups,
          wires.data,
          appSettings.data?.budgetOverageMultiplier ?? 1,
        )
      : undefined;
    return SECTIONS.map(({ title, groupName }) => {
      const all = (
        groups?.find((g) => !g.hidden && g.name === groupName)?.categories ?? []
      ).filter((c) => !c.hidden);
      return {
        title,
        groupName,
        foundCount: all.length,
        categories: all.filter((c) => !hiddenIds.has(c.id)),
      };
    });
  }, [categories.data, wires.data, appSettings.data, hiddenIds]);

  const anyFound = sections.some((s) => s.foundCount > 0);
  const sectionsToShow =
    activeTab === ALL_TAB
      ? sections.filter((s) => s.foundCount > 0)
      : sections.filter((s) => s.groupName === activeTab);
  const allTotals = useMemo(
    () => computeTotals(sections.flatMap((s) => s.categories)),
    [sections],
  );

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
      ) : !anyFound ? (
        <View className="p-4">
          <EmptyState message="None of the Credit Card Payments, Bills, Subscriptions, Provisions, Reserves, or Funds category groups were found in the cached YNAB data." />
        </View>
      ) : (
        <ScrollView contentContainerClassName="gap-3 p-4">
          <View>
            <View className="flex-row gap-1">
              <TabChip
                label="All"
                active={activeTab === ALL_TAB}
                onPress={() => setActiveTab(ALL_TAB)}
              />
              {sections
                .filter((s) => s.foundCount > 0)
                .map((s) => (
                  <TabChip
                    key={s.groupName}
                    label={s.title}
                    active={activeTab === s.groupName}
                    onPress={() => setActiveTab(s.groupName)}
                  />
                ))}
            </View>
          </View>

          <View className="gap-5">
            {activeTab === ALL_TAB && (
              <View className="border-border overflow-hidden rounded-lg border">
                <TotalsRow
                  label="All totals"
                  totals={allTotals}
                  showTarget={false}
                  className="bg-muted"
                />
              </View>
            )}

            {sectionsToShow.map((s) => (
              <SectionTable
                key={s.groupName}
                title={s.title}
                categories={s.categories}
              />
            ))}
          </View>
        </ScrollView>
      )}
    </ScreenContainer>
  );
}
