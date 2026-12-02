import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";

import { trpc } from "~/utils/api";
import {
  CARD_CLASSNAME,
  EmptyState,
  ErrorState,
  financeColor,
  formatMilliunits,
  RowsSkeleton,
  Section,
} from "./section-chrome";

/** Fixed display order, same as the web dashboard's Categories table — any
 * group not listed here trails after, alphabetically. */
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

interface HomeCategory {
  id: string;
  name: string;
  budgeted: number;
  activity: number;
  balance: number;
}

interface HomeGroup {
  id: string;
  name: string;
  categoryCount: number;
  budgeted: number;
  activity: number;
  balance: number;
  categories: HomeCategory[];
}

/** One right-aligned figure in the 3-column Assigned/Activity/Balance strip
 * used both by a group's one-line summary row and, when expanded, by each of
 * its category rows underneath — same three numbers, same column widths, so
 * a category row's figures line up under its group's. */
function Stat({ value, bold = false }: { value: number; bold?: boolean }) {
  return (
    // The fixed width lives on this wrapping View, not on the Text itself —
    // a Text with both `style={{ width }}` and a color-bearing `className`
    // at once silently drops the className color on this nativewind preview
    // version (the text rendered black in both themes instead of
    // green/red). Splitting them like this keeps the Text's className as
    // the only style source.
    <View style={{ width: 58 }}>
      <Text
        className={`text-right text-xs ${bold ? "font-semibold" : "font-medium"} ${financeColor(value)}`}
        numberOfLines={1}
      >
        {formatMilliunits(value)}
      </Text>
    </View>
  );
}

/** Mobile reinterpretation of the web dashboard's 7-column category table:
 * a per-group collapsible card (name + a 3-stat summary row) instead of a
 * wide table that can't fit a phone's width. Avg columns are dropped — a
 * desktop-density nicety, not essential glanceable info. */
export function CategoriesPanel() {
  const categories = useQuery(trpc.distribution.categories.list.queryOptions());
  const [expandedGroupIds, setExpandedGroupIds] = useState<Set<string>>(
    new Set(),
  );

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
            categories: visible
              .map((c) => ({
                id: c.id,
                name: c.name,
                budgeted: c.budgeted,
                activity: c.activity,
                balance: c.balance,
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
    [categories.data],
  );

  const totalBudgeted = groups.reduce((sum, g) => sum + g.budgeted, 0);
  const totalActivity = groups.reduce((sum, g) => sum + g.activity, 0);
  const totalBalance = groups.reduce((sum, g) => sum + g.balance, 0);

  function toggleExpanded(id: string) {
    setExpandedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  if (categories.isLoading) {
    return (
      <Section title="Categories">
        <RowsSkeleton rows={5} />
      </Section>
    );
  }

  if (categories.isError) {
    return (
      <Section title="Categories">
        <ErrorState onRetry={() => void categories.refetch()} />
      </Section>
    );
  }

  if (!categories.data) {
    return (
      <Section title="Categories">
        <EmptyState message="No data yet." />
      </Section>
    );
  }

  if (groups.length === 0) {
    return (
      <Section title="Categories">
        <EmptyState message="No categories found." />
      </Section>
    );
  }

  return (
    <View className="gap-2">
      <Section
        title="Categories"
        aside={
          <Text className="text-muted-foreground text-sm">
            Ready to Assign:{" "}
            <Text className="text-foreground font-medium">
              {formatMilliunits(categories.data.toBeBudgeted)}
            </Text>
          </Text>
        }
      >
        <View className="flex-row items-center justify-between">
          <Text className="text-foreground text-sm font-semibold">Total</Text>
          <View className="flex-row gap-4">
            <Text
              className={`text-sm font-semibold ${financeColor(totalBudgeted)}`}
            >
              {formatMilliunits(totalBudgeted)}
            </Text>
            <Text
              className={`text-sm font-semibold ${financeColor(totalActivity)}`}
            >
              {formatMilliunits(totalActivity)}
            </Text>
            <Text
              className={`text-sm font-semibold ${financeColor(totalBalance)}`}
            >
              {formatMilliunits(totalBalance)}
            </Text>
          </View>
        </View>
      </Section>

      {groups.map((group) => {
        const expanded = expandedGroupIds.has(group.id);
        return (
          <View key={group.id} className={CARD_CLASSNAME}>
            <Pressable
              onPress={() => toggleExpanded(group.id)}
              className="flex-row items-center gap-1.5"
            >
              <Text className="text-muted-foreground w-3 text-[10px]">
                {expanded ? "▾" : "▸"}
              </Text>
              <Text
                className="text-foreground flex-1 font-semibold"
                numberOfLines={1}
              >
                {group.name}
              </Text>
              <View className="flex-row gap-3">
                <Stat value={group.budgeted} />
                <Stat value={group.activity} />
                <Stat value={group.balance} bold />
              </View>
            </Pressable>
            {expanded && (
              <View className="border-border mt-1 gap-1.5 border-t pt-2">
                {group.categories.map((cat) => (
                  <View
                    key={cat.id}
                    className="flex-row items-center gap-2 pl-4"
                  >
                    <Text
                      className="text-muted-foreground flex-1 text-xs"
                      numberOfLines={1}
                    >
                      {cat.name}
                    </Text>
                    <View className="flex-row gap-3">
                      <Stat value={cat.budgeted} />
                      <Stat value={cat.activity} />
                      <Stat value={cat.balance} bold />
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}
