import { HydrateClient, prefetch, trpc } from "~/trpc/server";

import MortgagePageClient from "./page-client";

// Server shell: prefetches the one read this page needs (a cache-only DB
// read — see `ensureMortgageSettings`, never calls YNAB) so the client
// component below hydrates with data already in hand instead of showing a
// skeleton then fetching. All actual logic/state/mutations stay untouched
// in `page-client.tsx`.
export default function MortgagePage() {
  prefetch(trpc.mortgage.settings.get.queryOptions());

  return (
    <HydrateClient>
      <MortgagePageClient />
    </HydrateClient>
  );
}
