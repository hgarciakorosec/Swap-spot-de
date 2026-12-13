import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { erasOf, loadPrefs, loadSets, prefLabel, type CardSet, type Pref } from "../lib/prefs";
import { ErrorBox } from "./ui";

/** Lets a trader pick eras and specific sets they're open to receiving. */
export function PreferencesEditor({ userId }: { userId: string }) {
  const [sets, setSets] = useState<CardSet[]>([]);
  const [prefs, setPrefs] = useState<Pref[]>([]);
  const [pick, setPick] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showAllEras, setShowAllEras] = useState(false);

  useEffect(() => { loadSets().then(setSets); loadPrefs(userId).then(setPrefs); }, [userId]);

  const eras = useMemo(() => erasOf(sets), [sets]);
  const byId = useMemo(() => new Map(sets.map((s) => [s.id, s])), [sets]);
  const eraOn = (e: string) => prefs.some((p) => p.kind === "series" && p.value === e);
  const chosenSets = prefs.filter((p) => p.kind === "set");

  async function add(kind: Pref["kind"], value: string) {
    setError(null);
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

  const visibleEras = showAllEras ? eras : eras.slice(0, 6);

  return (
    <div className="stack">
      <p className="small muted">
        Besides your exact want list, what are you open to? When someone has cards from these eras or sets,
        we'll count them as a match and suggest them in trades.
      </p>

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
        {chosenSets.length > 0 && (
          <div className="chips">
            {chosenSets.map((p) => (
              <button key={p.id} type="button" className="chip" aria-pressed="true" onClick={() => remove(p)} aria-label={`Remove ${prefLabel(p, byId)}`}>
                {prefLabel(p, byId)} ✕
              </button>
            ))}
          </div>
        )}
      </div>
      <ErrorBox message={error} />
    </div>
  );
}

/** Read-only pills of a trader's preferences. */
export function PreferencePills({ userId, empty }: { userId: string; empty?: string }) {
  const [prefs, setPrefs] = useState<Pref[] | null>(null);
  const [byId, setById] = useState<Map<string, CardSet>>(new Map());
  useEffect(() => {
    loadPrefs(userId).then(setPrefs);
    loadSets().then((s) => setById(new Map(s.map((x) => [x.id, x]))));
  }, [userId]);
  if (!prefs) return null;
  if (!prefs.length) return empty ? <p className="small muted">{empty}</p> : null;
  return <div className="chips">{prefs.map((p) => <span key={p.id} className="pill blue">{prefLabel(p, byId)}</span>)}</div>;
}
