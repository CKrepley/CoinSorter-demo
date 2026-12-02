"use client";

import { Button } from "@coinsorter/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@coinsorter/ui/dialog";

import { formatMilliunits } from "../_lib/format";
import type { BoardItem } from "../_lib/types";

export function ItemViewModal({
  item,
  editMode,
  onClose,
  onEdit,
}: {
  item: BoardItem | null;
  editMode: boolean;
  onClose: () => void;
  onEdit: () => void;
}) {
  return (
    <Dialog open={item != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[95vh] sm:max-w-5xl">
        {item && (
          <>
            <DialogHeader>
              <DialogTitle>{item.name}</DialogTitle>
            </DialogHeader>
            <div className="flex items-start gap-4">
              {item.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.imageUrl}
                  alt={item.name}
                  className="border-input h-96 w-96 shrink-0 rounded-lg border object-cover"
                />
              ) : (
                <div className="border-input bg-background text-muted-foreground flex h-96 w-96 shrink-0 items-center justify-center rounded-lg border text-xs">
                  No Image
                </div>
              )}

              <div className="min-w-0 flex-1">
                {item.priceMilliunits != null && (
                  <p className="text-3xl font-bold">{formatMilliunits(item.priceMilliunits)}</p>
                )}
                {item.notes && <p className="text-muted-foreground mt-3 whitespace-pre-wrap text-base">{item.notes}</p>}
                {item.dedicatedFundsMilliunits != null && item.dedicatedFundsMilliunits > 0 && (
                  <p className="text-muted-foreground mt-3 text-base">
                    Allocated Funds: {formatMilliunits(item.dedicatedFundsMilliunits)}
                  </p>
                )}
                {item.productUrl && (
                  <a
                    href={item.productUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary mt-4 block break-all text-base underline"
                  >
                    {item.productUrl}
                  </a>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-3">
              {editMode && (
                <Button onClick={onEdit}>
                  Edit
                </Button>
              )}
              <Button onClick={onClose}>
                Close
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
