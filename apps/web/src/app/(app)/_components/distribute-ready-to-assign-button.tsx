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
} from "@coinsorter/ui/dialog";

import { useTRPC } from "~/trpc/react";
import { DirectDistributeForm } from "./direct-distribute-form";

export const READY_TO_ASSIGN_CATEGORY = "Inflow: Ready to Assign";

type Snapshot = NonNullable<RouterOutputs["ynab"]["transactions"]["list"]>;
export type Transaction = Snapshot["transactions"][number];
export type DirectDistribution = RouterOutputs["distribution"]["direct"]["list"][number];

/** A transaction is eligible to distribute directly when it's unassigned
 * income that hasn't already been split into a memo (a memo usually means
 * someone already annotated what this money is for, so it shouldn't get
 * silently offered for a fresh distribution) — categorized "Inflow: Ready to
 * Assign", a positive amount, and no memo. */
export function isDistributableInflow(transaction: Transaction): boolean {
  return (
    transaction.categoryName === READY_TO_ASSIGN_CATEGORY &&
    transaction.amount > 0 &&
    !transaction.memo?.trim()
  );
}

/**
 * Lets a "Inflow: Ready to Assign" transaction be split via
 * `DirectDistributeForm` — deliberately NOT the paycheck-rule-match flow (see
 * the schema-file comment on `DirectDistribution`): this transaction was
 * never matched by a rule and shouldn't look like it was. The first click
 * creates a `DirectDistribution` row for it (`getOrCreate`, idempotent on the
 * transaction id) and opens the form against that. Once already previewed,
 * this just shows status instead of the button. Shared by the Transactions
 * page (one per eligible row) and the Home page (one for the most recent
 * eligible transaction, next to the Ready to Assign total).
 */
export function DistributeReadyToAssignButton({
  transaction,
  existingDirect,
}: {
  transaction: Transaction;
  existingDirect: DirectDistribution | undefined;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [directId, setDirectId] = useState<string | null>(existingDirect?.id ?? null);

  const getOrCreate = useMutation(
    trpc.distribution.direct.getOrCreate.mutationOptions({
      onSuccess: (direct) => {
        setDirectId(direct.id);
        setOpen(true);
      },
    }),
  );

  if (!isDistributableInflow(transaction)) return null;

  if (existingDirect && existingDirect.status !== "pending") {
    return <span className="text-muted-foreground text-xs">{existingDirect.status}</span>;
  }

  return (
    <>
      <Button
        size="sm"
        onClick={() =>
          getOrCreate.mutate({
            ynabTransactionId: transaction.id,
            transactionDate: transaction.date,
            totalAmountMilliunits: transaction.amount,
            payeeNameSnapshot: transaction.payeeName,
          })
        }
        disabled={getOrCreate.isPending}
      >
        {getOrCreate.isPending ? "…" : "Distribute"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[1500px]">
          <DialogHeader>
            <DialogTitle>Ready to Assign</DialogTitle>
            <DialogDescription>{transaction.date}</DialogDescription>
          </DialogHeader>
          {directId && (
            <DirectDistributeForm
              directDistributionId={directId}
              onApplied={() => {
                setOpen(false);
                void queryClient.invalidateQueries(trpc.distribution.direct.list.queryFilter());
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
