"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { Button } from "@coinsorter/ui/button";

import { useTRPC } from "~/trpc/react";
import { card, input, label as labelClass } from "../_lib/styles";
import { ColorSwatchPicker } from "./color-swatch-picker";

export function AddGroupForm({ onDone }: { onDone: () => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [colorIndex, setColorIndex] = useState<number | null>(null);
  const createGroup = useMutation(
    trpc.fundExchange.groups.create.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries(
          trpc.fundExchange.board.get.queryFilter(),
        );
        onDone();
      },
    }),
  );

  return (
    <form
      className={`${card} flex flex-col gap-5 p-5`}
      onSubmit={(e) => {
        e.preventDefault();
        createGroup.mutate({ name, colorIndex });
      }}
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className={labelClass}>Name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoFocus
            className={input}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={labelClass}>Color</span>
          <ColorSwatchPicker onChange={setColorIndex} />
        </label>
      </div>
      <div className="flex gap-3 border-t pt-4">
        <Button type="submit" disabled={createGroup.isPending}>
          Add Group
        </Button>
        <Button type="button" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
