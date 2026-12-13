import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import type { Card } from "../lib/types";
import { CardTile, ErrorBox } from "../components/ui";

type Result = Card & { market: number | null };
type Answer = { cards: Result[]; total: number; page: number; pageSize: number; source: string };

export default function Search() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<Result[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [setFilter, setSetFilter] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest" | "price">("newest");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function fetchPage(t: string, p: number): Promise<Answer | null> {
    const { data, error } = await supabase.functions.invoke("card-search", { body: { q: t, page: p } });
    if (error) { setError("Card search isn't working right now. Try again in a minute."); return null; }
    return data as Answer;
  }

  async function run(e?: FormEvent) {
    e?.preventDefault();
    const t = q.trim();
    if (t.length < 2) return;
    setBusy(true); setError(null); setParams({ q: t }, { replace: true }); setSetFilter("");
    const a = await fetchPage(t, 1);
    if (a) {
      setTerm(t); setResults(a.cards); setPage(1);
      setTotal(Math.max(a.total ?? 0, a.cards.length));
      setHasMore(a.cards.length >= (a.pageSize ?? 60) || (a.total ?? 0) > a.cards.length);
    }
    setBusy(false);
  }

  async function more() {
    setBusy(true);
    const a = await fetchPage(term, page + 1);
    if (a) {
      setResults((r) => {
        const seen = new Set((r ?? []).map((c) => c.id));
        return [...(r ?? []), ...a.cards.filter((c) => !seen.has(c.id))];
      });
      setPage(page + 1);
      const next = loaded + a.cards.length;
      setTotal((t) => Math.max(t, a.total ?? 0, next));
      setHasMore(a.cards.length >= (a.pageSize ?? 60) && next < Math.max(a.total ?? 0, next + 1));
    }
    setBusy(false);
  }

  // Run a search from a shared link (?q=...)
  useEffect(() => { if (params.get("q")) run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const sets = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of results ?? []) m.set(c.set_name, (m.get(c.set_name) ?? 0) + 1);
    return [...m.entries()];
  }, [results]);

  const shown = useMemo(() => {
    let list = (results ?? []).filter((c) => !setFilter || c.set_name === setFilter);
    if (sort === "oldest") list = [...list].reverse();
    if (sort === "price") list = [...list].sort((a, b) => (b.market ?? -1) - (a.market ?? -1));
    return list;
  }, [results, setFilter, sort]);

  const loaded = results?.length ?? 0;

  return (
    <>
      <h1>Find cards</h1>
      <form onSubmit={run} className="row" role="search">
        <label className="grow">
          <span className="sr-only">Card name</span>
          <input className="input" type="search" placeholder="e.g. Charizard, Dark Charizard, Pikachu 25" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        </label>
        <button className="btn" disabled={busy || q.trim().length < 2}>{busy && !loaded ? "…" : "Search"}</button>
      </form>
      <p className="tiny muted">Finds the name anywhere, so "charizard" includes Dark, Radiant and Mega Charizard. Add the card number to narrow it, like "charizard 4/102".</p>
      <ErrorBox message={error} />

      {results && results.length === 0 && <div className="empty">No cards found for "{term}". Check the spelling or try fewer words.</div>}

      {results && results.length > 0 && (
        <>
          <div className="between" style={{ flexWrap: "wrap" }}>
            <span className="small"><b>{hasMore && total <= loaded ? `${loaded}+` : total.toLocaleString()}</b> cards found{hasMore ? ` · showing ${loaded}` : ""}</span>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <label><span className="sr-only">Set</span>
                <select className="select" style={{ minHeight: 40, padding: "6px 10px" }} value={setFilter} onChange={(e) => setSetFilter(e.target.value)}>
                  <option value="">All sets ({sets.length})</option>
                  {sets.map(([s, n]) => <option key={s} value={s}>{s} ({n})</option>)}
                </select>
              </label>
              <label><span className="sr-only">Sort</span>
                <select className="select" style={{ minHeight: 40, padding: "6px 10px" }} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
                  <option value="newest">Newest sets first</option>
                  <option value="oldest">Oldest sets first</option>
                  <option value="price">Highest value</option>
                </select>
              </label>
            </div>
          </div>
          {setFilter && hasMore && <p className="tiny muted">The set filter covers loaded cards. Load more to see older sets.</p>}
          <p className="tiny muted">Prices are estimates from recent TCGplayer market data, for Near Mint copies.</p>
          <div className="card-grid">{shown.map((c) => <CardTile key={c.id} card={c} market={c.market} />)}</div>
          {hasMore && (
            <button className="btn ghost block" disabled={busy} onClick={more}>
              {busy ? "Loading…" : total > loaded ? `Load more (${(total - loaded).toLocaleString()} left)` : "Load more"}
            </button>
          )}
        </>
      )}
    </>
  );
}
