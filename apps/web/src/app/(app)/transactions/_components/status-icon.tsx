"use client";

import type { Transaction } from "../_lib/types";

/** Reconciled/uncleared/cleared all read as icons now — a locked
 * reconciliation, an empty grey ring, and a solid green dot respectively.
 * "Cleared" intentionally shares its dot style with the home page's
 * Unreconciled Transactions table (`page-client.tsx`'s inline status cell)
 * so the same status reads identically everywhere it appears. */
export function StatusIcon({ status }: { status: Transaction["cleared"] }) {
  if (status === "reconciled") {
    return (
      <svg
        viewBox="0 0 24 24"
        width={16}
        height={16}
        role="img"
        aria-label="Reconciled"
      >
        <title>Reconciled</title>
        <rect
          x={5}
          y={11}
          width={14}
          height={9}
          rx={2}
          className="fill-green-600"
        />
        <path
          d="M8 11V7a4 4 0 0 1 8 0v4"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          className="text-green-600"
        />
      </svg>
    );
  }
  if (status === "cleared") {
    return (
      <svg
        viewBox="0 0 24 24"
        width={16}
        height={16}
        role="img"
        aria-label="Cleared"
      >
        <title>Cleared</title>
        <circle cx={12} cy={12} r={8} className="fill-green-600" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      width={16}
      height={16}
      role="img"
      aria-label="Uncleared"
    >
      <title>Uncleared</title>
      <circle
        cx={12}
        cy={12}
        r={8}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        className="text-muted-foreground"
      />
    </svg>
  );
}
