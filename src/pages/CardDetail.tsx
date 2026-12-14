import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { CONDITIONS, CONDITION_NAMES, estValue, money, type Card, type Condition } from "../lib/types";
import {
  EDITION_LABEL, FINISH_LABEL, STAMPS, STAMP_LABEL, printingPrice, printingText,
  type Edition, type Finish, type Printing, type Stamp,
} from "../lib/printing";
import { Avatar, ErrorBox, Loading, PrintingBadges } from "../components/ui";

type Price = { variant: string; low: number | null; market: number | null; captured_on: string };
type Holder = {
  id: string; condition: Condition; quantity: number; user_id: string;
  edition: Edition | null; finish: Finish; stamp: Stamp | null;
  owner: { display_name: string; town: string | null } | null;
};
type MyWant = { id: string; edition: Edition | null; finish: Finish | null };

const editionOf = (v: string): Edition | null => {
  const n = v.toLowerCase().replace(/[^a-z0-9]/g, "");
  return n.startsWith("1stedition") ? "1st" : n.startsWith("unlimited") ? "unlimited" : null;
};
const finishOf = (v: string): Finish => (/reverse/i.test(v) ? "reverse" : /holo/i.test(v) ? "holo" : "normal");

export default function CardDetail() {
  const { id = "" } = useParams();
  const { profile } = useAuth();
  const [card, setCard] = useState<Card | null | undefined>(undefined);
  const [prices, setPrices] = useState<Price[]>([]);
  const [holders, setHolders] = useState<Holder[]>([]);
  const [cond, setCond] = useState<Condition>("NM");
  const [edition, setEdition] = useState<Edition | null>(null);
  const [finish, setFinish] = useState<Finish>("normal");
  const [stamp, setStamp] = useState<Stamp | "">("");
  const [exactWant, setExactWant] = useState(false);
  const [myHaves, setMyHaves] = useState(0);
  const [myWants, setMyWants] = useState<MyWant[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from("cards").select("*").eq("id", id).maybeSingle();
    let c = data as Card | null;
    if (c && !c.artist) {
      // Some feeds leave the illustrator off; the card catalog details often have it
      const { data: d } = await supabase.from("card_details").select("artist").eq("id", c.id).maybeSingle();
      if (d?.artist) c = { ...c, artist: d.artist };
    }
    setCard(c);
    const { data: p } = await supabase.from("card_prices").select("variant, low, market, captured_on").eq("card_id", id).order("captured_on", { ascending: false }).limit(12);
    const latest = (p ?? []) as Price[];
    setPrices(latest.filter((x) => x.captured_on === latest[0]?.captured_on));
    if (profile) {
      const { data: h } = await supabase.from("haves").select("id, condition, quantity, user_id, edition, finish, stamp, owner:profiles(display_name, town)")
        .eq("card_id", id).neq("user_id", profile.id).limit(20);
      setHolders((h ?? []) as unknown as Holder[]);
      const [{ count }, { data: w }] = await Promise.all([
        supabase.from("haves").select("id", { count: "exact", head: true }).eq("card_id", id).eq("user_id", profile.id),
        supabase.from("wants").select("id, edition, finish").eq("card_id", id).eq("user_id", profile.id),
      ]);
      setMyHaves(count ?? 0);
      setMyWants((w ?? []) as MyWant[]);
    }
  }, [id, profile]);

  useEffect(() => { load(); }, [load]);

  // Printings this card actually came in, from the price feed
  const printings: Printing[] = useMemo(() => {
    const seen = new Map<string, Printing>();
    for (const p of prices) {
      const k = `${editionOf(p.variant)}|${finishOf(p.variant)}`;
      const cur = seen.get(k);
      if (!cur || (p.market ?? 0) > (cur.market ?? 0)) seen.set(k, { edition: editionOf(p.variant), finish: finishOf(p.variant), market: p.market });
    }
    return [...seen.values()];
  }, [prices]);
  const editions = [...new Set(printings.map((p) => p.edition).filter(Boolean))] as Edition[];
  const hasEditions = editions.length > 0;
  const finishesFor = (ed: Edition | null): Finish[] => {
    const f = [...new Set(printings.filter((p) => !hasEditions || p.edition === ed).map((p) => p.finish))];
    return f.length ? f : ["normal", "holo", "reverse"];
  };
  const finishes = finishesFor(edition);

  // Pick sensible defaults once prices load
  useEffect(() => {
    if (!printings.length) return;
    const ed = hasEditions ? (editions.includes("unlimited") ? "unlimited" : editions[0]) : null;
    setEdition(ed);
    const fs = finishesFor(ed);
    setFinish(fs.includes("holo") ? "holo" : fs[0]);
  }, [printings.length]); // eslint-disable-line react-hooks/exhaustive-deps

  function pickEdition(ed: Edition) {
    setEdition(ed);
    const fs = finishesFor(ed);
    if (!fs.includes(finish)) setFinish(fs.includes("holo") ? "holo" : fs[0]);
  }

  const market = printingPrice(printings, edition, finish);
  const thisWant = myWants.find((w) => (w.edition ?? null) === (exactWant ? edition : null) && (w.finish ?? null) === (exactWant ? finish : null));

  async function addHave() {
    if (!profile) return;
    setError(null);
    const { error } = await supabase.from("haves").insert({ user_id: profile.id, card_id: id, condition: cond, edition, finish, stamp: stamp || null });
    if (error) setError(error.message);
    else { setMsg(`Added to your haves: ${[CONDITION_NAMES[cond], printingText(edition, finish, stamp || null, { showNormal: true })].filter(Boolean).join(" · ")}.`); load(); }
  }
  async function toggleWant() {
    if (!profile) return;
    setError(null);
    const { error } = thisWant
      ? await supabase.from("wants").delete().eq("id", thisWant.id)
      : await supabase.from("wants").insert({ user_id: profile.id, card_id: id, min_condition: "LP", edition: exactWant ? edition : null, finish: exactWant ? finish : null });
    if (error) setError(/duplicate/i.test(error.message) ? "That's already on your want list." : error.message);
    else { setMsg(thisWant ? "Removed from your wants." : `Added to your wants${exactWant ? ` (${printingText(edition, finish, null, { showNormal: true })} only)` : " (any printing)"}.`); load(); }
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
            {card.artist && (
              <span className="small muted">Illustrated by{" "}
                <Link to={`/search?artist=${encodeURIComponent(card.artist)}`} className="bold" aria-label={`See all cards illustrated by ${card.artist}`}>{card.artist}</Link>
              </span>
            )}
            {myHaves > 0 && <span className="pill green" style={{ alignSelf: "flex-start" }}>You have {myHaves}</span>}
            {myWants.map((w) => (
              <span key={w.id} className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="pill amber">On your want list</span><PrintingBadges edition={w.edition} finish={w.finish} any />
              </span>
            ))}
          </div>
        </div>

        <div className="stack">
          {hasEditions && (
            <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="small bold muted" style={{ marginBottom: 8 }}>Edition</legend>
              <div className="seg">
                {editions.map((e) => <button key={e} type="button" aria-pressed={edition === e} onClick={() => pickEdition(e)}>{EDITION_LABEL[e]}</button>)}
              </div>
            </fieldset>
          )}

          <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="small bold muted" style={{ marginBottom: 8 }}>Finish</legend>
            <div className="seg">
              {finishes.map((f) => <button key={f} type="button" aria-pressed={finish === f} onClick={() => setFinish(f)}>{FINISH_LABEL[f]}</button>)}
            </div>
          </fieldset>

          <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="small bold muted" style={{ marginBottom: 8 }}>Condition</legend>
            <div className="seg">
              {CONDITIONS.map((c) => (
                <button key={c} type="button" aria-pressed={cond === c} onClick={() => setCond(c)} title={CONDITION_NAMES[c]}>{c}</button>
              ))}
            </div>
          </fieldset>

          <label className="field"><span>Stamp (if your copy has one)</span>
            <select className="select" value={stamp} onChange={(e) => setStamp(e.target.value as Stamp | "")}>
              <option value="">No stamp</option>
              {STAMPS.map((s) => <option key={s} value={s}>{STAMP_LABEL[s]}</option>)}
            </select>
          </label>

          <div className="card stack">
            <div className="between" style={{ flexWrap: "wrap" }}>
              <span className="small bold muted">Estimated value · {CONDITION_NAMES[cond]}</span>
              {prices[0] && <span className="tiny muted">Updated {new Date(prices[0].captured_on + "T12:00:00").toLocaleDateString()}</span>}
            </div>
            <PrintingBadges edition={edition} finish={finish} stamp={stamp || null} />
            <div className="display" style={{ fontSize: 38, fontWeight: 700 }}>{money(estValue(market, cond))}</div>
            {printings.length > 0 ? (
              <div className="stack" style={{ gap: 6 }}>
                {printings.map((p) => (
                  <div key={`${p.edition}-${p.finish}`} className="between small" style={{ fontWeight: p.edition === edition && p.finish === finish ? 700 : 400 }}>
                    <span className="muted">{printingText(p.edition, p.finish, null, { showNormal: true })}</span>
                    <span>Market {money(p.market)}</span>
                  </div>
                ))}
              </div>
            ) : <p className="small muted">No recent price data for this card.</p>}
            <p className="tiny muted">Near Mint market price for this printing from TCGplayer data, adjusted for condition. Stamped copies can be worth more or less; agree on value with your trader.</p>
          </div>

          {msg && <p className="small" role="status" style={{ color: "var(--green)" }}>{msg}</p>}
          <ErrorBox message={error} />
          <label className="row small" style={{ gap: 8 }}>
            <input type="checkbox" checked={exactWant} onChange={(e) => setExactWant(e.target.checked)} />
            Only want this printing ({printingText(edition, finish, null, { showNormal: true }) || "as shown"})
          </label>
          <div className="row">
            <button className="btn ghost grow" onClick={addHave}>I have this</button>
            <button className="btn grow" onClick={toggleWant}>{thisWant ? "Remove from wants" : "I want this"}</button>
          </div>
        </div>
      </div>

      <section className="stack">
        <h2>Traders who have it</h2>
        {holders.length === 0 ? <p className="small muted">Nobody has listed this card yet. Add it to your wants and we'll match you when someone does.</p>
          : <div className="list-grid">{holders.map((h) => (
            <Link key={h.id} to={`/trade/new/${h.user_id}?get=${h.id}`} className="card row" style={{ color: "var(--ink)" }}>
              <Avatar name={h.owner?.display_name ?? "Trader"} id={h.user_id} size={40} />
              <div className="grow stack" style={{ gap: 4 }}>
                <span className="bold">{h.owner?.display_name ?? "Trader"}</span>
                <span className="small muted">{CONDITION_NAMES[h.condition]}{h.owner?.town ? ` · ${h.owner.town}` : ""}</span>
                <PrintingBadges edition={h.edition} finish={h.finish} stamp={h.stamp} />
              </div>
              <span className="bold small" style={{ color: "var(--blue)" }}>Trade</span>
            </Link>
          ))}</div>}
      </section>
    </>
  );
}
