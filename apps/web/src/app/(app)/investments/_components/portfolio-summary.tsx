import type { Portfolio } from "../_lib/portfolio-summary";
import { formatSignedPercent, formatSignedUsd, formatUsd } from "../_lib/format";
import { summarizePortfolio } from "../_lib/portfolio-summary";
import { card } from "../_lib/styles";

function Stat({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: string;
  tone?: "positive" | "negative" | "neutral";
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-muted-foreground text-xs tracking-wide uppercase">{label}</span>
      <span
        className={`text-base leading-tight font-semibold ${
          tone === "positive" ? "text-green-600" : tone === "negative" ? "text-destructive" : ""
        }`}
      >
        {value}
      </span>
    </div>
  );
}

export function PortfolioSummary({ portfolio }: { portfolio: Portfolio }) {
  const { totalValue, totalCash, totalCostBasis, dayProfitLoss, dayProfitLossPercent } =
    summarizePortfolio(portfolio);
  const totalGainLoss = totalValue - totalCash - totalCostBasis;

  return (
    <div className={`${card} grid grid-cols-2 gap-5 p-4 sm:grid-cols-3 lg:grid-cols-6`}>
      <Stat label="Total Value" value={formatUsd(totalValue)} />
      <Stat
        label="Today's Change"
        value={`${formatSignedUsd(dayProfitLoss)} (${formatSignedPercent(dayProfitLossPercent)})`}
        tone={dayProfitLoss < 0 ? "negative" : dayProfitLoss > 0 ? "positive" : "neutral"}
      />
      <Stat label="Cost Basis" value={formatUsd(totalCostBasis)} />
      <Stat
        label="Total Gain/Loss"
        value={formatSignedUsd(totalGainLoss)}
        tone={totalGainLoss < 0 ? "negative" : totalGainLoss > 0 ? "positive" : "neutral"}
      />
      <Stat label="Cash" value={formatUsd(totalCash)} />
      <Stat label="Last Updated" value={new Date(portfolio.fetchedAt).toLocaleString()} />
    </div>
  );
}
