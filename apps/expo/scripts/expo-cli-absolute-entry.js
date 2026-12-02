#!/usr/bin/env node
// Gradle's React Native plugin passes `--entry-file index.ts` relative to
// apps/expo, but in this monorepo Expo's Metro server root is the repo root, so
// the relative path resolves from the wrong place and release bundling fails
// ("Unable to resolve module ./index.ts"). Make the entry file absolute, then
// hand off to the real Expo CLI. Wired in as `cliFile` in
// android/app/build.gradle (see HANDOFF.md).
const path = require("node:path");

const args = process.argv.slice(2);
const i = args.indexOf("--entry-file");
if (i !== -1 && args[i + 1]) {
  args[i + 1] = path.resolve(process.cwd(), args[i + 1]);
}

const expoPkg = require.resolve("expo/package.json", { paths: [process.cwd()] });
const expoCli = require.resolve("@expo/cli", { paths: [path.dirname(expoPkg)] });

process.argv = [process.argv[0], expoCli, ...args];
require(expoCli);
