import { FlexWidget, TextWidget } from "react-native-android-widget";

/**
 * Placeholder home-screen widget — static content only, not wired to live
 * YNAB data. Scaffolded now so the native widget pipeline (Expo Dev
 * Client/EAS build, minSdkVersion 29) is proven out before real data is
 * added in a later phase. See PLAN.md / HANDOFF.md.
 */
export function PaycheckWidget() {
  "use no memo";

  return (
    <FlexWidget
      style={{
        height: "match_parent",
        width: "match_parent",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#18181B",
        borderRadius: 16,
      }}
    >
      <TextWidget
        text="CoinSorter"
        style={{ fontSize: 18, fontWeight: "bold", color: "#FFFFFF" }}
      />
      <TextWidget
        text="Paycheck widget coming soon"
        style={{ fontSize: 12, color: "#A1A1AA" }}
      />
    </FlexWidget>
  );
}
