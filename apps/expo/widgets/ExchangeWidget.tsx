"use no memo";
// react-native-android-widget's renderer calls every capitalized helper
// component here (ItemRow, GroupHeading, CategoryHeading, ExchangeWidget) as
// a plain function outside any real React render tree. React Compiler
// otherwise auto-instruments each with a `useMemoCache` hook call, which
// throws ("Invalid Hook Call") since there's no active dispatcher — a
// file-level opt-out covers all of them, not just the exported one.

import type { ReactElement } from "react";
import type { ImageWidgetSource } from "react-native-android-widget";
import {
  FlexWidget,
  ImageWidget,
  ListWidget,
  TextWidget,
} from "react-native-android-widget";

import type { FilterKey, ViewMode } from "./exchange-widget-filter-store";
import type {
  ItemDetail,
  SavingsTable,
  SelectedSummary,
  WishlistCategory,
  WishlistGroup,
  WishlistItem,
} from "./render-exchange-widget";

const BG = "#18181B";
const CARD_BG = "#27272A";
const TEXT = "#FFFFFF";
const MUTED = "#A1A1AA";
/** Thin rule inside a card (matches the app's `border-border` in dark mode). */
const DIVIDER = "#3F3F46";
/** The app's primary teal — the selected radio option. */
const PRIMARY = "#00B0B4";
/** Checked "getting this" — same green as the app's checkmark. */
const SELECTED_GREEN = "#388E3C";
/** Same green/red as the app's `financeColor` (green-600 / destructive). */
const POSITIVE = "#16A34A";
const NEGATIVE = "#DC2626";

/** Same three colors as the web Exchange page's "$"/"#"/"★" filter capsules
 * (apps/web/.../exchange/_lib/colors.ts), copied locally. */
const PP_COLORS: Record<FilterKey, `#${string}`> = {
  mostExpensive: "#D32F2F",
  maxItems: "#388E3C",
  priority: "#1976D2",
};
const FILTERS: { key: FilterKey; icon: string; label: string }[] = [
  { key: "mostExpensive", icon: "$", label: "Price" },
  { key: "maxItems", icon: "#", label: "Quantity" },
  { key: "priority", icon: "★", label: "Priority" },
];

/** `ImageWidget.image` is typed to only accept `http:`/`https:`/`data:image`
 * strings (or a bundled `require(...)`), but its native side also loads a
 * `file://` path — which is all the widget ever hands it. Item pictures are
 * fetched from their URL once and kept on the device (thumbnail-cache.ts);
 * drawing from the URL itself would re-download and re-decode the full-size
 * image on every redraw. An item with no stored copy yet gets the
 * placeholder tile instead. */
function localImageSource(uri: string | null): ImageWidgetSource | null {
  return uri as unknown as ImageWidgetSource | null;
}

/** Fully transparent — the widget setting that lets the wallpaper show
 * through instead of the dark `BG` panel. */
const TRANSPARENT = "rgba(0, 0, 0, 0)";

export type ExchangeWidgetProps =
  | { state: "loading"; transparentBackground?: boolean }
  | { state: "error"; transparentBackground?: boolean }
  | {
      state: "data";
      totals: { mostExpensive: number; maxItems: number; priority: number };
      activeFilter: FilterKey | null;
      viewMode: ViewMode;
      transparentBackground: boolean;
      groups: WishlistGroup[];
      ungrouped: WishlistCategory[];
      priorityItems: WishlistItem[];
      savings: SavingsTable | null;
      selected: SelectedSummary;
      /** Non-null while showing an item's in-place detail view. */
      detail: ItemDetail | null;
    };

/** Fixed-width, right-aligned numeric column so the three money columns line
 * up across every row. */
const NUM_COL_WIDTH = 84;

function NumCell({
  text,
  color,
  size = 15,
  bold = false,
}: {
  text: string;
  color: `#${string}`;
  size?: number;
  bold?: boolean;
}) {
  return (
    <FlexWidget
      style={{
        width: NUM_COL_WIDTH,
        flexDirection: "row",
        justifyContent: "flex-end",
      }}
    >
      <TextWidget
        text={text}
        style={{
          fontSize: size,
          fontWeight: bold ? "bold" : "600",
          color,
        }}
      />
    </FlexWidget>
  );
}

function SavingsRow({
  label,
  amount,
  allocated,
  remaining,
  remainingNegative,
  bold = false,
}: {
  label: string;
  amount: string;
  allocated: string;
  remaining: string;
  remainingNegative: boolean;
  bold?: boolean;
}) {
  return (
    <FlexWidget
      style={{
        flexDirection: "row",
        alignItems: "center",
        width: "match_parent",
        marginTop: 4,
      }}
    >
      <FlexWidget style={{ flex: 1 }}>
        <TextWidget
          text={label}
          truncate="END"
          maxLines={1}
          style={{
            fontSize: 15,
            fontWeight: bold ? "bold" : "normal",
            color: TEXT,
          }}
        />
      </FlexWidget>
      <NumCell text={amount} color={POSITIVE} bold={bold} />
      <NumCell text={allocated} color={NEGATIVE} bold={bold} />
      <NumCell
        text={remaining}
        color={remainingNegative ? NEGATIVE : POSITIVE}
        bold={bold}
      />
    </FlexWidget>
  );
}

/** Compact table of the Exchange page's shared funds (the YNAB "Savings"
 * group) for the widget's top section — header row, one row per fund with
 * Amount / Allocated / Remaining, and a total when there's more than one. */
function SavingsTableView({ savings }: { savings: SavingsTable }) {
  return (
    <FlexWidget
      style={{
        flexDirection: "column",
        width: "match_parent",
        backgroundColor: TRANSPARENT,
        borderRadius: 10,
        paddingHorizontal: 8,
        paddingVertical: 6,
        marginTop: 6,
      }}
    >
      <FlexWidget
        style={{
          flexDirection: "row",
          alignItems: "center",
          width: "match_parent",
        }}
      >
        <FlexWidget style={{ flex: 1 }}>
          <TextWidget
            text="FUND"
            style={{ fontSize: 12, fontWeight: "bold", color: MUTED }}
          />
        </FlexWidget>
        <NumCell text="AMOUNT" color={MUTED} size={12} bold />
        <NumCell text="ALLOCATED" color={MUTED} size={12} bold />
        <NumCell text="REMAINING" color={MUTED} size={12} bold />
      </FlexWidget>
      {savings.rows.map((row) => (
        <SavingsRow
          key={row.id}
          label={row.name}
          amount={row.amount}
          allocated={row.allocated}
          remaining={row.remaining}
          remainingNegative={row.remainingNegative}
        />
      ))}
      {savings.total && (
        // A FlexWidget stands in for a Fragment (the renderer doesn't
        // support them): a thin divider, then the Total row.
        <FlexWidget style={{ flexDirection: "column", width: "match_parent" }}>
          <FlexWidget
            style={{
              width: "match_parent",
              height: 1,
              backgroundColor: DIVIDER,
              marginTop: 5,
            }}
          />
          <SavingsRow
            label="Total"
            amount={savings.total.amount}
            allocated={savings.total.allocated}
            remaining={savings.total.remaining}
            remainingNegative={savings.total.remainingNegative}
            bold
          />
        </FlexWidget>
      )}
    </FlexWidget>
  );
}

function ItemRow({
  item,
  rank,
}: {
  item: WishlistCategory["items"][number];
  /** 1-based position — only passed by the Priority view's combined list. */
  rank?: number;
}) {
  const imageSource = localImageSource(item.thumbUri);
  return (
    <FlexWidget
      key={item.id}
      clickAction="VIEW_ITEM"
      clickActionData={{ id: item.id }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        width: "match_parent",
        backgroundColor: TRANSPARENT,
        borderRadius: 10,
        padding: 8,
        marginBottom: 6,
      }}
    >
      {rank != null && (
        <FlexWidget style={{ width: 24 }}>
          <TextWidget
            text={String(rank)}
            style={{ fontSize: 13, fontWeight: "bold", color: MUTED }}
          />
        </FlexWidget>
      )}
      {/* The thumbnail carries no click action of its own — selecting an
          item is done only by the circle checkbox on the right, so a tap on
          the picture just falls through to the row's "open item" action. */}
      {imageSource ? (
        <ImageWidget
          image={imageSource}
          imageWidth={40}
          imageHeight={40}
          radius={8}
          resizeMode="cover"
        />
      ) : (
        <FlexWidget
          style={{
            width: 40,
            height: 40,
            borderRadius: 8,
            backgroundColor: item.placeholderColor,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <TextWidget text="🎁" style={{ fontSize: 16 }} />
        </FlexWidget>
      )}
      {/* The name sits in a flexing FlexWidget (TextWidget itself ignores
          `flex`), so a long name truncates instead of pushing the checkbox
          off the end of the row. */}
      <FlexWidget style={{ flex: 1, marginLeft: 8 }}>
        <TextWidget
          text={item.name}
          truncate="END"
          maxLines={1}
          style={{
            fontSize: 13,
            fontWeight: "600",
            color: TEXT,
          }}
        />
      </FlexWidget>
      {/* "Getting this" checkbox — the one control that toggles an item's
          selection, and it shows the current state (so a filter's applied
          selection can actually be seen). */}
      <FlexWidget
        clickAction="TOGGLE_ITEM"
        clickActionData={{ id: item.id, selected: item.selectedForPurchase }}
        style={{
          width: 24,
          height: 24,
          borderRadius: 12,
          borderWidth: 2,
          borderColor: item.selectedForPurchase ? SELECTED_GREEN : MUTED,
          backgroundColor: item.selectedForPurchase
            ? SELECTED_GREEN
            : TRANSPARENT,
          alignItems: "center",
          justifyContent: "center",
          marginLeft: 8,
        }}
      >
        {item.selectedForPurchase && (
          <TextWidget
            text="✓"
            style={{ fontSize: 14, fontWeight: "bold", color: TEXT }}
          />
        )}
      </FlexWidget>
    </FlexWidget>
  );
}

const VIEW_OPTIONS: { mode: ViewMode; label: string }[] = [
  { mode: "priority", label: "Priority" },
  { mode: "groups", label: "Groups" },
];

/** Two wide buttons under the filter buttons that work as a radio group /
 * toggle: "Priority" (one combined list ranked by priority) or "Groups"
 * (group → category, the original layout). They split the row evenly with
 * centered labels; exactly one is selected (solid teal, knockout text) and
 * the other is the muted card color. */
function ViewToggle({ viewMode }: { viewMode: ViewMode }) {
  return (
    <FlexWidget
      style={{
        flexDirection: "row",
        width: "match_parent",
        marginBottom: 8,
      }}
    >
      {VIEW_OPTIONS.map(({ mode, label }, index) => {
        const selected = viewMode === mode;
        return (
          <FlexWidget
            key={mode}
            clickAction="SET_VIEW"
            clickActionData={{ mode }}
            style={{
              flex: 1,
              height: 40,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 10,
              marginRight: index < VIEW_OPTIONS.length - 1 ? 6 : 0,
              backgroundColor: selected ? PRIMARY : CARD_BG,
            }}
          >
            <TextWidget
              text={label}
              style={{
                fontSize: 16,
                fontWeight: "bold",
                color: selected ? BG : MUTED,
              }}
            />
          </FlexWidget>
        );
      })}
    </FlexWidget>
  );
}

/** Row pinned under the list: how many items are selected, their combined
 * price, and a "Clear" button that deselects them all (and drops any filter).
 * Always shown; "Clear" is inert and muted while nothing is selected. */
function SelectedFooter({ selected }: { selected: SelectedSummary }) {
  const hasSelection = selected.count > 0;
  return (
    <FlexWidget
      style={{
        flexDirection: "row",
        alignItems: "center",
        width: "match_parent",
        backgroundColor: TRANSPARENT,
        borderRadius: 10,
        paddingHorizontal: 10,
        paddingVertical: 8,
        marginTop: 6,
      }}
    >
      <FlexWidget style={{ flex: 1 }}>
        <TextWidget
          text={`Selected (${selected.count})`}
          style={{ fontSize: 13, fontWeight: "bold", color: TEXT }}
        />
      </FlexWidget>
      <TextWidget
        text={selected.total}
        style={{
          fontSize: 14,
          fontWeight: "bold",
          color: hasSelection ? POSITIVE : MUTED,
          marginRight: 10,
        }}
      />
      <FlexWidget
        clickAction={hasSelection ? "CLEAR_SELECTED" : undefined}
        style={{
          height: 26,
          paddingHorizontal: 14,
          borderRadius: 13,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: hasSelection ? PRIMARY : DIVIDER,
        }}
      >
        <TextWidget
          text="Clear"
          style={{
            fontSize: 12,
            fontWeight: "bold",
            color: hasSelection ? BG : MUTED,
          }}
        />
      </FlexWidget>
    </FlexWidget>
  );
}

function GroupHeading({ name }: { name: string }) {
  return (
    <FlexWidget style={{ width: "match_parent", marginTop: 6, marginBottom: 4 }}>
      <TextWidget
        text={name}
        style={{ fontSize: 12, fontWeight: "bold", color: TEXT }}
      />
    </FlexWidget>
  );
}

function CategoryHeading({ name }: { name: string }) {
  return (
    <FlexWidget style={{ width: "match_parent", marginTop: 2, marginBottom: 4 }}>
      <TextWidget
        text={name}
        style={{ fontSize: 11, fontWeight: "600", color: MUTED }}
      />
    </FlexWidget>
  );
}

/**
 * The Groups view's rows, flattened: every group heading, category heading
 * and item is its own direct child of the `ListWidget`.
 *
 * That matters because the widget library draws each direct child of a
 * `ListWidget` as ONE bitmap row in a native ListView. The old version passed
 * whole groups (heading + every category + every item nested inside) as
 * single children, so a big group became one enormous bitmap that got cut
 * off — items past the cut never appeared when scrolling, and rows near the
 * edge showed as squashed slivers. One small row per child scrolls properly
 * (it's how the Priority view already worked).
 */
function groupedListRows(
  groups: WishlistGroup[],
  ungrouped: WishlistCategory[],
): ReactElement[] {
  const rows: ReactElement[] = [];
  const pushCategory = (category: WishlistCategory) => {
    rows.push(<CategoryHeading key={`c-${category.id}`} name={category.name} />);
    for (const item of category.items) {
      rows.push(<ItemRow key={item.id} item={item} />);
    }
  };
  for (const group of groups) {
    rows.push(<GroupHeading key={`g-${group.id}`} name={group.name} />);
    for (const category of group.categories) pushCategory(category);
  }
  for (const category of ungrouped) pushCategory(category);
  return rows;
}

/** Header pills shown on the detail view — "Details" opens the app to this
 * item's screen; "Back" returns to the list. */
function DetailHeaderButtons({ itemId }: { itemId: string }) {
  return (
    <FlexWidget style={{ flexDirection: "row", alignItems: "center" }}>
      <FlexWidget
        clickAction="OPEN_URI"
        clickActionData={{
          uri: `coinsorter://exchange/item/${encodeURIComponent(itemId)}`,
        }}
        style={{
          height: 24,
          paddingHorizontal: 14,
          borderRadius: 12,
          alignItems: "center",
          justifyContent: "center",
          marginRight: 8,
          backgroundColor: CARD_BG,
        }}
      >
        <TextWidget
          text="Details"
          style={{ fontSize: 12, fontWeight: "bold", color: TEXT }}
        />
      </FlexWidget>
      <FlexWidget
        clickAction="CLOSE_DETAIL"
        style={{
          height: 24,
          paddingHorizontal: 14,
          borderRadius: 12,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: PRIMARY,
        }}
      >
        <TextWidget
          text="Back"
          style={{ fontSize: 12, fontWeight: "bold", color: BG }}
        />
      </FlexWidget>
    </FlexWidget>
  );
}

function DetailRow({
  label,
  value,
  valueColor = TEXT,
}: {
  label: string;
  value: string;
  valueColor?: `#${string}`;
}) {
  return (
    <FlexWidget
      style={{
        flexDirection: "row",
        alignItems: "center",
        width: "match_parent",
        marginTop: 6,
      }}
    >
      <FlexWidget style={{ flex: 1 }}>
        <TextWidget text={label} style={{ fontSize: 13, color: MUTED }} />
      </FlexWidget>
      <TextWidget
        text={value}
        style={{ fontSize: 14, fontWeight: "bold", color: valueColor }}
      />
    </FlexWidget>
  );
}

/** In-place item view (tapping an item row opens this — the app is not
 * launched): the same facts as the app's read-only item screen — picture,
 * name, price, "Group / Category", and whether it's on the list. */
function DetailView({ detail }: { detail: ItemDetail }) {
  const imageSource = localImageSource(detail.thumbUri);
  return (
    <FlexWidget
      style={{ flexDirection: "column", flex: 1, width: "match_parent" }}
    >
      <FlexWidget
        style={{ width: "match_parent", alignItems: "center", marginTop: 10 }}
      >
        {imageSource ? (
          <ImageWidget
            image={imageSource}
            imageWidth={260}
            imageHeight={170}
            radius={12}
            resizeMode="contain"
          />
        ) : (
          <FlexWidget
            style={{
              width: 260,
              height: 170,
              borderRadius: 12,
              backgroundColor: detail.placeholderColor,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <TextWidget text="🎁" style={{ fontSize: 48 }} />
          </FlexWidget>
        )}
      </FlexWidget>

      <FlexWidget style={{ width: "match_parent", marginTop: 12 }}>
        <TextWidget
          text={detail.name}
          truncate="END"
          maxLines={2}
          style={{ fontSize: 18, fontWeight: "bold", color: TEXT }}
        />
      </FlexWidget>

      <FlexWidget
        style={{
          flexDirection: "column",
          width: "match_parent",
          backgroundColor: CARD_BG,
          borderRadius: 10,
          paddingHorizontal: 12,
          paddingVertical: 8,
          marginTop: 12,
        }}
      >
        <DetailRow label="Price" value={detail.price} />
        {detail.category && (
          <DetailRow label="Category" value={detail.category} />
        )}
        <DetailRow
          label="On your list"
          value={detail.onList ? "Yes" : "No"}
          valueColor={detail.onList ? SELECTED_GREEN : TEXT}
        />
      </FlexWidget>
    </FlexWidget>
  );
}

/**
 * Wishlist/rewards home-screen widget — an interactive re-take of the web
 * Exchange page's red/green/blue "$"/"#"/"★" purchasing-power filter, plus
 * the wishlist itself organized the same way the board is (group, then
 * category). No prices shown — see PLAN.md/HANDOFF.md for why (this is a
 * "what can I get" browsing view, not a budget figure). Per item: the circle
 * checkbox toggles "getting this" (a quick, reversible, no-app-needed
 * action); tapping the row shows that item's read-only details right in the
 * widget (a Back button returns) — the app is not launched. The header "+"
 * opens the app's quick-add screen.
 */
export function ExchangeWidget(props: ExchangeWidgetProps) {
  const detail = props.state === "data" ? props.detail : null;
  return (
    <FlexWidget
      style={{
        height: "match_parent",
        width: "match_parent",
        flexDirection: "column",
        backgroundColor: props.transparentBackground ? TRANSPARENT : BG,
        borderRadius: 16,
        padding: 12,
      }}
    >
      <FlexWidget
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          width: "match_parent",
        }}
      >
        <TextWidget
          text={detail ? "Wishlist Item" : "Wishlist"}
          style={{ fontSize: 14, fontWeight: "bold", color: TEXT }}
        />
        {detail ? (
          <DetailHeaderButtons itemId={detail.id} />
        ) : (
          <FlexWidget style={{ flexDirection: "row", alignItems: "center" }}>
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: "coinsorter://exchange/add" }}
              style={{
                backgroundColor: "#1976D2",
                borderRadius: 12,
                width: 24,
                height: 24,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <TextWidget
                text="+"
                style={{ fontSize: 16, fontWeight: "bold", color: TEXT }}
              />
            </FlexWidget>
          </FlexWidget>
        )}
      </FlexWidget>

      {props.state === "data" && detail && <DetailView detail={detail} />}

      {props.state === "loading" && (
        <TextWidget
          text="Loading…"
          style={{ fontSize: 12, color: MUTED, marginTop: 8 }}
        />
      )}

      {props.state === "error" && (
        <TextWidget
          text="Couldn't load your wishlist."
          style={{ fontSize: 12, color: MUTED, marginTop: 8 }}
        />
      )}

      {props.state === "data" && !detail && (
        // react-native-android-widget's renderer doesn't support React
        // Fragments (its jsxTree walker expects every node's `type` to be a
        // real component function) — a FlexWidget wrapper stands in for one.
        <FlexWidget
          style={{ flexDirection: "column", flex: 1, width: "match_parent" }}
        >
          {props.savings && <SavingsTableView savings={props.savings} />}

          <FlexWidget
            style={{
              flexDirection: "row",
              width: "match_parent",
              marginTop: 6,
              marginBottom: 8,
            }}
          >
            {FILTERS.map(({ key, icon, label }, index) => {
              const color = PP_COLORS[key];
              const active = props.activeFilter === key;
              return (
                <FlexWidget
                  key={key}
                  clickAction="SET_FILTER"
                  clickActionData={{ key: active ? null : key }}
                  style={{
                    flexDirection: "column",
                    flex: 1,
                    height: 72,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 12,
                    paddingHorizontal: 8,
                    marginRight: index < FILTERS.length - 1 ? 6 : 0,
                    // Solid color with knockout (background-colored) text; the
                    // active button is marked by a white ring instead of a
                    // fill swap, so every button stays mostly color.
                    backgroundColor: color,
                    borderWidth: 3,
                    borderColor: active ? TEXT : color,
                  }}
                >
                  <TextWidget
                    text={`${icon} - ${label}`}
                    maxLines={1}
                    style={{
                      fontSize: 13,
                      fontWeight: "bold",
                      color: BG,
                    }}
                  />
                  <TextWidget
                    text={String(props.totals[key])}
                    style={{
                      fontSize: 30,
                      fontWeight: "bold",
                      color: BG,
                    }}
                  />
                </FlexWidget>
              );
            })}
          </FlexWidget>

          <ViewToggle viewMode={props.viewMode} />

          {props.priorityItems.length === 0 ? (
            <TextWidget
              text={
                props.activeFilter
                  ? "Nothing matches this filter."
                  : "Add your first item."
              }
              style={{ fontSize: 12, color: MUTED }}
            />
          ) : props.viewMode === "priority" ? (
            <FlexWidget style={{ flex: 1, width: "match_parent" }}>
              <ListWidget
                style={{ height: "match_parent", width: "match_parent" }}
              >
                {props.priorityItems.map((item, index) => (
                  <ItemRow key={item.id} item={item} rank={index + 1} />
                ))}
              </ListWidget>
            </FlexWidget>
          ) : (
            <FlexWidget style={{ flex: 1, width: "match_parent" }}>
              <ListWidget
                style={{ height: "match_parent", width: "match_parent" }}
              >
                {groupedListRows(props.groups, props.ungrouped)}
              </ListWidget>
            </FlexWidget>
          )}

          <SelectedFooter selected={props.selected} />
        </FlexWidget>
      )}
    </FlexWidget>
  );
}
