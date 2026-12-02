// Learn more: https://docs.expo.dev/guides/monorepos/
const path = require("node:path");
const { execSync } = require("node:child_process");
const { getDefaultConfig } = require("expo/metro-config");
// `metro-cache` isn't a declared dependency of this app, so under pnpm it's
// only reachable if something hoists it into apps/expo/node_modules. Resolve
// it from Expo's own metro-config instead, which always has it.
const expoMetroConfigDir = path.dirname(
  require.resolve("@expo/metro-config/package.json", {
    paths: [path.dirname(require.resolve("expo/package.json"))],
  }),
);
const { FileStore } = require(
  require.resolve("metro-cache", { paths: [expoMetroConfigDir] }),
);
const { withNativewind } = require("nativewind/metro");

const config = getDefaultConfig(__dirname);

// pnpm's virtual-store-dir can be relocated outside the repo (see .npmrc) to
// keep Windows CMake/ninja native builds under the 250-char path limit. When
// it lives outside the default node_modules/.pnpm, Metro can't resolve into
// it unless it's added as a watch folder.
const virtualStoreDir = execSync("pnpm config get virtual-store-dir", {
  cwd: __dirname,
})
  .toString()
  .trim();
// `pnpm config get` prints "undefined" when the setting isn't configured.
const resolvedVirtualStoreDir =
  virtualStoreDir && virtualStoreDir !== "undefined"
    ? path.resolve(__dirname, virtualStoreDir)
    : null;
if (
  resolvedVirtualStoreDir &&
  !config.watchFolders.includes(resolvedVirtualStoreDir)
) {
  config.watchFolders.push(resolvedVirtualStoreDir);
}

config.cacheStores = [
  new FileStore({
    root: path.join(__dirname, "node_modules", ".cache", "metro"),
  }),
];

/** @type {import('expo/metro-config').MetroConfig} */
module.exports = withNativewind(config);
