/**
 * Real-world savings/investment account "containers," grouped by risk tier.
 * Currently just a reference/definition list on the Savings page — not
 * linked to the calculator or to any real balance data yet.
 */

export interface AccountTypeOption {
  id: string;
  label: string;
  tier: 1 | 2 | 3 | 4;
  description: string;
}

export const ACCOUNT_TIER_LABELS: Record<1 | 2 | 3 | 4, string> = {
  1: "Tier 1 — Cash Equivalents & Liquid Reserves",
  2: "Tier 2 — Specialized & Tax-Advantaged",
  3: "Tier 3 — General Wealth Growth",
  4: "Tier 4 — High-Risk Speculation & Leverage",
};

export const ACCOUNT_TYPES: AccountTypeOption[] = [
  {
    id: "hysa",
    label: "High-Yield Savings (HYSA)",
    tier: 1,
    description:
      "Liquid cash earning variable compounding APY, FDIC/NCUA insured.",
  },
  {
    id: "mma",
    label: "Money Market Account (MMA)",
    tier: 1,
    description:
      "Hybrid cash account with higher interest rates + checking/debit capabilities.",
  },
  {
    id: "cd",
    label: "Certificate of Deposit (CD)",
    tier: 1,
    description:
      "Time-locked cash deposit yielding a fixed return over a specific term (e.g. 6 mo – 5 yrs).",
  },
  {
    id: "tbills",
    label: "Treasury Bills / Notes",
    tier: 1,
    description:
      "Short-term sovereign debt instruments acting as risk-free safe havens.",
  },
  {
    id: "cma",
    label: "Cash Management Account (CMA)",
    tier: 1,
    description:
      "Non-bank fintech cash accounts bundling brokerage-like yields with banking features.",
  },
  {
    id: "hsa",
    label: "Health Savings Account (HSA)",
    tier: 2,
    description:
      "Triple tax-advantaged medical savings account with options to invest unspent balances.",
  },
  {
    id: "529",
    label: "Education Savings Plan (529)",
    tier: 2,
    description:
      "State-sponsored tax-free growth vehicle dedicated to qualified education expenses.",
  },
  {
    id: "401k",
    label: "Employer Retirement Plan (401k / 403b)",
    tier: 2,
    description:
      "Payroll-deducted pre-tax or Roth long-term investment bucket with optional employer matching.",
  },
  {
    id: "traditional-ira",
    label: "Traditional IRA",
    tier: 2,
    description: "Self-directed retirement vehicle with tax-deferred growth.",
  },
  {
    id: "roth-ira",
    label: "Roth IRA",
    tier: 2,
    description:
      "Self-directed retirement vehicle utilizing post-tax contributions for entirely tax-free future withdrawals.",
  },
  {
    id: "taxable-brokerage",
    label: "Taxable Brokerage Account",
    tier: 3,
    description:
      "Standard multi-asset investment platform (stocks, bonds, index funds, ETFs) with zero withdrawal restrictions and capital gains tax rules.",
  },
  {
    id: "real-estate",
    label: "Real Estate Investment (REITs / Physical)",
    tier: 3,
    description:
      "Illiquid or semi-liquid property equity or tokenized funds generating rental yields and capital appreciation.",
  },
  {
    id: "crypto",
    label: "Crypto / Digital Assets",
    tier: 4,
    description:
      "Decentralized or centralized digital tokens (Layer-1s, protocols) subject to high volatility and smart-contract risks.",
  },
  {
    id: "margin",
    label: "Margin Account",
    tier: 4,
    description:
      "Brokerage infrastructure allowing users to leverage borrowed capital against existing asset collateral.",
  },
  {
    id: "derivatives",
    label: "Derivatives / Options Account",
    tier: 4,
    description:
      "Advanced trading containers focused on speculative contracts (puts, calls, futures).",
  },
];
