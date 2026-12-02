"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useTRPC } from "~/trpc/react";

/**
 * Shared by every page that shows YNAB category data (distribute, pie
 * chart (including its Savings ⇄ Spending wiring), stats, fund exchange):
 * reads the cached snapshot and never calls YNAB on its own. Fresh data
 * reaches this cache one of two ways: the "Refresh" control in the nav's
 * settings menu (`SettingsMenu`), or that same settings menu's hourly
 * opportunistic auto-refresh (`useYnabAutoRefresh`, gated by
 * `AppSettings.ynabAutoRefreshEnabled`) — see
 * `packages/api/src/services/ynab-auto-refresh.ts` and HANDOFF.md for why
 * neither lives here (YNAB's 200/hour cap bans the token for an hour on a
 * 429, so this hook itself still never polls). Pages that need to react to a
 * refresh triggered from elsewhere should watch `categories.dataUpdatedAt`,
 * not an `onSuccess` callback — the mutation/query that actually fires now
 * lives in a different component (the settings menu), not necessarily this
 * page.
 */
export function useCategoryCache() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  // staleTime: 0 (overriding the app-wide 30s default) because this query
  // also carries the local-only distribution overlay (see
  // `getCachedCategories`) — a category's Assigned/Balance can change from
  // an action taken on a completely different page (e.g. reversing a
  // distribution on /distribution), so this needs to actually refetch on
  // every mount/focus rather than serve up to 30s of stale cached data.
  const categories = useQuery(
    trpc.distribution.categories.list.queryOptions(undefined, { staleTime: 0 }),
  );

  const refresh = useMutation(
    trpc.distribution.categories.refresh.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries(trpc.distribution.categories.list.queryFilter());
        void queryClient.invalidateQueries(trpc.ynab.usage.queryFilter());
      },
    }),
  );

  return { categories, refresh };
}
