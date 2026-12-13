import { supabase } from "./supabase";

export type CardSet = { id: string; name: string; series: string; release_date: string | null; symbol: string | null };
export type Pref = { id: string; kind: "series" | "set" | "pokemon" | "illustrator"; value: string };
export type Species = { dex: number; name: string };

let speciesCache: Promise<Species[]> | null = null;
/** Every Pokémon species, in Pokédex order. Cached for the session. */
export function loadSpecies(): Promise<Species[]> {
  if (!speciesCache) {
    speciesCache = Promise.resolve(
      supabase.from("pokemon_species").select("dex, name").order("dex").limit(2000)
        .then(({ data }) => (data ?? []) as Species[]),
    );
  }
  return speciesCache!;
}

let artistCache: Promise<string[]> | null = null;
/** Card illustrators, most prolific first. Cached for the session. */
export function loadIllustrators(): Promise<string[]> {
  if (!artistCache) {
    artistCache = Promise.resolve(
      supabase.from("illustrators").select("name").order("card_count", { ascending: false }).limit(2000)
        .then(({ data }) => (data ?? []).map((r: { name: string }) => r.name)),
    );
  }
  return artistCache!;
}

/** Shared lookups used to label and match preferences. */
export type PrefLookups = { setsById: Map<string, CardSet>; speciesByDex: Map<number, string> };
export async function loadLookups(): Promise<PrefLookups> {
  const [sets, species] = await Promise.all([loadSets(), loadSpecies()]);
  return { setsById: new Map(sets.map((s) => [s.id, s])), speciesByDex: new Map(species.map((s) => [s.dex, s.name])) };
}
export const emptyLookups: PrefLookups = { setsById: new Map(), speciesByDex: new Map() };

let setsCache: Promise<CardSet[]> | null = null;

/** All sets, newest first. Cached for the session. */
export function loadSets(): Promise<CardSet[]> {
  if (!setsCache) {
    setsCache = Promise.resolve(
      supabase.from("card_sets").select("id, name, series, release_date, symbol")
        .order("release_date", { ascending: false, nullsFirst: false })
        .then(({ data }) => (data ?? []) as CardSet[]),
    );
  }
  return setsCache!;
}

/** Eras in order of their newest set. */
export function erasOf(sets: CardSet[]): string[] {
  const seen: string[] = [];
  for (const s of sets) if (!seen.includes(s.series)) seen.push(s.series);
  return seen;
}

export async function loadPrefs(userId: string): Promise<Pref[]> {
  const { data } = await supabase.from("trade_preferences").select("id, kind, value").eq("user_id", userId).order("created_at");
  return (data ?? []) as Pref[];
}

type CardLike = { set_id: string; artist?: string | null; dex?: number[] | null };

/** Does one preference cover this card? */
export function prefCovers(p: Pref, card: CardLike, lk: PrefLookups): boolean {
  if (p.kind === "set") return p.value === card.set_id;
  if (p.kind === "series") return lk.setsById.get(card.set_id)?.series === p.value;
  if (p.kind === "illustrator") return !!card.artist && card.artist.toLowerCase() === p.value.toLowerCase();
  return (card.dex ?? []).includes(Number(p.value));
}

/** Which preference (if any) a card falls under. Returns a readable label. */
export function prefHit(prefs: Pref[], card: CardLike, lk: PrefLookups): string | null {
  const order: Pref["kind"][] = ["pokemon", "illustrator", "set", "series"];
  for (const k of order) {
    const p = prefs.find((x) => x.kind === k && prefCovers(x, card, lk));
    if (p) return prefLabel(p, lk);
  }
  return null;
}

export function prefLabel(p: Pref, lk: PrefLookups): string {
  if (p.kind === "series") return `${p.value} era`;
  if (p.kind === "set") return lk.setsById.get(p.value)?.name ?? p.value;
  if (p.kind === "illustrator") return `Art by ${p.value}`;
  return lk.speciesByDex.get(Number(p.value)) ?? `Pokémon #${p.value}`;
}
