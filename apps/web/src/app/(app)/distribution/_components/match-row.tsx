"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { RouterOutputs } from "@coinsorter/api";
import { Button } from "@coinsorter/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@coinsorter/ui/dialog";

import { useTRPC } from "~/trpc/react";
import { DistributeForm } from "../../_components/distribute-form";
import { useEditMode } from "../../_components/edit-mode-context";
import { formatMilliunits } from "../../_components/goal-category-table";

export type PaycheckMatch = RouterOutputs["paycheck"]["matches"]["list"][number];

/**
 * A single match, nested under the rule that produced it (see `RuleMatches`)
 * or under `UnassignedMatches` for matches whose rule was since deleted
 * (`paycheckRuleId` null — see the schema comment on `PaycheckRuleMatch`).
 * Purely informational — no Distribute/Delete actions here anymore.
 */
/** A match is "qualified" for distribution once it's actually matched a
 * real transaction — not e.g. still pending, and not already distributed. */
export function isQualifiedMatch(match: PaycheckMatch): boolean {
  return match.status === "matched";
}

export function MatchRow({ match }: { match: PaycheckMatch }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [distributeOpen, setDistributeOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { editMode } = useEditMode();

  const deleteMatch = useMutation(
    trpc.paycheck.matches.delete.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries(trpc.paycheck.matches.list.queryFilter()),
      onError: (err) => setDeleteError(err.message),
    }),
  );

  return (
    <li className="bg-background flex flex-col gap-1.5 rounded-md border p-2.5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium">
            {formatMilliunits(match.amountMilliunits)}
          </p>
          <p className="text-muted-foreground text-xs">
            {match.payeeNameSnapshot} — {match.transactionDate} — {match.status}
            {match.paycheckRuleId == null &&
              ` — rule deleted (was "${match.ruleNameSnapshot}")`}
            {match.processedMemo && ` — memo: ${match.processedMemo}`}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {isQualifiedMatch(match) && (
            <Dialog open={distributeOpen} onOpenChange={setDistributeOpen}>
              <DialogTrigger asChild>
                <Button size="sm">Distribute</Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[1500px]">
                <DialogHeader>
                  <DialogTitle>{match.ruleNameSnapshot}</DialogTitle>
                  <DialogDescription>{match.transactionDate}</DialogDescription>
                </DialogHeader>
                <DistributeForm
                  matchId={match.id}
                  onApplied={() => {
                    setDistributeOpen(false);
                    void queryClient.invalidateQueries(
                      trpc.paycheck.matches.list.queryFilter(),
                    );
                  }}
                />
              </DialogContent>
            </Dialog>
          )}
          {editMode && (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                setDeleteError(null);
                if (
                  confirm(
                    `Delete this match (${formatMilliunits(match.amountMilliunits)} — ${match.transactionDate})? This cannot be undone.`,
                  )
                ) {
                  deleteMatch.mutate({ id: match.id });
                }
              }}
              disabled={deleteMatch.isPending}
            >
              Delete
            </Button>
          )}
        </div>
      </div>
      {deleteError && <p className="text-destructive text-xs">{deleteError}</p>}
    </li>
  );
}
