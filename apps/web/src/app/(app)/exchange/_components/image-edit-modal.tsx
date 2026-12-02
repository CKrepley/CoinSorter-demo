"use client";

import { useState } from "react";

import { Button } from "@coinsorter/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@coinsorter/ui/dialog";

import { input, label as labelClass } from "../_lib/styles";

/**
 * Ported from WishingWell_v2's ImageEditModal, URL-entry only — file upload
 * (Vercel Blob) is deferred until a Blob store is provisioned for this
 * project (see PLAN.md). Rebuilt on @coinsorter/ui's Dialog instead of the
 * source's bespoke fixed-overlay markup.
 */
export function ImageEditModal({
  open,
  currentUrl,
  onOpenChange,
  onChange,
}: {
  open: boolean;
  currentUrl: string;
  onOpenChange: (open: boolean) => void;
  onChange: (url: string) => void;
}) {
  const [urlValue, setUrlValue] = useState(currentUrl);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setUrlValue(currentUrl);
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Item Image</DialogTitle>
        </DialogHeader>

        <div className="flex justify-center">
          {urlValue ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={urlValue} alt="Preview" className="border-input h-40 w-40 rounded-lg border object-cover" />
          ) : (
            <div className="border-input bg-background text-muted-foreground flex h-40 w-40 items-center justify-center rounded-lg border text-xs">
              No Image
            </div>
          )}
        </div>

        <label className="flex flex-col gap-1.5">
          <span className={labelClass}>Image URL</span>
          <input value={urlValue} onChange={(e) => setUrlValue(e.target.value)} placeholder="https://…" className={input} />
        </label>

        <div className="flex justify-end gap-3">
          <Button
            onClick={() => {
              onChange(urlValue);
              onOpenChange(false);
            }}
          >
            Use This URL
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
