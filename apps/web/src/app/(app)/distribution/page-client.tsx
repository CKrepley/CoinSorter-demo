"use client";

import { useState } from "react";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@coinsorter/ui/collapsible";

import { DistributionLog } from "../_components/distribution-log";
import { useEditMode } from "../_components/edit-mode-context";
import { SweepSection } from "../_components/sweep-section";
import { TransferSection } from "../_components/transfer-section";
import { AddRuleDialog } from "./_components/add-rule-dialog";
import { RulesList, RulesPreview } from "./_components/rules-list";
import { UnassignedMatches } from "./_components/unassigned-matches";

export default function PaycheckPage() {
  const [rulesOpen, setRulesOpen] = useState(false);
  const { editMode } = useEditMode();
  return (
    <main className="container mx-auto flex max-w-[1500px] flex-col gap-8 px-4 py-12">
      <section className="bg-card flex flex-col gap-6 rounded-lg border p-5 shadow-sm">
        <Collapsible open={rulesOpen} onOpenChange={setRulesOpen}>
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3 border-b pb-3">
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="hover:bg-accent -m-1 flex shrink-0 items-center gap-3 rounded-sm p-1 text-left"
                >
                  <span
                    aria-hidden
                    className="text-muted-foreground text-3xl leading-none"
                  >
                    {rulesOpen ? "▾" : "▸"}
                  </span>
                  <h2 className="text-xl font-semibold">Distribution Rules</h2>
                </button>
              </CollapsibleTrigger>
              <div className="flex items-center gap-2">
                {editMode && <AddRuleDialog />}
              </div>
            </div>
            {!rulesOpen && <RulesPreview />}
            <CollapsibleContent>
              <RulesList />
            </CollapsibleContent>
          </div>
        </Collapsible>

        <div className="border-t pt-6">
          <DistributionLog />
        </div>
      </section>

      <UnassignedMatches />

      <TransferSection />

      <SweepSection />
    </main>
  );
}
