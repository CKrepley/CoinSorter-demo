import { Text, useColorScheme, useWindowDimensions, View } from "react-native";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { ThemeToggle } from "~/components/theme-toggle";
import { SyncButton } from "~/utils/ynab-sync";

const TAB_ICONS: Record<
  string,
  {
    active: keyof typeof Ionicons.glyphMap;
    inactive: keyof typeof Ionicons.glyphMap;
  }
> = {
  index: { active: "home", inactive: "home-outline" },
  transactions: {
    active: "swap-horizontal",
    inactive: "swap-horizontal-outline",
  },
  exchange: { active: "gift", inactive: "gift-outline" },
  distribution: { active: "list", inactive: "list-outline" },
  schedule: { active: "calendar", inactive: "calendar-outline" },
  budget: { active: "wallet", inactive: "wallet-outline" },
  reserves: {
    active: "shield-checkmark",
    inactive: "shield-checkmark-outline",
  },
};

const TAB_COUNT = Object.keys(TAB_ICONS).length;
const LONGEST_TITLE_CHARS = "Transactions".length;

export default function TabsLayout() {
  const colorScheme = useColorScheme();
  const { width } = useWindowDimensions();
  // Slot width / (longest title's character count × ~0.56em average glyph
  // width), capped at a normal tab-label size.
  const labelFontSize = Math.min(
    11,
    Math.floor((width / TAB_COUNT / (LONGEST_TITLE_CHARS * 0.56)) * 10) / 10,
  );
  const isDark = colorScheme === "dark";
  // Matches --primary's light/dark values in tooling/tailwind/theme.css —
  // the header is a raw inline style, so it can't pick up that CSS variable
  // the way a `bg-primary` className would; picking the pair by hand instead.
  const headerBackgroundColor = isDark ? "#00B2B3" : "#009397";
  // The bottom tab bar is a raw RN-Navigation style too — same reason, same
  // fix. Matches --background/--border's light/dark values (the tab bar's
  // own default theme otherwise stays permanently light, regardless of the
  // rest of the app).
  const tabBarBackgroundColor = isDark ? "#09090B" : "#FFFFFF";
  const tabBarBorderColor = isDark ? "#3F3F46" : "#D4D4D8";
  return (
    <Tabs
      screenOptions={({ route }) => ({
        headerStyle: { backgroundColor: headerBackgroundColor },
        headerTintColor: "#FFFFFF",
        headerRight: () => (
          <View className="flex-row items-center">
            <SyncButton />
            <ThemeToggle />
          </View>
        ),
        tabBarStyle: {
          backgroundColor: tabBarBackgroundColor,
          borderTopColor: tabBarBorderColor,
        },
        tabBarActiveTintColor: headerBackgroundColor,
        tabBarInactiveTintColor: "#71717A",
        // Seven tabs share the bar, so long titles ("Transactions",
        // "Distribution") got ellipsized. Render the label ourselves: one line,
        // with one font size shared by every tab (sized so the longest title
        // fits its slot) rather than each label shrinking on its own.
        tabBarLabel: ({ children, color }) => (
          <Text
            numberOfLines={1}
            allowFontScaling={false}
            ellipsizeMode="clip"
            style={{
              color,
              fontSize: labelFontSize,
              fontWeight: "500",
              textAlign: "center",
              width: "100%",
            }}
          >
            {children}
          </Text>
        ),
        tabBarItemStyle: { paddingHorizontal: 0 },
        tabBarIcon: ({ color, size, focused }) => {
          const icons = TAB_ICONS[route.name];
          return (
            <Ionicons
              name={
                icons ? (focused ? icons.active : icons.inactive) : "ellipse"
              }
              size={size}
              color={color}
            />
          );
        },
      })}
    >
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen name="transactions" options={{ title: "Transactions" }} />
      <Tabs.Screen name="distribution" options={{ title: "Distribution" }} />
      <Tabs.Screen name="schedule" options={{ title: "Schedule" }} />
      <Tabs.Screen name="reserves" options={{ title: "Reserves" }} />
      <Tabs.Screen name="budget" options={{ title: "Budget" }} />
      <Tabs.Screen name="exchange" options={{ title: "Exchange" }} />
    </Tabs>
  );
}
