"use client";

import { useQuery } from "@tanstack/react-query";

import { Skeleton } from "@coinsorter/ui/skeleton";

import { useTRPC } from "~/trpc/react";
import { AccountPositionsTable } from "./_components/account-positions-table";
import { useSchwabStatus } from "./_components/connection-status";
import { PortfolioSummary } from "./_components/portfolio-summary";

function PortfolioSection() {
  const trpc = useTRPC();
  const status = useSchwabStatus();
  const portfolio = useQuery(trpc.investments.portfolio.queryOptions());

  if (status.isLoading || portfolio.isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (!status.data?.configured) {
    return (
      <p className="text-muted-foreground text-sm">
        Schwab isn't configured yet — see the settings menu (top right) and
        HANDOFF.md.
      </p>
    );
  }

  if (!status.data.connected) {
    return (
      <p className="text-muted-foreground text-sm">
        Schwab isn't connected — use the settings menu (top right) to connect.
      </p>
    );
  }

  if (!portfolio.data) {
    return (
      <p className="text-muted-foreground text-sm">
        No cached portfolio yet — use the settings menu (top right) to refresh
        positions from Schwab.
      </p>
    );
  }

  if (portfolio.data.accounts.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        No accounts returned by Schwab.
      </p>
    );
  }

  return (
    <div className="animate-in fade-in-0 flex flex-col gap-5 duration-300">
      <PortfolioSummary portfolio={portfolio.data} />
      <div className="flex flex-col gap-3">
        {portfolio.data.accounts.map((account) => (
          <AccountPositionsTable
            key={`${account.type}-${account.accountNumberSuffix}`}
            account={account}
          />
        ))}
      </div>
    </div>
  );
}

export default function InvestmentsPage() {
  return (
    <main className="container mx-auto flex max-w-[1500px] flex-col gap-5 px-4 py-11">
      <PortfolioSection />
    </main>
  );
}
