import { defineConfig } from "eslint/config";

import { baseConfig } from "@coinsorter/eslint-config/base";
import { reactConfig } from "@coinsorter/eslint-config/react";

export default defineConfig(
  {
    ignores: [".expo/**", "expo-plugins/**"],
  },
  baseConfig,
  reactConfig,
);
