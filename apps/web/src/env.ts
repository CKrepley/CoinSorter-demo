import { createEnv } from "@t3-oss/env-nextjs";
import { vercel } from "@t3-oss/env-nextjs/presets-zod";
import { z } from "zod/v4";

export const env = createEnv({
  extends: [vercel()],
  shared: {
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
  },
  /**
   * Server-side only. Fail fast on a missing YNAB_PAT rather than surfacing
   * as a confusing runtime 401 from the YNAB API.
   */
  server: {
    DATABASE_URL: z.url(),
    // DEMO_MODE=1 (fake-data build) doesn't need a real token.
    YNAB_PAT:
      process.env.DEMO_MODE === "1"
        ? z.string().min(1).default("demo-placeholder")
        : z.string().min(1),
    // Optional: pins which YNAB plan/budget to use. If unset, the app picks
    // the first plan returned by the API and warns if there's more than one.
    YNAB_BUDGET_ID: z.string().optional(),
    // Set by Vercel Cron automatically; used to authenticate cron-triggered
    // requests to /api/cron/check-paychecks.
    CRON_SECRET: z.string().optional(),
    // Charles Schwab Trader API OAuth app credentials — all optional since
    // API access hasn't been approved yet (see HANDOFF.md). Once granted,
    // set all three: the Investments page's "Connect Schwab" flow and
    // /api/schwab/callback need every one of them to complete OAuth.
    SCHWAB_CLIENT_ID: z.string().optional(),
    SCHWAB_CLIENT_SECRET: z.string().optional(),
    SCHWAB_REDIRECT_URI: z.string().optional(),
    // Optional site-wide password gate (see `src/proxy.ts`/`src/lib/site-auth.ts`).
    // Unset: the whole site is reachable with no login screen, as before.
    SITE_PASSWORD: z.string().optional(),
    // Optional: where the Mortgage page's "Look up value" link points (a
    // home-value lookup page for the user's own address). Kept in env, not
    // source, because the URL contains the street address. Unset = no link.
    HOME_VALUE_URL: z.string().optional(),
  },

  /**
   * Specify your client-side environment variables schema here.
   * For them to be exposed to the client, prefix them with `NEXT_PUBLIC_`.
   */
  client: {
    // NEXT_PUBLIC_CLIENTVAR: z.string(),
  },
  /**
   * Destructure all variables from `process.env` to make sure they aren't tree-shaken away.
   */
  experimental__runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,

    // NEXT_PUBLIC_CLIENTVAR: process.env.NEXT_PUBLIC_CLIENTVAR,
  },
  skipValidation:
    !!process.env.CI || process.env.npm_lifecycle_event === "lint",
});
