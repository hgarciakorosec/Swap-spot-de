import { supabase } from "./supabase";

export type Edition = "1st" | "unlimited";
export type Finish = "normal" | "holo" | "reverse";
export type Stamp = "promo" | "prerelease" | "staff" | "league" | "championship" | "other";

export const EDITION_LABEL: Record<Edition, string> = { "1st": "1st Edition", unlimited: "Unlimited" };
export const FINISH_LABEL: Record<Finish, string> = { normal: "Non-holo", holo: "Holo", reverse: "Reverse Holo" };
export const STAMPS: Stamp[] = ["promo", "prerelease", "staff", "league", "championship", "other"];
export const STAMP_LABEL: Record<Stamp, string> = {
  promo: "Promo stamp", prerelease: "Prerelease stamp", staff: "Staff stamp",
  league: "League stamp", championship: "Championship stamp", other: "Other stamp",
};

export type Printing = { edition: Edition | null; finish: Finish; market: number | null };

/** Per-printing market prices for a set of cards. */
export async function loadPrintingPrices(ids: string[]): Promise<Map<string, Printing[]>> {
  const out = new Map<string, Printing[]>();
  if (!ids.length) return out;
  const { data } = await supabase.from("card_printing_market").select("card_id, edition, finish, market").in("card_id", ids);
  for (const r of (data ?? []) as (Printing & { card_id: string })[]) {
    const list = out.get(r.card_id) ?? [];
    list.push({ edition: r.edition, finish: r.finish, market: r.market });
    out.set(r.card_id, list);
  }
  return out;
}

/** Market price for one printing; falls back to the closest printing, then the card's top price. */
export function printingPrice(list: Printing[] | undefined, edition: Edition | null | undefined, finish: Finish | null | undefined): number | null {
  if (!list?.length) return null;
  const exact = list.find((p) => p.finish === (finish ?? p.finish) && (p.edition ?? null) === (edition ?? null));
  if (exact) return exact.market;
  const sameFinish = list.filter((p) => p.finish === finish);
  if (sameFinish.length) return Math.max(...sameFinish.map((p) => p.market ?? 0));
  const sameEdition = list.filter((p) => (p.edition ?? null) === (edition ?? null));
  if (sameEdition.length) return Math.max(...sameEdition.map((p) => p.market ?? 0));
  return Math.max(...list.map((p) => p.market ?? 0));
}

/** Short readable text, e.g. "1st Edition · Holo · Prerelease stamp". */
export function printingText(edition?: Edition | null, finish?: Finish | null, stamp?: Stamp | null, opts: { showNormal?: boolean } = {}): string {
  return [
    edition ? EDITION_LABEL[edition] : null,
    finish && (finish !== "normal" || opts.showNormal) ? FINISH_LABEL[finish] : null,
    stamp ? STAMP_LABEL[stamp] : null,
  ].filter(Boolean).join(" · ");
}
