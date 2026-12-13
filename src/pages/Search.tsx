import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import type { Card } from "../lib/types";
import { CardTile, ErrorBox } from "../components/ui";

type Result = Card & { market: number | null };

export default function Search() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [results, setResults] = useState<Result[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(e?: FormEvent) {
    e?.preventDefault();
    const term = q.trim();
    if (term.length < 2) return;
    setBusy(true); setError(null); setParams({ q: term }, { replace: true });
    const { data, error } = await supabase.functions.invoke("card-search", { body: { q: term } });
    if (error) setError("Card search isn't working right now. Try again in a minute.");
    else setResults((data as { cards: Result[] }).cards);
    setBusy(false);
  }

  return (
    <>
      <h1>Find cards</h1>
      <form onSubmit={run} className="row" role="search">
        <label className="grow">
          <span className="sr-only">Card name</span>
          <input className="input" type="search" placeholder="e.g. Charizard ex, Pikachu, Umbreon" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        </label>
        <button className="btn" disabled={busy || q.trim().length < 2}>{busy ? "…" : "Search"}</button>
      </form>
      <ErrorBox message={error} />
      {results && results.length === 0 && <div className="empty">No cards found for "{params.get("q")}". Check the spelling or try fewer words.</div>}
      {results && results.length > 0 && (
        <>
          <p className="tiny muted">Prices are estimates from recent TCGplayer market data, for Near Mint copies.</p>
          <div className="card-grid">{results.map((c) => <CardTile key={c.id} card={c} market={c.market} />)}</div>
        </>
      )}
    </>
  );
}
