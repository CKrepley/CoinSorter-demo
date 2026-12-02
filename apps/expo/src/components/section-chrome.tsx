import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { Image, Pressable, Text, useColorScheme, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/**
 * `SafeAreaView` isn't a plain RN View — it renders a native
 * `NativeSafeAreaView` host component (see
 * `react-native-safe-area-context/src/SafeAreaView.tsx`), which
 * NativeWind's `globalClassNamePolyfill` doesn't patch (that only wraps
 * `react-native`'s own View/Text/Image/etc.). A `className` passed to it is
 * silently inert, so every screen's `<SafeAreaView className="bg-background
 * h-full">` was never actually themed — this is the real cause of "page
 * backgrounds stay white in dark mode" (found 2026-09-26 by screenshotting a
 * real device: cards/text correctly flipped dark, the screen background
 * behind them never did). Fixed here once, via `style` instead of
 * `className`, for every screen to use.
 */
export function ScreenContainer({ children }: { children: ReactNode }) {
  const colorScheme = useColorScheme();
  return (
    <SafeAreaView
      style={{
        flex: 1,
        backgroundColor: colorScheme === "dark" ? "#09090B" : "#FFFFFF",
      }}
    >
      {children}
    </SafeAreaView>
  );
}

export const CARD_CLASSNAME =
  "bg-card rounded-xl border border-border p-4 gap-3";
const SECTION_HEADING_CLASSNAME =
  "text-muted-foreground text-xs font-semibold uppercase tracking-wide";

export function formatMilliunits(m: number): string {
  return (m / 1000).toLocaleString(undefined, {
    style: "currency",
    currency: "USD",
  });
}

/** Red for a negative amount, green otherwise — same convention as the web dashboard. */
export function financeColor(value: number): string {
  return value < 0 ? "text-destructive" : "text-green-600";
}

export function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View className={CARD_CLASSNAME}>
      <View className="flex-row items-center justify-between gap-2">
        <Text className={SECTION_HEADING_CLASSNAME}>{title}</Text>
        {aside}
      </View>
      {children}
    </View>
  );
}

export function DetailRow({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: string;
  tone?: "positive" | "negative" | "neutral";
}) {
  const toneClassName =
    tone === "positive"
      ? "text-green-600"
      : tone === "negative"
        ? "text-destructive"
        : "text-foreground";
  return (
    <View className="flex-row items-center justify-between">
      <Text className="text-muted-foreground text-sm">{label}</Text>
      <Text className={`font-medium ${toneClassName}`}>{value}</Text>
    </View>
  );
}

/** Stacked muted bars standing in for loading rows — no shimmer/animation
 * library on RN, so this is intentionally static (see PLAN.md's Expo section). */
export function RowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <View className="gap-2">
      {Array.from({ length: rows }).map((_, i) => (
        <View key={i} className="bg-muted h-5 w-full rounded-md" />
      ))}
    </View>
  );
}

/** Full-width image that fits its real aspect ratio instead of cropping
 * (`resizeMode="cover"`) or stretching (a fixed height with `resizeMode`
 * left off) — width always fills the container, height is derived from
 * `Image.getSize`'s natural width/height once it resolves, so the whole
 * image is always visible, undistorted, at whatever height that ratio
 * gives (shrinking a wide image, growing a tall one). Starts square
 * (`aspectRatio: 1`) as a placeholder until the real size is known. */
export function AspectFitImage({ uri }: { uri: string }) {
  const [aspectRatio, setAspectRatio] = useState(1);

  useEffect(() => {
    let cancelled = false;
    Image.getSize(
      uri,
      (width, height) => {
        if (!cancelled && height > 0) setAspectRatio(width / height);
      },
      () => {
        // Leave `aspectRatio` at its last value (or the 1:1 placeholder) —
        // the image itself still renders and shows RN's own broken-image
        // state; only the sizing hint failed to load.
      },
    );
    return () => {
      cancelled = true;
    };
  }, [uri]);

  return (
    <Image
      source={{ uri }}
      className="bg-muted"
      style={{ width: "100%", aspectRatio, borderRadius: 12 }}
      resizeMode="contain"
    />
  );
}

export function EmptyState({ message }: { message: string }) {
  return <Text className="text-muted-foreground text-sm">{message}</Text>;
}

/** A failed fetch used to render identically to "no data yet" (both just
 * fell through to `EmptyState`) — this is the distinct version, so a network/
 * server error actually reads as an error instead of looking like an empty
 * account or an unset budget. `onRetry` (typically a query's own `refetch`)
 * is optional — omit it where retrying isn't meaningful (e.g. a background
 * secondary fetch). */
export function ErrorState({
  message = "Couldn't load this — check your connection and try again.",
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <View className="gap-1.5">
      <Text className="text-destructive text-sm">{message}</Text>
      {onRetry && (
        <Pressable onPress={onRetry} hitSlop={8} className="self-start">
          <Text className="text-primary text-sm font-medium">Retry</Text>
        </Pressable>
      )}
    </View>
  );
}
