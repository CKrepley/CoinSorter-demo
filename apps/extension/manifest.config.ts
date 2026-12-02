import { defineManifest } from "@crxjs/vite-plugin";

/**
 * Manifest V3. `activeTab` + `scripting` power the product-page prefill (read
 * the current tab only when the popup is opened). The API origin is
 * user-configurable on the options page, so only local dev (any port) is
 * granted up front; any other origin is requested at runtime via
 * `optional_host_permissions`.
 */
export default defineManifest({
  manifest_version: 3,
  name: "CoinSorter Quick Add",
  version: "0.1.0",
  description: "Add a wishlist/exchange item to CoinSorter from any product page.",
  action: {
    default_title: "Add to CoinSorter",
    default_popup: "src/popup/index.html",
  },
  options_ui: {
    page: "src/options/index.html",
    open_in_tab: true,
  },
  permissions: ["activeTab", "scripting", "storage"],
  host_permissions: [
    "https://coinsorter.chrisk.online/*",
    "http://localhost/*",
    "https://localhost/*",
    "http://127.0.0.1/*",
    "https://127.0.0.1/*",
  ],
  optional_host_permissions: ["https://*/*", "http://*/*"],
});
