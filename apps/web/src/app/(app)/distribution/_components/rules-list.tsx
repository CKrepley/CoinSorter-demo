"use client";

import { useQuery } from "@tanstack/react-query";

import { Skeleton } from "@coinsorter/ui/skeleton";

import { useTRPC } from "~/trpc/react";
import { isQualifiedMatch } from "./match-row";
import { RuleRow } from "./rule-row";

export function RulesList() {
  const trpc = useTRPC();
  const rules = useQuery(trpc.paycheck.rules.list.queryOptions());

  if (rules.isLoading) {
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  if (!rules.data?.length) {
    return <p className="text-muted-foreground text-sm">No rules yet.</p>;
  }

  return (
    <ul className="animate-in fade-in-0 flex flex-col gap-2 duration-300">
      {rules.data.map((rule) => (
        <RuleRow key={rule.id} rule={rule} />
      ))}
    </ul>
  );
}

/** The next date (today or later) falling on one of a monthly-days rule's
 * days-of-month — looked at this month and the next, with a day beyond the
 * month's length (e.g. 31 in June) clamped to its last day. */
function nextPredictedDate(days: number[]): Date | null {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const candidates: Date[] = [];
  for (let offset = 0; offset < 2; offset++) {
    const year = today.getFullYear();
    const month = today.getMonth() + offset;
    const lastDay = new Date(year, month + 1, 0).getDate();
    for (const day of days) {
      candidates.push(new Date(year, month, Math.min(day, lastDay)));
    }
  }
  return (
    candidates
      .filter((d) => d >= today)
      .sort((a, b) => a.getTime() - b.getTime())[0] ?? null
  );
}

function formatPredicted(date: Date): string {
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/** Summary of every rule shown while the Distribution Rules section is
 * collapsed: one row per rule with its undistributed matches (matched,
 * awaiting distribution) and its next predicted date. The soonest prediction
 * across all rules is flagged with a "Next up" badge on its own row rather
 * than repeated elsewhere. Reads the same `rules.list` / `matches.list`
 * queries as `RulesList` and `RuleMatches`, so react-query dedupes them. */
export function RulesPreview() {
  const trpc = useTRPC();
  const rules = useQuery(trpc.paycheck.rules.list.queryOptions());
  const matches = useQuery(trpc.paycheck.matches.list.queryOptions());

  if (rules.isLoading || matches.isLoading) {
    return <Skeleton className="h-16 w-full" />;
  }
  if (!rules.data?.length) {
    return <p className="text-muted-foreground text-sm">No rules yet.</p>;
  }

  const rows = rules.data.map((rule) => ({
    rule,
    undistributed: (matches.data ?? []).filter(
      (m) => m.paycheckRuleId === rule.id && isQualifiedMatch(m),
    ).length,
    next: rule.isActive ? nextPredictedDate(rule.datePattern.days) : null,
  }));
  const soonest = rows
    .filter((r) => r.next)
    .sort((a, b) => a.next!.getTime() - b.next!.getTime())[0];

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <tbody>
          {rows.map(({ rule, undistributed, next }) => (
            <tr key={rule.id} className="border-b last:border-0">
              <td className="py-1.5 pr-3 font-medium">{rule.name}</td>
              <td className="py-1.5 pr-3 whitespace-nowrap">
                {next ? (
                  <>
                    {soonest?.rule.id === rule.id && (
                      <span className="bg-primary text-primary-foreground mr-2 rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase">
                        Next up
                      </span>
                    )}
                    <span className="font-medium">{formatPredicted(next)}</span>
                  </>
                ) : (
                  <span className="text-muted-foreground">
                    {rule.isActive ? "—" : "Inactive"}
                  </span>
                )}
              </td>
              <td className="py-1.5 text-right whitespace-nowrap">
                {undistributed > 0 ? (
                  <span className="font-medium text-green-600">
                    {undistributed} matched
                  </span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
