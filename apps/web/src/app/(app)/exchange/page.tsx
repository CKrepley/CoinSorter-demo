import { HydrateClient, prefetch, trpc } from "~/trpc/server";

import ExchangePageClient from "./page-client";

// Server shell: prefetches the board data (`getBoardData` — reconciles
// against the local categories cache, never calls YNAB directly) so first
// paint has data. Logic/state/mutations stay untouched in `page-client.tsx`.
export default function ExchangePage() {
  prefetch(trpc.fundExchange.board.get.queryOptions());

  return (
    <HydrateClient>
      <ExchangePageClient />
    </HydrateClient>
  );
}
