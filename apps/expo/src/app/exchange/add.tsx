import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ErrorState, ScreenContainer } from "~/components/section-chrome";
import { trpc } from "~/utils/api";
import { refreshExchangeWidget } from "../../../widgets/render-exchange-widget";

/**
 * Minimal quick-add screen, deep-linked from the ExchangeWidget's "+" button
 * (`coinsorter://exchange/add`) — the one thing the widget itself can't do
 * (accept typed text). No drag/drop, no color picker, no group management:
 * just the fields `fundExchange.items.create` needs.
 */
export default function AddExchangeItemScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const board = useQuery(trpc.fundExchange.board.get.queryOptions());
  const createItem = useMutation(
    trpc.fundExchange.items.create.mutationOptions(),
  );

  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [imageUrl, setImageUrl] = useState("");

  const categories = [
    ...(board.data?.groups.flatMap((g) =>
      g.categories.map((c) => ({ id: c.id, label: `${g.name} / ${c.name}` })),
    ) ?? []),
    ...(board.data?.ungroupedCategories.map((c) => ({
      id: c.id,
      label: c.name,
    })) ?? []),
  ];

  const priceMilliunits = Math.round(parseFloat(price || "0") * 1000);
  const canSubmit =
    categoryId != null && name.trim().length > 0 && !isNaN(priceMilliunits);

  async function handleSubmit() {
    if (
      categoryId == null ||
      name.trim().length === 0 ||
      isNaN(priceMilliunits)
    )
      return;
    await createItem.mutateAsync({
      categoryId,
      name: name.trim(),
      priceMilliunits,
      imageUrl: imageUrl.trim() || undefined,
    });
    await queryClient.invalidateQueries(
      trpc.fundExchange.board.get.queryFilter(),
    );
    await refreshExchangeWidget();
    router.back();
  }

  return (
    <ScreenContainer>
      <Stack.Screen options={{ title: "Add Wishlist Item" }} />
      <ScrollView contentContainerClassName="gap-4 p-4">
        {board.isError && (
          <ErrorState
            message="Couldn't load categories — you can still fill in the rest, but pick a category once this loads."
            onRetry={() => void board.refetch()}
          />
        )}

        <View className="gap-2">
          <Text className="text-muted-foreground text-sm font-medium">
            Category
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {categories.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => setCategoryId(c.id)}
                className={`rounded-full px-3 py-1.5 ${
                  categoryId === c.id ? "bg-primary" : "bg-muted"
                }`}
              >
                <Text
                  className={
                    categoryId === c.id
                      ? "text-primary-foreground text-sm"
                      : "text-muted-foreground text-sm"
                  }
                >
                  {c.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View className="gap-2">
          <Text className="text-muted-foreground text-sm font-medium">
            Name
          </Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Item name"
            className="border-border bg-card text-foreground rounded-md border px-3 py-2"
          />
        </View>

        <View className="gap-2">
          <Text className="text-muted-foreground text-sm font-medium">
            Price (USD)
          </Text>
          <TextInput
            value={price}
            onChangeText={setPrice}
            placeholder="0.00"
            keyboardType="decimal-pad"
            className="border-border bg-card text-foreground rounded-md border px-3 py-2"
          />
        </View>

        <View className="gap-2">
          <Text className="text-muted-foreground text-sm font-medium">
            Image URL (optional)
          </Text>
          <TextInput
            value={imageUrl}
            onChangeText={setImageUrl}
            placeholder="https://…"
            autoCapitalize="none"
            className="border-border bg-card text-foreground rounded-md border px-3 py-2"
          />
        </View>

        <Pressable
          onPress={handleSubmit}
          disabled={!canSubmit || createItem.isPending}
          className={`items-center rounded-md py-3 ${
            canSubmit ? "bg-primary" : "bg-muted"
          }`}
        >
          <Text
            className={
              canSubmit
                ? "text-primary-foreground font-semibold"
                : "text-muted-foreground font-semibold"
            }
          >
            {createItem.isPending ? "Adding…" : "Add Item"}
          </Text>
        </Pressable>
      </ScrollView>
    </ScreenContainer>
  );
}
