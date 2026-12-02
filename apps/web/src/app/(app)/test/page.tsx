"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { RouterOutputs } from "@coinsorter/api";
import { Button } from "@coinsorter/ui/button";
import { Input } from "@coinsorter/ui/input";

import { useTRPC } from "~/trpc/react";

type GoalTypeChoice = "TB" | "TBD" | "MF" | "NEED" | "DEBT" | "CLEAR";

type Snapshot = NonNullable<RouterOutputs["ynab"]["transactions"]["list"]>;
type Transaction = Snapshot["transactions"][number];

export default function TestPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const snapshot = useQuery(trpc.ynab.transactions.list.queryOptions());
  const [addedCount, setAddedCount] = useState(0);

  // Injects straight into the shared `ynab.transactions.list` query cache —
  // the exact same cache the Transactions page reads — so the fake row shows
  // up there too. This never calls YNAB or touches the DB cache; it's a
  // client-only simulation that resets on refresh/refetch.
  const addTestTransaction = () => {
    const account = snapshot.data?.accounts.find((a) => !a.closed);
    if (!account) return;

    const testTransaction: Transaction = {
      id: crypto.randomUUID(),
      date: new Date().toISOString().slice(0, 10),
      amount: 1000, // $1 in milliunits
      accountId: account.id,
      accountName: account.name,
      payeeId: null,
      payeeName: null,
      categoryId: null,
      categoryName: "Cash",
      memo: "test",
      cleared: "uncleared",
    };

    queryClient.setQueryData(
      trpc.ynab.transactions.list.queryKey(),
      (current) =>
        current && {
          ...current,
          transactions: [testTransaction, ...current.transactions],
        },
    );
    setAddedCount((count) => count + 1);
  };

  // REAL WRITE — calls the /test-only, explicitly-authorized server
  // procedure that moves $1 out of Ready to Assign into Spending >
  // Miscellaneous via ynab.applyCategoryBudgetDelta. See
  // packages/api/src/services/test-assign.ts.
  const assignMutation = useMutation(
    trpc.ynab.testAssignDollarToMiscellaneous.mutationOptions(),
  );

  const runRealAssign = () => {
    if (
      !window.confirm(
        "This will make a REAL write to your live YNAB budget: " +
          '$1 from Ready to Assign into Spending > Miscellaneous. Continue?',
      )
    ) {
      return;
    }
    assignMutation.mutate();
  };

  // REAL WRITE — calls the /test-only, explicitly-authorized server
  // procedure that PATCHes the Funds > Personal category's actual goal via
  // ynab.updateCategoryGoal. See
  // packages/api/src/services/test-set-funds-personal-goal.ts.
  const goalMutation = useMutation(
    trpc.ynab.testSetFundsPersonalGoal.mutationOptions(),
  );

  const [goalType, setGoalType] = useState<GoalTypeChoice>("TB");
  const [goalTargetDollars, setGoalTargetDollars] = useState("");
  const [goalTargetDate, setGoalTargetDate] = useState("");
  const [goalCadence, setGoalCadence] = useState("");
  const [goalCadenceFrequency, setGoalCadenceFrequency] = useState("");
  const [goalDay, setGoalDay] = useState("");

  const showTarget = goalType !== "CLEAR";
  const showTargetDate = goalType === "TBD" || goalType === "NEED";
  const showCadenceFields = goalType === "NEED" || goalType === "DEBT";

  const runSetGoal = () => {
    const input = {
      goalType: goalType === "CLEAR" ? null : goalType,
      goalTarget: showTarget && goalTargetDollars
        ? Math.round(Number(goalTargetDollars) * 1000)
        : null,
      goalTargetDate: showTargetDate && goalTargetDate ? goalTargetDate : null,
      goalCadence: showCadenceFields && goalCadence ? Number(goalCadence) : null,
      goalCadenceFrequency:
        showCadenceFields && goalCadenceFrequency ? Number(goalCadenceFrequency) : null,
      goalDay: showCadenceFields && goalDay ? Number(goalDay) : null,
    };

    if (
      !window.confirm(
        "This will make a REAL write to your live YNAB budget: " +
          `overwrite the Funds > Personal category's goal to ${
            input.goalType ?? "no goal (cleared)"
          }${input.goalTarget ? `, target $${(input.goalTarget / 1000).toLocaleString()}` : ""}${
            input.goalTargetDate ? `, by ${input.goalTargetDate}` : ""
          }. Continue?`,
      )
    ) {
      return;
    }
    goalMutation.mutate(input);
  };

  return (
    <main className="container mx-auto flex max-w-[1500px] flex-col gap-6 px-4 py-12">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Test</h1>
        <Button onClick={addTestTransaction} disabled={!snapshot.data}>
          Add test transaction
        </Button>
      </div>

      {!snapshot.data ? (
        <p className="text-muted-foreground text-sm">
          No cached data yet — use the settings menu (top right) to refresh
          from YNAB before adding a test transaction.
        </p>
      ) : (
        <p className="text-muted-foreground text-sm">
          Adds a simulated $1 "Cash" transaction (memo "test") to the shared
          transactions list — check the Transactions page to see it.{" "}
          {addedCount > 0 &&
            `Added ${addedCount} so far this session.`}{" "}
          This never writes to YNAB — it only lives in this browser's local
          cache and disappears on the next refresh.
        </p>
      )}

      <div className="flex flex-col gap-3 rounded-lg border border-destructive/40 p-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold">Real YNAB write</h2>
            <p className="text-muted-foreground text-sm">
              Transfers $1 from Ready to Assign into Spending &gt;
              Miscellaneous, for real — proves{" "}
              <code>applyCategoryBudgetDelta</code> executes end to end.
            </p>
          </div>
          <Button
            variant="destructive"
            onClick={runRealAssign}
            disabled={assignMutation.isPending}
          >
            {assignMutation.isPending
              ? "Writing to YNAB…"
              : "Transfer $1 to Miscellaneous"}
          </Button>
        </div>

        {assignMutation.isSuccess && (
          <p className="text-sm text-green-600">
            Done — {assignMutation.data.categoryName} is now budgeted{" "}
            {(assignMutation.data.newBudgeted / 1000).toLocaleString(undefined, {
              style: "currency",
              currency: "USD",
            })}{" "}
            for {assignMutation.data.month}.
          </p>
        )}
        {assignMutation.isError && (
          <p className="text-destructive text-sm">
            Failed: {assignMutation.error.message}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-destructive/40 p-4">
        <div>
          <h2 className="font-semibold">Set Funds &gt; Personal goal</h2>
          <p className="text-muted-foreground text-sm">
            Overwrites the real "Personal" category's goal inside the real
            "Funds" group, for real — proves{" "}
            <code>updateCategoryGoal</code> executes end to end. "DEBT" is
            normally tied to a debt-payoff account, so YNAB may reject it
            here — that's expected. Confirmed by direct testing (2026-09-12):
            on this budget, only the amount and date actually stick — YNAB
            silently forces goal type to "NEED" and cadence to monthly no
            matter what's sent here, and day-of-month never sticks at all.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs">
            Goal type
            <select
              className="border-input rounded-md border bg-transparent px-1.5 py-1 text-xs"
              value={goalType}
              onChange={(e) => setGoalType(e.target.value as GoalTypeChoice)}
            >
              <option value="TB">TB — ongoing balance target</option>
              <option value="TBD">TBD — balance by target date</option>
              <option value="MF">MF — monthly funding</option>
              <option value="NEED">NEED — plan your spending</option>
              <option value="DEBT">DEBT — debt payoff</option>
              <option value="CLEAR">Clear goal</option>
            </select>
          </label>

          {showTarget && (
            <label className="flex flex-col gap-1 text-xs">
              Target amount ($)
              <Input
                type="number"
                className="h-8 w-28"
                value={goalTargetDollars}
                onChange={(e) => setGoalTargetDollars(e.target.value)}
              />
            </label>
          )}

          {showTargetDate && (
            <label className="flex flex-col gap-1 text-xs">
              Target date
              <Input
                type="date"
                className="h-8"
                value={goalTargetDate}
                onChange={(e) => setGoalTargetDate(e.target.value)}
              />
            </label>
          )}

          {showCadenceFields && (
            <>
              <label className="flex flex-col gap-1 text-xs">
                Cadence
                <Input
                  type="number"
                  className="h-8 w-20"
                  value={goalCadence}
                  onChange={(e) => setGoalCadence(e.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                Cadence frequency
                <Input
                  type="number"
                  className="h-8 w-20"
                  value={goalCadenceFrequency}
                  onChange={(e) => setGoalCadenceFrequency(e.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                Day of month
                <Input
                  type="number"
                  className="h-8 w-20"
                  value={goalDay}
                  onChange={(e) => setGoalDay(e.target.value)}
                />
              </label>
            </>
          )}

          <Button
            variant="destructive"
            onClick={runSetGoal}
            disabled={goalMutation.isPending}
          >
            {goalMutation.isPending ? "Writing to YNAB…" : "Apply goal"}
          </Button>
        </div>

        {goalMutation.isSuccess && (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-green-600">
              Done — {goalMutation.data.categoryName}'s goal is now{" "}
              {goalMutation.data.goal.goalType ?? "cleared"}
              {goalMutation.data.goal.goalTarget
                ? `, target ${(goalMutation.data.goal.goalTarget / 1000).toLocaleString(
                    undefined,
                    { style: "currency", currency: "USD" },
                  )}`
                : ""}
              {goalMutation.data.goal.goalTargetDate
                ? `, by ${goalMutation.data.goal.goalTargetDate}`
                : ""}
              .
            </p>
            <details className="text-xs">
              <summary className="text-muted-foreground cursor-pointer">
                Show exact request/response
              </summary>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <div>
                  <p className="text-muted-foreground mb-1">Sent to YNAB:</p>
                  <pre className="bg-muted overflow-x-auto rounded p-2">
                    {JSON.stringify(goalMutation.data.sentGoal, null, 2)}
                  </pre>
                </div>
                <div>
                  <p className="text-muted-foreground mb-1">YNAB returned:</p>
                  <pre className="bg-muted overflow-x-auto rounded p-2">
                    {JSON.stringify(goalMutation.data.goal, null, 2)}
                  </pre>
                </div>
              </div>
            </details>
          </div>
        )}
        {goalMutation.isError && (
          <p className="text-destructive text-sm">
            Failed: {goalMutation.error.message}
          </p>
        )}
      </div>
    </main>
  );
}
