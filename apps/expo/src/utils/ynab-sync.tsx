import { useEffect } from "react";
import { ActivityIndicator, AppState, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  focusManager,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";

import { queryClient, trpc } from "./api";

/** Same cadence as the web app's hourly auto-refresh. */
const CHECK_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Mirrors the web's `useYnabAutoRefresh` (settings-menu.tsx): asks the server
 * `ynab.refreshIfDue`, which only actually hits YNAB if the shared rolling-hour
 * throttle says it's due (and auto-refresh is enabled in AppSettings), then
 * invalidates every query so screens re-read the freshly cached data.
 */
async function checkIfDue() {
  try {
    const result = await queryClient.fetchQuery({
      ...trpc.ynab.refreshIfDue.queryOptions(),
      staleTime: 0,
    });
    if (result.refreshed) await queryClient.invalidateQueries();
  } catch {
    // Offline / server error — try again next tick.
  }
}

/**
 * Mount once, in the root layout. Checks on mount, hourly while the app is
 * open, and whenever it returns to the foreground (a backgrounded Android app
 * doesn't run timers, so resume is the check that matters most).
 */
export function useYnabAutoRefresh() {
  useEffect(() => {
    void checkIfDue();
    const interval = setInterval(() => void checkIfDue(), CHECK_INTERVAL_MS);

    // React Query's focus detection is browser-only; wire it to AppState so
    // stale queries also refetch on resume.
    const sub = AppState.addEventListener("change", (state) => {
      focusManager.setFocused(state === "active");
      if (state === "active") void checkIfDue();
    });

    return () => {
      clearInterval(interval);
      sub.remove();
    };
  }, []);
}

/** Manual refresh button for the tab header — always calls YNAB (categories +
 * transactions), like the Refresh button in the web gear menu. */
export function SyncButton() {
  const client = useQueryClient();
  const categories = useMutation(
    trpc.distribution.categories.refresh.mutationOptions(),
  );
  const transactions = useMutation(
    trpc.ynab.transactions.refresh.mutationOptions(),
  );
  const pending = categories.isPending || transactions.isPending;

  function refresh() {
    if (pending) return;
    const done = () => void client.invalidateQueries();
    categories.mutate(undefined, { onSettled: done });
    transactions.mutate(undefined, { onSettled: done });
  }

  return (
    <Pressable onPress={refresh} disabled={pending} hitSlop={8} className="mr-3">
      {pending ? (
        <ActivityIndicator size="small" color="#FFFFFF" />
      ) : (
        <Ionicons name="refresh" size={22} color="#FFFFFF" />
      )}
    </Pressable>
  );
}
