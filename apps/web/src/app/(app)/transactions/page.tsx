import { HydrateClient, prefetch, trpc } from "~/trpc/server";

import TransactionsPageClient from "./page-client";

// Server shell: prefetches the cached transactions snapshot
// (`getCachedTransactions` — never calls YNAB) so first paint has data.
export default function TransactionsPage() {
  prefetch(trpc.ynab.transactions.list.queryOptions());
  prefetch(trpc.ynab.transactions.assignmentLog.queryOptions());

  return (
    <HydrateClient>
      <TransactionsPageClient />
    </HydrateClient>
  );
}
