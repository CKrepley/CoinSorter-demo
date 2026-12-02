import { useEffect, useRef, useState } from "react";
import { Alert, Image, Pressable, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useColorScheme } from "nativewind";

import type { RouterOutputs } from "@coinsorter/api";

import {
  EmptyState,
  ErrorState,
  formatMilliunits,
  RowsSkeleton,
  ScreenContainer,
} from "~/components/section-chrome";
import { trpc } from "~/utils/api";

type BoardData = RouterOutputs["fundExchange"]["board"]["get"];
type BoardCategory = BoardData["ungroupedCategories"][number];
type FilterKey = keyof BoardCategory["purchasingPower"];

/** Same three colors as the web Exchange page's "$"/"#"/"★" filter capsules
 * (apps/web/.../exchange/_lib/colors.ts) and the ExchangeWidget, copied
 * locally — this screen has no shared UI package with either. */
const PP_COLORS: Record<FilterKey, string> = {
  mostExpensive: "#D32F2F",
  maxItems: "#388E3C",
  priority: "#1976D2",
};
const FILTERS: { key: FilterKey; icon: string; label: string }[] = [
  { key: "mostExpensive", icon: "$", label: "Price" },
  { key: "maxItems", icon: "#", label: "Quantity" },
  { key: "priority", icon: "★", label: "Priority" },
];

const GROUP_COLORS = [
  "#2A2438",
  "#1F3A2E",
  "#2E2A1A",
  "#1A2A38",
  "#3A1A2A",
  "#243A3A",
];

function groupColor(index: number): string {
  const i =
    ((index % GROUP_COLORS.length) + GROUP_COLORS.length) % GROUP_COLORS.length;
  return GROUP_COLORS[i] ?? "#2A2438";
}

/** The web page's `SharedFundsPanel` (a horizontally-scrolled row of cards)
 * ported here as a table instead — same three figures per fund (Fund Amount,
 * Allocated, Remaining), no card chrome, no editing (mobile has none of
 * that here, matching the rest of this screen). */
function SharedFundsTable({
  sharedFunds,
}: {
  sharedFunds: BoardData["sharedFunds"];
}) {
  if (sharedFunds.length === 0) {
    return (
      <Text className="text-muted-foreground text-sm">
        No savings categories yet — add categories under a "Savings" group in
        YNAB and refresh from the web dashboard's settings menu.
      </Text>
    );
  }

  const NUMBER_COLUMN_WIDTH = 68;

  // A Text with both a numeric `style` (even just `{ width }`, nothing
  // color-related) AND a color-bearing `className` silently drops the
  // className's color on this nativewind preview version — see the matching
  // comment on `Stat` in categories-panel.tsx. Every fixed-width numeric
  // column here wraps its Text in a plain-width View instead, so the Text
  // itself only ever carries a className (or, for the two PP_COLORS cells
  // below, a style with no competing className color).
  return (
    <View className="border-border overflow-hidden rounded-xl border">
      <View
        className="bg-muted"
        style={{
          flexDirection: "row",
          alignItems: "center",
          padding: 12,
          gap: 10,
        }}
      >
        <Text className="text-muted-foreground flex-1 text-xs font-semibold tracking-wide uppercase">
          Fund
        </Text>
        {["Amount", "Alloc.", "Remain."].map((label) => (
          <View key={label} style={{ width: NUMBER_COLUMN_WIDTH }}>
            <Text className="text-muted-foreground text-right text-xs font-semibold tracking-wide uppercase">
              {label}
            </Text>
          </View>
        ))}
      </View>
      {sharedFunds.map((fund, index) => (
        <View
          key={fund.id}
          className={
            index < sharedFunds.length - 1 ? "border-border border-b" : ""
          }
          style={{
            flexDirection: "row",
            alignItems: "center",
            padding: 12,
            gap: 10,
          }}
        >
          <Text className="text-foreground flex-1 text-sm" numberOfLines={1}>
            {fund.name}
          </Text>
          <View style={{ width: NUMBER_COLUMN_WIDTH }}>
            <Text
              className="text-right text-xs font-semibold"
              style={{ color: PP_COLORS.maxItems }}
            >
              {formatMilliunits(fund.amountMilliunits ?? 0)}
            </Text>
          </View>
          <View style={{ width: NUMBER_COLUMN_WIDTH }}>
            <Text className="text-destructive text-right text-xs font-semibold">
              {formatMilliunits(fund.allocated)}
            </Text>
          </View>
          <View style={{ width: NUMBER_COLUMN_WIDTH }}>
            {fund.remaining < 0 ? (
              <Text className="text-destructive text-right text-xs font-semibold">
                {formatMilliunits(fund.remaining)}
              </Text>
            ) : (
              <Text
                className="text-right text-xs font-semibold"
                style={{ color: PP_COLORS.maxItems }}
              >
                {formatMilliunits(fund.remaining)}
              </Text>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

interface SelectedRow {
  name: string;
  count: number;
  cost: number;
  lineItems: { id: string; name: string; price: number }[];
}

function selectedRowsFor(categories: BoardCategory[]): SelectedRow[] {
  const rows: SelectedRow[] = [];
  for (const category of categories) {
    const selected = category.items.filter((item) => item.selectedForPurchase);
    if (selected.length === 0) continue;
    rows.push({
      name: category.name,
      count: selected.length,
      cost: selected.reduce(
        (sum, item) => sum + (item.priceMilliunits ?? 0),
        0,
      ),
      lineItems: selected.map((item) => ({
        id: item.id,
        name: item.name,
        price: item.priceMilliunits ?? 0,
      })),
    });
  }
  return rows;
}

/** Port of the web page's "Selected" panel: every item currently marked
 * `selectedForPurchase`, grouped the same way (by group, then category),
 * with a running total and a one-tap "Clear Selected" that deselects
 * everything at once via the same batch mutation the web page uses. */
function SelectedSection({
  board,
  onCleared,
}: {
  board: BoardData;
  /** Called when "Clear Selected" is pressed, so the screen can drop its
   * active filter highlight along with the selection. */
  onCleared: () => void;
}) {
  const queryClient = useQueryClient();
  const clearSelected = useMutation(
    trpc.fundExchange.purchaseList.applyFilterSelection.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries(
          trpc.fundExchange.board.get.queryFilter(),
        ),
    }),
  );

  const sections: { label: string; rows: SelectedRow[] }[] = [];
  for (const group of board.groups) {
    const rows = selectedRowsFor(group.categories);
    if (rows.length > 0) sections.push({ label: group.name, rows });
  }
  const ungroupedRows = selectedRowsFor(board.ungroupedCategories);
  if (ungroupedRows.length > 0)
    sections.push({ label: "Ungrouped", rows: ungroupedRows });

  if (sections.length === 0) return null;

  const total = sections.reduce(
    (sum, s) => sum + s.rows.reduce((rowSum, r) => rowSum + r.cost, 0),
    0,
  );
  const selectedIds = sections.flatMap((s) =>
    s.rows.flatMap((r) => r.lineItems.map((li) => li.id)),
  );

  return (
    <View className="bg-card gap-3 rounded-xl border p-4">
      <View className="flex-row items-center justify-between">
        <Text className="text-foreground text-base font-bold">Selected</Text>
        <Pressable
          onPress={() => {
            onCleared();
            clearSelected.mutate({ includedIds: [], excludedIds: selectedIds });
          }}
          disabled={clearSelected.isPending}
          className="bg-primary rounded-md px-3 py-1.5"
        >
          <Text className="text-primary-foreground text-xs font-semibold">
            {clearSelected.isPending ? "Clearing…" : "Clear Selected"}
          </Text>
        </Pressable>
      </View>
      {sections.map((section) => (
        <View key={section.label} className="gap-1">
          <Text className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
            {section.label}
          </Text>
          {section.rows.map((row) => (
            <View key={row.name} className="gap-0.5">
              <View className="flex-row items-center gap-2 pl-1">
                <Text
                  className="text-muted-foreground flex-1 text-xs"
                  numberOfLines={1}
                >
                  {row.name} ({row.count})
                </Text>
                <Text className="text-foreground text-xs font-medium">
                  {formatMilliunits(row.cost)}
                </Text>
              </View>
              {row.lineItems.map((lineItem) => (
                <View
                  key={lineItem.id}
                  className="flex-row items-center gap-2 pl-5"
                >
                  <Text
                    className="text-muted-foreground flex-1 text-[11px]"
                    numberOfLines={1}
                  >
                    {lineItem.name}
                  </Text>
                  <Text className="text-muted-foreground text-[11px]">
                    {formatMilliunits(lineItem.price)}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      ))}
      <View className="border-border flex-row justify-between border-t pt-2">
        <Text className="text-foreground text-sm font-semibold">Total</Text>
        <Text className="text-foreground text-sm font-semibold">
          {formatMilliunits(total)}
        </Text>
      </View>
    </View>
  );
}

/** One wishlist item row — shared by the grouped list (`CategoryBlock`) and
 * the combined Priority list (`PriorityList`). `rank`/`categoryName` are only
 * passed by the latter, where there's no category heading to give context. */
function ItemRow({
  item,
  colorIndex,
  withinReach,
  activeFilter,
  onToggleSelected,
  rank,
  categoryName,
}: {
  item: BoardCategory["items"][number];
  colorIndex: number;
  withinReach: boolean;
  activeFilter: FilterKey | null;
  onToggleSelected: (itemId: string, selected: boolean) => void;
  rank?: number;
  categoryName?: string;
}) {
  // Matches --border's light/dark values in tooling/tailwind/theme.css —
  // this row's default border is a raw inline style (see the rest of this
  // file's comments on why), so it can't pick up that CSS variable the way
  // a `border-border` className would; picking the pair by hand instead.
  const { colorScheme } = useColorScheme();
  const defaultBorderColor = colorScheme === "dark" ? "#3F3F46" : "#D4D4D8";
  const router = useRouter();
  // `withinReach` is only ever true when `activeFilter` is set (callers derive
  // it from that filter's includedIds); checking both keeps this null-safe.
  const highlightColor =
    withinReach && activeFilter ? PP_COLORS[activeFilter] : null;

  return (
    // Tapping opens the read-only detail screen; a long press asks
    // "Edit Item?" before opening the quick-edit screen (typing needs
    // the app, per that screen's own comment). Selecting "getting
    // this" is the checkmark column's own onPress below, independent
    // of either gesture on the row itself.
    <Pressable
      onPress={() => router.push(`/exchange/item/${item.id}`)}
      onLongPress={() =>
        Alert.alert("Edit Item?", item.name, [
          { text: "Cancel", style: "cancel" },
          {
            text: "Edit",
            onPress: () => router.push(`/exchange/item/${item.id}/edit`),
          },
        ])
      }
      className="bg-card rounded-xl"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        padding: 12,
        borderColor: highlightColor ?? defaultBorderColor,
        borderWidth: highlightColor ? 2 : 1,
      }}
    >
      {rank != null && (
        <Text className="text-muted-foreground w-5 text-sm font-bold">
          {rank}
        </Text>
      )}
      {item.imageUrl ? (
        <Image
          source={{ uri: item.imageUrl }}
          className="h-12 w-12 rounded-lg"
        />
      ) : (
        <View
          className="h-12 w-12 items-center justify-center rounded-lg"
          style={{ backgroundColor: groupColor(colorIndex) }}
        >
          <Text className="text-lg">🎁</Text>
        </View>
      )}
      <View className="flex-1 gap-0.5">
        <Text
          className="text-foreground text-sm font-semibold"
          numberOfLines={1}
        >
          {item.name}
        </Text>
        <Text className="text-muted-foreground text-xs" numberOfLines={1}>
          {categoryName ? `${categoryName} · ` : ""}
          {item.priceMilliunits != null
            ? formatMilliunits(item.priceMilliunits)
            : "No price set"}
        </Text>
      </View>
      <Pressable
        onPress={() => onToggleSelected(item.id, !item.selectedForPurchase)}
        hitSlop={10}
      >
        <Ionicons
          name={
            item.selectedForPurchase ? "checkmark-circle" : "ellipse-outline"
          }
          size={24}
          color={item.selectedForPurchase ? "#388E3C" : "#71717A"}
        />
      </Pressable>
    </Pressable>
  );
}

function CategoryBlock({
  category,
  fallbackColorIndex,
  activeFilter,
  onToggleSelected,
}: {
  category: BoardCategory;
  fallbackColorIndex: number;
  activeFilter: FilterKey | null;
  onToggleSelected: (itemId: string, selected: boolean) => void;
}) {
  const includedIds = activeFilter
    ? new Set(category.purchasingPower[activeFilter].includedIds)
    : null;
  const items = [...category.items].sort(
    (a, b) => a.priorityRank - b.priorityRank,
  );
  if (items.length === 0) return null;

  return (
    <View className="gap-2">
      <Text className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
        {category.name}
      </Text>
      {items.map((item) => (
        <ItemRow
          key={item.id}
          item={item}
          colorIndex={category.colorIndex ?? fallbackColorIndex}
          withinReach={includedIds?.has(item.id) ?? false}
          activeFilter={activeFilter}
          onToggleSelected={onToggleSelected}
        />
      ))}
    </View>
  );
}

/** The web page's "Priority Mode": every item across every group/category in
 * one combined list, sorted by the board-wide `priorityRank` (one shared
 * ranking space — see `FundItem.priorityRank`'s schema comment). */
function PriorityList({
  board,
  activeFilter,
  onToggleSelected,
}: {
  board: BoardData;
  activeFilter: FilterKey | null;
  onToggleSelected: (itemId: string, selected: boolean) => void;
}) {
  const rows = [
    ...board.groups.flatMap((group, groupIndex) =>
      group.categories.map((category) => ({
        category,
        colorIndex: category.colorIndex ?? groupIndex,
      })),
    ),
    ...board.ungroupedCategories.map((category, index) => ({
      category,
      colorIndex: category.colorIndex ?? index,
    })),
  ]
    .flatMap(({ category, colorIndex }) => {
      const includedIds = activeFilter
        ? new Set(category.purchasingPower[activeFilter].includedIds)
        : null;
      return category.items.map((item) => ({
        item,
        categoryName: category.name,
        colorIndex,
        withinReach: includedIds?.has(item.id) ?? false,
      }));
    })
    .sort((a, b) => a.item.priorityRank - b.item.priorityRank);

  return (
    <View className="gap-2">
      {rows.map((row, index) => (
        <ItemRow
          key={row.item.id}
          item={row.item}
          colorIndex={row.colorIndex}
          withinReach={row.withinReach}
          activeFilter={activeFilter}
          onToggleSelected={onToggleSelected}
          rank={index + 1}
          categoryName={row.categoryName}
        />
      ))}
    </View>
  );
}

type ViewMode = "priority" | "groups";

const VIEW_OPTIONS: { mode: ViewMode; label: string }[] = [
  { mode: "priority", label: "Priority" },
  { mode: "groups", label: "Groups" },
];

/** Two wide buttons that work as a radio group / toggle — same control as the
 * ExchangeWidget's: they split the row evenly, exactly one is selected. */
function ViewToggle({
  viewMode,
  onChange,
}: {
  viewMode: ViewMode;
  onChange: (mode: ViewMode) => void;
}) {
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {VIEW_OPTIONS.map(({ mode, label }) => {
        const selected = viewMode === mode;
        return (
          // The Pressable only carries the numeric `style` (flex sizing); the
          // colors live on a plain className-only inner View. Putting both a
          // `style` and a color-bearing `className` on one element silently
          // drops the className on this nativewind preview — same gotcha as
          // the comment on `SharedFundsTable` above.
          <Pressable
            key={mode}
            onPress={() => onChange(mode)}
            style={{ flex: 1 }}
          >
            <View
              className={`items-center justify-center rounded-xl py-3 ${
                selected ? "bg-primary" : "bg-muted"
              }`}
            >
              <Text
                className={`text-sm font-bold ${
                  selected ? "text-primary-foreground" : "text-muted-foreground"
                }`}
              >
                {label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Mobile reinterpretation of the web Exchange page
 * (apps/web/.../exchange/page-client.tsx): the same group → category → item
 * hierarchy and the same red/green/blue purchasing-power filter, without the
 * web page's editing chrome (add/reorder groups & categories, color pickers).
 * Items are select-only here — tapping/long-pressing toggles "selected"
 * (feeding the Selected panel above); the quick-add/edit screens are reached
 * only via the "+" button and the ExchangeWidget's own deep links, not from
 * tapping an item in this list. `activeFilter` and `viewMode` (Priority vs.
 * Groups) are plain screen state here (unlike the widget's file-persisted
 * versions) since this is a live component, not a headless re-render.
 */
export default function ExchangeScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const board = useQuery(trpc.fundExchange.board.get.queryOptions());
  const [activeFilter, setActiveFilter] = useState<FilterKey | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("groups");

  const toggleSelected = useMutation(
    trpc.fundExchange.items.setSelectedForPurchase.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries(
          trpc.fundExchange.board.get.queryFilter(),
        ),
    }),
  );
  const onToggleSelected = (itemId: string, selected: boolean) =>
    toggleSelected.mutate({ id: itemId, selected });

  // Matches the web page's `applySelectionFor`: turning a filter capsule ON
  // doesn't just highlight matching items, it *applies* the selection —
  // every matching item across every group/category gets selected, every
  // non-matching one gets deselected. Turning a filter off just clears the
  // highlight; it deliberately doesn't touch the selection (same as web).
  const applyFilterSelection = useMutation(
    trpc.fundExchange.purchaseList.applyFilterSelection.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries(
          trpc.fundExchange.board.get.queryFilter(),
        ),
    }),
  );
  function selectByFilter(key: FilterKey) {
    if (!board.data) return;
    const allCategories = [
      ...board.data.groups.flatMap((g) => g.categories),
      ...board.data.ungroupedCategories,
    ];
    const includedIds: string[] = [];
    const excludedIds: string[] = [];
    for (const category of allCategories) {
      const included = new Set(category.purchasingPower[key].includedIds);
      for (const item of category.items) {
        (included.has(item.id) ? includedIds : excludedIds).push(item.id);
      }
    }
    applyFilterSelection.mutate({ includedIds, excludedIds });
  }

  // Home's Exchange card deep-links here with `?filter=<key>&t=<nonce>`:
  // behave exactly like tapping that filter button. The nonce ref makes each
  // navigation apply once (board refetches re-run this effect), and waiting
  // on `board.data` covers a cold first visit before the board has loaded.
  const { filter: filterParam, t: nonceParam } = useLocalSearchParams<{
    filter?: string;
    t?: string;
  }>();
  const handledNonce = useRef<string | null>(null);
  useEffect(() => {
    if (!board.data || !nonceParam || handledNonce.current === nonceParam) {
      return;
    }
    if (!FILTERS.some((f) => f.key === filterParam)) return;
    handledNonce.current = nonceParam;
    setActiveFilter(filterParam as FilterKey);
    selectByFilter(filterParam as FilterKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.data, filterParam, nonceParam]);

  return (
    <ScreenContainer>
      <ScrollView contentContainerClassName="gap-4 p-4">
        <View className="flex-row items-center justify-between">
          <Text className="text-foreground text-2xl font-bold">Exchange</Text>
          <Pressable
            onPress={() => router.push("/exchange/add")}
            className="bg-primary h-9 w-9 items-center justify-center rounded-full"
          >
            <Ionicons name="add" size={20} color="#FFFFFF" />
          </Pressable>
        </View>

        {board.isLoading ? (
          <RowsSkeleton rows={6} />
        ) : board.isError ? (
          <ErrorState onRetry={() => void board.refetch()} />
        ) : !board.data ? (
          <EmptyState message="No data yet." />
        ) : (
          <>
            <SharedFundsTable sharedFunds={board.data.sharedFunds} />

            <View style={{ flexDirection: "row", gap: 8 }}>
              {FILTERS.map(({ key, icon }) => {
                const active = activeFilter === key;
                const color = PP_COLORS[key];
                const count = board.data.totals[key];
                return (
                  <Pressable
                    key={key}
                    onPress={() => {
                      const turningOn = !active;
                      setActiveFilter(turningOn ? key : null);
                      if (turningOn) selectByFilter(key);
                    }}
                    className="rounded-xl"
                    style={{
                      flex: 1,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      paddingVertical: 12,
                      backgroundColor: color,
                      borderWidth: active ? 3 : 0,
                      borderColor: "#FFFFFF",
                    }}
                  >
                    <Text className="text-sm font-bold text-white">{icon}</Text>
                    <Text className="text-sm font-semibold text-white">
                      {count}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <ViewToggle viewMode={viewMode} onChange={setViewMode} />

            <SelectedSection
              board={board.data}
              onCleared={() => setActiveFilter(null)}
            />

            {viewMode === "priority" ? (
              <PriorityList
                board={board.data}
                activeFilter={activeFilter}
                onToggleSelected={onToggleSelected}
              />
            ) : (
              <>
                {board.data.groups.map((group, groupIndex) => (
                  <View key={group.id} className="gap-3">
                    <Text className="text-foreground text-base font-bold">
                      {group.name}
                    </Text>
                    {group.categories.map((category) => (
                      <CategoryBlock
                        key={category.id}
                        category={category}
                        fallbackColorIndex={groupIndex}
                        activeFilter={activeFilter}
                        onToggleSelected={onToggleSelected}
                      />
                    ))}
                  </View>
                ))}

                {board.data.ungroupedCategories.map((category, index) => (
                  <CategoryBlock
                    key={category.id}
                    category={category}
                    fallbackColorIndex={index}
                    activeFilter={activeFilter}
                    onToggleSelected={onToggleSelected}
                  />
                ))}
              </>
            )}

            {board.data.groups.length === 0 &&
              board.data.ungroupedCategories.length === 0 && (
                <EmptyState message="Add a group on the web dashboard to get started." />
              )}
          </>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}
