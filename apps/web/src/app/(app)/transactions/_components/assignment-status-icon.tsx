"use client";

import { SwapIcon } from "./filter-icons";

/** Mirrors `statusLabel`/`statusColor` in `_components/log-entry-card.tsx` —
 * kept as its own local copy since this table renders the swap glyph inline
 * rather than a full log card. */
function statusLabel(status: string): string {
  if (status === "previewed") return "Previewed (simulated)";
  if (status === "applying") return "Applying…";
  if (status === "applied") return "Applied";
  if (status === "failed") return "Failed";
  if (status === "reversed") return "Reversed";
  if (status === "reverse_failed") return "Reverse failed";
  return status;
}

function statusColorClass(status: string): string {
  if (status === "previewed") return "text-amber-600";
  if (status === "applied") return "text-green-600";
  if (status === "failed" || status === "reverse_failed") return "text-destructive";
  return "text-muted-foreground";
}

export function AssignmentStatusIcon({ status }: { status: string }) {
  return (
    <span
      role="img"
      aria-label={statusLabel(status)}
      title={statusLabel(status)}
      className={statusColorClass(status)}
    >
      <SwapIcon />
    </span>
  );
}
