import { z } from "zod/v4";

export const SplitInputSchema = z.object({
  ynabCategoryId: z.string().min(1),
  ynabCategoryGroupId: z.string().optional(),
  categoryNameSnapshot: z.string().min(1),
  amountMilliunits: z.number().int(),
  // The category's cached balance right before/after this split — captured
  // client-side from the category cache at submit time, for the
  // Distribution Log's before/amount/after display.
  balanceBeforeMilliunits: z.number().int(),
  balanceAfterMilliunits: z.number().int(),
});
export type SplitInput = z.infer<typeof SplitInputSchema>;

/**
 * Enforces the core web-view rule: splits must sum EXACTLY to the paycheck
 * total. Integer milliunit math avoids float rounding bugs. Used both
 * client-side (react-hook-form + zodResolver) and server-side (tRPC input) —
 * no dependency on @coinsorter/db so mobile can reuse it too.
 */
export const DistributionSubmissionSchema = z
  .object({
    paycheckRuleMatchId: z.uuid(),
    totalAmountMilliunits: z.number().int(),
    splits: z.array(SplitInputSchema).min(1),
  })
  .superRefine((val, ctx) => {
    const sum = val.splits.reduce((acc, s) => acc + s.amountMilliunits, 0);
    if (sum !== val.totalAmountMilliunits) {
      ctx.addIssue({
        code: "custom",
        path: ["splits"],
        message: `Splits sum to ${sum}, but must equal the paycheck total of ${val.totalAmountMilliunits}.`,
      });
    }
  });
export type DistributionSubmission = z.infer<typeof DistributionSubmissionSchema>;

/** Same shape/rule as `DistributionSubmissionSchema`, for a `DirectDistribution`
 * (a transaction distributed directly, not via a `PaycheckRuleMatch`) instead
 * of a rule match — see the schema-file comment on `DirectDistribution`. */
export const DirectDistributionSubmissionSchema = z
  .object({
    directDistributionId: z.uuid(),
    totalAmountMilliunits: z.number().int(),
    splits: z.array(SplitInputSchema).min(1),
  })
  .superRefine((val, ctx) => {
    const sum = val.splits.reduce((acc, s) => acc + s.amountMilliunits, 0);
    if (sum !== val.totalAmountMilliunits) {
      ctx.addIssue({
        code: "custom",
        path: ["splits"],
        message: `Splits sum to ${sum}, but must equal the total of ${val.totalAmountMilliunits}.`,
      });
    }
  });
export type DirectDistributionSubmission = z.infer<
  typeof DirectDistributionSubmissionSchema
>;
