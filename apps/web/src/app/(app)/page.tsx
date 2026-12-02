import { HydrateClient, prefetch, trpc } from "~/trpc/server";

import HomePageClient from "./page-client";

// Server shell only — prefetches every read this page's sections make (all
// plain DB reads, confirmed never calling YNAB/Schwab live) so first paint
// has data instead of a loading flash per section. `staleTime: 0` is
// preserved for categories so the client still revalidates on mount exactly
// as before. No mutation, dialog, or write-path logic is touched — all of
// that lives unmodified in `page-client.tsx`.
export default function HomePage() {
  prefetch(
    trpc.distribution.categories.list.queryOptions(undefined, {
      staleTime: 0,
    }),
  );
  prefetch(trpc.ynab.transactions.list.queryOptions());
  prefetch(trpc.investments.portfolio.queryOptions());
  prefetch(trpc.mortgage.settings.get.queryOptions());
  prefetch(trpc.fundExchange.board.get.queryOptions());
  prefetch(trpc.savingsSweep.wires.list.queryOptions());

  return (
    <HydrateClient>
      <HomePageClient />
    </HydrateClient>
  );
}
