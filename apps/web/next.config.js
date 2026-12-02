import { parse } from "node:path";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);

// Import env files to validate at build time. Use jiti so we can load .ts files in here.
await jiti.import("./src/env");

/** @type {import("next").NextConfig} */
const config = {
  /** Enables hot reloading for local packages without a build step */
  transpilePackages: [
    "@coinsorter/api",
    "@coinsorter/db",
    "@coinsorter/ui",
    "@coinsorter/validators",
    "@coinsorter/ynab-client",
  ],

  turbopack: {
    // pnpm's virtual-store-dir is relocated to the drive root (see .npmrc)
    // to keep Windows CMake/ninja native builds (Expo's Android build) under
    // the 250-char path limit — a location under the user's profile folder
    // (e.g. the home dir) hit a separate, reproducible Windows Defender /
    // Controlled Folder Access-style native-build flake there instead.
    // Turbopack otherwise refuses to resolve anything outside its
    // auto-detected repo root ("Could not find the Next.js package... broken
    // symlink"), so widen its root to the nearest common ancestor of both:
    // the drive root itself, since the store lives directly under it.
    //
    // Local-only (the matching .npmrc is untracked for the same reason —
    // a committed `virtual-store-dir=C:/...` becomes a literal "C:" folder on
    // Linux and breaks the Vercel deploy): on Vercel this would make the root "/", which also becomes
    // the file-tracing root, so traced files escape the project Root
    // Directory and the deploy fails with "invalid file descriptor path".
    ...(process.env.VERCEL ? {} : { root: parse(process.cwd()).root }),
  },

  /** We already do linting and typechecking as separate tasks in CI */
  typescript: { ignoreBuildErrors: true },

  // Schwab's OAuth callback requires the literal IP 127.0.0.1 (not
  // "localhost") as the host for local dev — see `dev:https` in
  // package.json. Without this, Next's dev server silently blocks
  // cross-origin HMR requests from that host, which freezes the client
  // before it ever hydrates (page appears stuck on its initial loading
  // state even though the server is responding fine).
  allowedDevOrigins: ["127.0.0.1"],
};

export default config;
