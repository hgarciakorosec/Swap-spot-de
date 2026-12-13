import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { loadUpcomingEvents, type LocalEvent } from "../lib/events";
import { EventCard } from "../components/EventCard";
import { ErrorBox, Loading } from "../components/ui";

const TAGS: [string, string][] = [["pokemon", "Pokémon"], ["sports", "Sports cards"], ["tcg", "Other TCGs"], ["trade", "Trade night"]];

/** A date and time typed in the form are Delaware (Eastern) time. */
function easternIso(date: string, time: string) {
  const guess = new Date(`${date}T${time}:00Z`);
  const shown = new Date(guess.toLocaleString("en-US", { timeZone: "America/New_York" }));
  const utcShown = new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(guess.getTime() + (utcShown.getTime() - shown.getTime())).toISOString();
}

export default function Events() {
  const { profile } = useAuth();
  const [events, setEvents] = useState<LocalEvent[] | null>(null);
  const [mine, setMine] = useState<LocalEvent[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const load = () => {
    loadUpcomingEvents().then(setEvents).catch((e) => setErr(e.message));
    if (profile) supabase.from("events").select("*").eq("submitted_by", profile.id).neq("status", "approved")
      .gte("starts_at", new Date().toISOString()).order("starts_at").then(({ data }) => setMine((data ?? []) as LocalEvent[]));
  };
  useEffect(load, [profile]);

  return (
    <>
      <div className="between"><h1 style={{ fontSize: 22, fontWeight: 600 }}>Local events</h1>
        {profile && !showForm && <button className="btn small" onClick={() => setShowForm(true)}>Suggest an event</button>}
      </div>
      <p className="small muted">Card shows, trade nights and tournaments around Delaware. Good places to finish a trade in person.</p>

      {showForm && <SuggestForm onDone={() => { setShowForm(false); load(); }} onCancel={() => setShowForm(false)} />}

      {mine.length > 0 && <section className="stack">
        <h2>Your suggestions</h2>
        <div className="list-grid">{mine.map((e) => <EventCard key={e.id} event={e} compact />)}</div>
      </section>}

      <section className="stack">
        {err ? <ErrorBox message={err} /> : events === null ? <Loading /> : events.length === 0 ? (
          <div className="empty">No upcoming events yet. Know of one? Suggest it.</div>
        ) : <div className="list-grid event-grid">{events.map((e) => <EventCard key={e.id} event={e} />)}</div>}
      </section>
    </>
  );
}

function SuggestForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [f, setF] = useState({ title: "", venue: "", address: "", town: "", date: "", start: "10:00", end: "", admission: "Free", details: "", link_url: "" });
  const [tags, setTags] = useState<string[]>(["pokemon"]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setErr(null);
    if (f.link_url && !/^https:\/\//.test(f.link_url)) return setErr("The link needs to start with https://");
    setBusy(true);
    const starts_at = easternIso(f.date, f.start);
    const ends_at = f.end ? easternIso(f.date, f.end) : null;
    const { error } = await supabase.from("events").insert({
      title: f.title.trim(), venue: f.venue.trim(), address: f.address.trim() || null, town: f.town.trim() || null,
      starts_at, ends_at, admission: f.admission.trim() || null, details: f.details.trim() || null,
      link_url: f.link_url.trim() || null, tags,
    });
    setBusy(false);
    if (error) return setErr(/check constraint/.test(error.message) ? "Please check the times (end after start) and lengths of the fields." : error.message);
    onDone();
  }

  return (
    <form className="card stack" onSubmit={submit}>
      <h2>Suggest an event</h2>
      <p className="small muted">We review events before they show up for everyone. Delaware events only.</p>
      <label className="field"><span>Event name</span><input className="input" required minLength={3} maxLength={120} value={f.title} onChange={set("title")} placeholder="Dover Card Show" /></label>
      <div className="row" style={{ alignItems: "flex-start" }}>
        <label className="field grow"><span>Place</span><input className="input" required maxLength={120} value={f.venue} onChange={set("venue")} placeholder="Fire hall, shop, library…" /></label>
        <label className="field grow"><span>Town</span><input className="input" maxLength={60} value={f.town} onChange={set("town")} /></label>
      </div>
      <label className="field"><span>Address</span><input className="input" maxLength={200} value={f.address} onChange={set("address")} /></label>
      <div className="row" style={{ alignItems: "flex-start" }}>
        <label className="field grow"><span>Date</span><input className="input" type="date" required value={f.date} min={new Date().toISOString().slice(0, 10)} onChange={set("date")} /></label>
        <label className="field grow"><span>Starts</span><input className="input" type="time" required value={f.start} onChange={set("start")} /></label>
        <label className="field grow"><span>Ends</span><input className="input" type="time" value={f.end} onChange={set("end")} /></label>
      </div>
      <label className="field"><span>Admission</span><input className="input" maxLength={60} value={f.admission} onChange={set("admission")} placeholder="Free, $5…" /></label>
      <div className="field"><span>What's there</span>
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>{TAGS.map(([k, label]) => (
          <button type="button" key={k} className="chip" aria-pressed={tags.includes(k)}
            onClick={() => setTags(tags.includes(k) ? tags.filter((t) => t !== k) : [...tags, k])}>{label}</button>
        ))}</div>
      </div>
      <label className="field"><span>Details</span><textarea className="textarea" rows={3} maxLength={1000} value={f.details} onChange={set("details")} placeholder="Vendors, tables, who to contact…" /></label>
      <label className="field"><span>Link (optional)</span><input className="input" type="url" maxLength={300} value={f.link_url} onChange={set("link_url")} placeholder="https://" /></label>
      {err && <ErrorBox message={err} />}
      <div className="row"><button className="btn" disabled={busy}>{busy ? "Sending…" : "Send for review"}</button>
        <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
