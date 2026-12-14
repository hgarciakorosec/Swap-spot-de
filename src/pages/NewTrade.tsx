import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { profileReady, useAuth } from "../lib/auth";
import { CONDITION_NAMES, estValue, money, type Card, type Condition } from "../lib/types";
import { emptyLookups, loadLookups, loadPrefs, prefCovers, prefHit, prefLabel, type Pref, type PrefLookups } from "../lib/prefs";
import { Avatar, ErrorBox, Loading, PrintingBadges, Stars, Thumb } from "../components/ui";
import { CardSheet } from "../components/CardSheet";
import { loadPrintingPrices, printingPrice, type Edition, type Finish, type Printing, type Stamp } from "../lib/printing";

type Have = { id: string; user_id: string; condition: Condition; quantity: number; edition: Edition | null; finish: Finish; stamp: Stamp | null; card: Card };
type Stats = { avg_rating: number | null; review_count: number; completed_trades: number };
type Filter = "wants" | "prefs" | "all";
type WantRow = { card_id: string; edition: Edition | null; finish: Finish | null };
/** A have fits a want when it is the same card and, if the want names a printing, that printing. */
const fitsWant = (wants: WantRow[], h: { card: { id: string }; edition: Edition | null; finish: Finish }) =>
  wants.some((w) => w.card_id === h.card.id && (!w.edition || w.edition === h.edition) && (!w.finish || w.finish === h.finish));
type Tagged = Have & { wanted: boolean; prefHit: string | null };


const sectionLabel = { fontFamily: "Inter", letterSpacing: "0.06em", textTransform: "uppercase" as const, fontWeight: 700, fontSize: 13 };

/** One side of the trade: filter tabs (wants / preferences / all), optional narrowing by a single preference, and the card list. */
function Side(props: {
  title: string; whose: string; owner: string; items: Tagged[]; sel: Set<string>; onToggle: (id: string) => void;
  prefs: Pref[]; lk: PrefLookups; prices: Map<string, Printing[]>; empty: string; initial: Filter;
}) {
  const { title, whose, owner, items, sel, onToggle, prefs, lk, prices, empty, initial } = props;
  const [open, setOpen] = useState<Tagged | null>(null);
  const tagOf = (h: Tagged) => h.wanted ? { text: `On ${whose.toLowerCase()} want list`, cls: "green" }
    : h.prefHit ? { text: `Fits ${whose.toLowerCase()} prefs: ${h.prefHit}`, cls: "blue" } : null;
  const [filter, setFilter] = useState<Filter>(initial);
  const [onePref, setOnePref] = useState<string>("");
  useEffect(() => setFilter(initial), [initial]);

  const wantsN = items.filter((h) => h.wanted).length;
  const prefsN = items.filter((h) => h.prefHit).length;
  const matchesOnePref = (h: Tagged) => {
    if (!onePref) return true;
    const p = prefs.find((x) => x.id === onePref);
    if (!p) return true;
    return prefCovers(p, h.card, lk);
  };
  const shown = items.filter((h) =>
    sel.has(h.id) ||
    (filter === "wants" && h.wanted) ||
    (filter === "prefs" && h.prefHit && matchesOnePref(h)) ||
    filter === "all");

  return (
    <section className="stack">
      <h2 className="muted" style={sectionLabel}>{title}</h2>
      {items.length === 0 ? <p className="small muted">{empty}</p> : (
        <>
          <div className="seg" role="tablist" aria-label={`Filter ${title.toLowerCase()}`}>
            <button role="tab" aria-selected={filter === "wants"} onClick={() => setFilter("wants")}>{whose} wants · {wantsN}</button>
            <button role="tab" aria-selected={filter === "prefs"} onClick={() => setFilter("prefs")}>{whose} prefs · {prefsN}</button>
            <button role="tab" aria-selected={filter === "all"} onClick={() => setFilter("all")}>All · {items.length}</button>
          </div>
          {filter === "prefs" && prefs.length > 1 && (
            <label className="field">
              <span className="sr-only">Show cards for one preference</span>
              <select className="select" value={onePref} onChange={(e) => setOnePref(e.target.value)}>
                <option value="">All {whose.toLowerCase()} preferences ({prefs.length})</option>
                {prefs.map((p) => <option key={p.id} value={p.id}>{prefLabel(p, lk)}</option>)}
              </select>
            </label>
          )}
          {filter === "prefs" && prefs.length === 0 && <p className="small muted">{whose === "Their" ? "They haven't" : "You haven't"} set any era or set preferences.</p>}
          {shown.length === 0 && filter !== "all" && <p className="small muted">Nothing here. Try another filter.</p>}
          <div className="stack" style={{ gap: 8 }}>
            {shown.map((h) => {
              const tag = tagOf(h);
              return (
                <div key={h.id} className="select-item trade-row" data-on={sel.has(h.id)}>
                  <button type="button" className="row-thumb" onClick={() => setOpen(h)} aria-label={`Details for ${h.card.name}`}>
                    <Thumb card={h.card} />
                    <span className="zoom-badge" aria-hidden="true">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4-4" /></svg>
                    </span>
                  </button>
                  <button type="button" className="row-main" aria-pressed={sel.has(h.id)} onClick={() => onToggle(h.id)}>
                    <span className="grow stack" style={{ gap: 3 }}>
                      <span className="bold ellipsis">{h.card.name}</span>
                      <span className="small muted ellipsis">{h.card.set_name} · {CONDITION_NAMES[h.condition]}</span>
                      <PrintingBadges edition={h.edition} finish={h.finish} stamp={h.stamp} />
                      {tag && <span className={`pill ${tag.cls}`} style={{ alignSelf: "flex-start" }}>{tag.text}</span>}
                    </span>
                    <span className="stack" style={{ gap: 8, alignItems: "flex-end" }}>
                      <span className="bold small">{money(estValue(printingPrice(prices.get(h.card.id), h.edition, h.finish), h.condition))}</span>
                      <span className="check" aria-hidden="true">{sel.has(h.id) && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><path d="m5 12 5 5 9-10" /></svg>}</span>
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
          {items.length > 0 && <p className="tiny muted">Tap a card's picture for details.</p>}
        </>
      )}
      {open && (
        <CardSheet copy={open} owner={owner} prices={prices.get(open.card.id)} selected={sel.has(open.id)} tag={tagOf(open)}
          onToggle={() => onToggle(open.id)} onClose={() => setOpen(null)} />
      )}
    </section>
  );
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
  const [myWants, setMyWants] = useState<WantRow[]>([]);
  const [theirWants, setTheirWants] = useState<WantRow[]>([]);
  const [myPrefs, setMyPrefs] = useState<Pref[]>([]);
  const [theirPrefs, setTheirPrefs] = useState<Pref[]>([]);
  const [lk, setLk] = useState<PrefLookups>(emptyLookups);
  const [prices, setPrices] = useState<Map<string, Printing[]>>(new Map());
  const [get, setGet] = useState<Set<string>>(new Set());
  const [give, setGive] = useState<Set<string>>(new Set());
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
      const sel = "id, user_id, condition, quantity, edition, finish, stamp, card:cards(*)";
      const [{ data: t }, { data: m }, { data: mw }, { data: tw }, mp, tp, lookups] = await Promise.all([
        supabase.from("haves").select(sel).eq("user_id", userId),
        supabase.from("haves").select(sel).eq("user_id", profile.id),
        supabase.from("wants").select("card_id, edition, finish").eq("user_id", profile.id),
        supabase.from("wants").select("card_id, edition, finish").eq("user_id", userId),
        loadPrefs(profile.id), loadPrefs(userId), loadLookups(),
      ]);
      const tl = (t ?? []) as unknown as Have[];
      const ml = (m ?? []) as unknown as Have[];
      const mwS = (mw ?? []) as WantRow[];
      const twS = (tw ?? []) as WantRow[];
      setTheirs(tl); setMine(ml);
      setMyWants(mwS); setTheirWants(twS); setMyPrefs(mp); setTheirPrefs(tp);
      setLk(lookups);
      const ids = [...new Set([...tl, ...ml].map((h) => h.card.id))];
      setPrices(await loadPrintingPrices(ids));
      const pre = params.get("get");
      // Only exact wants are pre-selected; preference matches are shown as suggestions.
      setGet(new Set(tl.filter((h) => fitsWant(mwS, h) || h.id === pre).map((h) => h.id)));
      setGive(new Set(ml.filter((h) => fitsWant(twS, h)).map((h) => h.id)));
    })();
  }, [profile, userId, params]);

  const tag = (list: Have[], wants: WantRow[], prefs: Pref[]): Tagged[] =>
    list.map((h) => ({ ...h, wanted: fitsWant(wants, h), prefHit: wants.some((w) => w.card_id === h.card.id) ? null : prefHit(prefs, h.card, lk) }))
      .sort((a, b) => Number(b.wanted) - Number(a.wanted) || Number(!!b.prefHit) - Number(!!a.prefHit));
  const theirTagged = useMemo(() => tag(theirs, myWants, myPrefs), [theirs, myWants, myPrefs, lk]); // eslint-disable-line react-hooks/exhaustive-deps
  const myTagged = useMemo(() => tag(mine, theirWants, theirPrefs), [mine, theirWants, theirPrefs, lk]); // eslint-disable-line react-hooks/exhaustive-deps

  const initialFor = (items: Tagged[]): Filter => items.some((h) => h.wanted) ? "wants" : items.some((h) => h.prefHit) ? "prefs" : "all";

  const value = (list: Have[], sel: Set<string>) =>
    list.filter((h) => sel.has(h.id)).reduce((s, h) => s + (estValue(printingPrice(prices.get(h.card.id), h.edition, h.finish), h.condition) ?? 0), 0);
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
      proposer_id: profile.id, recipient_id: userId,
    }).select("id").single();
    if (e1 || !trade) { setError(e1?.message ?? "Couldn't create the trade."); setBusy(false); return; }
    const items = [
      ...theirs.filter((h) => get.has(h.id)).map((h) => ({ trade_id: trade.id, owner_id: userId, have_id: h.id, card_id: h.card.id, condition: h.condition, edition: h.edition, finish: h.finish, stamp: h.stamp, est_value: estValue(printingPrice(prices.get(h.card.id), h.edition, h.finish), h.condition) })),
      ...mine.filter((h) => give.has(h.id)).map((h) => ({ trade_id: trade.id, owner_id: profile.id, have_id: h.id, card_id: h.card.id, condition: h.condition, edition: h.edition, finish: h.finish, stamp: h.stamp, est_value: estValue(printingPrice(prices.get(h.card.id), h.edition, h.finish), h.condition) })),
    ];
    const { error: e2 } = await supabase.from("trade_items").insert(items);
    if (e2) { setError(e2.message); setBusy(false); return; }
    if (note.trim()) await supabase.from("trade_messages").insert({ trade_id: trade.id, sender_id: profile.id, body: note.trim() });
    nav(`/trades/${trade.id}`, { replace: true });
  }

  if (other === undefined) return <Loading />;
  if (other === null) return <div className="empty">Trader not found.</div>;

  const ready = profileReady(profile);
  const canSend = ready && get.size > 0 && give.size > 0 && !busy;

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

      {theirPrefs.length > 0 && (
        <details className="card prefs-fold">
          <summary className="between">
            <span className="small"><b>{other.display_name} is also open to</b> {theirPrefs.length} favorite{theirPrefs.length === 1 ? "" : "s"}</span>
            <svg className="fold-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </summary>
          <div className="stack" style={{ gap: 8, marginTop: 10 }}>
            <div className="chips">{theirPrefs.map((p) => <span key={p.id} className="pill blue">{prefLabel(p, lk)}</span>)}</div>
            <span className="tiny muted">Cards you have that fit these are marked under You give. Pick "Their prefs" there to see them.</span>
          </div>
        </details>
      )}

      {!ready && <Link to="/profile" className="notice">Confirm your age on your profile before sending a trade.</Link>}

      <div className="split">
      <Side title="You get" whose="Your" owner={`${other.display_name}'s card`} items={theirTagged} sel={get} onToggle={(id) => toggle(get, id, setGet)}
        prefs={myPrefs} lk={lk} prices={prices} initial={initialFor(theirTagged)}
        empty={`${other.display_name} hasn't listed any cards yet.`} />
      <Side title="You give" whose="Their" owner="Your card" items={myTagged} sel={give} onToggle={(id) => toggle(give, id, setGive)}
        prefs={theirPrefs} lk={lk} prices={prices} initial={initialFor(myTagged)}
        empty="Your haves list is empty. Add cards from search first." />
      </div>

      <div className="card stack">
        <div className="between small muted"><span>You give <b style={{ color: "var(--ink)" }}>{money(giveV)}</b></span><span>You get <b style={{ color: "var(--ink)" }}>{money(getV)}</b></span></div>
        <div className="meter"><div className="zone" /><div className="dot" style={{ left: `${fairness.pos}%`, background: `var(--${fairness.cls === "green" ? "green" : fairness.cls === "red" ? "red" : "muted"})` }} /></div>
        <span className={`pill ${fairness.cls}`} style={{ alignSelf: "flex-start" }}>{fairness.label}</span>
      </div>

      <section className="stack">
        <div className="notice">You'll pick the meetup spot and time together after {other.display_name} accepts the cards. Set your preferred spot on your profile so it's suggested first.</div>
        <label className="field"><span>Note to {other.display_name} (optional)</span>
          <textarea className="textarea" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything they should know?" />
        </label>
      </section>

      <ErrorBox message={error} />
      <button className="btn block" disabled={!canSend} onClick={send}>{busy ? "Sending…" : "Send trade request"}</button>
      {!canSend && ready && <p className="tiny muted center">Pick at least one card each way.</p>}
    </>
  );
}
