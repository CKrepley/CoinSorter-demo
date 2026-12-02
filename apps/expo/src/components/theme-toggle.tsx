import { Appearance, Pressable, useColorScheme } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colorScheme as cssColorScheme } from "react-native-css";

/**
 * Manual light/dark override — the app otherwise follows the OS setting
 * (`userInterfaceStyle: "automatic"` in app.config.ts); this pins one
 * explicitly instead. Lives in the tab header, so no dedicated settings
 * screen is needed for it.
 *
 * Two separate things need updating, or only half the app repaints:
 * `Appearance.setColorScheme` (what `useColorScheme` below, and nativewind's
 * own deprecated `useColorScheme`, read) and react-native-css's *own*
 * internal `colorScheme` observable (what actually decides which `@variant
 * dark { ... }` values from tooling/tailwind/theme.css apply to every
 * className-styled element — it's seeded from `Appearance` once at import
 * time but does not re-derive from it afterward, so a change that only
 * calls `Appearance.setColorScheme` leaves every themed background/text
 * color stuck on whatever it initially resolved to, which is exactly what
 * "backgrounds stay white regardless of mode" was).
 */
export function ThemeToggle() {
  const scheme = useColorScheme();
  const isDark = scheme === "dark";

  function toggle() {
    const next = isDark ? "light" : "dark";
    Appearance.setColorScheme(next);
    cssColorScheme.set(next);
  }

  return (
    <Pressable onPress={toggle} hitSlop={8} className="mr-4">
      <Ionicons name={isDark ? "moon" : "sunny"} size={22} color="#FFFFFF" />
    </Pressable>
  );
}
