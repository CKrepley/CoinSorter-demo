"use client";

import { useState } from "react";

import { Button } from "@coinsorter/ui/button";

import { formatMilliunits } from "../_lib/format";
import { input, label as labelClass } from "../_lib/styles";
import { ImageEditModal } from "./image-edit-modal";
import { MoneyInput } from "./money-input";

/** A Savings-backed shared fund an item can draw from, plus the scope fields
 * needed to tell whether it actually applies to a given category (mirrors the
 * server's `categoryFundBreakdown` scope rule). */
export interface SharedFundOption {
  id: string;
  name: string;
  applyToAll: boolean;
  categoryIds: string[] | null;
  groupIds: string[] | null;
}

/** A category an item can be moved into (label is "Group › Category"). */
export interface CategoryChoice {
  id: string;
  groupId: string | null;
  label: string;
}

export interface ItemFormValues {
  /** Only set when the form offered a category picker. */
  categoryId?: string;
  name: string;
  priceMilliunits: number | null;
  productUrl: string | null;
  imageUrl: string | null;
  notes: string | null;
  dedicatedFundSplits: Record<string, number> | null;
}

const EMPTY_ITEM_FORM: ItemFormValues = {
  name: "",
  priceMilliunits: null,
  productUrl: null,
  imageUrl: null,
  notes: null,
  dedicatedFundSplits: null,
};

/**
 * Per-shared-fund breakdown of an item's dedicated funds — one row per real
 * shared fund, nothing synthetic. dedicatedFundsMilliunits itself is just
 * the sum of these, derived server-side, so this is the only dedicated-funds
 * input the form submits. Ported from WishingWell_v2's DedicatedFundSplitter.
 */
function DedicatedFundSplitter({
  sharedFundOptions,
  values,
  onChange,
}: {
  sharedFundOptions: SharedFundOption[];
  values: Record<string, number>;
  onChange: (next: Record<string, number>) => void;
}) {
  const total = Object.values(values).reduce((sum, v) => sum + v, 0);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <span className={labelClass}>Allocated Funds</span>
        {total > 0 && <span className="text-sm font-semibold text-green-600">{formatMilliunits(total)} Total</span>}
      </div>
      <div className="border-input flex flex-col gap-1.5 rounded-md border p-2">
        {sharedFundOptions.length === 0 && <span className="text-muted-foreground text-xs">No savings funds apply to this category.</span>}
        {sharedFundOptions.map((fund) => (
          <div key={fund.id} className="flex items-center justify-between gap-2">
            <span className="truncate text-sm">{fund.name}</span>
            <div className="w-28 shrink-0">
              <MoneyInput
                defaultValueMilliunits={values[fund.id] ?? null}
                onChange={(next) =>
                  onChange({ ...values, [fund.id]: next != null && next > 0 ? next : 0 })
                }
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Shared by "add a new item" and "edit an existing item" — same fields either way. */
export function ItemForm({
  initial = EMPTY_ITEM_FORM,
  category,
  categoryChoices,
  sharedFundOptions,
  submitLabel,
  isPending,
  onSubmit,
  onCancel,
}: {
  initial?: ItemFormValues;
  /** The category the item is in (or is being added to). */
  category: { id: string; groupId: string | null };
  /** When given, shows a Category picker so the item can be moved. */
  categoryChoices?: CategoryChoice[];
  sharedFundOptions: SharedFundOption[];
  submitLabel: string;
  isPending: boolean;
  onSubmit: (values: ItemFormValues) => void;
  onCancel: () => void;
}) {
  const [categoryId, setCategoryId] = useState(category.id);
  const [name, setName] = useState(initial.name);
  const [priceMilliunits, setPriceMilliunits] = useState(initial.priceMilliunits);
  const [productUrl, setProductUrl] = useState(initial.productUrl ?? "");
  const [imageUrl, setImageUrl] = useState(initial.imageUrl ?? "");
  const [notes, setNotes] = useState(initial.notes ?? "");
  const [splits, setSplits] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    const validIds = new Set(sharedFundOptions.map((f) => f.id));
    for (const [key, amount] of Object.entries(initial.dedicatedFundSplits ?? {})) {
      if (amount > 0 && validIds.has(key)) init[key] = amount;
    }
    return init;
  });
  // Only funds that actually reach the (possibly newly picked) category can
  // fund the item — applied to everything, or scoped to the category or its
  // group. A fund the item already draws from stays listed so saving can't
  // silently drop that allocation.
  const activeCategory = categoryChoices?.find((c) => c.id === categoryId) ?? category;
  const visibleFunds = sharedFundOptions.filter(
    (f) =>
      f.applyToAll ||
      (f.categoryIds ?? []).includes(activeCategory.id) ||
      (activeCategory.groupId != null && (f.groupIds ?? []).includes(activeCategory.groupId)) ||
      (initial.dedicatedFundSplits?.[f.id] ?? 0) > 0,
  );
  const [scraping, setScraping] = useState(false);
  const [scrapeError, setScrapeError] = useState<string | null>(null);
  const [imageModalOpen, setImageModalOpen] = useState(false);

  async function handleScrape() {
    const url = productUrl.trim();
    if (!url) return;
    setScraping(true);
    setScrapeError(null);
    try {
      const res = await fetch(`/api/scrape?url=${encodeURIComponent(url)}`);
      const data = (await res.json()) as {
        error?: string;
        name?: string;
        description?: string;
        price?: number;
        imageUrl?: string;
      };
      if (!res.ok) {
        setScrapeError(data.error ?? "Couldn't read that page");
        return;
      }
      if (data.name) setName(data.name);
      if (data.description) setNotes(data.description);
      if (data.price != null) setPriceMilliunits(Math.round(data.price * 1000));
      if (data.imageUrl) setImageUrl(data.imageUrl);
    } catch {
      setScrapeError("Couldn't read that page");
    } finally {
      setScraping(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const visibleIds = new Set(visibleFunds.map((f) => f.id));
        const cleanedSplits = Object.fromEntries(
          Object.entries(splits).filter(([fundId, v]) => v > 0 && visibleIds.has(fundId)),
        );
        onSubmit({
          categoryId: categoryChoices ? categoryId : undefined,
          name,
          priceMilliunits,
          productUrl: productUrl.trim() || null,
          imageUrl: imageUrl.trim() || null,
          notes: notes.trim() || null,
          dedicatedFundSplits: Object.keys(cleanedSplits).length > 0 ? cleanedSplits : null,
        });
      }}
    >
      <div className="flex gap-4">
        <button
          type="button"
          onClick={() => setImageModalOpen(true)}
          className="border-input bg-background h-40 w-40 shrink-0 cursor-pointer self-start overflow-hidden rounded-lg border transition hover:opacity-80 active:scale-95"
        >
          {imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl} alt={name || "Item"} className="h-full w-full object-cover" />
          ) : (
            <span className="text-muted-foreground flex h-full w-full items-center justify-center text-center text-xs">
              Click To Add Image
            </span>
          )}
        </button>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} required className={input} />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>Product URL</span>
            <div className="flex gap-2">
              <input
                value={productUrl}
                onChange={(e) => setProductUrl(e.target.value)}
                placeholder="https://…"
                className={`${input} flex-1`}
              />
              <Button
                type="button"
                onClick={handleScrape}
                disabled={scraping || !productUrl.trim()}
              >
                {scraping ? "Scraping…" : "Scrape"}
              </Button>
            </div>
            {scrapeError && <span className="text-destructive text-xs">{scrapeError}</span>}
          </label>

          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>Price</span>
            <MoneyInput defaultValueMilliunits={priceMilliunits} onChange={setPriceMilliunits} />
          </label>
        </div>
      </div>

      {categoryChoices && (
        <label className="flex flex-col gap-1.5">
          <span className={labelClass}>Category</span>
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={input}>
            {categoryChoices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="flex flex-col gap-1.5">
        <span className={labelClass}>Description</span>
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={input} />
      </label>

      <DedicatedFundSplitter sharedFundOptions={visibleFunds} values={splits} onChange={setSplits} />

      <div className="flex justify-end gap-3">
        <Button type="submit" disabled={isPending}>
          {isPending ? "Saving…" : submitLabel}
        </Button>
        <Button type="button" onClick={onCancel}>
          Cancel
        </Button>
      </div>

      <ImageEditModal
        open={imageModalOpen}
        currentUrl={imageUrl}
        onOpenChange={setImageModalOpen}
        onChange={setImageUrl}
      />
    </form>
  );
}
