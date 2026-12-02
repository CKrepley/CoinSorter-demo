/**
 * YOU PROBABLY DON'T NEED TO EDIT THIS FILE, UNLESS:
 * 1. You want to modify request context (see Part 1)
 * 2. You want to create a new middleware or type of procedure (see Part 3)
 *
 * tl;dr - this is where all the tRPC server stuff is created and plugged in.
 * The pieces you will need to use are documented accordingly near the end
 */
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { z, ZodError } from "zod/v4";

import { db } from "@coinsorter/db/client";
import { createYnabClient } from "@coinsorter/ynab-client";

import { isDemoMode } from "./lib/demo-mode";

/**
 * 1. CONTEXT
 *
 * CoinSorter is a single-user, Personal-Access-Token app — there is no
 * session/auth concept here. Every request gets the same db handle and a
 * YNAB client wrapping the server-only PAT, with every call logged for
 * rolling-hour rate-limit tracking (see the hybrid check system in
 * HANDOFF.md).
 *
 * @see https://trpc.io/docs/server/context
 */
export const createTRPCContext = (opts: { headers: Headers }) => {
  const ynabPat =
    process.env.YNAB_PAT ?? (isDemoMode() ? "demo-placeholder" : undefined);
  if (!ynabPat) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Missing YNAB_PAT environment variable",
    });
  }

  return {
    db,
    headers: opts.headers,
    ynab: createYnabClient({ personalAccessToken: ynabPat }),
  };
};

/**
 * 2. INITIALIZATION
 */
const t = initTRPC.context<typeof createTRPCContext>().create({
  transformer: superjson,
  errorFormatter: ({ shape, error }) => ({
    ...shape,
    data: {
      ...shape.data,
      zodError:
        error.cause instanceof ZodError
          ? z.flattenError(error.cause as ZodError<Record<string, unknown>>)
          : null,
    },
  }),
});

/**
 * 3. ROUTER & PROCEDURE (THE IMPORTANT BIT)
 */
export const createTRPCRouter = t.router;

/**
 * Middleware for timing procedure execution and adding an articifial delay in development.
 */
const timingMiddleware = t.middleware(async ({ next, path, ctx }) => {
  const start = Date.now();

  // The widget's taps are latency-sensitive (every tap is a few of these
  // calls back to back), so it opts out of the artificial dev delay.
  if (t._config.isDev && ctx.headers.get("x-trpc-source") !== "expo-widget") {
    const waitMs = Math.floor(Math.random() * 400) + 100;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }

  const result = await next();

  const end = Date.now();
  console.log(`[TRPC] ${path} took ${end - start}ms to execute`);

  return result;
});

/**
 * The only procedure kind CoinSorter needs — there's no login system to
 * gate on, so there's no "protected" variant.
 */
export const publicProcedure = t.procedure.use(timingMiddleware);
