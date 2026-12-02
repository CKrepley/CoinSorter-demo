"use client";

import { useState } from "react";

import { Button } from "@coinsorter/ui/button";

import { formatMilliunits } from "../_lib/format";
import type { BoardSharedFund } from "../_lib/types";

export interface SharedFundFormValues {
  applyToAll: boolean;
  categoryIds: string[];
  groupIds: string[];
  groupLimits: Record<string, { type: "fixed" | "percent"; value: number }>;
  categoryLimits: Record<string, { type: "fixed" | "percent"; value: number }>;
}

interface Limit {
  type: "fixed" | "percent";
  value: number;
}

function toggleSetValue(prev: Set<string>, value: string, checked: boolean): Set<string> {
  const next = new Set(prev);
  if (checked) next.add(value);
  else next.delete(value);
  return next;
}

function describeScope(groupCount: number, categoryCount: number): string {
  const groupPart = groupCount ? `${groupCount} group${groupCount === 1 ? "" : "s"}` : null;
  const categoryPart = categoryCount ? `${categoryCount} categor${categoryCount === 1 ? "y" : "ies"}` : null;
  if (groupPart && categoryPart) return `Limited to ${groupPart} and ${categoryPart}`;
  if (groupPart) return `Limited to ${groupPart}`;
  if (categoryPart) return `Limited to ${categoryPart}`;
  return "Limited to 0 groups and 0 categories";
}

/**
 * Inline "dedicate a slice of this fund" control shown next to a checked
 * group/category row. Left at "Shared" (no limit), the entity draws from the
 * fund's non-dedicated remainder like every other in-scope entity; picking
 * fixed $ or % carves out a dedicated slice for it instead — never both.
 */
function LimitFields({ defaultLimit, onChange }: { defaultLimit?: Limit; onChange: (limit: Limit | null) => void }) {
  const [type, setType] = useState<"" | "fixed" | "percent">(defaultLimit?.type ?? "");
  const [value, setValue] = useState<number | null>(defaultLimit?.value ?? null);
  // Only the "$ Fixed" case is a money value — "% Of Fund" doesn't get the
  // two-decimal treatment. Shown only while not focused, same reasoning as
  // `mortgage-form.tsx`'s `NumberField`: a native number input can't carry
  // a trailing ".00" on a live numeric value without fighting the user
  // mid-keystroke, so it's display-only, applied on load and after blur.
  const [focused, setFocused] = useState(false);
  const displayValue =
    !focused && type === "fixed" && value != null ? value.toFixed(2) : (value ?? "");

  function commit(nextType: "" | "fixed" | "percent", nextValue: number | null) {
    if (nextType === "" || nextValue == null || nextValue < 0) {
      onChange(null);
    } else {
      onChange({ type: nextType, value: nextValue });
    }
  }

  return (
    <span className="flex items-center gap-1.5">
      <select
        value={type}
        onChange={(e) => {
          const nextType = e.target.value as "" | "fixed" | "percent";
          setType(nextType);
          commit(nextType, value);
        }}
        className="border-input bg-background rounded border py-0.5 pr-2 pl-1.5 text-xs outline-none"
      >
        <option value="">Shared</option>
        <option value="fixed">$ Fixed</option>
        <option value="percent">% Of Fund</option>
      </select>
      <input
        type="number"
        step="0.01"
        min={0}
        value={displayValue}
        onChange={(e) => {
          const next = e.target.value === "" ? null : Number(e.target.value);
          setValue(next);
          commit(type, next);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder="0"
        className="border-input bg-background w-16 rounded border px-1 py-0.5 text-xs"
      />
    </span>
  );
}

export function SharedFundForm({
  fund,
  groups,
  ungroupedCategories,
  submitLabel,
  isPending,
  onSubmit,
  onCancel,
}: {
  fund: BoardSharedFund;
  groups: { id: string; name: string; categories: { id: string; name: string }[] }[];
  ungroupedCategories: { id: string; name: string }[];
  submitLabel: string;
  isPending: boolean;
  onSubmit: (values: SharedFundFormValues) => void;
  onCancel: () => void;
}) {
  const [applyToAll, setApplyToAll] = useState(fund.applyToAll);
  const [selectedGroupIds, setSelectedGroupIds] = useState<Set<string>>(new Set(fund.groupIds ?? []));
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<Set<string>>(new Set(fund.categoryIds ?? []));
  const [groupLimits, setGroupLimits] = useState<Record<string, Limit>>(fund.groupLimits ?? {});
  const [categoryLimits, setCategoryLimits] = useState<Record<string, Limit>>(fund.categoryLimits ?? {});
  const [pickerOpen, setPickerOpen] = useState(false);

  function setGroupLimit(id: string, limit: Limit | null) {
    setGroupLimits((prev) => {
      const next = { ...prev };
      if (limit) next[id] = limit;
      else delete next[id];
      return next;
    });
  }
  function setCategoryLimit(id: string, limit: Limit | null) {
    setCategoryLimits((prev) => {
      const next = { ...prev };
      if (limit) next[id] = limit;
      else delete next[id];
      return next;
    });
  }

  function renderCategoryRow(category: { id: string; name: string }, groupChecked: boolean) {
    const categoryChecked = selectedCategoryIds.has(category.id);
    const checked = groupChecked || categoryChecked;
    return (
      <div key={category.id} className="flex items-center justify-between gap-2">
        <label className="text-muted-foreground flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={checked}
            disabled={groupChecked}
            onChange={(e) => setSelectedCategoryIds((prev) => toggleSetValue(prev, category.id, e.target.checked))}
            className="h-4 w-4 cursor-pointer disabled:cursor-not-allowed"
          />
          {category.name}
        </label>
        {!groupChecked && categoryChecked && (
          <LimitFields
            defaultLimit={categoryLimits[category.id]}
            onChange={(limit) => setCategoryLimit(category.id, limit)}
          />
        )}
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({
          applyToAll,
          categoryIds: [...selectedCategoryIds],
          groupIds: [...selectedGroupIds],
          groupLimits,
          categoryLimits,
        });
      }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-medium">{fund.name}</span>
        <span className="text-muted-foreground text-sm">{formatMilliunits(fund.amountMilliunits ?? 0)} available in YNAB</span>
      </div>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={applyToAll}
          onChange={(e) => setApplyToAll(e.target.checked)}
          className="h-4 w-4"
        />
        Apply To All Categories
      </label>
      {!applyToAll && (
        <div className="border-input rounded-md border">
          <button
            type="button"
            onClick={() => setPickerOpen((open) => !open)}
            className="hover:bg-muted flex w-full cursor-pointer items-center justify-between gap-2 rounded p-3 text-left text-sm font-medium transition-colors active:opacity-70"
          >
            <span>{describeScope(selectedGroupIds.size, selectedCategoryIds.size)}</span>
            <span aria-hidden>{pickerOpen ? "▾" : "▸"}</span>
          </button>
          {pickerOpen && (
            <div className="border-input flex flex-wrap gap-3 border-t p-3">
              {groups.length === 0 && ungroupedCategories.length === 0 && (
                <span className="text-muted-foreground text-sm">No groups or categories yet.</span>
              )}
              {groups.map((group) => {
                const groupChecked = selectedGroupIds.has(group.id);
                return (
                  <div key={group.id} className="border-input flex min-w-[10rem] flex-col gap-1 rounded-md border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-sm font-medium">
                        <input
                          type="checkbox"
                          checked={groupChecked}
                          onChange={(e) => setSelectedGroupIds((prev) => toggleSetValue(prev, group.id, e.target.checked))}
                          className="h-4 w-4 cursor-pointer disabled:cursor-not-allowed"
                        />
                        {group.name}
                      </label>
                      {groupChecked && (
                        <LimitFields
                          defaultLimit={groupLimits[group.id]}
                          onChange={(limit) => setGroupLimit(group.id, limit)}
                        />
                      )}
                    </div>
                    {group.categories.length > 0 && (
                      <div className="border-input flex flex-col gap-1 border-l pl-3">
                        {group.categories.map((category) => renderCategoryRow(category, groupChecked))}
                      </div>
                    )}
                  </div>
                );
              })}
              {ungroupedCategories.length > 0 && (
                <div className="border-input flex min-w-[10rem] flex-col gap-1 rounded-md border p-3">
                  <span className="text-sm font-medium">Ungrouped</span>
                  <div className="border-input flex flex-col gap-1 border-l pl-3">
                    {ungroupedCategories.map((category) => renderCategoryRow(category, false))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
      <div className="flex gap-3 border-t pt-4">
        <Button type="submit" disabled={isPending}>
          {isPending ? "Saving…" : submitLabel}
        </Button>
        <Button type="button" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
