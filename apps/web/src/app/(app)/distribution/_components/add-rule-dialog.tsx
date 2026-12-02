"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { Button } from "@coinsorter/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@coinsorter/ui/dialog";

import { useTRPC } from "~/trpc/react";
import { RuleForm } from "./rule-form";

/** The "new rule" form, condensed into a modal behind an "Add Rule" button
 * so it doesn't clutter the main rules view. */
export function AddRuleDialog() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  const createRule = useMutation(
    trpc.paycheck.rules.create.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries(
          trpc.paycheck.rules.list.queryFilter(),
        );
        setOpen(false);
      },
    }),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>Add Rule</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New transaction rule</DialogTitle>
        </DialogHeader>
        <RuleForm
          initial={{
            name: "",
            payeeName: "",
            memoPattern: "",
            days: "1, 16",
            toleranceDays: 3,
            lookbackAmount: 45,
            lookbackUnit: "days",
          }}
          submitLabel="Add Rule"
          isPending={createRule.isPending}
          onSubmit={(values) =>
            createRule.mutate({ ...values, isActive: true })
          }
        />
      </DialogContent>
    </Dialog>
  );
}
