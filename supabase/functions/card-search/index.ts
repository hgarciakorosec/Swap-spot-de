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

// TCG Pocket is a phone game; its cards can't be traded in person.
const DIGITAL = /^(A\d|B\d|P-A|P-B)/i;

/** When the card feed has no photo, TCGplayer's product photo stands in. */
function tcgplayerImage(c: any): { small: string; large: string } | null {
  const pid = (c.variants_detailed ?? []).map((v: any) => v?.thirdParty?.tcgplayer).find(Boolean);
  return pid ? {
    small: `https://tcgplayer-cdn.tcgplayer.com/product/${pid}_in_400x400.jpg`,
    large: `https://tcgplayer-cdn.tcgplayer.com/product/${pid}_in_1000x1000.jpg`,
  } : null;
}

function nameQuery(q: string) {
  const safe = q.replace(/["\\*:()]/g, " ").replace(/\s+/g, " ").trim();
  if (/^[a-z0-9]+-[a-z0-9]+$/i.test(safe)) return `id:${safe}`;
  // "charizard 4/102" or "charizard #4" also filters by card number
  const numMatch = safe.match(/(?:#\s*)?([a-z]{0,4}\d{1,4}[a-z]?)\s*(?:\/\s*[a-z]{0,4}\d{1,4})?$/i);
  const name = (numMatch && numMatch.index! > 0 ? safe.slice(0, numMatch.index).trim() : safe);
  // Words can appear anywhere in the name: finds "Dark Charizard", "Radiant Charizard", "Mega Charizard X ex"
  const words = name.split(" ").filter(Boolean).map((w) => `name:"*${w}*"`);
  return words.join(" ") + (numMatch && numMatch.index! > 0 ? ` number:${numMatch[1]}` : "");
}

async function fromPokemonTcg(query: string, page: number): Promise<{ cards: CardRow[]; prices: PriceRow[]; sets: SetRow[]; total: number }> {
  const key = Deno.env.get("POKEMONTCG_API_KEY");
  const url = `https://api.pokemontcg.io/v2/cards?q=${encodeURIComponent(query)}&pageSize=60&page=${page}&orderBy=-set.releaseDate` +
    `&select=id,name,number,rarity,set,images,tcgplayer,artist,nationalPokedexNumbers`;
  // The free feed sometimes answers 5xx under load; try twice before falling back
  let res: Response | null = null;
  for (let i = 0; i < 2; i++) {
    try {
      res = await fetch(url, { headers: key ? { "X-Api-Key": key } : {}, signal: AbortSignal.timeout(12000) });
      if (res.ok) break;
    } catch (_) { res = null; }
    await new Promise((r) => setTimeout(r, 800));
  }
  if (!res || !res.ok) throw new Error(`pokemontcg.io ${res?.status ?? "timeout"}`);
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
  return { cards, prices, sets: [...sets.values()], total: Number(body.totalCount ?? cards.length) };
}

/** filter is a tcgdex list filter such as "name=pikachu" or "illustrator=eq:Saboteri". */
async function fromTcgdex(filter: string, page: number): Promise<{ cards: CardRow[]; prices: PriceRow[]; total: number; more: boolean }> {
  const res = await fetch(`https://api.tcgdex.net/v2/en/cards?${filter}&pagination:page=${page}&pagination:itemsPerPage=60`,
    { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`tcgdex ${res.status}`);
  const list = ((await res.json()) ?? []) as Array<{ id: string }>;
  const details = await Promise.all(list.filter((b) => !DIGITAL.test(b.id)).map(async (b) => {
    try {
      const r = await fetch(`https://api.tcgdex.net/v2/en/cards/${b.id}`, { signal: AbortSignal.timeout(12000) });
      return r.ok ? r.json() : null;
    } catch (_) { return null; }
  }));
  const cards: CardRow[] = [];
  const prices: PriceRow[] = [];
  for (const c of details) {
    if (!c) continue;
    const alt = c.image ? null : tcgplayerImage(c);
    cards.push({
      id: c.id, name: c.name, set_id: c.set?.id ?? "", set_name: c.set?.name ?? "",
      number: String(c.localId ?? ""), rarity: c.rarity ?? null,
      image_small: c.image ? `${c.image}/low.webp` : alt?.small ?? null,
      image_large: c.image ? `${c.image}/high.webp` : alt?.large ?? null,
      artist: c.illustrator ?? null, dex: Array.isArray(c.dexId) ? c.dexId : [],
    });
    const tp = c.pricing?.tcgplayer ?? {};
    for (const [variant, p] of Object.entries(tp)) {
      if (!p || typeof p !== "object") continue;
      const v = p as Record<string, unknown>;
      prices.push({ card_id: c.id, variant, low: num(v.lowPrice), mid: num(v.midPrice), market: num(v.marketPrice), high: num(v.highPrice), source: "tcgdex.dev" });
    }
  }
  const more = list.length === 60;
  return { cards, prices, total: (page - 1) * 60 + cards.length + (more ? 1 : 0), more };
}

// The main feed sometimes lists brand-new cards before it has prices for them.
// The backup feed (tcgdex) often has the same card, under its own set id, with TCGplayer prices.
let tcgdexSets: Map<string, string> | null = null;
async function tcgdexSetIdFor(setName: string): Promise<string | null> {
  if (!tcgdexSets) {
    try {
      const r = await fetch("https://api.tcgdex.net/v2/en/sets", { signal: AbortSignal.timeout(10000) });
      const list = r.ok ? ((await r.json()) as Array<{ id: string; name: string }>) : [];
      tcgdexSets = new Map(list.map((s) => [s.name.toLowerCase(), s.id]));
    } catch (_) { tcgdexSets = new Map(); }
  }
  return tcgdexSets.get(setName.toLowerCase()) ?? null;
}
async function pricesFromTwins(cards: Array<{ id: string; set_name: string; number: string }>): Promise<PriceRow[]> {
  const out: PriceRow[] = [];
  await Promise.all(cards.slice(0, 20).map(async (c) => {
    const sid = await tcgdexSetIdFor(c.set_name);
    if (!sid) return;
    for (const n of [...new Set([c.number, c.number.padStart(3, "0")])]) {
      try {
        const r = await fetch(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(`${sid}-${n}`)}`, { signal: AbortSignal.timeout(10000) });
        if (!r.ok) continue;
        const t = await r.json();
        for (const [variant, p] of Object.entries(t?.pricing?.tcgplayer ?? {})) {
          if (!p || typeof p !== "object") continue;
          const v = p as Record<string, unknown>;
          out.push({ card_id: c.id, variant, low: num(v.lowPrice), mid: num(v.midPrice), market: num(v.marketPrice), high: num(v.highPrice), source: "tcgdex.dev" });
        }
        return;
      } catch (_) { /* try the next number form */ }
    }
  }));
  return out;
}

/** Is the search term an illustrator's name (or one word of it, like "Arita")? */
async function findIllustrator(admin: ReturnType<typeof createClient>, term: string): Promise<string | null> {
  const t = term.toLowerCase().replace(/\s+/g, " ").trim();
  if (t.length < 3 || /\d{1,4}\s*(\/|$)/.test(t) && !/^\d+ban/.test(t)) return null;
  // Pokémon names win: "pikachu" is a card search, not the "2017 Pikachu Project" illustrator
  const { data: mon } = await admin.from("pokemon_species").select("name").ilike("name", `${t.replace(/[%_]/g, "")}%`).limit(1);
  if (mon?.length) return null;
  const { data } = await admin.from("illustrators").select("name, card_count")
    .ilike("name", `%${t.replace(/[%_]/g, "")}%`).order("card_count", { ascending: false }).limit(10);
  for (const r of (data ?? []) as Array<{ name: string }>) {
    const n = r.name.toLowerCase();
    const words = n.split(/[\s.]+/).filter(Boolean);
    if (n === t || words.includes(t) || (t.includes(" ") && n.includes(t)) || (t.length >= 5 && words.some((w) => w.startsWith(t)))) return r.name;
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    const page = Math.min(50, Math.max(1, Number(body.page) || 1));
    const term = String(body.q ?? "").trim().slice(0, 60);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    // An exact illustrator from a tapped "Illustrated by" link, else spot one in the search words
    let illustrator: string | null = typeof body.artist === "string" && body.artist.trim() ? body.artist.trim().slice(0, 80) : null;
    if (!illustrator && term.length < 2) {
      return new Response(JSON.stringify({ error: "Type at least 2 letters" }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
    }
    if (!illustrator && body.mode !== "name") illustrator = await findIllustrator(admin, term);

    let result: { cards: CardRow[]; prices: PriceRow[]; sets?: SetRow[]; total: number };
    let source = "pokemontcg.io";
    const safeArtist = illustrator?.replace(/["\\]/g, "");
    try {
      result = await fromPokemonTcg(illustrator ? `artist:"${safeArtist}"` : nameQuery(term), page);
    } catch (e) {
      console.warn("pokemontcg.io failed, using tcgdex", String(e));
      source = "tcgdex.dev";
      const nameOnly = term.replace(/(?:#\s*)?[a-z]{0,4}\d{1,4}[a-z]?\s*(?:\/\s*[a-z]{0,4}\d{1,4})?$/i, "").trim() || term;
      result = await fromTcgdex(illustrator ? `illustrator=eq:${encodeURIComponent(illustrator)}` : `name=${encodeURIComponent(nameOnly)}`, page);
    }
    if (source === "pokemontcg.io") {
      const priced = new Set(result.prices.filter((p) => p.market != null).map((p) => p.card_id));
      result.prices.push(...await pricesFromTwins(result.cards.filter((c) => !priced.has(c.id))));
    }
    { // one row per card and printing, preferring a row that has a price
      const uniq = new Map<string, PriceRow>();
      for (const p of result.prices) {
        const k = `${p.card_id}|${p.variant}`, cur = uniq.get(k);
        if (!cur || (cur.market == null && p.market != null)) uniq.set(k, p);
      }
      result.prices = [...uniq.values()];
    }
    // Keep TCG Pocket (digital-only) cards out of a physical trading app
    result.cards = result.cards.filter((c) => !DIGITAL.test(c.id));
    result.prices = result.prices.filter((p) => !DIGITAL.test(p.card_id));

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
    return new Response(JSON.stringify({ source, cards, total: result.total, page, pageSize: 60, illustrator }), { headers: { ...cors, "Content-Type": "application/json" } });
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: "Card search is unavailable right now" }), { status: 502, headers: { ...cors, "Content-Type": "application/json" } });
  }
});
