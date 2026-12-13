// Loads every Pokémon species (from PokéAPI) and the illustrator and Pokédex
// numbers of every card (from pokemontcg.io), then copies them onto the catalog.
// Safe to run again; it upserts.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const SPECIAL: Record<string, string> = {
  "mr-mime": "Mr. Mime", "mime-jr": "Mime Jr.", "mr-rime": "Mr. Rime", "farfetchd": "Farfetch'd", "sirfetchd": "Sirfetch'd",
  "type-null": "Type: Null", "ho-oh": "Ho-Oh", "porygon-z": "Porygon-Z", "nidoran-f": "Nidoran♀", "nidoran-m": "Nidoran♂",
  "flabebe": "Flabébé", "jangmo-o": "Jangmo-o", "hakamo-o": "Hakamo-o", "kommo-o": "Kommo-o", "wo-chien": "Wo-Chien",
  "chien-pao": "Chien-Pao", "ting-lu": "Ting-Lu", "chi-yu": "Chi-Yu",
};
const pretty = (slug: string) => SPECIAL[slug] ?? slug.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

async function getJson(url: string, headers: Record<string, string> = {}, tries = 3): Promise<any> {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
    if (r.ok) return r.json();
    if (i === tries - 1) throw new Error(`${url} ${r.status}`);
    await new Promise((res) => setTimeout(res, 1500 * (i + 1)));
  }
}

Deno.serve(async (req) => {
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const body = await req.json().catch(() => ({}));
    const maxPages = Math.min(40, Math.max(1, Number(body.maxPages ?? 20)));
    // resume: continue from where the last run stopped (used by the scheduled job)
    let retry: number[] = [];
    let startPage = Math.max(1, Number(body.startPage ?? 1));
    if (body.resume) {
      const { data: st } = await admin.from("sync_state").select("next_page, failed").eq("key", "card_details").maybeSingle();
      if (!st || (st.next_page == null && !(st.failed ?? []).length)) {
        return new Response(JSON.stringify({ done: true }), { headers: { "Content-Type": "application/json" } });
      }
      retry = st.next_page == null ? (st.failed ?? []) : [];
      startPage = st.next_page ?? 1;
    }

    // 1. Pokémon species (first run only)
    let speciesCount = 0;
    if (startPage === 1 && !body.resume) {
      const sp = await getJson("https://pokeapi.co/api/v2/pokemon-species?limit=2000");
      const species = (sp.results ?? []).map((s: { name: string; url: string }) => {
        const dex = Number(s.url.split("/").filter(Boolean).pop());
        return { dex, slug: s.name, name: pretty(s.name) };
      }).filter((s: { dex: number }) => Number.isFinite(s.dex));
      const { error: e1 } = await admin.from("pokemon_species").upsert(species);
      if (e1) throw e1;
      speciesCount = species.length;
    }

    // 2. Illustrator and Pokédex numbers, one page at a time, saved as it goes
    const key = Deno.env.get("POKEMONTCG_API_KEY");
    const headers = key ? { "X-Api-Key": key } : {};
    const base = "https://api.pokemontcg.io/v2/cards?select=id,artist,nationalPokedexNumbers&pageSize=250&orderBy=id";
    let page = startPage, pages = Infinity, saved = 0;
    const failed: number[] = [];
    const t0 = Date.now();
    // Retry earlier failures once the main pass is done
    for (const rp of retry) {
      try {
        const b = await getJson(`${base}&page=${rp}`, headers, 4);
        const rows = (b.data ?? []).map((c: any) => ({ id: c.id, artist: c.artist ?? null, dex: c.nationalPokedexNumbers ?? [], updated_at: new Date().toISOString() }));
        if (rows.length) await admin.from("card_details").upsert(rows);
        saved += rows.length;
      } catch (e) { console.warn("retry failed", rp, String(e)); }
    }
    while (!retry.length && page <= pages && page < startPage + maxPages && Date.now() - t0 < 110000) {
      try {
        const b = await getJson(`${base}&page=${page}`, headers, 4);
        pages = Math.ceil((b.totalCount ?? 0) / 250);
        const rows = (b.data ?? []).map((c: any) => ({ id: c.id, artist: c.artist ?? null, dex: c.nationalPokedexNumbers ?? [], updated_at: new Date().toISOString() }));
        if (rows.length) {
          const { error } = await admin.from("card_details").upsert(rows);
          if (error) throw error;
          saved += rows.length;
        }
      } catch (e) {
        console.warn("page failed", page, String(e));
        failed.push(page);
      }
      page++;
    }
    const { data: updated, error: e3 } = await admin.rpc("apply_card_details");
    if (e3) throw e3;
    const done = retry.length > 0 || page > pages;
    if (body.resume || body.startPage) {
      const { data: st } = await admin.from("sync_state").select("failed").eq("key", "card_details").maybeSingle();
      const keepFailed = retry.length ? [] : [...new Set([...(st?.failed ?? []), ...failed])];
      await admin.from("sync_state").upsert({ key: "card_details", next_page: done ? null : page, failed: keepFailed, updated_at: new Date().toISOString() });
    }
    return new Response(JSON.stringify({ species: speciesCount, saved, pages, nextPage: done ? null : page, failed, catalogUpdated: updated }),
      { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: String(e) }), { status: 502, headers: { "Content-Type": "application/json" } });
  }
});
