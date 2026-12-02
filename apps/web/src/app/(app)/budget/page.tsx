import { HydrateClient, prefetch, trpc } from "~/trpc/server";

import BudgetPageClient from "./page-client";

// Server shell only — prefetches the three reads this page makes at the top
// level (all plain DB reads, confirmed never calling YNAB: `getCachedCategories`,
// `ReservoirRule.findMany`, `SavingsSweepRule.findMany`) so first paint has
// data instead of a loading flash. `staleTime: 0` is preserved for categories
// so the client still revalidates on mount exactly as before.
//
// Deliberately NOT touched: every mutation, the Save confirmation dialog,
// the weekly/monthly conversion logic, and all local-storage staging — all
// of that lives unmodified in `page-client.tsx`. This page has real writes
// to YNAB (Budget Targets Save), so nothing about the write path changes here.
export default function BudgetPage() {
  prefetch(
    trpc.distribution.categories.list.queryOptions(undefined, {
      staleTime: 0,
    }),
  );
  prefetch(trpc.reservoir.wires.list.queryOptions());
  prefetch(trpc.savingsSweep.wires.list.queryOptions());

  return (
    <HydrateClient>
      <BudgetPageClient />
    </HydrateClient>
  );
}
