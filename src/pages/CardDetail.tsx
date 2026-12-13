import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { CONDITIONS, CONDITION_NAMES, estValue, money, type Card, type Condition } from "../lib/types";
import { Avatar, ErrorBox, Loading } from "../components/ui";

type Price = { variant: string; low: number | null; mid: number | null; market: number | null; high: number | null; captured_on: string; source: string };
type Holder = { id: string; condition: Condition; quantity: number; user_id: string; owner: { display_name: string; town: string | null } | null };

const variantName = (v: string) => v.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());

export default function CardDetail() {
  const { id = "" } = useParams();
  const { profile } = useAuth();
  const [card, setCard] = useState<Card | null | undefined>(undefined);
  const [prices, setPrices] = useState<Price[]>([]);
  const [holders, setHolders] = useState<Holder[]>([]);
  const [cond, setCond] = useState<Condition>("NM");
  const [mine, setMine] = useState({ haves: 0, want: false });
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from("cards").select("*").eq("id", id).maybeSingle();
    setCard(data as Card | null);
    const { data: p } = await supabase.from("card_prices").select("*").eq("card_id", id).order("captured_on", { ascending: false }).limit(10);
    const latest = (p ?? []) as Price[];
    setPrices(latest.filter((x) => x.captured_on === latest[0]?.captured_on));
    if (profile) {
      const { data: h } = await supabase.from("haves").select("id, condition, quantity, user_id, owner:profiles(display_name, town)")
        .eq("card_id", id).neq("user_id", profile.id).limit(20);
      setHolders((h ?? []) as unknown as Holder[]);
      const [{ count }, { data: w }] = await Promise.all([
        supabase.from("haves").select("id", { count: "exact", head: true }).eq("card_id", id).eq("user_id", profile.id),
        supabase.from("wants").select("id").eq("card_id", id).eq("user_id", profile.id).maybeSingle(),
      ]);
      setMine({ haves: count ?? 0, want: !!w });
    }
  }, [id, profile]);

  useEffect(() => { load(); }, [load]);

  const market = prices.reduce<number | null>((m, p) => (p.market != null && (m == null || p.market > m) ? p.market : m), null);

  async function addHave() {
    if (!profile) return;
    setError(null);
    const { error } = await supabase.from("haves").insert({ user_id: profile.id, card_id: id, condition: cond });
    if (error) setError(error.message); else { setMsg(`Added to your haves (${CONDITION_NAMES[cond]}).`); load(); }
  }
  async function toggleWant() {
    if (!profile) return;
    setError(null);
    const { error } = mine.want
      ? await supabase.from("wants").delete().eq("user_id", profile.id).eq("card_id", id)
      : await supabase.from("wants").insert({ user_id: profile.id, card_id: id, min_condition: "LP" });
    if (error) setError(error.message); else { setMsg(mine.want ? "Removed from your wants." : "Added to your wants."); load(); }
  }

  if (card === undefined) return <Loading />;
  if (card === null) return <div className="empty">Card not found. <Link to="/search">Search again</Link></div>;

  return (
    <>
      <div className="split">
      <div className="row" style={{ alignItems: "flex-start", gap: 16 }}>
        {card.image_large || card.image_small
          ? <img src={card.image_large ?? card.image_small!} alt={card.name} style={{ width: "clamp(130px, 30vw, 240px)", borderRadius: 10, boxShadow: "0 6px 18px rgba(21,23,42,.18)" }} />
          : <span className="thumb" style={{ width: 150, height: 210 }} />}
        <div className="stack" style={{ gap: 8 }}>
          <h1>{card.name}</h1>
          <span className="small muted">{card.set_name} · {card.number}</span>
          {card.rarity && <span className="pill blue" style={{ alignSelf: "flex-start" }}>{card.rarity}</span>}
          {card.artist && <span className="small muted">Illustrated by <b style={{ color: "var(--ink)" }}>{card.artist}</b></span>}
          {mine.haves > 0 && <span className="pill green" style={{ alignSelf: "flex-start" }}>You have {mine.haves}</span>}
          {mine.want && <span className="pill amber" style={{ alignSelf: "flex-start" }}>On your want list</span>}
        </div>
      </div>

      <div className="stack">
      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="small bold muted" style={{ marginBottom: 8 }}>Condition</legend>
        <div className="seg">
          {CONDITIONS.map((c) => (
            <button key={c} type="button" aria-pressed={cond === c} onClick={() => setCond(c)} title={CONDITION_NAMES[c]}>{c}</button>
          ))}
        </div>
      </fieldset>

      <div className="card stack">
        <div className="between"><span className="small bold muted">Estimated value · {CONDITION_NAMES[cond]}</span>
          {prices[0] && <span className="tiny muted">Updated {new Date(prices[0].captured_on + "T12:00:00").toLocaleDateString()}</span>}</div>
        <div className="display" style={{ fontSize: 38, fontWeight: 700 }}>{money(estValue(market, cond))}</div>
        {prices.length > 0 ? (
          <div className="stack" style={{ gap: 6 }}>
            {prices.map((p) => (
              <div key={p.variant} className="between small">
                <span className="muted">{variantName(p.variant)}</span>
                <span>Low {money(p.low)} · Market <b>{money(p.market)}</b></span>
              </div>
            ))}
          </div>
        ) : <p className="small muted">No recent price data for this card.</p>}
        <p className="tiny muted">Near Mint market price from TCGplayer data, adjusted for condition. A guide for fair trades, not a buy or sell price.</p>
      </div>

      {msg && <p className="small" role="status" style={{ color: "var(--green)" }}>{msg}</p>}
      <ErrorBox message={error} />
      <div className="row">
        <button className="btn ghost grow" onClick={addHave}>I have this</button>
        <button className="btn grow" onClick={toggleWant}>{mine.want ? "Remove from wants" : "I want this"}</button>
      </div>
      </div>
      </div>

      <section className="stack">
        <h2>Traders who have it</h2>
        {holders.length === 0 ? <p className="small muted">Nobody has listed this card yet. Add it to your wants and we'll match you when someone does.</p>
          : holders.map((h) => (
            <Link key={h.id} to={`/trade/new/${h.user_id}?get=${h.id}`} className="card row" style={{ color: "var(--ink)" }}>
              <Avatar name={h.owner?.display_name ?? "Trader"} id={h.user_id} size={40} />
              <div className="grow stack" style={{ gap: 2 }}>
                <span className="bold">{h.owner?.display_name ?? "Trader"}</span>
                <span className="small muted">{CONDITION_NAMES[h.condition]}{h.owner?.town ? ` · ${h.owner.town}` : ""}</span>
              </div>
              <span className="bold small" style={{ color: "var(--blue)" }}>Trade</span>
            </Link>
          ))}
      </section>
    </>
  );
}
