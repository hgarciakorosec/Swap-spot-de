// Loads every Pokémon TCG set (with its era / "series") from pokemontcg.io
// into public.card_sets. Safe to run any time; it upserts.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

Deno.serve(async () => {
  try {
    const key = Deno.env.get("POKEMONTCG_API_KEY");
    const res = await fetch("https://api.pokemontcg.io/v2/sets?pageSize=250&orderBy=-releaseDate",
      { headers: key ? { "X-Api-Key": key } : {}, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`pokemontcg.io ${res.status}`);
    const { data } = await res.json();
    const rows = (data ?? []).map((s: Record<string, any>) => ({
      id: s.id, name: s.name, series: s.series ?? "Other",
      release_date: s.releaseDate ? String(s.releaseDate).replaceAll("/", "-") : null,
      logo: s.images?.logo ?? null, symbol: s.images?.symbol ?? null, updated_at: new Date().toISOString(),
    }));
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { error } = await admin.from("card_sets").upsert(rows);
    if (error) throw error;
    return new Response(JSON.stringify({ sets: rows.length }), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: String(e) }), { status: 502, headers: { "Content-Type": "application/json" } });
  }
});
