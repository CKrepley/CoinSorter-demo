import { createTRPCClient, httpBatchLink } from "@trpc/client";
import superjson from "superjson";

import type { AppRouter } from "@coinsorter/api";

import { getBaseUrl } from "~/utils/base-url";

/**
 * Plain (non-react-query) tRPC client for the widget's headless task-handler
 * context, which has no live React tree/QueryClient to hang the app's
 * `~/utils/api.tsx` proxy off of. `getBaseUrl()` is a plain function, safe to
 * call here. Used for both `.query()` reads and `.mutate()` writes.
 */
export const widgetTrpc = createTRPCClient<AppRouter>({
  links: [
    httpBatchLink({
      transformer: superjson,
      url: `${getBaseUrl()}/api/trpc`,
      headers() {
        const headers = new Map<string, string>();
        // Lets the API skip its dev-only artificial per-call delay (see
        // `timingMiddleware` in packages/api/src/trpc.ts).
        headers.set("x-trpc-source", "expo-widget");
        // Dev-only bypass for the web app's SITE_PASSWORD gate — see the
        // matching comment in ~/utils/api.tsx.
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
});
