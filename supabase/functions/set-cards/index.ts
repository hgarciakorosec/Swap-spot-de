// Loads every card in one set, or a list of card ids, into the catalog with
// today's prices, and returns them. Used by Bulk add in the binder.
// Source: pokemontcg.io; falls back to tcgdex.dev.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? Math.round(v * 100) / 100 : null);

type CardRow = {
  id: string; name: string; set_id: string; set_name: string; number: string; rarity: string | null;
  image_small: string | null; image_large: string | null; artist: string | null; dex: number[];
};
type PriceRow = { card_id: string; variant: string; low: number | null; mid: number | null; market: number | null; high: number | null; source: string };

async function getJson(url: string, headers: Record<string, string> = {}): Promise<any> {
  let last = "";
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
      if (r.ok) return await r.json();
      last = String(r.status);
    } catch (e) { last = String(e); }
    await new Promise((res) => setTimeout(res, 900 * (i + 1)));
  }
  throw new Error(`${url} ${last}`);
}

async function fromPokemonTcg(setId: string | null, ids: string[]) {
  const key = Deno.env.get("POKEMONTCG_API_KEY");
  const headers = key ? { "X-Api-Key": key } : {};
  const q = setId ? `set.id:${setId}` : ids.map((i) => `id:${i}`).join(" OR ");
  const sel = "id,name,number,rarity,set,images,tcgplayer,artist,nationalPokedexNumbers";
  const cards: CardRow[] = []; const prices: PriceRow[] = [];
  for (let page = 1; page <= 4; page++) {
    const b = await getJson(`https://api.pokemontcg.io/v2/cards?q=${encodeURIComponent(q)}&pageSize=250&page=${page}&select=${sel}`, headers);
    for (const c of b.data ?? []) {
      cards.push({
        id: c.id, name: c.name, set_id: c.set?.id ?? "", set_name: c.set?.name ?? "", number: String(c.number ?? ""),
        rarity: c.rarity ?? null, image_small: c.images?.small ?? null, image_large: c.images?.large ?? null,
        artist: c.artist ?? null, dex: c.nationalPokedexNumbers ?? [],
      });
      for (const [variant, p] of Object.entries(c.tcgplayer?.prices ?? {})) {
        const v = p as Record<string, unknown>;
        prices.push({ card_id: c.id, variant, low: num(v.low), mid: num(v.mid), market: num(v.market), high: num(v.high), source: "pokemontcg.io" });
      }
    }
    if ((b.data ?? []).length < 250) break;
  }
  return { cards, prices };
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

async function fromTcgdex(setId: string | null, ids: string[]) {
  let list = ids;
  if (setId) {
    const s = await getJson(`https://api.tcgdex.net/v2/en/sets/${encodeURIComponent(setId)}`);
    list = (s.cards ?? []).map((c: { id: string }) => c.id);
  }
  const tcgImg = (c: any, px: number) => {
    const pid = (c.variants_detailed ?? []).map((v: any) => v?.thirdParty?.tcgplayer).find(Boolean);
    return pid ? `https://tcgplayer-cdn.tcgplayer.com/product/${pid}_in_${px}x${px}.jpg` : null;
  };
  const cards: CardRow[] = []; const prices: PriceRow[] = [];
  for (let i = 0; i < list.length; i += 10) {
    const batch = await Promise.all(list.slice(i, i + 10).map((id) => getJson(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(id)}`).catch(() => null)));
    for (const c of batch) {
      if (!c) continue;
      cards.push({
        id: c.id, name: c.name, set_id: c.set?.id ?? "", set_name: c.set?.name ?? "", number: String(c.localId ?? ""),
        rarity: c.rarity ?? null,
        // No photo in the feed? Use TCGplayer's product photo for the same card.
        image_small: c.image ? `${c.image}/low.webp` : tcgImg(c, 400), image_large: c.image ? `${c.image}/high.webp` : tcgImg(c, 1000),
        artist: c.illustrator ?? null, dex: Array.isArray(c.dexId) ? c.dexId : [],
      });
      for (const [variant, p] of Object.entries(c.pricing?.tcgplayer ?? {})) {
        if (!p || typeof p !== "object") continue;
        const v = p as Record<string, unknown>;
        prices.push({ card_id: c.id, variant, low: num(v.lowPrice), mid: num(v.midPrice), market: num(v.marketPrice), high: num(v.highPrice), source: "tcgdex.dev" });
      }
    }
  }
  return { cards, prices };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    const setId = typeof body.setId === "string" && /^[A-Za-z0-9.\-]{1,20}$/.test(body.setId) ? body.setId : null;
    const ids: string[] = Array.isArray(body.ids) ? body.ids.filter((i: unknown) => typeof i === "string" && /^[A-Za-z0-9.\-_]{1,30}$/.test(i)).slice(0, 60) : [];
    if (!setId && !ids.length) return json({ error: "Give a set or a list of cards" }, 400);

    let result: { cards: CardRow[]; prices: PriceRow[] };
    let source = "pokemontcg.io";
    try {
      result = await fromPokemonTcg(setId, ids);
      if (!result.cards.length) throw new Error("no cards from pokemontcg.io");
    } catch (e) {
      console.warn("falling back to tcgdex", String(e));
      source = "tcgdex.dev";
      result = await fromTcgdex(setId, ids);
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
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const now = new Date().toISOString();
    for (let i = 0; i < result.cards.length; i += 500) {
      const { error } = await admin.from("cards").upsert(result.cards.slice(i, i + 500).map((c) => ({ ...c, updated_at: now })));
      if (error) throw error;
    }
    for (let i = 0; i < result.prices.length; i += 500) {
      const { error } = await admin.from("card_prices").upsert(result.prices.slice(i, i + 500), { onConflict: "card_id,captured_on,variant" });
      if (error) throw error;
    }
    const best = new Map<string, number>();
    for (const p of result.prices) if (p.market != null && (best.get(p.card_id) ?? -1) < p.market) best.set(p.card_id, p.market);
    const cards = result.cards
      .map((c) => ({ ...c, market: best.get(c.id) ?? null }))
      .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }));
    return json({ source, cards });
  } catch (e) {
    console.error(e);
    return json({ error: "Couldn't load those cards right now" }, 502);
  }
});
