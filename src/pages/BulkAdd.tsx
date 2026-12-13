import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { CONDITIONS, CONDITION_NAMES, money, type Card, type Condition } from "../lib/types";
import { erasOf, loadSets, type CardSet } from "../lib/prefs";
import { loadPrintingPrices, type Finish } from "../lib/printing";
import { ErrorBox, Loading } from "../components/ui";

type Collection = { id: string; name: string; description: string | null; card_ids: string[] };
type Row = Card & { market: number | null };
type Mode = "wants" | "haves";

export default function BulkAdd() {
  const { profile } = useAuth();
  const [params, setParams] = useSearchParams();
  const mode: Mode = params.get("to") === "haves" ? "haves" : "wants";
  const [source, setSource] = useState<"collection" | "set">(params.get("set") ? "set" : "collection");
  const [collections, setCollections] = useState<Collection[]>([]);
  const [sets, setSets] = useState<CardSet[]>([]);
  const [pick, setPick] = useState(params.get("collection") ?? params.get("set") ?? "");
  const [cards, setCards] = useState<Row[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [already, setAlready] = useState<Set<string>>(new Set());
  const [cond, setCond] = useState<Condition>("NM");
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.from("card_collections").select("id, name, description, card_ids").order("sort")
      .then(({ data }) => setCollections((data ?? []) as Collection[]));
    loadSets().then(setSets);
  }, []);

  // What's already in this list, so it isn't added twice
  useEffect(() => {
    if (!profile) return;
    supabase.from(mode).select("card_id").eq("user_id", profile.id)
      .then(({ data }) => setAlready(new Set((data ?? []).map((r: { card_id: string }) => r.card_id))));
  }, [profile, mode, done]);

  async function load(src: "collection" | "set", id: string) {
    if (!id) return;
    setLoading(true); setError(null); setDone(null); setCards(null); setSel(new Set()); setFilter("");
    setParams((p) => { const n = new URLSearchParams(p); n.delete("collection"); n.delete("set"); n.set(src, id); return n; }, { replace: true });
    const body = src === "set" ? { setId: id } : { ids: collections.find((c) => c.id === id)?.card_ids ?? [] };
    const { data, error } = await supabase.functions.invoke("set-cards", { body });
    if (error || !data?.cards) setError("Couldn't load those cards right now. Try again in a minute.");
    else setCards(data.cards as Row[]);
    setLoading(false);
  }

  // Load straight from a shared link once collections are known
  useEffect(() => {
    if (pick && !cards && !loading && (source === "set" || collections.length)) load(source, pick);
  }, [collections.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return (cards ?? []).filter((c) => !f || c.name.toLowerCase().includes(f) || c.number.toLowerCase() === f);
  }, [cards, filter]);
  const addable = shown.filter((c) => !already.has(c.id));
  const selectedCount = [...sel].filter((id) => !already.has(id)).length;

  function toggle(id: string) {
    if (already.has(id)) return;
    const n = new Set(sel); if (n.has(id)) n.delete(id); else n.add(id); setSel(n);
  }

  async function add() {
    if (!profile) return;
    const ids = [...sel].filter((id) => !already.has(id));
    if (!ids.length) return;
    setBusy(true); setError(null);
    let rows: Record<string, unknown>[];
    if (mode === "wants") {
      rows = ids.map((card_id) => ({ user_id: profile.id, card_id, min_condition: "LP" }));
    } else {
      // Use the card's only finish when it has one (most promos are holo)
      const pp = await loadPrintingPrices(ids);
      rows = ids.map((card_id) => {
        const finishes = [...new Set((pp.get(card_id) ?? []).map((p) => p.finish))] as Finish[];
        return { user_id: profile.id, card_id, condition: cond, finish: finishes.length === 1 ? finishes[0] : finishes.includes("holo") ? "holo" : "normal" };
      });
    }
    for (let i = 0; i < rows.length; i += 100) {
      const { error } = await supabase.from(mode).insert(rows.slice(i, i + 100));
      if (error) { setError(error.message); setBusy(false); return; }
    }
    setDone(`Added ${ids.length} card${ids.length === 1 ? "" : "s"} to your ${mode}.`);
    setSel(new Set());
    setBusy(false);
  }

  const eras = erasOf(sets);

  return (
    <>
      <div className="between" style={{ flexWrap: "wrap" }}>
        <h1>Bulk add</h1>
        <Link to={`/binder${mode === "wants" ? "?tab=wants" : ""}`} className="small bold">Back to binder</Link>
      </div>

      <div className="seg" role="tablist" aria-label="Add to">
        <button role="tab" aria-selected={mode === "wants"} onClick={() => setParams((p) => { const n = new URLSearchParams(p); n.set("to", "wants"); return n; }, { replace: true })}>Add to my wants</button>
        <button role="tab" aria-selected={mode === "haves"} onClick={() => setParams((p) => { const n = new URLSearchParams(p); n.set("to", "haves"); return n; }, { replace: true })}>Add to my haves</button>
      </div>

      <div className="card stack">
        <div className="seg" role="tablist" aria-label="Pick cards from">
          <button role="tab" aria-selected={source === "collection"} onClick={() => { setSource("collection"); setPick(""); setCards(null); }}>Collections</button>
          <button role="tab" aria-selected={source === "set"} onClick={() => { setSource("set"); setPick(""); setCards(null); }}>A whole set</button>
        </div>
        {source === "collection" ? (
          <div className="list-grid">
            {collections.map((c) => (
              <button key={c.id} type="button" className="select-item" aria-pressed={pick === c.id} onClick={() => { setPick(c.id); load("collection", c.id); }}>
                <span className="grow stack" style={{ gap: 2 }}>
                  <span className="bold">{c.name}</span>
                  {c.description && <span className="small muted">{c.description}</span>}
                </span>
                <span className="pill gray">{c.card_ids.length}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="row">
            <label className="grow"><span className="sr-only">Set</span>
              <select className="select" value={pick} onChange={(e) => { setPick(e.target.value); load("set", e.target.value); }}>
                <option value="">Choose a set…</option>
                {eras.map((e) => (
                  <optgroup key={e} label={e}>
                    {sets.filter((s) => s.series === e).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>

      {loading && <Loading />}
      <ErrorBox message={error} />
      {done && <p className="small" role="status" style={{ color: "var(--green)" }}>{done} <Link to={`/binder${mode === "wants" ? "?tab=wants" : ""}`}>See your binder</Link></p>}

      {cards && (
        <>
          <div className="between" style={{ flexWrap: "wrap" }}>
            <span className="small"><b>{cards.length}</b> cards · {cards.filter((c) => already.has(c.id)).length} already in your {mode}</span>
            <div className="row" style={{ gap: 6 }}>
              <button className="btn small ghost" onClick={() => setSel(new Set(addable.map((c) => c.id)))} disabled={!addable.length}>Select all{filter ? " shown" : ""}</button>
              <button className="btn small ghost" onClick={() => setSel(new Set())} disabled={!sel.size}>Clear</button>
            </div>
          </div>
          {cards.length > 12 && (
            <label><span className="sr-only">Filter these cards</span>
              <input className="input" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by name or number" />
            </label>
          )}
          {mode === "haves" && (
            <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="small bold muted" style={{ marginBottom: 8 }}>Condition for these cards</legend>
              <div className="seg">{CONDITIONS.map((c) => <button key={c} type="button" aria-pressed={cond === c} onClick={() => setCond(c)} title={CONDITION_NAMES[c]}>{c}</button>)}</div>
            </fieldset>
          )}
          {mode === "wants" && <p className="tiny muted">Added as "any printing" in Lightly Played or better. You can narrow any card from its page later.</p>}

          <div className="card-grid">
            {shown.map((c) => {
              const owned = already.has(c.id);
              const on = sel.has(c.id);
              return (
                <button key={c.id} type="button" className="bulk-tile" aria-pressed={on} disabled={owned} onClick={() => toggle(c.id)}
                  aria-label={`${c.name}, ${c.set_name} ${c.number}${owned ? `, already in your ${mode}` : on ? ", selected" : ""}`}>
                  <span className="bulk-img">
                    {c.image_small ? <img src={c.image_small} alt="" loading="lazy" /> : null}
                    <span className="bulk-check" aria-hidden="true">{(on || owned) && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.2"><path d="m5 12 5 5 9-10" /></svg>}</span>
                    {owned && <span className="bulk-owned">In your {mode}</span>}
                  </span>
                  <span className="bold small" style={{ lineHeight: 1.2 }}>{c.name}</span>
                  <span className="tiny muted">{c.set_name} · {c.number} · {money(c.market)}</span>
                </button>
              );
            })}
          </div>

          <div className="bulk-bar">
            <span className="small"><b>{selectedCount}</b> selected</span>
            <button className="btn" disabled={busy || !selectedCount} onClick={add}>
              {busy ? "Adding…" : `Add ${selectedCount || ""} to my ${mode}`}
            </button>
          </div>
        </>
      )}
    </>
  );
}
