import { supabase } from "./supabase";

export type CardSet = { id: string; name: string; series: string; release_date: string | null; symbol: string | null };
export type Pref = { id: string; kind: "series" | "set"; value: string };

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

/** Which preference (if any) a card falls under. Returns a readable label. */
export function prefHit(prefs: Pref[], setId: string, setsById: Map<string, CardSet>): string | null {
  const set = setsById.get(setId);
  const bySet = prefs.find((p) => p.kind === "set" && p.value === setId);
  if (bySet) return set?.name ?? setId;
  if (set && prefs.some((p) => p.kind === "series" && p.value === set.series)) return `${set.series} era`;
  return null;
}

export function prefLabel(p: Pref, setsById: Map<string, CardSet>): string {
  return p.kind === "series" ? `${p.value} era` : setsById.get(p.value)?.name ?? p.value;
}
