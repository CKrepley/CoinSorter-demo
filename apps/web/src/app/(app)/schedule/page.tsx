import { HydrateClient, prefetch, trpc } from "~/trpc/server";

import SchedulePageClient from "./page-client";

// Server shell: prefetches the categories cache and the Funds/Spending
// wiring config (both plain DB reads, never call YNAB) so first paint has
// data. `staleTime: 0` is preserved for categories so the client still
// revalidates on mount exactly as before.
export default function SchedulePage() {
  prefetch(
    trpc.distribution.categories.list.queryOptions(undefined, {
      staleTime: 0,
    }),
  );
  prefetch(trpc.reservoir.wires.list.queryOptions());

  return (
    <HydrateClient>
      <SchedulePageClient />
    </HydrateClient>
  );
}
