import { createRequire } from "node:module";

// Same plugin as @coinsorter/tailwind-config/postcss-config, but resolved to
// an absolute path from that package. Expo's PostCSS loader resolves plugin
// names from this app's root, where `@tailwindcss/postcss` (a dependency of
// the shared config package, not of this app) isn't reachable under pnpm.
const requireFromTailwindConfig = createRequire(
  import.meta.resolve("@coinsorter/tailwind-config/postcss-config"),
);

export default {
  plugins: {
    [requireFromTailwindConfig.resolve("@tailwindcss/postcss")]: {},
  },
};
