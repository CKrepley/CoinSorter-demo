import { HydrateClient, prefetch, trpc } from "~/trpc/server";

import ReservesPageClient from "./page-client";

// Server shell: prefetches the categories cache (`getCachedCategories` —
// never calls YNAB; see `useCategoryCache`'s own doc comment) so first
// paint has data. `staleTime: 0` is preserved so the client still
// revalidates on mount exactly as before — this only removes the initial
// loading flash, it changes no freshness behavior.
export default function ReservesPage() {
  prefetch(
    trpc.distribution.categories.list.queryOptions(undefined, {
      staleTime: 0,
    }),
  );

  return (
    <HydrateClient>
      <ReservesPageClient />
    </HydrateClient>
  );
}
