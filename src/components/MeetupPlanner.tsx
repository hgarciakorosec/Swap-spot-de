import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { SPOT_KIND, type Spot } from "../lib/types";
import { ErrorBox } from "./ui";

type Props = {
  tradeId: string; meId: string; otherId: string; otherName: string;
  suggestedSpotId: string | null; suggestedAt: string | null; suggestedBy: string | null;
  onChange: () => void;
};

const SPOT_COLS = "id, name, kind, address, town, county, phone, hours_note";

function nextSaturday2pm() {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T14:00`;
}
const fmt = (iso: string) => new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** After the cards are agreed: each trader's preferred spot, a suggestion, and the other's confirmation. */
export function MeetupPlanner({ tradeId, meId, otherId, otherName, suggestedSpotId, suggestedAt, suggestedBy, onChange }: Props) {
  const [spots, setSpots] = useState<Spot[]>([]);
  const [myPref, setMyPref] = useState<string | null>(null);
  const [theirPref, setTheirPref] = useState<string | null>(null);
  const [spot, setSpot] = useState("");
  const [when, setWhen] = useState(nextSaturday2pm());
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const [{ data: sp }, { data: ps }] = await Promise.all([
        supabase.from("meetup_spots").select(SPOT_COLS).order("county").order("town"),
        supabase.from("profiles").select("id, preferred_spot_id").in("id", [meId, otherId]),
      ]);
      setSpots((sp ?? []) as Spot[]);
      const mine = ps?.find((p) => p.id === meId)?.preferred_spot_id ?? null;
      const theirs = ps?.find((p) => p.id === otherId)?.preferred_spot_id ?? null;
      setMyPref(mine); setTheirPref(theirs);
      setSpot((s) => s || mine || theirs || "");
    })();
  }, [meId, otherId]);

  const byId = new Map(spots.map((s) => [s.id, s]));
  const label = (id: string | null) => (id && byId.get(id) ? `${byId.get(id)!.name} · ${byId.get(id)!.town}` : null);
  const suggestion = suggestedSpotId && suggestedAt ? byId.get(suggestedSpotId) : null;
  const theySuggested = !!suggestion && suggestedBy === otherId;
  const iSuggested = !!suggestion && suggestedBy === meId;
  const showForm = !suggestion || editing;

  async function run(fn: string, args: Record<string, unknown>) {
    setBusy(true); setError(null);
    const { error } = await supabase.rpc(fn, args);
    if (error) setError(error.message); else { setEditing(false); onChange(); }
    setBusy(false);
  }

  return (
    <section className="card stack">
      <h2>Set up the meetup</h2>
      <p className="small muted">You both agreed on the cards. Now pick an approved public spot and a time that works for both of you.</p>

      <div className="stack" style={{ gap: 6 }}>
        <div className="between small"><span className="muted">Your preferred spot</span><b className="ellipsis" style={{ textAlign: "right" }}>{label(myPref) ?? "Not set"}</b></div>
        <div className="between small"><span className="muted">{otherName}'s preferred spot</span><b className="ellipsis" style={{ textAlign: "right" }}>{label(theirPref) ?? "Not set"}</b></div>
      </div>

      {suggestion && !editing && (
        <div className="stack" style={{ gap: 8, padding: 12, borderRadius: 12, background: theySuggested ? "var(--amber-bg)" : "var(--bg)" }}>
          <span className="small bold">{theySuggested ? `${otherName} suggested` : "You suggested"}</span>
          <span className="bold">{suggestion.name}</span>
          <span className="small muted">{SPOT_KIND[suggestion.kind]} · {suggestion.address}</span>
          <span className="small">{fmt(suggestedAt!)}</span>
          {theySuggested && (
            <div className="row" style={{ flexWrap: "wrap" }}>
              <button className="btn small" disabled={busy} onClick={() => run("confirm_meetup", { p_trade: tradeId })}>Confirm this meetup</button>
              <button className="btn small ghost" disabled={busy} onClick={() => { setSpot(suggestedSpotId!); setEditing(true); }}>Suggest something else</button>
            </div>
          )}
          {iSuggested && (
            <div className="row" style={{ flexWrap: "wrap" }}>
              <span className="small muted grow">Waiting for {otherName} to confirm.</span>
              <button className="linkbtn small" onClick={() => setEditing(true)}>Change it</button>
            </div>
          )}
        </div>
      )}

      {showForm && (
        <div className="stack" style={{ gap: 10 }}>
          {(myPref || theirPref) && (
            <div className="chips">
              {myPref && <button type="button" className="chip" aria-pressed={spot === myPref} onClick={() => setSpot(myPref)}>Your spot</button>}
              {theirPref && theirPref !== myPref && <button type="button" className="chip" aria-pressed={spot === theirPref} onClick={() => setSpot(theirPref)}>{otherName}'s spot</button>}
            </div>
          )}
          <label className="field"><span>Meetup spot</span>
            <select className="select" value={spot} onChange={(e) => setSpot(e.target.value)}>
              <option value="">Choose a spot…</option>
              {(["New Castle", "Kent", "Sussex"] as const).map((c) => {
                const list = spots.filter((s) => s.county === c);
                return list.length ? <optgroup key={c} label={`${c} County`}>{list.map((s) => <option key={s.id} value={s.id}>{s.name} · {SPOT_KIND[s.kind]} · {s.town}</option>)}</optgroup> : null;
              })}
            </select>
          </label>
          <label className="field"><span>Day and time</span>
            <input className="input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
          </label>
          <p className="tiny muted">Meet during the spot's open hours and stay inside.</p>
          <div className="row">
            <button className="btn grow" disabled={busy || !spot || !when}
              onClick={() => run("suggest_meetup", { p_trade: tradeId, p_spot: spot, p_at: new Date(when).toISOString() })}>
              {theySuggested ? "Send new suggestion" : "Suggest this meetup"}
            </button>
            {editing && <button className="btn ghost" onClick={() => setEditing(false)}>Back</button>}
          </div>
        </div>
      )}
      <ErrorBox message={error} />
    </section>
  );
}
