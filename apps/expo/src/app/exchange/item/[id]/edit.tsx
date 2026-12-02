import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  AspectFitImage,
  ErrorState,
  ScreenContainer,
} from "~/components/section-chrome";
import { trpc } from "~/utils/api";
import { refreshExchangeWidget } from "../../../../../widgets/render-exchange-widget";

/**
 * Minimal quick-edit screen — reached from the app's Exchange tab via a long
 * press + "Edit Item?" confirm (a plain tap opens the read-only detail
 * screen at `../[id]` instead). The widget itself only deep-links to that
 * read-only screen, never here, since it can't accept typed text anyway.
 * Category isn't editable here, matching `fundExchange.items.update` (which
 * discards `categoryId`). Delete also lives here rather than as a one-tap
 * widget action, since it's destructive and deserves a confirm.
 */
export default function EditExchangeItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();

  const items = useQuery(trpc.fundExchange.items.list.queryOptions());
  const item = items.data?.find((i) => i.id === id);

  const updateItem = useMutation(
    trpc.fundExchange.items.update.mutationOptions(),
  );
  const deleteItem = useMutation(
    trpc.fundExchange.items.delete.mutationOptions(),
  );

  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const seeded = useRef(false);

  useEffect(() => {
    if (seeded.current || !item) return;
    seeded.current = true;
    setName(item.name);
    setPrice(
      item.priceMilliunits != null ? String(item.priceMilliunits / 1000) : "",
    );
    setImageUrl(item.imageUrl ?? "");
  }, [item]);

  const priceMilliunits = Math.round(parseFloat(price || "0") * 1000);
  const canSubmit = name.trim().length > 0 && !isNaN(priceMilliunits);

  async function handleSave() {
    if (!id || !canSubmit) return;
    await updateItem.mutateAsync({
      id,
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

  async function confirmedDelete() {
    if (!id) return;
    await deleteItem.mutateAsync({ id });
    await queryClient.invalidateQueries(
      trpc.fundExchange.board.get.queryFilter(),
    );
    await refreshExchangeWidget();
    router.back();
  }

  function handleDelete() {
    if (!id) return;
    Alert.alert("Delete item?", "This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => void confirmedDelete(),
      },
    ]);
  }

  return (
    <ScreenContainer>
      <Stack.Screen options={{ title: "Edit Wishlist Item" }} />
      <ScrollView contentContainerClassName="gap-4 p-4">
        {items.isLoading ? (
          <Text className="text-muted-foreground text-sm">Loading…</Text>
        ) : items.isError ? (
          <ErrorState onRetry={() => void items.refetch()} />
        ) : !item ? (
          <Text className="text-muted-foreground text-sm">Item not found.</Text>
        ) : (
          <>
            {imageUrl.trim() ? <AspectFitImage uri={imageUrl.trim()} /> : null}

            <View className="gap-2">
              <Text className="text-muted-foreground text-sm font-medium">
                Name
              </Text>
              <TextInput
                value={name}
                onChangeText={setName}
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
                keyboardType="decimal-pad"
                className="border-border bg-card text-foreground rounded-md border px-3 py-2"
              />
            </View>

            <View className="gap-2">
              <Text className="text-muted-foreground text-sm font-medium">
                Image URL
              </Text>
              <TextInput
                value={imageUrl}
                onChangeText={setImageUrl}
                autoCapitalize="none"
                placeholder="https://…"
                className="border-border bg-card text-foreground rounded-md border px-3 py-2"
              />
            </View>

            <Pressable
              onPress={handleSave}
              disabled={!canSubmit || updateItem.isPending}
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
                {updateItem.isPending ? "Saving…" : "Save"}
              </Text>
            </Pressable>

            <Pressable
              onPress={handleDelete}
              disabled={deleteItem.isPending}
              className="border-destructive items-center rounded-md border py-3"
            >
              <Text className="text-destructive font-semibold">
                {deleteItem.isPending ? "Deleting…" : "Delete Item"}
              </Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}
