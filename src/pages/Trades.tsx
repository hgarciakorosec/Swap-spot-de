import { useEffect, useState } from "react";
import { useTradeUpdates } from "../lib/tradeUpdates";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import type { TradeStatus } from "../lib/types";
import { Avatar, Loading } from "../components/ui";

export type TradeRow = {
  id: string; status: TradeStatus; meetup_at: string | null; created_at: string;
  proposer_id: string; recipient_id: string;
  proposer: { display_name: string } | null; recipient: { display_name: string } | null;
  spot: { name: string; town: string } | null;
};

export const TRADE_SELECT = "id, status, meetup_at, created_at, proposer_id, recipient_id, " +
  "proposer:profiles!trades_proposer_id_fkey(display_name), recipient:profiles!trades_recipient_id_fkey(display_name), " +
  "spot:meetup_spots!trades_meetup_spot_id_fkey(name, town)";

export const STATUS: Record<TradeStatus, { label: string; cls: string }> = {
  proposed: { label: "Waiting for reply", cls: "amber" },
  accepted: { label: "Accepted", cls: "blue" },
  completed: { label: "Completed", cls: "green" },
  declined: { label: "Declined", cls: "gray" },
  cancelled: { label: "Cancelled", cls: "gray" },
  disputed: { label: "Problem reported", cls: "red" },
};

export const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Meetup not set yet";

export default function Trades() {
  const { profile } = useAuth();
  const [rows, setRows] = useState<TradeRow[] | null>(null);
  const news = useTradeUpdates();

  useEffect(() => {
    if (!profile) return;
    supabase.from("trades").select(TRADE_SELECT).order("created_at", { ascending: false })
      .then(({ data }) => setRows((data ?? []) as unknown as TradeRow[]));
  }, [profile]);

  if (!rows) return <Loading />;
  const open = rows.filter((r) => r.status === "proposed" || r.status === "accepted");
  const past = rows.filter((r) => !open.includes(r));

  const Item = ({ t }: { t: TradeRow }) => {
    const mineProposed = t.proposer_id === profile?.id;
    const other = mineProposed ? t.recipient : t.proposer;
    const otherId = mineProposed ? t.recipient_id : t.proposer_id;
    const needsMe = t.status === "proposed" && !mineProposed;
    const isNew = news.has(t.id);
    return (
      <Link to={`/trades/${t.id}`} className={`card row ${isNew ? "has-news" : ""}`} style={{ color: "var(--ink)" }}
        aria-label={isNew ? `${other?.display_name ?? "Deleted trader"}, updated` : undefined}>
        <Avatar name={other?.display_name ?? "Deleted trader"} id={otherId} size={40} />
        <div className="grow stack" style={{ gap: 2 }}>
          <span className="bold row" style={{ gap: 8 }}>{other?.display_name ?? "Deleted trader"}{isNew && <span className="news-dot">New</span>}</span>
          <span className="small muted ellipsis">{t.spot ? `${t.spot.name} · ` : ""}{when(t.meetup_at)}</span>
        </div>
        <span className={`pill ${needsMe ? "gold" : STATUS[t.status].cls}`}>
          {needsMe ? "Your reply" : t.status === "accepted" ? (t.meetup_at ? "Meetup set" : "Pick meetup") : STATUS[t.status].label}
        </span>
      </Link>
    );
  };

  return (
    <>
      <h1>Trades</h1>
      {rows.length === 0 && <div className="empty">No trades yet. Your matches are on the home screen.<Link to="/" className="btn small">See matches</Link></div>}
      {open.length > 0 && <section className="stack"><h2>Open</h2><div className="list-grid">{open.map((t) => <Item key={t.id} t={t} />)}</div></section>}
      {past.length > 0 && <section className="stack"><h2>Past</h2><div className="list-grid">{past.map((t) => <Item key={t.id} t={t} />)}</div></section>}
    </>
  );
}
