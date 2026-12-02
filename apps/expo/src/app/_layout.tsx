import { useColorScheme } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { QueryClientProvider } from "@tanstack/react-query";

import { queryClient } from "~/utils/api";
import { useYnabAutoRefresh } from "~/utils/ynab-sync";

import "../styles.css";

/** Renders nothing; exists so the auto-refresh hook runs under the provider. */
function YnabAutoRefresh() {
  useYnabAutoRefresh();
  return null;
}

// This is the main layout of the app
// It wraps your pages with the providers they need
export default function RootLayout() {
  const colorScheme = useColorScheme();
  // Matches --primary's light/dark values in tooling/tailwind/theme.css —
  // the header is a raw inline style, so it can't pick up that CSS variable
  // the way a `bg-primary` className would; picking the pair by hand instead.
  const headerBackgroundColor = colorScheme === "dark" ? "#00B2B3" : "#009397";
  return (
    <QueryClientProvider client={queryClient}>
      <YnabAutoRefresh />
      {/*
          The Stack component displays the current page.
          It also allows you to configure your screens
        */}
      <Stack
        screenOptions={{
          headerStyle: {
            backgroundColor: headerBackgroundColor,
          },
          headerTintColor: "#FFFFFF",
          contentStyle: {
            backgroundColor: colorScheme === "dark" ? "#09090B" : "#FFFFFF",
          },
        }}
      >
        {/* Tabs renders its own per-screen headers — the root Stack's
            header would otherwise double up above them. */}
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      </Stack>
      <StatusBar />
    </QueryClientProvider>
  );
}
