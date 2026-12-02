import { defineConfig } from "eslint/config";

import { baseConfig, restrictEnvAccess } from "@coinsorter/eslint-config/base";
import { nextjsConfig } from "@coinsorter/eslint-config/nextjs";
import { reactConfig } from "@coinsorter/eslint-config/react";

export default defineConfig(
  {
    ignores: [".next/**"],
  },
  baseConfig,
  reactConfig,
  nextjsConfig,
  restrictEnvAccess,
);
