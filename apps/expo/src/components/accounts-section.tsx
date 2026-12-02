import { Fragment } from "react";
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";

import { trpc } from "~/utils/api";
import {
  EmptyState,
  ErrorState,
  financeColor,
  formatMilliunits,
  RowsSkeleton,
  Section,
} from "./section-chrome";

/** Schwab reports plain dollars, not milliunits — same as the web
 * investments/_lib/format.ts helpers, copied locally (no shared RN package). */
function formatUsd(n: number): string {
  return n.toLocaleString(undefined, { style: "currency", currency: "USD" });
}

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  CASH: "IRA",
  MARGIN: "Trading",
};

function accountTypeLabel(type: string): string {
  return ACCOUNT_TYPE_LABELS[type] ?? type;
}

/** Fixed display order for credit card accounts, same as the web dashboard. */
const CREDIT_CARD_ORDER = [
  "Chase Credit",
  "Care Credit",
  "Wells Fargo Credit",
  "Amazon Credit",
];

export function AccountsSection() {
  const snapshot = useQuery(trpc.ynab.transactions.list.queryOptions());
  const portfolio = useQuery(trpc.investments.portfolio.queryOptions());

  if (snapshot.isLoading) {
    return (
      <Section title="Accounts">
        <RowsSkeleton rows={5} />
      </Section>
    );
  }

  if (snapshot.isError) {
    return (
      <Section title="Accounts">
        <ErrorState onRetry={() => void snapshot.refetch()} />
      </Section>
    );
  }

  if (!snapshot.data) {
    return (
      <Section title="Accounts">
        <EmptyState message="No data yet." />
      </Section>
    );
  }

  const ynabAccounts = snapshot.data.accounts.filter((a) => !a.closed);
  const nonCreditCardAccounts = ynabAccounts.filter(
    (a) => a.type !== "creditCard",
  );
  const creditCardAccounts = ynabAccounts
    .filter((a) => a.type === "creditCard")
    .sort((a, b) => {
      const aIndex = CREDIT_CARD_ORDER.indexOf(a.name);
      const bIndex = CREDIT_CARD_ORDER.indexOf(b.name);
      if (aIndex === -1 && bIndex === -1) return a.name.localeCompare(b.name);
      if (aIndex === -1) return 1;
      if (bIndex === -1) return -1;
      return aIndex - bIndex;
    });
  const investmentAccounts = portfolio.data?.accounts ?? [];
  const ynabTotalDollars =
    ynabAccounts.reduce((sum, a) => sum + a.balance, 0) / 1000;
  const investmentTotalDollars = investmentAccounts.reduce(
    (sum, a) => sum + a.liquidationValue,
    0,
  );
  const grandTotalDollars = ynabTotalDollars + investmentTotalDollars;

  if (ynabAccounts.length === 0 && investmentAccounts.length === 0) {
    return (
      <Section title="Accounts">
        <EmptyState message="No open accounts." />
      </Section>
    );
  }

  return (
    <Section title="Accounts">
      <View className="gap-1">
        {nonCreditCardAccounts.map((account) => (
          <View
            key={account.id}
            className="flex-row items-center justify-between gap-2"
          >
            <Text className="text-foreground flex-1 text-sm" numberOfLines={1}>
              {account.name}
            </Text>
            <Text
              className={`text-sm font-medium ${financeColor(account.balance)}`}
            >
              {formatMilliunits(account.balance)}
            </Text>
          </View>
        ))}
        {investmentAccounts.map((account) => (
          <View
            key={`${account.type}-${account.accountNumberSuffix}`}
            className="flex-row items-center justify-between gap-2"
          >
            <Text className="text-foreground flex-1 text-sm" numberOfLines={1}>
              {accountTypeLabel(account.type)} ••{account.accountNumberSuffix}
            </Text>
            <Text
              className={`text-sm font-medium ${financeColor(account.liquidationValue)}`}
            >
              {formatUsd(account.liquidationValue)}
            </Text>
          </View>
        ))}
        {creditCardAccounts.length > 0 && (
          <>
            <View className="border-border my-1 border-t" />
            {creditCardAccounts.map((account, i) => (
              <Fragment key={account.id}>
                {i > 0 &&
                  creditCardAccounts[i - 1]?.name === "Care Credit" &&
                  account.name === "Wells Fargo Credit" && (
                    <View className="border-border my-1 border-t" />
                  )}
                <View className="flex-row items-center justify-between gap-2">
                  <Text
                    className="text-foreground flex-1 text-sm"
                    numberOfLines={1}
                  >
                    {account.name}
                  </Text>
                  <Text
                    className={`text-sm font-medium ${financeColor(account.balance)}`}
                  >
                    {formatMilliunits(account.balance)}
                  </Text>
                </View>
              </Fragment>
            ))}
          </>
        )}
      </View>
      <View className="border-border flex-row items-center justify-between gap-2 border-t pt-2">
        <Text className="text-foreground text-sm font-semibold">Total</Text>
        <Text
          className={`text-sm font-semibold ${financeColor(grandTotalDollars)}`}
        >
          {formatUsd(grandTotalDollars)}
        </Text>
      </View>
    </Section>
  );
}
