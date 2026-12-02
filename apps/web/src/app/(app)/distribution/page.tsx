import { HydrateClient, prefetch, trpc } from "~/trpc/server";

import DistributionPageClient from "./page-client";

// Server shell: prefetches paycheck matches/rules (plain DB reads, never
// call YNAB) so first paint has data.
export default function DistributionPage() {
  prefetch(trpc.paycheck.matches.list.queryOptions());
  prefetch(trpc.paycheck.rules.list.queryOptions());

  return (
    <HydrateClient>
      <DistributionPageClient />
    </HydrateClient>
  );
}
