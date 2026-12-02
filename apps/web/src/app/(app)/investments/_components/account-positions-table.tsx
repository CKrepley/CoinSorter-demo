import type { RouterOutputs } from "@coinsorter/api";

import { assetCategoryLabel, categorySortIndex } from "../_lib/asset-category";
import { accountTypeLabel, formatSignedUsd, formatUsd } from "../_lib/format";
import { card, sectionHeading } from "../_lib/styles";

type Account = NonNullable<RouterOutputs["investments"]["portfolio"]>["accounts"][number];
type Position = Account["positions"][number];

function profitLossTone(n: number): string {
  if (n < 0) return "text-destructive";
  if (n > 0) return "text-green-600";
  return "";
}

/** Total amount paid for the currently-held shares — derived, not a wire
 * field, as `marketValue - longOpenProfitLoss` so it's always exactly
 * consistent with the Market Value/Total Gain-Loss columns already shown
 * (algebraically: gain/loss = market value - cost basis). This is Schwab's
 * blended average cost across every lot, not a lot-by-lot breakdown —
 * Schwab's Trader API doesn't expose individual tax lots (acquisition
 * date/price per lot), only this per-symbol aggregate. */
function costBasis(position: Position): number {
  return position.marketValue - position.longOpenProfitLoss;
}

function groupByCategory(positions: Position[]): { label: string; positions: Position[] }[] {
  const byCategory = new Map<string, Position[]>();
  for (const position of positions) {
    const label = assetCategoryLabel(position.assetType);
    const bucket = byCategory.get(label);
    if (bucket) bucket.push(position);
    else byCategory.set(label, [position]);
  }

  return [...byCategory.entries()]
    .map(([label, positions]) => ({
      label,
      positions: [...positions].sort((a, b) => a.symbol.localeCompare(b.symbol)),
    }))
    .sort((a, b) => categorySortIndex(a.label) - categorySortIndex(b.label));
}

function AccountStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-32 flex-col items-end gap-0.5">
      <span className="text-muted-foreground text-xs tracking-wide uppercase">{label}</span>
      <span className="text-lg leading-tight font-semibold tabular-nums">{value}</span>
    </div>
  );
}

/**
 * One card per account: the account's identity + balances sit directly above
 * its own positions table (as one header block, not a separate card) so
 * account row and table header row read as a single unit. Positions are
 * grouped into category sections (Stocks, ETFs, …) with the symbol column
 * indented under its category to show the nesting.
 */
export function AccountPositionsTable({ account }: { account: Account }) {
  const totalCostBasis = account.positions.reduce((sum, p) => sum + costBasis(p), 0);

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-5">
      <p className="text-lg font-bold">
        {accountTypeLabel(account.type)} ····{account.accountNumberSuffix}
      </p>
      <div className="flex flex-wrap gap-5">
        <AccountStat label="Value" value={formatUsd(account.liquidationValue)} />
        <AccountStat label="Cost Basis" value={formatUsd(totalCostBasis)} />
        <AccountStat label="Cash" value={formatUsd(account.cashBalance)} />
        <AccountStat label="Buying Power" value={formatUsd(account.buyingPower)} />
      </div>
    </div>
  );

  if (account.positions.length === 0) {
    return (
      <div className={`${card} flex flex-col gap-2.5 p-4`}>
        {header}
        <p className="text-muted-foreground text-sm">No open positions in this account.</p>
      </div>
    );
  }

  const categories = groupByCategory(account.positions);
  const totalQuantity = account.positions.reduce((sum, p) => sum + p.quantity, 0);
  const totalMarketValue = account.positions.reduce((sum, p) => sum + p.marketValue, 0);
  const totalDayProfitLoss = account.positions.reduce((sum, p) => sum + p.dayProfitLoss, 0);
  const totalGainLoss = account.positions.reduce((sum, p) => sum + p.longOpenProfitLoss, 0);
  // Portfolio-wide blended cost per share — same idea as `costBasis`'s own
  // per-position blend, just extended account-wide; `totalQuantity` itself
  // is never shown (adding raw share counts across different symbols isn't
  // meaningful), only used here as the divisor.
  const blendedAvgPrice = totalQuantity > 0 ? totalCostBasis / totalQuantity : null;

  return (
    <div className={`${card} flex flex-col gap-3 p-4`}>
      {header}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-muted-foreground border-b text-left text-xs font-medium tracking-wide uppercase">
              <th className="py-1.5 pr-3">Symbol</th>
              <th className="py-1.5 pr-3">Qty</th>
              <th className="py-1.5 pr-3">Avg Price</th>
              <th className="py-1.5 pr-3">Cost Basis</th>
              <th className="py-1.5 pr-3">Market Value</th>
              <th className="py-1.5 pr-3">Day P/L</th>
              <th className="py-1.5">Total Gain/Loss</th>
            </tr>
          </thead>
          <tbody>
            {categories.flatMap((category, index) => {
              const groupCostBasis = category.positions.reduce((sum, p) => sum + costBasis(p), 0);
              const groupMarketValue = category.positions.reduce((sum, p) => sum + p.marketValue, 0);
              const groupDayProfitLoss = category.positions.reduce((sum, p) => sum + p.dayProfitLoss, 0);
              const groupTotalProfitLoss = category.positions.reduce(
                (sum, p) => sum + p.longOpenProfitLoss,
                0,
              );
              return [
                <tr key={`${category.label}-header`}>
                  <td
                    colSpan={7}
                    className={`${sectionHeading} pb-1 text-xs ${index === 0 ? "pt-1.5" : "pt-4"}`}
                  >
                    {category.label}
                  </td>
                </tr>,
                ...category.positions.map((position) => (
                  <tr key={position.symbol} className="border-b last:border-0">
                    <td className="py-1.5 pr-3 pl-6">
                      <div className="font-medium">{position.symbol}</div>
                      {position.description && (
                        <div className="text-muted-foreground text-xs">{position.description}</div>
                      )}
                    </td>
                    <td className="py-1.5 pr-3">{position.quantity}</td>
                    <td className="py-1.5 pr-3">{formatUsd(position.averagePrice)}</td>
                    <td className="py-1.5 pr-3">{formatUsd(costBasis(position))}</td>
                    <td className="py-1.5 pr-3">{formatUsd(position.marketValue)}</td>
                    <td className={`py-1.5 pr-3 ${profitLossTone(position.dayProfitLoss)}`}>
                      {formatSignedUsd(position.dayProfitLoss)}
                    </td>
                    <td className={profitLossTone(position.longOpenProfitLoss)}>
                      {formatSignedUsd(position.longOpenProfitLoss)}
                    </td>
                  </tr>
                )),
                // Per-group subtotal — only worth showing once a category has
                // more than one position; a single-position group's subtotal
                // would just repeat that same row.
                ...(category.positions.length > 1
                  ? [
                      <tr key={`${category.label}-subtotal`} className="border-b font-medium last:border-0">
                        <td className="py-1.5 pr-3 pl-6 text-xs" colSpan={3}>
                          Subtotal
                        </td>
                        <td className="py-1.5 pr-3">{formatUsd(groupCostBasis)}</td>
                        <td className="py-1.5 pr-3">{formatUsd(groupMarketValue)}</td>
                        <td className={`py-1.5 pr-3 ${profitLossTone(groupDayProfitLoss)}`}>
                          {formatSignedUsd(groupDayProfitLoss)}
                        </td>
                        <td className={profitLossTone(groupTotalProfitLoss)}>
                          {formatSignedUsd(groupTotalProfitLoss)}
                        </td>
                      </tr>,
                    ]
                  : []),
              ];
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 font-semibold">
              <td className="py-1.5 pr-3 pl-6">Total</td>
              <td className="py-1.5 pr-3"></td>
              <td className="py-1.5 pr-3">
                {blendedAvgPrice != null ? formatUsd(blendedAvgPrice) : "—"}
              </td>
              <td className="py-1.5 pr-3">{formatUsd(totalCostBasis)}</td>
              <td className="py-1.5 pr-3">{formatUsd(totalMarketValue)}</td>
              <td className={`py-1.5 pr-3 ${profitLossTone(totalDayProfitLoss)}`}>
                {formatSignedUsd(totalDayProfitLoss)}
              </td>
              <td className={profitLossTone(totalGainLoss)}>{formatSignedUsd(totalGainLoss)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
