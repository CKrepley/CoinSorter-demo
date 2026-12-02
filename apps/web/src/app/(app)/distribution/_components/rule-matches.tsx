"use client";

import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "~/trpc/react";
import { MatchRow } from "./match-row";

/** A rule's own matches, nested directly under it — the result of that
 * rule's "Check Now" — instead of a separate global matches column. Reads
 * the same `matches.list` query `UnassignedMatches` and every other
 * `RuleMatches` use, so react-query dedupes it into one request. */
export function RuleMatches({ ruleId }: { ruleId: string }) {
  const trpc = useTRPC();
  const matches = useQuery(trpc.paycheck.matches.list.queryOptions());
  const ruleMatches = (matches.data ?? []).filter(
    (m) => m.paycheckRuleId === ruleId,
  );

  if (ruleMatches.length === 0) return null;

  return (
    <div className="border-border/60 flex flex-col gap-2 border-t pt-3 pl-4">
      <h4 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
        Matches ({ruleMatches.length})
      </h4>
      <ul className="flex flex-col gap-2">
        {ruleMatches.map((match) => (
          <MatchRow key={match.id} match={match} />
        ))}
      </ul>
    </div>
  );
}
