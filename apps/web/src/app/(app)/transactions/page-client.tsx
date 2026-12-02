"use client";

import { useQuery } from "@tanstack/react-query";

import { Skeleton } from "@coinsorter/ui/skeleton";

import { useTRPC } from "~/trpc/react";
import { TransactionsTable } from "./_components/transactions-table";

export default function TransactionsPage() {
  const trpc = useTRPC();
  const snapshot = useQuery(trpc.ynab.transactions.list.queryOptions());
  const assignmentLog = useQuery(trpc.ynab.transactions.assignmentLog.queryOptions());

  return (
    <main className="container mx-auto flex max-w-[1500px] flex-col gap-6 px-4 py-12">
      {snapshot.isLoading ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </div>
      ) : !snapshot.data ? (
        <p className="text-muted-foreground text-sm">
          No cached data yet — use the settings menu (top right) to refresh from
          YNAB.
        </p>
      ) : (
        <div className="animate-in fade-in-0 duration-300">
          <TransactionsTable
            accounts={snapshot.data.accounts}
            transactions={snapshot.data.transactions}
            assignmentLog={assignmentLog.data ?? []}
          />
        </div>
      )}
    </main>
  );
}
