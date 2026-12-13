import { useEffect, useMemo, useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import {
  emptyLookups, erasOf, loadIllustrators, loadLookups, loadPrefs, loadSets, loadSpecies, prefLabel,
  type CardSet, type Pref, type PrefLookups, type Species,
} from "../lib/prefs";
import { ErrorBox } from "./ui";

const MAX_FAVS = 10;

/** Lets a trader pick favorite Pokémon and illustrators, plus eras and sets they're open to. */
export function PreferencesEditor({ userId }: { userId: string }) {
  const [sets, setSets] = useState<CardSet[]>([]);
  const [species, setSpecies] = useState<Species[]>([]);
  const [artists, setArtists] = useState<string[]>([]);
  const [lk, setLk] = useState<PrefLookups>(emptyLookups);
  const [prefs, setPrefs] = useState<Pref[]>([]);
  const [pick, setPick] = useState("");
  const [mon, setMon] = useState("");
  const [artist, setArtist] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showAllEras, setShowAllEras] = useState(false);

  useEffect(() => {
    loadSets().then(setSets); loadSpecies().then(setSpecies); loadIllustrators().then(setArtists);
    loadLookups().then(setLk); loadPrefs(userId).then(setPrefs);
  }, [userId]);

  const eras = useMemo(() => erasOf(sets), [sets]);
  const byName = useMemo(() => new Map(species.map((s) => [s.name.toLowerCase(), s])), [species]);
  const artistByLower = useMemo(() => new Map(artists.map((a) => [a.toLowerCase(), a])), [artists]);
  const eraOn = (e: string) => prefs.some((p) => p.kind === "series" && p.value === e);
  const of = (k: Pref["kind"]) => prefs.filter((p) => p.kind === k);

  async function add(kind: Pref["kind"], value: string) {
    setError(null);
    if (prefs.some((p) => p.kind === kind && p.value.toLowerCase() === value.toLowerCase())) return;
    const { data, error } = await supabase.from("trade_preferences").insert({ user_id: userId, kind, value }).select("id, kind, value").single();
    if (error) setError(error.message); else setPrefs((p) => [...p, data as Pref]);
  }
  async function remove(p: Pref) {
    setError(null);
    const { error } = await supabase.from("trade_preferences").delete().eq("id", p.id);
    if (error) setError(error.message); else setPrefs((l) => l.filter((x) => x.id !== p.id));
  }
  function toggleEra(e: string) {
    const existing = prefs.find((p) => p.kind === "series" && p.value === e);
    if (existing) remove(existing); else add("series", e);
  }
  function addMon(e: FormEvent) {
    e.preventDefault();
    const s = byName.get(mon.trim().toLowerCase());
    if (!s) { setError("Pick a Pokémon from the list."); return; }
    add("pokemon", String(s.dex)); setMon("");
  }
  function addArtist(e: FormEvent) {
    e.preventDefault();
    const a = artistByLower.get(artist.trim().toLowerCase());
    if (!a) { setError("Pick an illustrator from the list. Names match how they're printed on cards."); return; }
    add("illustrator", a); setArtist("");
  }

  const Chips = ({ list }: { list: Pref[] }) => list.length === 0 ? null : (
    <div className="chips">
      {list.map((p) => (
        <button key={p.id} type="button" className="chip" aria-pressed="true" onClick={() => remove(p)} aria-label={`Remove ${prefLabel(p, lk)}`}>
          {prefLabel(p, lk).replace(/^Art by /, "")} ✕
        </button>
      ))}
    </div>
  );

  const visibleEras = showAllEras ? eras : eras.slice(0, 6);
  const mons = of("pokemon"), arts = of("illustrator"), chosenSets = of("set");

  return (
    <div className="stack" style={{ gap: 18 }}>
      <p className="small muted">
        Beyond your exact want list, what do you love collecting? Cards that fit any of these count as matches,
        get suggested in trades, and show on your profile.
      </p>

      <form className="stack" style={{ gap: 8 }} onSubmit={addMon}>
        <label className="field"><span>Favorite Pokémon</span>
          <div className="row">
            <input className="input grow" list="species-list" value={mon} onChange={(e) => setMon(e.target.value)}
              placeholder={species.length ? "Start typing, e.g. Eevee" : "Loading Pokémon…"} disabled={mons.length >= MAX_FAVS} />
            <button className="btn small" disabled={!mon.trim() || mons.length >= MAX_FAVS}>Add</button>
          </div>
        </label>
        <datalist id="species-list">{species.map((s) => <option key={s.dex} value={s.name} />)}</datalist>
        <Chips list={mons} />
        <span className="tiny muted">Counts every card of that Pokémon, including ex, V and Mega versions. Up to {MAX_FAVS}.</span>
      </form>

      <form className="stack" style={{ gap: 8 }} onSubmit={addArtist}>
        <label className="field"><span>Favorite card illustrators</span>
          <div className="row">
            <input className="input grow" list="artist-list" value={artist} onChange={(e) => setArtist(e.target.value)}
              placeholder={artists.length ? "e.g. Mitsuhiro Arita" : "Loading illustrators…"} disabled={arts.length >= MAX_FAVS} />
            <button className="btn small" disabled={!artist.trim() || arts.length >= MAX_FAVS}>Add</button>
          </div>
        </label>
        <datalist id="artist-list">{artists.map((a) => <option key={a} value={a} />)}</datalist>
        <Chips list={arts} />
        <span className="tiny muted">The name printed in small type at the bottom of the card. Up to {MAX_FAVS}.</span>
      </form>

      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 8 }}>
        <legend className="small bold muted" style={{ marginBottom: 8 }}>Eras</legend>
        {eras.length === 0 ? <p className="small muted">Loading eras…</p> : (
          <div className="chips">
            {visibleEras.map((e) => <button key={e} type="button" className="chip" aria-pressed={eraOn(e)} onClick={() => toggleEra(e)}>{e}</button>)}
            {eras.length > 6 && (
              <button type="button" className="linkbtn small" onClick={() => setShowAllEras(!showAllEras)}>
                {showAllEras ? "Fewer eras" : `All ${eras.length} eras`}
              </button>
            )}
          </div>
        )}
      </fieldset>

      <div className="stack" style={{ gap: 8 }}>
        <span className="small bold muted">Specific sets</span>
        <div className="row">
          <label className="grow"><span className="sr-only">Choose a set</span>
            <select className="select" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">Choose a set…</option>
              {eras.map((e) => (
                <optgroup key={e} label={e}>
                  {sets.filter((s) => s.series === e && !chosenSets.some((p) => p.value === s.id))
                    .map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <button type="button" className="btn small" disabled={!pick} onClick={() => { add("set", pick); setPick(""); }}>Add</button>
        </div>
        <Chips list={chosenSets} />
      </div>
      <ErrorBox message={error} />
    </div>
  );
}

/** Read-only pills of a trader's favorites and preferences. */
export function PreferencePills({ userId, empty }: { userId: string; empty?: string }) {
  const [prefs, setPrefs] = useState<Pref[] | null>(null);
  const [lk, setLk] = useState<PrefLookups>(emptyLookups);
  useEffect(() => { loadPrefs(userId).then(setPrefs); loadLookups().then(setLk); }, [userId]);
  if (!prefs) return null;
  if (!prefs.length) return empty ? <p className="small muted">{empty}</p> : null;
  const order: Pref["kind"][] = ["pokemon", "illustrator", "set", "series"];
  const sorted = [...prefs].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  const cls = (k: Pref["kind"]) => (k === "pokemon" ? "gold" : k === "illustrator" ? "green" : "blue");
  return <div className="chips">{sorted.map((p) => <span key={p.id} className={`pill ${cls(p.kind)}`}>{prefLabel(p, lk)}</span>)}</div>;
}
