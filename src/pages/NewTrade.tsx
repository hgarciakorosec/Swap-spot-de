import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { profileReady, useAuth } from "../lib/auth";
import { CONDITION_NAMES, SPOT_KIND, estValue, money, type Card, type Condition, type Spot } from "../lib/types";
import { Avatar, ErrorBox, Loading, Stars, Thumb } from "../components/ui";

type Have = { id: string; user_id: string; condition: Condition; quantity: number; card: Card };
type Stats = { avg_rating: number | null; review_count: number; completed_trades: number };

function nextSaturday2pm() {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
  d.setHours(14, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T14:00`;
}

export default function NewTrade() {
  const { userId = "" } = useParams();
  const [params] = useSearchParams();
  const { profile } = useAuth();
  const nav = useNavigate();
  const [other, setOther] = useState<{ display_name: string; town: string | null } | null | undefined>(undefined);
  const [stats, setStats] = useState<Stats | null>(null);
  const [theirs, setTheirs] = useState<Have[]>([]);
  const [mine, setMine] = useState<Have[]>([]);
  const [prices, setPrices] = useState<Map<string, number | null>>(new Map());
  const [get, setGet] = useState<Set<string>>(new Set());
  const [give, setGive] = useState<Set<string>>(new Set());
  const [spots, setSpots] = useState<Spot[]>([]);
  const [spot, setSpot] = useState("");
  const [when, setWhen] = useState(nextSaturday2pm());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    (async () => {
      const { data: o } = await supabase.from("profiles").select("display_name, town").eq("id", userId).maybeSingle();
      setOther(o);
      if (!o) return;
      const { data: st } = await supabase.rpc("trader_stats", { p_user: userId });
      setStats((st as Stats[] | null)?.[0] ?? null);
      const sel = "id, user_id, condition, quantity, card:cards(*)";
      const [{ data: t }, { data: m }, { data: myWants }, { data: theirWants }, { data: sp }] = await Promise.all([
        supabase.from("haves").select(sel).eq("user_id", userId),
        supabase.from("haves").select(sel).eq("user_id", profile.id),
        supabase.from("wants").select("card_id").eq("user_id", profile.id),
        supabase.from("wants").select("card_id").eq("user_id", userId),
        supabase.from("meetup_spots").select("id, name, kind, address, town, county, phone, hours_note").order("county").order("town"),
      ]);
      const tl = (t ?? []) as unknown as Have[];
      const ml = (m ?? []) as unknown as Have[];
      setTheirs(tl); setMine(ml); setSpots((sp ?? []) as Spot[]);
      const ids = [...new Set([...tl, ...ml].map((h) => h.card.id))];
      const { data: p } = ids.length ? await supabase.from("card_market").select("card_id, market").in("card_id", ids) : { data: [] };
      setPrices(new Map((p ?? []).map((x: { card_id: string; market: number | null }) => [x.card_id, x.market])));
      const mw = new Set((myWants ?? []).map((w) => w.card_id));
      const tw = new Set((theirWants ?? []).map((w) => w.card_id));
      const pre = params.get("get");
      setGet(new Set(tl.filter((h) => mw.has(h.card.id) || h.id === pre).map((h) => h.id)));
      setGive(new Set(ml.filter((h) => tw.has(h.card.id)).map((h) => h.id)));
    })();
  }, [profile, userId, params]);

  const value = (list: Have[], sel: Set<string>) =>
    list.filter((h) => sel.has(h.id)).reduce((s, h) => s + (estValue(prices.get(h.card.id), h.condition) ?? 0), 0);
  const getV = value(theirs, get);
  const giveV = value(mine, give);
  const fairness = useMemo(() => {
    const total = getV + giveV;
    if (!total) return { pos: 50, label: "Pick cards to see the balance", cls: "gray" };
    const pos = Math.max(4, Math.min(96, (getV / total) * 100));
    const diff = Math.abs(getV - giveV) / Math.max(getV, giveV);
    if (diff <= 0.1) return { pos, label: "Fair trade · values within 10%", cls: "green" };
    if (diff <= 0.25) return { pos, label: getV > giveV ? "Close · you're getting a bit more" : "Close · you're giving a bit more", cls: "amber" };
    return { pos, label: getV > giveV ? "Uneven · you're getting a lot more" : "Uneven · you're giving a lot more", cls: "red" };
  }, [getV, giveV]);

  function toggle(set: Set<string>, id: string, fn: (s: Set<string>) => void) {
    const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); fn(n);
  }

  async function send() {
    if (!profile) return;
    setBusy(true); setError(null);
    const { data: trade, error: e1 } = await supabase.from("trades").insert({
      proposer_id: profile.id, recipient_id: userId, meetup_spot_id: spot, meetup_at: new Date(when).toISOString(),
    }).select("id").single();
    if (e1 || !trade) { setError(e1?.message ?? "Couldn't create the trade."); setBusy(false); return; }
    const items = [
      ...theirs.filter((h) => get.has(h.id)).map((h) => ({ trade_id: trade.id, owner_id: userId, have_id: h.id, card_id: h.card.id, condition: h.condition, est_value: estValue(prices.get(h.card.id), h.condition) })),
      ...mine.filter((h) => give.has(h.id)).map((h) => ({ trade_id: trade.id, owner_id: profile.id, have_id: h.id, card_id: h.card.id, condition: h.condition, est_value: estValue(prices.get(h.card.id), h.condition) })),
    ];
    const { error: e2 } = await supabase.from("trade_items").insert(items);
    if (e2) { setError(e2.message); setBusy(false); return; }
    if (note.trim()) await supabase.from("trade_messages").insert({ trade_id: trade.id, sender_id: profile.id, body: note.trim() });
    nav(`/trades/${trade.id}`);
  }

  if (other === undefined) return <Loading />;
  if (other === null) return <div className="empty">Trader not found.</div>;

  const ready = profileReady(profile);
  const canSend = ready && get.size > 0 && give.size > 0 && !!spot && !!when && !busy;

  const List = ({ list, sel, onToggle, empty }: { list: Have[]; sel: Set<string>; onToggle: (id: string) => void; empty: string }) =>
    list.length === 0 ? <p className="small muted">{empty}</p> : (
      <div className="stack" style={{ gap: 8 }}>
        {list.map((h) => (
          <button key={h.id} type="button" className="select-item" aria-pressed={sel.has(h.id)} onClick={() => onToggle(h.id)}>
            <span className="check" aria-hidden="true">{sel.has(h.id) && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><path d="m5 12 5 5 9-10" /></svg>}</span>
            <Thumb card={h.card} />
            <span className="grow stack" style={{ gap: 2 }}>
              <span className="bold ellipsis">{h.card.name}</span>
              <span className="small muted ellipsis">{h.card.set_name} · {CONDITION_NAMES[h.condition]}</span>
            </span>
            <span className="bold small">{money(estValue(prices.get(h.card.id), h.condition))}</span>
          </button>
        ))}
      </div>
    );

  return (
    <>
      <h1>Build your trade</h1>
      <Link to={`/u/${userId}`} className="card row" style={{ color: "var(--ink)" }}>
        <Avatar name={other.display_name} id={userId} size={48} />
        <div className="grow stack" style={{ gap: 4 }}>
          <span className="bold">{other.display_name}</span>
          <span className="small muted">{stats?.completed_trades ?? 0} trades{other.town ? ` · ${other.town}` : ""}</span>
        </div>
        <Stars value={stats?.avg_rating ?? null} />
      </Link>

      {!ready && <Link to="/profile" className="notice">Confirm your age on your profile before sending a trade.</Link>}

      <section className="stack">
        <h2 className="tiny muted" style={{ fontFamily: "Inter", letterSpacing: "0.06em", textTransform: "uppercase", fontWeight: 700, fontSize: 13 }}>You get</h2>
        <List list={theirs} sel={get} onToggle={(id) => toggle(get, id, setGet)} empty={`${other.display_name} hasn't listed any cards yet.`} />
      </section>
      <section className="stack">
        <h2 className="tiny muted" style={{ fontFamily: "Inter", letterSpacing: "0.06em", textTransform: "uppercase", fontWeight: 700, fontSize: 13 }}>You give</h2>
        <List list={mine} sel={give} onToggle={(id) => toggle(give, id, setGive)} empty="Your haves list is empty. Add cards from search first." />
      </section>

      <div className="card stack">
        <div className="between small muted"><span>You give <b style={{ color: "var(--ink)" }}>{money(giveV)}</b></span><span>You get <b style={{ color: "var(--ink)" }}>{money(getV)}</b></span></div>
        <div className="meter"><div className="zone" /><div className="dot" style={{ left: `${fairness.pos}%`, background: `var(--${fairness.cls === "green" ? "green" : fairness.cls === "red" ? "red" : "muted"})` }} /></div>
        <span className={`pill ${fairness.cls}`} style={{ alignSelf: "flex-start" }}>{fairness.label}</span>
      </div>

      <section className="stack">
        <h2>Meet at a safe spot</h2>
        {spots.length === 0 ? (
          <div className="notice">No approved meetup spots yet. We're signing up Delaware card shops, police stations and libraries. Check back soon.</div>
        ) : (
          <>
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
              <input className="input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} min={new Date().toISOString().slice(0, 16)} />
            </label>
            <p className="tiny muted">Meet during the spot's open hours and stay inside.</p>
          </>
        )}
        <label className="field"><span>Note to {other.display_name} (optional)</span>
          <textarea className="textarea" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything they should know?" />
        </label>
      </section>

      <ErrorBox message={error} />
      <button className="btn block" disabled={!canSend} onClick={send}>{busy ? "Sending…" : "Send trade request"}</button>
      {!canSend && ready && <p className="tiny muted center">Pick at least one card each way and a meetup spot.</p>}
    </>
  );
}
