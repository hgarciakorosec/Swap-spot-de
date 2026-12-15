import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import type { Card } from "../lib/types";
import { CardTile, ErrorBox } from "../components/ui";

type Result = Card & { market: number | null };
type Answer = { cards: Result[]; total: number; page: number; pageSize: number; source: string; illustrator?: string | null };
/** artist: show one illustrator's cards. mode "name": the words are a card name even if they match an illustrator. */
type Opts = { artist?: string; mode?: "name" };
type SortBy = "newest" | "oldest" | "price";

/** The last results, kept so Back from a card returns to the same list instead of searching again. */
type Saved = {
  key: string; at: number; q: string; opts: Opts; term: string; illustrator: string | null;
  results: Result[]; total: number; page: number; hasMore: boolean; setFilter: string; sort: SortBy; scroll: number;
};
const STORE = "swapspot-last-search";
const KEEP_MS = 30 * 60 * 1000;
let memo: Saved | null = null;
function readSaved(key: string): Saved | null {
  let s = memo;
  if (!s) { try { const raw = sessionStorage.getItem(STORE); s = raw ? JSON.parse(raw) as Saved : null; } catch { s = null; } }
  return s && s.key === key && Date.now() - s.at < KEEP_MS ? s : null;
}
function writeSaved(s: Saved) {
  memo = s;
  try { sessionStorage.setItem(STORE, JSON.stringify(s)); } catch { /* storage full or blocked: memory copy still works */ }
}

export default function Search() {
  const [params, setParams] = useSearchParams();
  const [saved] = useState(() => readSaved(params.toString()));
  const [q, setQ] = useState(saved?.q ?? params.get("q") ?? params.get("artist") ?? "");
  const [opts, setOpts] = useState<Opts>(saved?.opts ?? {});
  const lastKey = useRef(saved?.key ?? "");
  const [illustrator, setIllustrator] = useState<string | null>(saved?.illustrator ?? null);
  const [term, setTerm] = useState(saved?.term ?? "");
  const [results, setResults] = useState<Result[] | null>(saved?.results ?? null);
  const [total, setTotal] = useState(saved?.total ?? 0);
  const [page, setPage] = useState(saved?.page ?? 1);
  const [hasMore, setHasMore] = useState(saved?.hasMore ?? false);
  const [setFilter, setSetFilter] = useState(saved?.setFilter ?? "");
  const [sort, setSort] = useState<SortBy>(saved?.sort ?? "newest");
  const scrollY = useRef(saved?.scroll ?? 0);

  // Coming back to the same search: put the page back where it was (after the app's own scroll-to-top)
  useEffect(() => {
    if (!saved?.scroll) return;
    const t = window.setTimeout(() => window.scrollTo(0, saved.scroll), 30);
    return () => window.clearTimeout(t);
  }, [saved]);

  // Remember how far down the list the reader was
  useEffect(() => {
    const onScroll = () => { scrollY.current = window.scrollY; };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Keep the latest results, filters and scroll so Back can restore them
  const snapshot = useRef<Omit<Saved, "scroll" | "at"> | null>(null);
  useEffect(() => {
    if (!results || !lastKey.current) { snapshot.current = null; return; }
    snapshot.current = { key: lastKey.current, q, opts, term, illustrator, results, total, page, hasMore, setFilter, sort };
    writeSaved({ ...snapshot.current, scroll: scrollY.current, at: Date.now() });
  }, [results, total, page, hasMore, setFilter, sort, illustrator, term]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => {
    if (snapshot.current) writeSaved({ ...snapshot.current, scroll: scrollY.current, at: Date.now() });
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function fetchPage(t: string, p: number, o: Opts = opts): Promise<Answer | null> {
    const { data, error } = await supabase.functions.invoke("card-search", { body: { q: t, page: p, ...o } });
    if (error) { setError("Card search isn't working right now. Try again in a minute."); return null; }
    return data as Answer;
  }

  async function run(e?: FormEvent, o: Opts = {}, text = q) {
    e?.preventDefault();
    const t = text.trim();
    if (t.length < 2) return;
    setBusy(true); setError(null); setSetFilter(""); setOpts(o);
    const next: Record<string, string> = o.artist ? { artist: o.artist } : o.mode ? { q: t, mode: o.mode } : { q: t };
    lastKey.current = new URLSearchParams(next).toString();
    setParams(next, { replace: true });
    const a = await fetchPage(t, 1, o);
    if (a) {
      setTerm(t); setResults(a.cards); setPage(1); setIllustrator(a.illustrator ?? null);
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

  // Run a search from a link: ?q=... or ?artist=... (tapped "Illustrated by")
  useEffect(() => {
    if (params.toString() === lastKey.current) return; // our own search already ran
    const artist = params.get("artist");
    if (artist) setQ(artist); else if (params.get("q")) setQ(params.get("q")!);
    if (artist) run(undefined, { artist }, artist);
    else if (params.get("q")) run(undefined, params.get("mode") === "name" ? { mode: "name" } : {});
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps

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
      <form onSubmit={(e) => run(e)} className="row" role="search">
        <label className="grow">
          <span className="sr-only">Pokémon, card name or illustrator</span>
          <input className="input" type="search" placeholder="Pokémon, card or illustrator" value={q} onChange={(e) => setQ(e.target.value)} autoFocus={!saved} />
        </label>
        <button className="btn" disabled={busy || q.trim().length < 2}>{busy && !loaded ? "…" : "Search"}</button>
      </form>
      <p className="tiny muted">Type a Pokémon or card name ("charizard" also finds Dark, Radiant and Mega Charizard), add a number to narrow it ("charizard 4/102"), or type an illustrator ("Arita") to see the cards they drew.</p>
      <ErrorBox message={error} />

      {results && results.length === 0 && <div className="empty">No cards found for "{term}". Check the spelling or try fewer words.</div>}

      {results && illustrator && (
        <div className="card stack" style={{ gap: 4 }}>
          <span className="tiny muted">Cards illustrated by</span>
          <span className="bold" style={{ fontSize: 20 }}>{illustrator}</span>
          {!opts.artist && (
            <button type="button" className="linkbtn small" style={{ alignSelf: "flex-start", padding: "8px 0" }} onClick={() => run(undefined, { mode: "name" }, term)}>
              Looking for a card named "{term}"? Search card names
            </button>
          )}
        </div>
      )}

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
