import { useEffect, useState, type FormEvent } from "react";
import { BlockedList, DeleteAccount } from "../components/Safety";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { COUNTIES, SPOT_KIND, type County, type Spot } from "../lib/types";
import { ErrorBox } from "../components/ui";
import { useTour } from "../components/Tour";
import { AgreementRecord } from "../components/Agreement";
import { Reviews } from "./Trader";
import { PreferencesEditor } from "../components/Preferences";
import { cleanUsername, friendlyError, USERNAME_RE } from "../lib/friends";

export default function Profile() {
  const { profile, refreshProfile, session } = useAuth();
  const { openTour } = useTour();
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [town, setTown] = useState("");
  const [county, setCounty] = useState<County | "">("");
  const [prefSpot, setPrefSpot] = useState("");
  const [spots, setSpots] = useState<Spot[]>([]);
  const [age, setAge] = useState<"" | "adult" | "minor">("");
  const [guardian, setGuardian] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.from("meetup_spots").select("id, name, kind, address, town, county, phone, hours_note").order("county").order("town")
      .then(({ data }) => setSpots((data ?? []) as Spot[]));
  }, []);

  useEffect(() => {
    if (window.location.hash === "#prefs") setTimeout(() => document.getElementById("prefs")?.scrollIntoView({ behavior: "smooth" }), 300);
  }, []);

  useEffect(() => {
    if (!profile) return;
    setName(profile.display_name); setUsername(profile.username); setTown(profile.town ?? ""); setCounty(profile.county ?? ""); setPrefSpot(profile.preferred_spot_id ?? "");
    setAge(profile.is_adult ? "adult" : profile.guardian_consent ? "minor" : "");
    setGuardian(profile.guardian_consent);
  }, [profile]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!profile) return;
    const u = cleanUsername(username);
    if (!USERNAME_RE.test(u)) { setError("Usernames are 3 to 20 letters, numbers or underscores."); return; }
    setBusy(true); setError(null); setSaved(false);
    const { error } = await supabase.from("profiles").update({
      username: u, display_name: name.trim(), town: town.trim() || null, county: county || null, preferred_spot_id: prefSpot || null,
      is_adult: age === "adult", guardian_consent: age === "minor" && guardian,
    }).eq("id", profile.id);
    if (error) setError(friendlyError(error.message)); else { await refreshProfile(); setSaved(true); }
    setBusy(false);
  }

  if (!profile) return null;

  return (
    <>
      <h1>Profile</h1>
      <div className="split">
      <form className="card stack" onSubmit={save}>
        <label className="field"><span>Trader name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={40} />
        </label>
        <label className="field"><span>Username (friends add you with this)</span>
          <input className="input" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} required minLength={3} maxLength={21}
            autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="e.g. misty_cerulean" />
        </label>
        <div className="row" style={{ alignItems: "flex-start" }}>
          <label className="field grow"><span>Town</span>
            <input className="input" value={town} onChange={(e) => setTown(e.target.value)} maxLength={40} placeholder="e.g. Newark" />
          </label>
          <label className="field grow"><span>County</span>
            <select className="select" value={county} onChange={(e) => setCounty(e.target.value as County)}>
              <option value="">Choose…</option>
              {COUNTIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        </div>
        <p className="tiny muted">Only your town is shown to other traders. Never put your street address here.</p>

        <label className="field"><span>Preferred meetup spot</span>
          <select className="select" value={prefSpot} onChange={(e) => setPrefSpot(e.target.value)}>
            <option value="">No preference</option>
            {(["New Castle", "Kent", "Sussex"] as const).map((c) => {
              const list = spots.filter((s) => s.county === c);
              return list.length ? <optgroup key={c} label={`${c} County`}>{list.map((s) => <option key={s.id} value={s.id}>{s.name} · {SPOT_KIND[s.kind]} · {s.town}</option>)}</optgroup> : null;
            })}
          </select>
        </label>
        <p className="tiny muted">Suggested first when you set up a meetup. The other trader can suggest theirs too.</p>

        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 8 }}>
          <legend className="small bold muted" style={{ marginBottom: 8 }}>Age (private, never shown to others)</legend>
          <label className="row small"><input type="radio" name="age" checked={age === "adult"} onChange={() => setAge("adult")} /> I'm 18 or older</label>
          <label className="row small"><input type="radio" name="age" checked={age === "minor"} onChange={() => setAge("minor")} /> I'm under 18</label>
          {age === "minor" && (
            <label className="row small notice" style={{ alignItems: "flex-start" }}>
              <input type="checkbox" checked={guardian} onChange={(e) => setGuardian(e.target.checked)} style={{ marginTop: 3 }} />
              <span>My parent or guardian says it's OK for me to trade, and they'll come with me to every meetup.</span>
            </label>
          )}
        </fieldset>

        <ErrorBox message={error} />
        {saved && <p className="small" role="status" style={{ color: "var(--green)" }}>Saved.</p>}
        <button className="btn block" disabled={busy}>{busy ? "Saving…" : "Save profile"}</button>
      </form>

      <section className="card stack" id="prefs" style={{ scrollMarginTop: 72 }}>
        <h2>Favorites &amp; trade preferences</h2>
        <PreferencesEditor userId={profile.id} />
      </section>
      </div>

      <section className="stack">
        <h2>Your reviews</h2>
        <Reviews userId={profile.id} />
      </section>

      <EmailSwitch />

      <AgreementRecord />

      <BlockedList />

      <section className="card between">
        <div className="stack" style={{ gap: 2 }}>
          <span className="bold">New here or need a refresher?</span>
          <span className="small muted">A quick walk-through of how trading works.</span>
        </div>
        <button type="button" className="btn small ghost" onClick={openTour}>Take the app tour</button>
      </section>

      <div className="stack" style={{ alignItems: "center" }}>
        <span className="tiny muted">Signed in as {session?.user.email}</span>
        <button className="btn ghost small" onClick={() => supabase.auth.signOut()}>Sign out</button>
        <DeleteAccount />
      </div>
    </>
  );
}

/** On/off for trade emails (new offers, accepted, meetup set, and so on). */
function EmailSwitch() {
  const { profile, refreshProfile } = useAuth();
  const [on, setOn] = useState(profile?.email_trades ?? true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setOn(profile?.email_trades ?? true); }, [profile?.email_trades]);
  if (!profile) return null;
  async function flip() {
    const next = !on;
    setOn(next); setBusy(true); setErr(null);
    const { error } = await supabase.from("profiles").update({ email_trades: next }).eq("id", profile!.id);
    setBusy(false);
    if (error) { setOn(!next); setErr("Couldn't save that. Try again."); return; }
    refreshProfile();
  }
  return (
    <section className="card stack" style={{ gap: 8 }}>
      <div className="between">
        <div className="stack" style={{ gap: 2 }}>
          <span className="bold" id="email-switch-label">Email me about trades</span>
          <span className="small muted">New offers, accepted or declined trades, and meetup plans. Sent to the email you sign in with.</span>
        </div>
        <button type="button" role="switch" aria-checked={on} aria-labelledby="email-switch-label" className="switch" onClick={flip} disabled={busy}>
          <span className="switch-knob" aria-hidden="true" />
        </button>
      </div>
      <ErrorBox message={err} />
    </section>
  );
}
