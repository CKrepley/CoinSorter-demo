"use client";

import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "~/trpc/react";
import { MatchRow } from "./match-row";

/** Matches whose rule has since been deleted — `paycheckRuleId` set to null
 * rather than cascaded away (rules are config, matches are history; see
 * HANDOFF.md). Nothing to nest these under, so they get their own section
 * instead of vanishing from view. */
export function UnassignedMatches() {
  const trpc = useTRPC();
  const matches = useQuery(trpc.paycheck.matches.list.queryOptions());
  const orphaned = (matches.data ?? []).filter((m) => m.paycheckRuleId == null);

  if (orphaned.length === 0) return null;

  return (
    <section className="bg-card flex flex-col gap-3 rounded-lg border p-5 shadow-sm">
      <h2 className="text-xl font-semibold">Unassigned Matches</h2>
      <p className="text-muted-foreground text-sm">
        Matches whose rule has since been deleted — still real distribution
        history, so they stay here instead of disappearing.
      </p>
      <ul className="flex flex-col gap-2">
        {orphaned.map((match) => (
          <MatchRow key={match.id} match={match} />
        ))}
      </ul>
    </section>
  );
}
