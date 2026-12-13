// Searches the Pokémon card feed, saves results to the catalog and
// today's price snapshot, and returns them to the app.
// Source: pokemontcg.io (TCGplayer prices). Falls back to tcgdex.dev.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type CardRow = {
  id: string; name: string; set_id: string; set_name: string; number: string;
  rarity: string | null; image_small: string | null; image_large: string | null;
  artist?: string | null; dex?: number[];
};
type PriceRow = {
  card_id: string; variant: string; low: number | null; mid: number | null;
  market: number | null; high: number | null; source: string;
};

const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? Math.round(v * 100) / 100 : null);

type SetRow = { id: string; name: string; series: string; release_date: string | null; logo: string | null; symbol: string | null };

async function fromPokemonTcg(q: string): Promise<{ cards: CardRow[]; prices: PriceRow[]; sets: SetRow[] }> {
  const key = Deno.env.get("POKEMONTCG_API_KEY");
  const safe = q.replace(/["\\]/g, "").trim();
  const query = /^[a-z0-9]+-[a-z0-9]+$/i.test(safe) ? `id:${safe}` : `name:"${safe}*"`;
  const url = `https://api.pokemontcg.io/v2/cards?q=${encodeURIComponent(query)}&pageSize=30&orderBy=-set.releaseDate` +
    `&select=id,name,number,rarity,set,images,tcgplayer,artist,nationalPokedexNumbers`;
  const res = await fetch(url, { headers: key ? { "X-Api-Key": key } : {}, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`pokemontcg.io ${res.status}`);
  const body = await res.json();
  const cards: CardRow[] = [];
  const prices: PriceRow[] = [];
  const sets = new Map<string, SetRow>();
  for (const c of body.data ?? []) {
    if (c.set?.id && c.set?.series) {
      sets.set(c.set.id, {
        id: c.set.id, name: c.set.name, series: c.set.series,
        release_date: c.set.releaseDate ? String(c.set.releaseDate).replaceAll("/", "-") : null,
        logo: c.set.images?.logo ?? null, symbol: c.set.images?.symbol ?? null,
      });
    }
    cards.push({
      id: c.id, name: c.name, set_id: c.set?.id ?? "", set_name: c.set?.name ?? "",
      number: String(c.number ?? ""), rarity: c.rarity ?? null,
      image_small: c.images?.small ?? null, image_large: c.images?.large ?? null,
      artist: c.artist ?? null, dex: Array.isArray(c.nationalPokedexNumbers) ? c.nationalPokedexNumbers : [],
    });
    for (const [variant, p] of Object.entries(c.tcgplayer?.prices ?? {})) {
      const v = p as Record<string, unknown>;
      prices.push({ card_id: c.id, variant, low: num(v.low), mid: num(v.mid), market: num(v.market), high: num(v.high), source: "pokemontcg.io" });
    }
  }
  return { cards, prices, sets: [...sets.values()] };
}

async function fromTcgdex(q: string): Promise<{ cards: CardRow[]; prices: PriceRow[] }> {
  const res = await fetch(`https://api.tcgdex.net/v2/en/cards?name=${encodeURIComponent(q)}&pagination:itemsPerPage=20`,
    { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`tcgdex ${res.status}`);
  const list = (await res.json()) as Array<{ id: string }>;
  const details = await Promise.all(list.slice(0, 20).map(async (b) => {
    const r = await fetch(`https://api.tcgdex.net/v2/en/cards/${b.id}`, { signal: AbortSignal.timeout(12000) });
    return r.ok ? r.json() : null;
  }));
  const cards: CardRow[] = [];
  const prices: PriceRow[] = [];
  for (const c of details) {
    if (!c) continue;
    cards.push({
      id: c.id, name: c.name, set_id: c.set?.id ?? "", set_name: c.set?.name ?? "",
      number: String(c.localId ?? ""), rarity: c.rarity ?? null,
      image_small: c.image ? `${c.image}/low.webp` : null, image_large: c.image ? `${c.image}/high.webp` : null,
      artist: c.illustrator ?? null, dex: Array.isArray(c.dexId) ? c.dexId : [],
    });
    const tp = c.pricing?.tcgplayer ?? {};
    for (const [variant, p] of Object.entries(tp)) {
      if (!p || typeof p !== "object") continue;
      const v = p as Record<string, unknown>;
      prices.push({ card_id: c.id, variant, low: num(v.lowPrice), mid: num(v.midPrice), market: num(v.marketPrice), high: num(v.highPrice), source: "tcgdex.dev" });
    }
  }
  return { cards, prices };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { q } = await req.json().catch(() => ({ q: "" }));
    const term = String(q ?? "").trim().slice(0, 60);
    if (term.length < 2) {
      return new Response(JSON.stringify({ error: "Type at least 2 letters" }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
    }

    let result: { cards: CardRow[]; prices: PriceRow[]; sets?: SetRow[] };
    let source = "pokemontcg.io";
    try {
      result = await fromPokemonTcg(term);
    } catch (e) {
      console.warn("pokemontcg.io failed, using tcgdex", String(e));
      source = "tcgdex.dev";
      result = await fromTcgdex(term);
    }

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    if (result.sets?.length) {
      const { error } = await admin.from("card_sets").upsert(result.sets.map((s) => ({ ...s, updated_at: new Date().toISOString() })));
      if (error) console.warn("set upsert failed", error.message);
    }
    if (result.cards.length) {
      const { error } = await admin.from("cards").upsert(result.cards.map((c) => ({ ...c, updated_at: new Date().toISOString() })));
      if (error) throw error;
    }
    if (result.prices.length) {
      const { error } = await admin.from("card_prices").upsert(result.prices, { onConflict: "card_id,captured_on,variant" });
      if (error) throw error;
    }

    const best = new Map<string, PriceRow>();
    for (const p of result.prices) {
      const cur = best.get(p.card_id);
      if (p.market != null && (!cur || (cur.market ?? 0) < p.market)) best.set(p.card_id, p);
    }
    const cards = result.cards.map((c) => ({ ...c, market: best.get(c.id)?.market ?? null }));
    return new Response(JSON.stringify({ source, cards }), { headers: { ...cors, "Content-Type": "application/json" } });
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: "Card search is unavailable right now" }), { status: 502, headers: { ...cors, "Content-Type": "application/json" } });
  }
});
