"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { RouterOutputs } from "@coinsorter/api";
import { Button } from "@coinsorter/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@coinsorter/ui/dialog";

import { useTRPC } from "~/trpc/react";
import { useEditMode } from "../../_components/edit-mode-context";
import { RuleTemplateForm } from "../../_components/rule-template-form";
import type { LookbackUnit } from "./rule-form";
import {
  describeDatePattern,
  describeLookback,
  describeLookbackWindow,
  describeMemoPattern,
  ordinal,
  RuleForm,
  ruleFormValuesFrom,
} from "./rule-form";

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
import { RuleActiveToggle } from "./rule-active-toggle";
import { RuleMatches } from "./rule-matches";

export type PaycheckRule = RouterOutputs["paycheck"]["rules"]["list"][number];

export function RuleRow({ rule }: { rule: PaycheckRule }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { editMode } = useEditMode();

  const invalidateRules = () =>
    queryClient.invalidateQueries(trpc.paycheck.rules.list.queryFilter());

  const setActive = useMutation(
    trpc.paycheck.rules.setActive.mutationOptions({
      onSuccess: invalidateRules,
    }),
  );
  const updateRule = useMutation(
    trpc.paycheck.rules.update.mutationOptions({
      onSuccess: () => {
        void invalidateRules();
        setIsEditing(false);
      },
    }),
  );
  const deleteRule = useMutation(
    trpc.paycheck.rules.delete.mutationOptions({
      onSuccess: invalidateRules,
      onError: (err) => setDeleteError(err.message),
    }),
  );

  return (
    <li className="bg-muted flex flex-col gap-3 rounded-md p-3">
      {isEditing ? (
        <RuleForm
          initial={ruleFormValuesFrom(
            rule.name,
            rule.payeeName,
            rule.memoPattern,
            rule.datePattern,
            rule.lookbackAmount,
            rule.lookbackUnit as LookbackUnit,
          )}
          submitLabel="Save"
          isPending={updateRule.isPending}
          layout="horizontal"
          onSubmit={(values) => updateRule.mutate({ id: rule.id, ...values })}
          onCancel={() => setIsEditing(false)}
          trailingContent={
            <RuleActiveToggle
              isActive={rule.isActive}
              onToggle={() =>
                setActive.mutate({ id: rule.id, isActive: !rule.isActive })
              }
            />
          }
        />
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="text-[1.25rem] font-medium">{rule.name}</p>
            <RuleActiveToggle
              isActive={rule.isActive}
              onToggle={() =>
                setActive.mutate({ id: rule.id, isActive: !rule.isActive })
              }
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted-foreground text-[1.09375rem]">
              Payee: {rule.payeeName} · Memo:{" "}
              {capitalize(describeMemoPattern(rule.memoPattern))} · Paydays:{" "}
              {rule.datePattern.days.map(ordinal).join(", ")} ±
              {rule.datePattern.toleranceDays} → Accepts:{" "}
              {describeDatePattern(rule.datePattern)} · Look back:{" "}
              {describeLookback(
                rule.lookbackAmount,
                rule.lookbackUnit as LookbackUnit,
              )}{" "}
              (
              {describeLookbackWindow(
                rule.lookbackAmount,
                rule.lookbackUnit as LookbackUnit,
              )}
              )
            </p>
            {/* Template / Edit / Delete are Edit Mode only. */}
            {editMode && (
            <div className="flex shrink-0 items-center gap-2">
              <Dialog open={templateOpen} onOpenChange={setTemplateOpen}>
                <DialogTrigger asChild>
                  <Button size="sm">Template</Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-[1500px]">
                  <DialogHeader>
                    <DialogTitle>{rule.name} — Template</DialogTitle>
                  </DialogHeader>
                  <RuleTemplateForm rule={rule} />
                </DialogContent>
              </Dialog>
              <Button size="sm" onClick={() => setIsEditing(true)}>
                Edit
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  setDeleteError(null);
                  if (confirm(`Delete rule "${rule.name}"? This cannot be undone.`)) {
                    deleteRule.mutate({ id: rule.id });
                  }
                }}
                disabled={deleteRule.isPending}
              >
                Delete
              </Button>
            </div>
            )}
          </div>
        </>
      )}
      {deleteError && <p className="text-destructive text-sm">{deleteError}</p>}
      <RuleMatches ruleId={rule.id} />
    </li>
  );
}
