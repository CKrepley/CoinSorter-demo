import { QueryClient } from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink, loggerLink } from "@trpc/client";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import superjson from "superjson";

import type { AppRouter } from "@coinsorter/api";

import { getBaseUrl } from "./base-url";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // ...
    },
  },
});

/**
 * A set of typesafe hooks for consuming your API.
 */
export const trpc = createTRPCOptionsProxy<AppRouter>({
  client: createTRPCClient({
    links: [
      loggerLink({
        enabled: (opts) =>
          process.env.NODE_ENV === "development" ||
          (opts.direction === "down" && opts.result instanceof Error),
        colorMode: "ansi",
      }),
      httpBatchLink({
        transformer: superjson,
        url: `${getBaseUrl()}/api/trpc`,
        headers() {
          const headers = new Map<string, string>();
          headers.set("x-trpc-source", "expo-react");
          // Dev-only bypass for the web app's SITE_PASSWORD gate (see
          // apps/web/src/proxy.ts) — sends the same cookie the browser login
          // flow would set, precomputed in apps/expo/.env, so the mobile
          // client doesn't need its own login screen. No-op if unset.
          if (process.env.EXPO_PUBLIC_SITE_AUTH_TOKEN) {
            headers.set(
              "cookie",
              `coinsorter_site_auth=${process.env.EXPO_PUBLIC_SITE_AUTH_TOKEN}`,
            );
          }
          return headers;
        },
      }),
    ],
  }),
  queryClient,
});

export type { RouterInputs, RouterOutputs } from "@coinsorter/api";
