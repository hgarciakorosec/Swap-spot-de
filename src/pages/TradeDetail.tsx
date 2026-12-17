import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { BlockButton, ReportButton } from "../components/Safety";
import { Link, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { CONDITION_NAMES, SPOT_KIND, money, type Card, type Condition, type Spot, type TradeStatus } from "../lib/types";
import { ErrorBox, Loading, PrintingBadges, Thumb } from "../components/ui";
import { STATUS, when } from "./Trades";
import { FriendButton } from "../components/FriendButton";
import { MeetupPlanner } from "../components/MeetupPlanner";

type Trade = {
  id: string; status: TradeStatus; meetup_at: string | null; proposer_id: string; recipient_id: string;
  proposer_checked_in_at: string | null; recipient_checked_in_at: string | null;
  proposer_completed_at: string | null; recipient_completed_at: string | null;
  suggested_spot_id: string | null; suggested_at: string | null; suggested_by: string | null;
  proposer: { display_name: string } | null; recipient: { display_name: string } | null;
  spot: Pick<Spot, "name" | "kind" | "address" | "town" | "phone" | "hours_note"> | null;
};
type Item = { id: string; owner_id: string; condition: Condition; quantity: number; est_value: number | null; edition: string | null; finish: string | null; stamp: string | null; card: Card | null };
type Msg = { id: string; sender_id: string; body: string; created_at: string };

const TAGS = ["On time", "Cards as described", "Friendly", "Fair trader", "Would trade again"];
const WORDS = ["", "Poor", "Not great", "Okay", "Good", "Great trade"];

export default function TradeDetail() {
  const { id = "" } = useParams();
  const { profile } = useAuth();
  const [trade, setTrade] = useState<Trade | null | undefined>(undefined);
  const [items, setItems] = useState<Item[]>([]);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [reviewed, setReviewed] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [tags, setTags] = useState<Set<string>>(new Set(["Cards as described"]));
  const [comment, setComment] = useState("");
  const chatEnd = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from("trades").select(
      "id, status, meetup_at, proposer_id, recipient_id, proposer_checked_in_at, recipient_checked_in_at, proposer_completed_at, recipient_completed_at, suggested_spot_id, suggested_at, suggested_by, " +
      "proposer:profiles!trades_proposer_id_fkey(display_name), recipient:profiles!trades_recipient_id_fkey(display_name), " +
      "spot:meetup_spots!trades_meetup_spot_id_fkey(name, kind, address, town, phone, hours_note)").eq("id", id).maybeSingle();
    setTrade(data as unknown as Trade | null);
    if (!data) return;
    // Opening (and keeping open) a trade marks its updates as seen, which clears the menu badge
    supabase.rpc("mark_trade_seen", { p_trade: id }).then(() => {});
    const [{ data: it }, { data: m }, { data: r }] = await Promise.all([
      supabase.from("trade_items").select("id, owner_id, condition, quantity, est_value, edition, finish, stamp, card:cards(*)").eq("trade_id", id),
      supabase.from("trade_messages").select("id, sender_id, body, created_at").eq("trade_id", id).order("created_at"),
      profile ? supabase.from("reviews").select("id").eq("trade_id", id).eq("reviewer_id", profile.id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    setItems((it ?? []) as unknown as Item[]);
    setMsgs((m ?? []) as Msg[]);
    setReviewed(!!r);
  }, [id, profile]);

  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);
  useEffect(() => { chatEnd.current?.scrollIntoView({ block: "nearest" }); }, [msgs.length]);

  async function act(fn: string, args: Record<string, unknown>) {
    setBusy(true); setError(null);
    const { error } = await supabase.rpc(fn, args);
    if (error) setError(error.message);
    await load(); setBusy(false);
  }

  async function sendMsg(e: FormEvent) {
    e.preventDefault();
    if (!profile || !text.trim()) return;
    const { error } = await supabase.from("trade_messages").insert({ trade_id: id, sender_id: profile.id, body: text.trim() });
    if (error) setError(error.message); else { setText(""); load(); }
  }

  async function postReview() {
    if (!profile || !trade) return;
    setBusy(true); setError(null);
    const reviewee = trade.proposer_id === profile.id ? trade.recipient_id : trade.proposer_id;
    const { error } = await supabase.from("reviews").insert({
      trade_id: id, reviewer_id: profile.id, reviewee_id: reviewee, rating, tags: [...tags], comment: comment.trim() || null,
    });
    if (error) setError(error.message); else await load();
    setBusy(false);
  }

  if (trade === undefined) return <Loading />;
  if (trade === null || !profile) return <div className="empty">Trade not found.</div>;

  const iAmProposer = trade.proposer_id === profile.id;
  const otherName = (iAmProposer ? trade.recipient : trade.proposer)?.display_name ?? "Deleted trader";
  const otherId = iAmProposer ? trade.recipient_id : trade.proposer_id;
  const myCheckIn = iAmProposer ? trade.proposer_checked_in_at : trade.recipient_checked_in_at;
  const theirCheckIn = iAmProposer ? trade.recipient_checked_in_at : trade.proposer_checked_in_at;
  const myDone = iAmProposer ? trade.proposer_completed_at : trade.recipient_completed_at;
  const theirDone = iAmProposer ? trade.recipient_completed_at : trade.proposer_completed_at;
  const getItems = items.filter((i) => i.owner_id !== profile.id);
  const giveItems = items.filter((i) => i.owner_id === profile.id);
  const sum = (l: Item[]) => l.reduce((s, i) => s + (i.est_value ?? 0), 0);

  const ItemList = ({ list }: { list: Item[] }) => (
    <div className="stack" style={{ gap: 8 }}>
      {list.map((i) => i.card && (
        <Link key={i.id} to={`/card/${i.card.id}`} className="card row" style={{ padding: 10, color: "var(--ink)" }}>
          <Thumb card={i.card} />
          <span className="grow stack" style={{ gap: 2 }}>
            <span className="bold ellipsis">{i.card.name}</span>
            <span className="small muted ellipsis">{i.card.set_name} · {CONDITION_NAMES[i.condition]}</span>
            <PrintingBadges edition={i.edition} finish={i.finish} stamp={i.stamp} />
          </span>
          <span className="bold small">{money(i.est_value)}</span>
        </Link>
      ))}
    </div>
  );

  return (
    <>
      <div className="between">
        <h1>Trade with <Link to={`/u/${otherId}`}>{otherName}</Link></h1>
        <span className={`pill ${STATUS[trade.status].cls}`}>{STATUS[trade.status].label}</span>
      </div>

      {trade.meetup_at && trade.spot ? (
        <div className="hero">
          <span className="display" style={{ fontSize: 22, fontWeight: 600 }}>{trade.spot.name}</span>
          <span className="sub">{when(trade.meetup_at)} · {SPOT_KIND[trade.spot.kind]}</span>
          <span className="sub">{trade.spot.address}</span>
          <a className="btn small light" style={{ alignSelf: "flex-start" }}
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trade.spot.name + " " + trade.spot.address)}`} target="_blank" rel="noreferrer">Directions</a>
        </div>
      ) : (
        <div className="hero">
          <span className="display" style={{ fontSize: 20, fontWeight: 600 }}>
            {trade.status === "proposed" ? "Step 1: agree on the cards" : trade.status === "accepted" ? "Step 2: set up the meetup" : "No meetup"}
          </span>
          <span className="sub">{trade.status === "proposed" ? "Once the trade is accepted, you'll pick a spot and time together." : trade.status === "accepted" ? "Cards are agreed. Pick a safe spot and time below." : ""}</span>
        </div>
      )}

      <div className="split">
        <section className="stack"><h2>You get · {money(sum(getItems))}</h2><ItemList list={getItems} /></section>
        <section className="stack"><h2>You give · {money(sum(giveItems))}</h2><ItemList list={giveItems} /></section>
      </div>

      <ErrorBox message={error} />

      {trade.status === "proposed" && !iAmProposer && (
        <div className="row">
          <button className="btn ghost grow" disabled={busy} onClick={() => act("respond_to_trade", { p_trade: id, p_accept: false })}>Decline</button>
          <button className="btn grow" disabled={busy} onClick={() => act("respond_to_trade", { p_trade: id, p_accept: true })}>Accept trade</button>
        </div>
      )}
      {trade.status === "proposed" && iAmProposer && <p className="small muted">Waiting for {otherName} to accept.</p>}

      {trade.status === "accepted" && !trade.meetup_at && (
        <MeetupPlanner tradeId={id} meId={profile.id} otherId={otherId} otherName={otherName}
          suggestedSpotId={trade.suggested_spot_id} suggestedAt={trade.suggested_at} suggestedBy={trade.suggested_by} onChange={load} />
      )}

      {trade.status === "accepted" && trade.meetup_at && (
        <section className="stack">
          <h2>At the meetup</h2>
          <ol className="stack" style={{ listStyle: "none", margin: 0, padding: 0, gap: 8 }}>
            <li className="card small"><b>1. Check in when you arrive.</b> {theirCheckIn ? <span style={{ color: "var(--green)" }}>{otherName} is here.</span> : <span className="muted">{otherName} hasn't checked in yet.</span>}</li>
            <li className="card small"><b>2. Look over the cards together.</b> <span className="muted">Make sure the condition matches before you swap.</span></li>
            <li className="card small"><b>3. Both tap Trade complete.</b> {theirDone ? <span style={{ color: "var(--green)" }}>{otherName} confirmed.</span> : <span className="muted">Reviews unlock once you both confirm.</span>}</li>
          </ol>
          {!myCheckIn
            ? <button className="btn block" disabled={busy} onClick={() => act("check_in_trade", { p_trade: id })}>I'm here</button>
            : !myDone
              ? <button className="btn green block" disabled={busy} onClick={() => act("confirm_trade_complete", { p_trade: id })}>Trade complete</button>
              : <p className="small muted center">You confirmed. Waiting for {otherName}.</p>}
          {!myCheckIn && !theirCheckIn && (
            <button className="linkbtn small" style={{ alignSelf: "center" }} disabled={busy}
              onClick={() => act("suggest_meetup", { p_trade: id, p_spot: trade.suggested_spot_id, p_at: trade.suggested_at })}>Need to change the time or place?</button>
          )}
        </section>
      )}

      {(trade.status === "proposed" || trade.status === "accepted") && (
        <>
          <div className="notice">Under 18? Bring a parent or guardian. Stay inside the building, and never get in someone's car.</div>
          <button className="linkbtn" style={{ color: "var(--red)", alignSelf: "center" }} disabled={busy} onClick={() => act("cancel_trade", { p_trade: id })}>Cancel this trade</button>
        </>
      )}

      {trade.status === "completed" && !reviewed && (
        <section className="card stack" style={{ alignItems: "stretch" }}>
          <h2>How was trading with {otherName}?</h2>
          <div className="stars" role="radiogroup" aria-label="Star rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} role="radio" aria-checked={n === rating} aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => setRating(n)}>
                <svg width="34" height="34" viewBox="0 0 24 24" fill={n <= rating ? "#FFC83D" : "none"} stroke={n <= rating ? "#C98A00" : "#9EA3B8"} strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z" /></svg>
              </button>
            ))}
          </div>
          <span className="small bold muted">{WORDS[rating]}</span>
          <div className="chips">
            {TAGS.map((t) => (
              <button key={t} className="chip" aria-pressed={tags.has(t)} onClick={() => { const n = new Set(tags); if (n.has(t)) n.delete(t); else n.add(t); setTags(n); }}>{t}</button>
            ))}
          </div>
          <label className="field"><span>Add a note (optional)</span>
            <textarea className="textarea" rows={3} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={`Shown on ${otherName}'s profile`} />
          </label>
          <button className="btn block" disabled={busy} onClick={postReview}>Post review</button>
        </section>
      )}
      {trade.status === "completed" && reviewed && <p className="small center" style={{ color: "var(--green)" }}>Thanks, your review is posted.</p>}
      {trade.status === "completed" && (
        <div className="card stack" style={{ gap: 8 }}>
          <span className="small muted">Enjoyed trading with {otherName}? Add them so it's easy to trade again.</span>
          <FriendButton userId={otherId} name={otherName} tradeId={id} />
        </div>
      )}

      <section className="stack">
        <h2>Messages</h2>
        <div className="card chat">
          {msgs.length === 0 && <p className="small muted">No messages yet.</p>}
          {msgs.map((m) => m.sender_id === profile.id
            ? <div key={m.id} className="msg mine">{m.body}</div>
            : (
              <div key={m.id} className="stack" style={{ gap: 2, alignItems: "flex-start" }}>
                <div className="msg">{m.body}</div>
                <ReportButton kind="message" targetUserId={m.sender_id} targetId={m.id} name={otherName} label="Report" className="linkbtn tiny msg-report" />
              </div>
            ))}
          <div ref={chatEnd} />
        </div>
        {["proposed", "accepted", "completed", "disputed"].includes(trade.status) && (
          <form className="row" onSubmit={sendMsg}>
            <label className="grow"><span className="sr-only">Message</span>
              <input className="input" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder={`Message ${otherName}`} />
            </label>
            <button className="btn" disabled={!text.trim()}>Send</button>
          </form>
        )}
        <p className="tiny muted">Keep chats about the trade. Never share your address, school, or phone number.</p>
        {otherId && (
          <div className="row" style={{ gap: 16 }}>
            <ReportButton kind="trade" targetUserId={otherId} targetId={id} name={otherName} label="Report a problem with this trade" />
            <BlockButton userId={otherId} name={otherName} className="linkbtn tiny" />
          </div>
        )}
      </section>
    </>
  );
}
