"use client";

import { useMutation } from "@tanstack/react-query";

import { useTRPC } from "~/trpc/react";

/**
 * DEMO MODE ONLY (rendered from the demo banner in layout.tsx). Rolls the
 * demo's data and every action taken back to its initial state, then
 * hard-reloads so every cached query and the YNAB cache start fresh.
 */
export function DemoResetButton() {
  const trpc = useTRPC();
  const reset = useMutation(
    trpc.demo.reset.mutationOptions({
      onSuccess: () => window.location.reload(),
    }),
  );

  return (
    <button
      type="button"
      disabled={reset.isPending}
      onClick={() => {
        if (
          window.confirm(
            "Reset the demo? Everything you've changed goes back to the starting data.",
          )
        ) {
          reset.mutate();
        }
      }}
      className="ml-3 rounded border border-current px-2 py-px text-[11px] font-semibold hover:bg-amber-500/20 disabled:opacity-50"
    >
      {reset.isPending ? "Resetting…" : reset.isError ? "Reset failed — retry" : "Reset demo"}
    </button>
  );
}
