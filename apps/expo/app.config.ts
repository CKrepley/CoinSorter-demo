import type { ConfigContext, ExpoConfig } from "expo/config";
import type { WithAndroidWidgetsParams } from "react-native-android-widget";

// Floor device: Samsung Galaxy Note 20 Ultra, which originally shipped on
// Android 10 (API 29). Pinned explicitly because Expo/RN's own default
// floor is lower than what we need to guarantee widget/app support, and to
// make sure a future Expo SDK bump never silently raises this above 29.
const ANDROID_MIN_SDK_VERSION = 29;

const widgetConfig: WithAndroidWidgetsParams = {
  widgets: [
    // PaycheckWidget is deliberately unregistered for now (was a static,
    // unfinished stub cluttering the widget picker) — see PLAN.md before
    // reintroducing it once it has real data behind it.
    {
      name: "ExchangeWidget",
      label: "CoinSorter Wishlist",
      description: "Browse your Exchange wishlist and see what you can afford.",
      minWidth: "300dp",
      minHeight: "150dp",
      targetCellWidth: 4,
      targetCellHeight: 2,
      resizeMode: "horizontal|vertical",
      // 30-minute OS-enforced floor — the click handler and requestWidgetUpdate
      // (from the quick-add/edit screens) cover the "just changed something"
      // case, so the periodic tick only needs to catch external drift.
      updatePeriodMillis: 1800000,
    },
  ],
};

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "CoinSorter",
  slug: "coinsorter",
  scheme: "coinsorter",
  version: "0.1.0",
  orientation: "portrait",
  icon: "./assets/icon-light.png",
  userInterfaceStyle: "automatic",
  updates: {
    fallbackToCacheTimeout: 0,
  },
  newArchEnabled: true,
  assetBundlePatterns: ["**/*"],
  ios: {
    bundleIdentifier: "com.example.coinsorter",
    supportsTablet: true,
    icon: {
      light: "./assets/icon-light.png",
      dark: "./assets/icon-dark.png",
    },
  },
  android: {
    package: "com.example.coinsorter",
    adaptiveIcon: {
      foregroundImage: "./assets/icon-light.png",
      backgroundColor: "#1F104A",
    },
    edgeToEdgeEnabled: true,
  },
  // extra: {
  //   eas: {
  //     projectId: "your-eas-project-id",
  //   },
  // },
  experiments: {
    tsconfigPaths: true,
    typedRoutes: true,
    reactCanary: true,
    reactCompiler: true,
  },
  plugins: [
    "expo-router",
    "expo-web-browser",
    [
      "expo-build-properties",
      {
        android: { minSdkVersion: ANDROID_MIN_SDK_VERSION },
      },
    ],
    // Widget requires an Expo Dev Client / EAS build — it will not appear
    // in Expo Go. See HANDOFF.md.
    ["react-native-android-widget", widgetConfig],
    [
      "expo-splash-screen",
      {
        backgroundColor: "#E4E4E7",
        image: "./assets/icon-light.png",
        dark: {
          backgroundColor: "#18181B",
          image: "./assets/icon-dark.png",
        },
      },
    ],
  ],
});
