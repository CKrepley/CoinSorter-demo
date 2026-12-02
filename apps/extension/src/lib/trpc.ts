import { createTRPCClient, httpBatchLink } from "@trpc/client";
import superjson from "superjson";

import type { AppRouter } from "@coinsorter/api";

import { getApiUrl } from "./settings";

/** The site's password gate (`SITE_PASSWORD`) answers API calls with a bare 401 until the browser has its login cookie. */
export class NotLoggedInError extends Error {
  constructor(readonly siteUrl: string) {
    super("Log in to CoinSorter in this browser, then try again.");
    this.name = "NotLoggedInError";
  }
}

export function createClient(apiUrl: string) {
  return createTRPCClient<AppRouter>({
    links: [
      httpBatchLink({
        transformer: superjson,
        url: `${apiUrl}/api/trpc`,
        headers: () => ({ "x-trpc-source": "chrome-extension" }),
        async fetch(input, init) {
          let res: Response;
          try {
            res = await fetch(input, { ...init, credentials: "include" });
          } catch (err) {
            // A network-level failure surfaces as a bare "Failed to fetch"; say which address was tried.
            const reason = err instanceof Error ? err.message : "network error";
            // The local dev certificate (mkcert) is issued for 127.0.0.1 only, so https://localhost is rejected as a name mismatch.
            const hint = apiUrl.startsWith("https://localhost")
              ? " The local dev certificate only covers 127.0.0.1, so use https://127.0.0.1:3000."
              : "";
            throw new Error(
              `Couldn't reach ${apiUrl} (${reason}). Check the URL under Settings.${hint}`,
            );
          }
          if (res.status === 401) throw new NotLoggedInError(apiUrl);
          return res;
        },
      }),
    ],
  });
}

export async function getClient() {
  return createClient(await getApiUrl());
}
