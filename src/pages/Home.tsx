import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Feed } from "../components/Feed";
import { supabase } from "../lib/supabase";
import { profileReady, useAuth } from "../lib/auth";
import { loadUpcomingEvents, type LocalEvent } from "../lib/events";
import { EventCard } from "../components/EventCard";
import { Avatar, Loading } from "../components/ui";

type Match = {
  user_id: string; display_name: string; town: string | null;
  they_have_my_wants: number; i_have_their_wants: number; they_have_my_prefs: number; i_have_their_prefs: number;
};
const isTwoWay = (m: Match) => m.they_have_my_wants + m.they_have_my_prefs > 0 && m.i_have_their_wants + m.i_have_their_prefs > 0;
function summary(m: Match) {
  const get = [m.they_have_my_wants && `${m.they_have_my_wants} of your wants`, m.they_have_my_prefs && `${m.they_have_my_prefs} that fit your favorites`].filter(Boolean).join(" + ");
  const give = [m.i_have_their_wants && `${m.i_have_their_wants} of their wants`, m.i_have_their_prefs && `${m.i_have_their_prefs} that fit their favorites`].filter(Boolean).join(" + ");
  return [get && `Has ${get}`, give && `you have ${give}`].filter(Boolean).join(" · ");
}

export default function Home() {
  const { profile } = useAuth();
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [events, setEvents] = useState<LocalEvent[] | null>(null);
  const [params, setParams] = useSearchParams();
  const feed = (["haves", "wants"].includes(params.get("feed") ?? "") ? params.get("feed") : "matches") as "matches" | "haves" | "wants";
  const setFeed = (f: string) => setParams(f === "matches" ? {} : { feed: f }, { replace: true });

  useEffect(() => {
    if (!profile) return;
    supabase.rpc("find_matches").then(({ data }) => setMatches((data as Match[]) ?? []));
  }, [profile]);

  useEffect(() => { loadUpcomingEvents(3).then(setEvents).catch(() => setEvents([])); }, []);

  const both = matches?.filter(isTwoWay).length ?? 0;

  return (
    <>
      {profile && !profileReady(profile) && (
        <Link to="/profile" className="notice">Finish your profile and confirm your age before you can trade. Tap here.</Link>
      )}

      <div className="hero">
        {both > 0 && <span className="pill gold" style={{ alignSelf: "flex-start" }}>{both} TWO-WAY MATCH{both > 1 ? "ES" : ""}</span>}
        <h1 style={{ fontSize: 22, fontWeight: 600, lineHeight: 1.2 }}>
          {profile ? `Hi ${profile.display_name.split(" ")[0]}.` : "Hi."} {matches?.length ? "Traders near you have cards you want." : "Add cards to start matching."}
        </h1>
        <p className="sub">Add what you have and what you want. We'll find traders who fit both ways.</p>
        <Link to="/profile#prefs" className="small bold" style={{ color: "var(--gold)" }}>Pick your favorite Pokémon, illustrators and sets</Link>
      </div>

      <div className="seg" role="tablist" aria-label="Feed">
        <button role="tab" aria-selected={feed === "matches"} onClick={() => setFeed("matches")}>Matches</button>
        <button role="tab" aria-selected={feed === "haves"} onClick={() => setFeed("haves")}>New haves</button>
        <button role="tab" aria-selected={feed === "wants"} onClick={() => setFeed("wants")}>New wants</button>
      </div>

      {feed !== "matches" && profile && <Feed kind={feed} me={profile.id} />}

      {feed === "matches" && <section className="stack">
        {matches === null ? <Loading /> : matches.length === 0 ? (
          <div className="empty">
            No matches yet. Add a few cards you have and cards you want.
            <Link to="/search" className="btn small">Find cards</Link>
          </div>
        ) : <div className="list-grid">{matches.map((m) => {
          const fair = isTwoWay(m);
          return (
            <Link key={m.user_id} to={`/trade/new/${m.user_id}`} className="card row" style={{ color: "var(--ink)" }}>
              <Avatar name={m.display_name} id={m.user_id} />
              <div className="grow stack" style={{ gap: 3 }}>
                <span className="bold">{m.display_name}</span>
                <span className="small muted">{summary(m)}</span>
                {m.town && <span className="tiny muted">{m.town}</span>}
              </div>
              <span className={`pill ${fair ? "green" : "amber"}`}>{fair ? "Two-way" : "One-way"}</span>
            </Link>
          );
        })}</div>}
      </section>}

      <section className="stack">
        <div className="between"><h2>Upcoming local events</h2><Link to="/events" className="small bold">See all</Link></div>
        {events === null ? <Loading /> : events.length === 0 ? (
          <p className="small muted">No events coming up. <Link to="/events">Suggest one</Link>.</p>
        ) : <div className="list-grid">{events.map((e) => <EventCard key={e.id} event={e} compact />)}</div>}
      </section>
    </>
  );
}
