import type { ReactNode } from "react";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { AccountsSection } from "~/components/accounts-section";
import { CategoriesPanel } from "~/components/categories-panel";
import { ExchangeSummarySection } from "~/components/exchange-summary-section";
import { MortgageSection } from "~/components/mortgage-section";
import { ScheduledTransactionsSection } from "~/components/scheduled-transactions-section";
import { ScreenContainer } from "~/components/section-chrome";
import { UnreconciledTransactionsSection } from "~/components/unreconciled-transactions-section";

interface HomeTab {
  id: string;
  label: string;
  content: ReactNode;
}

/**
 * A tab strip + collapse chevron over one card at a time — what replaced the
 * old per-card "hide" eye icon. The tab bar itself always stays put (so
 * switching tabs is always available); the chevron collapses/expands just
 * the selected tab's content underneath, same idea as a category group's own
 * disclosure in `CategoriesPanel`, one level up.
 */
function HomeTabGroup({
  tabs,
  defaultTabId,
}: {
  tabs: HomeTab[];
  defaultTabId: string;
}) {
  const [activeId, setActiveId] = useState(defaultTabId);
  const [collapsed, setCollapsed] = useState(false);
  const active = tabs.find((t) => t.id === activeId) ?? tabs[0];

  return (
    <View className="gap-2">
      <View className="flex-row items-center gap-2">
        <View className="flex-1 flex-row flex-wrap gap-1.5">
          {tabs.map((tab) => {
            const isActive = tab.id === activeId;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setActiveId(tab.id)}
                className={`rounded-full px-3 py-1.5 ${
                  isActive ? "bg-primary" : "bg-muted"
                }`}
              >
                <Text
                  className={`text-xs font-semibold ${
                    isActive ? "text-primary-foreground" : "text-muted-foreground"
                  }`}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable onPress={() => setCollapsed((v) => !v)} hitSlop={8}>
          <Ionicons
            name={collapsed ? "chevron-down" : "chevron-up"}
            size={18}
            color="#71717A"
          />
        </Pressable>
      </View>
      {!collapsed && active?.content}
    </View>
  );
}

/**
 * Mobile-optimized adaptation of the web dashboard (apps/web/.../page-client.tsx):
 * Accounts stays pinned at the top; everything else is grouped into two
 * tabbed rows instead of one long vertical stack — Exchange/Mortgage/
 * Categories (default: Exchange) and, separately, Unreconciled/Scheduled
 * transactions — so only one card's data loads/renders at a time per row.
 * Read-only — the detect/distribute/edit flows stay web-only for now, per
 * PLAN.md/HANDOFF.md.
 */
export default function Index() {
  return (
    <ScreenContainer>
      <ScrollView contentContainerClassName="gap-4 p-4">
        <View>
          <Text className="text-foreground text-3xl font-bold">
            <Text className="text-primary">Coin</Text>Sorter
          </Text>
        </View>

        <AccountsSection />

        <HomeTabGroup
          defaultTabId="exchange"
          tabs={[
            { id: "exchange", label: "Exchange", content: <ExchangeSummarySection /> },
            { id: "mortgage", label: "Mortgage", content: <MortgageSection /> },
            { id: "categories", label: "Categories", content: <CategoriesPanel /> },
          ]}
        />

        <HomeTabGroup
          defaultTabId="unreconciled"
          tabs={[
            {
              id: "unreconciled",
              label: "Unreconciled",
              content: <UnreconciledTransactionsSection />,
            },
            {
              id: "scheduled",
              label: "Scheduled",
              content: <ScheduledTransactionsSection />,
            },
          ]}
        />
      </ScrollView>
    </ScreenContainer>
  );
}
