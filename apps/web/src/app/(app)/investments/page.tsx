import { HydrateClient, prefetch, trpc } from "~/trpc/server";

import InvestmentsPageClient from "./page-client";

// Server shell: prefetches the cached portfolio snapshot (`getCachedPortfolio`
// — never calls Schwab) so first paint has data. Connection status is left
// to the client — it's already fetched globally by the nav's Schwab section
// (`useSchwabStatus`), so prefetching it here again would just be redundant.
export default function InvestmentsPage() {
  prefetch(trpc.investments.portfolio.queryOptions());

  return (
    <HydrateClient>
      <InvestmentsPageClient />
    </HydrateClient>
  );
}
