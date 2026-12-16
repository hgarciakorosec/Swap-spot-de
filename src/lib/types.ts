export type Condition = "NM" | "LP" | "MP" | "HP" | "DMG";
export const CONDITIONS: Condition[] = ["NM", "LP", "MP", "HP", "DMG"];
export const CONDITION_NAMES: Record<Condition, string> = {
  NM: "Near Mint", LP: "Lightly Played", MP: "Moderately Played", HP: "Heavily Played", DMG: "Damaged",
};
// Rough share of Near Mint market value by condition, for trade estimates only.
export const CONDITION_FACTOR: Record<Condition, number> = { NM: 1, LP: 0.85, MP: 0.7, HP: 0.5, DMG: 0.3 };

export type County = "New Castle" | "Kent" | "Sussex";
export const COUNTIES: County[] = ["New Castle", "Kent", "Sussex"];

export type Card = {
  id: string; name: string; set_id: string; set_name: string; number: string;
  rarity: string | null; image_small: string | null; image_large: string | null;
  artist?: string | null; dex?: number[] | null;
};

export type Profile = {
  id: string; display_name: string; town: string | null; county: County | null;
  is_adult: boolean; guardian_consent: boolean; username: string; preferred_spot_id: string | null;
  tour_done_at?: string | null;
  email_trades?: boolean;
};

export type TradeStatus = "proposed" | "accepted" | "declined" | "cancelled" | "completed" | "disputed";

export type Spot = {
  id: string; name: string; kind: "card_shop" | "police" | "library"; address: string;
  town: string; county: County; phone: string | null; hours_note: string | null;
};

export const SPOT_KIND: Record<Spot["kind"], string> = { card_shop: "Card shop", police: "Police station", library: "Library" };

export function estValue(market: number | null | undefined, cond: Condition, qty = 1): number | null {
  if (market == null) return null;
  return Math.round(market * CONDITION_FACTOR[cond] * qty * 100) / 100;
}

export function money(v: number | null | undefined): string {
  if (v == null) return "—";
  return v.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
}
