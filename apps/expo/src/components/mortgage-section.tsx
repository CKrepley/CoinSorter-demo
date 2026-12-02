import { useQuery } from "@tanstack/react-query";

import { trpc } from "~/utils/api";
import { DetailRow, ErrorState, RowsSkeleton, Section } from "./section-chrome";

/** Same fallback baseline as the web dashboard's Mortgage snapshot — used
 * only until the settings row loads (or on a fresh DB, before it's ever
 * been saved once). See apps/web/.../mortgage/_lib/defaults.ts. */
const DEFAULT_MORTGAGE_SNAPSHOT = {
  homeValue: 310000,
  originalLoanAmount: 260000,
  currentBalance: 250000,
  remainingYears: 28,
};

function formatUsd(n: number): string {
  return n.toLocaleString(undefined, { style: "currency", currency: "USD" });
}

function formatSignedUsd(n: number): string {
  const formatted = formatUsd(Math.abs(n));
  if (n > 0) return `+${formatted}`;
  if (n < 0) return `-${formatted}`;
  return formatted;
}

export function MortgageSection() {
  const settings = useQuery(trpc.mortgage.settings.get.queryOptions());

  if (settings.isLoading) {
    return (
      <Section title="Mortgage">
        <RowsSkeleton rows={6} />
      </Section>
    );
  }

  // No empty state below (a fresh DB with no row yet falls back to
  // `DEFAULT_MORTGAGE_SNAPSHOT`, same as the web dashboard) — but a real
  // fetch failure shouldn't silently render as if that were the case, so
  // it gets its own distinct branch instead of falling into the default.
  if (settings.isError) {
    return (
      <Section title="Mortgage">
        <ErrorState onRetry={() => void settings.refetch()} />
      </Section>
    );
  }

  const m = settings.data ?? DEFAULT_MORTGAGE_SNAPSHOT;
  const scheduledMonths = Math.max(1, Math.round(m.remainingYears * 12));
  const scheduledPayoffDate = new Date();
  scheduledPayoffDate.setDate(1);
  scheduledPayoffDate.setMonth(
    scheduledPayoffDate.getMonth() + scheduledMonths,
  );
  const gains = m.homeValue - m.currentBalance;
  const equityPercent =
    m.originalLoanAmount > 0
      ? ((m.originalLoanAmount - m.currentBalance) / m.originalLoanAmount) * 100
      : 0;

  return (
    <Section title="Mortgage">
      <DetailRow label="House value" value={formatUsd(m.homeValue)} />
      <DetailRow
        label="Original loan"
        value={formatUsd(m.originalLoanAmount)}
      />
      <DetailRow label="Loan remaining" value={formatUsd(m.currentBalance)} />
      <DetailRow label="Equity" value={`${equityPercent.toFixed(1)}%`} />
      <DetailRow
        label="Gains"
        value={formatSignedUsd(gains)}
        tone={gains > 0 ? "positive" : gains < 0 ? "negative" : "neutral"}
      />
      <DetailRow
        label="Scheduled payoff"
        value={scheduledPayoffDate.toLocaleDateString(undefined, {
          month: "short",
          year: "numeric",
        })}
      />
    </Section>
  );
}
