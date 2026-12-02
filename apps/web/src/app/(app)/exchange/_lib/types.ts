import type { RouterOutputs } from "@coinsorter/api";

export type BoardData = RouterOutputs["fundExchange"]["board"]["get"];
export type BoardGroup = BoardData["groups"][number];
export type BoardCategory = BoardGroup["categories"][number];
export type BoardItem = BoardCategory["items"][number];
export type BoardSharedFund = BoardData["sharedFunds"][number];

export type PurchasingPowerFilterKey = keyof BoardCategory["purchasingPower"];
