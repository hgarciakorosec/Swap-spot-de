import { useEffect, useState } from "react";
import { BlockButton, ReportButton } from "../components/Safety";
import { Link, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { Avatar, Loading } from "../components/ui";
import { PreferencePills } from "../components/Preferences";
import { FriendButton } from "../components/FriendButton";
import { FriendBinder } from "../components/FriendBinder";

type Review = { id: string; reviewer_id: string | null; rating: number; tags: string[]; comment: string | null; created_at: string; reviewer: { display_name: string } | null };
type Stats = { avg_rating: number | null; review_count: number; completed_trades: number };

export function Reviews({ userId }: { userId: string }) {
  const [rows, setRows] = useState<Review[] | null>(null);
  useEffect(() => {
    supabase.from("reviews").select("id, reviewer_id, rating, tags, comment, created_at, reviewer:profiles!reviews_reviewer_id_fkey(display_name)")
      .eq("reviewee_id", userId).order("created_at", { ascending: false }).limit(30)
      .then(({ data }) => setRows((data ?? []) as unknown as Review[]));
  }, [userId]);
  if (!rows) return <Loading />;
  if (!rows.length) return <p className="small muted">No reviews yet. Reviews appear after completed trades.</p>;
  return (
    <div className="stack">
      {rows.map((r) => (
        <div key={r.id} className="card stack" style={{ gap: 6 }}>
          <div className="between"><span className="bold small">{r.reviewer?.display_name ?? "Trader"}</span><span className="small" aria-label={`${r.rating} out of 5`}>{"★".repeat(r.rating)}<span className="muted">{"★".repeat(5 - r.rating)}</span></span></div>
          {r.tags.length > 0 && <div className="chips">{r.tags.map((t) => <span key={t} className="pill gray">{t}</span>)}</div>}
          {r.comment && <p className="small">{r.comment}</p>}
          <ReportButton kind="review" targetUserId={r.reviewer_id} targetId={r.id} label="Report review" />
        </div>
      ))}
    </div>
  );
}

export default function Trader() {
  const { id = "" } = useParams();
  const { profile } = useAuth();
  const [p, setP] = useState<{ display_name: string; username: string; town: string | null; county: string | null; created_at: string } | null | undefined>(undefined);
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    supabase.from("profiles").select("display_name, username, town, county, created_at").eq("id", id).maybeSingle().then(({ data }) => setP(data));
    supabase.rpc("trader_stats", { p_user: id }).then(({ data }) => setStats((data as Stats[] | null)?.[0] ?? null));
  }, [id]);

  if (p === undefined) return <Loading />;
  if (p === null) return <div className="empty">Trader not found.</div>;

  return (
    <>
      <div className="row">
        <Avatar name={p.display_name} id={id} size={64} />
        <div className="stack" style={{ gap: 4 }}>
          <h1>{p.display_name}</h1>
          <span className="small muted">@{p.username}</span>
          <span className="small muted">{[p.town, p.county && `${p.county} County`].filter(Boolean).join(" · ") || "Delaware"} · since {new Date(p.created_at).getFullYear()}</span>
        </div>
      </div>
      <div className="row">
        <div className="card grow center"><div className="display" style={{ fontSize: 24, fontWeight: 700 }}>{stats?.avg_rating?.toFixed(1) ?? "—"}</div><span className="tiny muted">Rating</span></div>
        <div className="card grow center"><div className="display" style={{ fontSize: 24, fontWeight: 700 }}>{stats?.completed_trades ?? 0}</div><span className="tiny muted">Trades</span></div>
        <div className="card grow center"><div className="display" style={{ fontSize: 24, fontWeight: 700 }}>{stats?.review_count ?? 0}</div><span className="tiny muted">Reviews</span></div>
      </div>
      <section className="stack"><h2>Favorites &amp; open to</h2><PreferencePills userId={id} empty="No favorites or preferences yet." /></section>
      {profile && profile.id !== id && (
        <div className="row" style={{ flexWrap: "wrap", alignItems: "flex-start" }}>
          <Link to={`/trade/new/${id}`} className="btn small">Start a trade</Link>
          <FriendButton userId={id} name={p.display_name} />
        </div>
      )}
      {profile && profile.id !== id && (
        <div className="row" style={{ gap: 16 }}>
          <ReportButton kind="user" targetUserId={id} name={p.display_name} label={`Report ${p.display_name}`} />
          <BlockButton userId={id} name={p.display_name} className="linkbtn tiny" />
        </div>
      )}
      <FriendBinder userId={id} name={p.display_name} />
      <section className="stack"><h2>Reviews</h2><Reviews userId={id} /></section>
    </>
  );
}
