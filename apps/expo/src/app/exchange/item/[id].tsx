import { Text, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";

import {
  AspectFitImage,
  DetailRow,
  ErrorState,
  formatMilliunits,
  ScreenContainer,
} from "~/components/section-chrome";
import { trpc } from "~/utils/api";

/**
 * Read-only item detail screen — what tapping an item now opens, both from
 * this app's Exchange tab and from the ExchangeWidget's deep link
 * (`coinsorter://exchange/item/<id>`). Editing (name/price/image/delete)
 * only opens from a long press + "Edit Item?" confirm, at
 * `./[id]/edit` — see that screen and `exchange.tsx`'s `CategoryBlock`. Kept
 * as a flat `[id].tsx` (not `[id]/index.tsx`) alongside the `[id]/edit.tsx`
 * folder — expo-router's typed-routes generator only produces a usable
 * dynamic `href` template for this shape, not for a nested index file.
 */
export default function ExchangeItemDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  const items = useQuery(trpc.fundExchange.items.list.queryOptions());
  const board = useQuery(trpc.fundExchange.board.get.queryOptions());

  const item = items.data?.find((i) => i.id === id);

  const categoryLabel = (() => {
    if (!item || !board.data) return null;
    for (const group of board.data.groups) {
      const category = group.categories.find((c) => c.id === item.categoryId);
      if (category) return `${group.name} / ${category.name}`;
    }
    const ungrouped = board.data.ungroupedCategories.find(
      (c) => c.id === item.categoryId,
    );
    return ungrouped?.name ?? null;
  })();

  return (
    <ScreenContainer>
      <Stack.Screen options={{ title: "Wishlist Item" }} />
      <View className="gap-4 p-4">
        {items.isLoading ? (
          <Text className="text-muted-foreground text-sm">Loading…</Text>
        ) : items.isError ? (
          <ErrorState onRetry={() => void items.refetch()} />
        ) : !item ? (
          <Text className="text-muted-foreground text-sm">Item not found.</Text>
        ) : (
          <>
            {item.imageUrl ? <AspectFitImage uri={item.imageUrl} /> : null}
            <Text className="text-foreground text-xl font-bold">
              {item.name}
            </Text>
            <View
              className={"bg-card border-border gap-2.5 rounded-xl border p-4"}
            >
              <DetailRow
                label="Price"
                value={
                  item.priceMilliunits != null
                    ? formatMilliunits(item.priceMilliunits)
                    : "No price set"
                }
              />
              {categoryLabel && (
                <DetailRow label="Category" value={categoryLabel} />
              )}
              <DetailRow
                label="On your list"
                value={item.selectedForPurchase ? "Yes" : "No"}
              />
            </View>
            <Text className="text-muted-foreground text-xs">
              Long-press this item in the Exchange tab to edit it.
            </Text>
          </>
        )}
      </View>
    </ScreenContainer>
  );
}
