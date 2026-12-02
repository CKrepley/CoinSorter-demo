import type { TRPCRouterRecord } from "@trpc/server";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";

import {
  CreateFundCategorySchema,
  CreateFundGroupSchema,
  CreateFundItemSchema,
  UpdateFundCategorySchema,
  UpdateFundGroupSchema,
  UpdateFundItemSchema,
  UpdateSharedFundSchema,
} from "@coinsorter/db/schema";

import * as fundExchange from "../services/fund-exchange";
import { publicProcedure } from "../trpc";

/** Wraps a delete in a friendly CONFLICT error on FK violation. Belt-and-suspenders — real cascades handle every structural case this domain has, so this shouldn't normally fire. */
async function deleteOrConflict<T>(run: () => Promise<T>, message: string): Promise<T> {
  try {
    return await run();
  } catch {
    throw new TRPCError({ code: "CONFLICT", message });
  }
}

export const fundExchangeRouter = {
  board: {
    get: publicProcedure.query(() => fundExchange.getBoardData()),
  },

  groups: {
    list: publicProcedure.query(() => fundExchange.listGroups()),
    create: publicProcedure
      .input(CreateFundGroupSchema)
      .mutation(({ input }) => fundExchange.createGroup(input)),
    update: publicProcedure
      .input(UpdateFundGroupSchema.extend({ id: z.uuid() }))
      .mutation(({ input }) => {
        const { id, ...rest } = input;
        return fundExchange.updateGroup(id, { name: rest.name!, colorIndex: rest.colorIndex });
      }),
    delete: publicProcedure
      .input(z.object({ id: z.uuid() }))
      .mutation(({ input }) =>
        deleteOrConflict(() => fundExchange.deleteGroup(input.id), "Can't delete that group."),
      ),
    reorder: publicProcedure
      .input(z.object({ orderedIds: z.array(z.uuid()) }))
      .mutation(({ input }) => fundExchange.reorderGroups(input.orderedIds)),
  },

  categories: {
    list: publicProcedure.query(() => fundExchange.listCategories()),
    create: publicProcedure
      .input(CreateFundCategorySchema)
      .mutation(({ input }) => fundExchange.createCategory(input)),
    update: publicProcedure
      .input(UpdateFundCategorySchema.extend({ id: z.uuid() }))
      .mutation(({ input }) => {
        const { id, ...rest } = input;
        return fundExchange.updateCategory(id, {
          name: rest.name!,
          groupId: rest.groupId,
          colorIndex: rest.colorIndex,
          oneItem: rest.oneItem,
          bundle: rest.bundle,
        });
      }),
    delete: publicProcedure
      .input(z.object({ id: z.uuid() }))
      .mutation(({ input }) =>
        deleteOrConflict(() => fundExchange.deleteCategory(input.id), "Can't delete that category."),
      ),
    /** "Purchased": removes the category + all its items and clears their allocations. */
    purchased: publicProcedure
      .input(z.object({ id: z.uuid() }))
      .mutation(({ input }) =>
        deleteOrConflict(() => fundExchange.purchaseCategory(input.id), "Can't mark that category purchased."),
      ),
    reorder: publicProcedure
      .input(z.object({ orderedIds: z.array(z.uuid()) }))
      .mutation(({ input }) => fundExchange.reorderCategories(input.orderedIds)),
  },

  items: {
    list: publicProcedure.query(() => fundExchange.listItems()),
    create: publicProcedure
      .input(CreateFundItemSchema)
      .mutation(({ input }) => fundExchange.createItem(input)),
    update: publicProcedure
      .input(UpdateFundItemSchema.extend({ id: z.uuid() }))
      .mutation(({ input }) => {
        const { id, ...rest } = input;
        return fundExchange.updateItem(id, {
          name: rest.name!,
          categoryId: rest.categoryId,
          notes: rest.notes,
          priceMilliunits: rest.priceMilliunits,
          imageUrl: rest.imageUrl,
          productUrl: rest.productUrl,
          dedicatedFundSplits: rest.dedicatedFundSplits,
        });
      }),
    delete: publicProcedure
      .input(z.object({ id: z.uuid() }))
      .mutation(({ input }) => fundExchange.deleteItem(input.id)),
    /** "Purchased": removes the item and clears its allocation. */
    purchased: publicProcedure
      .input(z.object({ id: z.uuid() }))
      .mutation(({ input }) => fundExchange.purchaseItem(input.id)),
    reorder: publicProcedure
      .input(z.object({ orderedIds: z.array(z.uuid()) }))
      .mutation(({ input }) => fundExchange.reorderItems(input.orderedIds)),
    move: publicProcedure
      .input(z.object({ id: z.uuid(), categoryId: z.uuid(), direction: z.union([z.literal(-1), z.literal(1)]) }))
      .mutation(({ input }) => fundExchange.moveItem(input.id, input.categoryId, input.direction)),
    /** Same as `move` above, but against the whole board's order instead of
     * one category's — the Exchange page's Priority Mode table. */
    moveGlobal: publicProcedure
      .input(z.object({ id: z.uuid(), direction: z.union([z.literal(-1), z.literal(1)]) }))
      .mutation(({ input }) => fundExchange.moveItemGlobal(input.id, input.direction)),
    setSelectedForPurchase: publicProcedure
      .input(z.object({ id: z.uuid(), selected: z.boolean() }))
      .mutation(({ input }) => fundExchange.setItemSelectedForPurchase(input.id, input.selected)),
    setAllSelectedForPurchase: publicProcedure
      .input(z.object({ categoryId: z.uuid(), selected: z.boolean() }))
      .mutation(({ input }) => fundExchange.setAllItemsSelectedForPurchase(input.categoryId, input.selected)),
  },

  sharedFunds: {
    /**
     * Membership is not client-driven — every fund mirrors a category in
     * YNAB's exact "Funds" group, kept in sync by `getBoardData` itself.
     * Only scope/limits are ever editable here.
     */
    list: publicProcedure.query(() => fundExchange.listSharedFunds()),
    update: publicProcedure
      .input(UpdateSharedFundSchema.extend({ id: z.uuid() }))
      .mutation(({ input }) => {
        const { id, ...rest } = input;
        return fundExchange.updateSharedFund(id, {
          applyToAll: rest.applyToAll!,
          categoryIds: rest.categoryIds,
          groupIds: rest.groupIds,
          groupLimits: rest.groupLimits,
          categoryLimits: rest.categoryLimits,
        });
      }),
    reorder: publicProcedure
      .input(z.object({ orderedIds: z.array(z.uuid()) }))
      .mutation(({ input }) => fundExchange.reorderSharedFunds(input.orderedIds)),
  },

  purchaseList: {
    applyFilterSelection: publicProcedure
      .input(z.object({ includedIds: z.array(z.uuid()), excludedIds: z.array(z.uuid()) }))
      .mutation(({ input }) => fundExchange.applyPurchaseSelection(input.includedIds, input.excludedIds)),
  },
} satisfies TRPCRouterRecord;
