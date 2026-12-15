import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { profileReady, useAuth } from "../lib/auth";
import { CONDITION_NAMES, estValue, money, type Card, type Condition } from "../lib/types";
import { emptyLookups, loadLookups, loadPrefs, prefHit, prefLabel, type Pref, type PrefLookups } from "../lib/prefs";
import { Avatar, ErrorBox, Loading, PrintingBadges, Stars, Thumb } from "../components/ui";
import { CardSheet } from "../components/CardSheet";
import { loadPrintingPrices, printingPrice, type Edition, type Finish, type Printing, type Stamp } from "../lib/printing";

type Have = { id: string; user_id: string; condition: Condition; quantity: number; edition: Edition | null; finish: Finish; stamp: Stamp | null; created_at: string; card: Card };
type Stats = { avg_rating: number | null; review_count: number; completed_trades: number };
type WantRow = { card_id: string; edition: Edition | null; finish: Finish | null };
/** A have fits a want when it is the same card and, if the want names a printing, that printing. */
const fitsWant = (wants: WantRow[], h: { card: { id: string }; edition: Edition | null; finish: Finish }) =>
  wants.some((w) => w.card_id === h.card.id && (!w.edition || w.edition === h.edition) && (!w.finish || w.finish === h.finish));
type Tagged = Have & { wanted: boolean; prefHit: string | null; value: number | null };
type Filter = "all" | "wanted" | "prefs";
type Sort = "value" | "newest" | "name" | "set";
const PAGE = 20;

const Plus = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;
const Tick = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>;
const Zoom = () => <span className="zoom-badge" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4-4" /></svg></span>;

/** Add / remove button used on every card. */
function AddBtn({ on, name, onClick }: { on: boolean; name: string; onClick: () => void }) {
  return (
    <button type="button" className={`add-btn ${on ? "on" : ""}`} aria-pressed={on} onClick={onClick}
      aria-label={on ? `Remove ${name} from the trade` : `Add ${name} to the trade`}>
      {on ? <Tick /> : <Plus />}
    </button>
  );
}

/** A horizontal strip of matching cards with an "Add all" button. */
function MatchStrip(props: { title: string; items: Tagged[]; sel: Set<string>; onToggle: (id: string) => void; onAddAll: () => void; onOpen: (h: Tagged) => void; empty: string }) {
  const { title, items, sel, onToggle, onAddAll, onOpen, empty } = props;
  const notIn = items.filter((h) => !sel.has(h.id)).length;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="between">
        <span className="small bold">{title} · {items.length}</span>
        {items.length > 1 && notIn > 0 && <button type="button" className="linkbtn small" onClick={onAddAll}>Add all {notIn}</button>}
      </div>
      {items.length === 0 ? <span className="tiny muted">{empty}</span> : (
        <div className="match-strip">
          {items.map((h) => (
            <div key={h.id} className={`match-tile ${sel.has(h.id) ? "on" : ""}`}>
              <button type="button" className="match-img" onClick={() => onOpen(h)} aria-label={`Details for ${h.card.name}`}>
                {h.card.image_small ? <img src={h.card.image_small} alt="" loading="lazy" /> : <span className="match-noimg" />}
                <Zoom />
              </button>
              <span className="tiny bold ellipsis">{h.card.name}</span>
              <div className="between" style={{ gap: 4 }}>
                <span className="tiny muted">{money(h.value)}</span>
                <AddBtn on={sel.has(h.id)} name={h.card.name} onClick={() => onToggle(h.id)} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** One binder: search, filter, sort and a list shown 20 at a time. */
function Binder(props: {
  side: "get" | "give"; title: string; whose: string; items: Tagged[]; sel: Set<string>; onToggle: (id: string) => void;
  onOpen: (h: Tagged) => void; empty: string;
}) {
  const { side, title, whose, items, sel, onToggle, onOpen, empty } = props;
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("value");
  const [shown, setShown] = useState(PAGE);
  useEffect(() => setShown(PAGE), [q, filter, sort]);

  const wantedN = items.filter((h) => h.wanted).length;
  const prefsN = items.filter((h) => h.prefHit).length;
  const list = useMemo(() => {
    const words = q.toLowerCase().replace("#", " ").split(/\s+/).filter(Boolean);
    let l = items.filter((h) => {
      if (filter === "wanted" && !h.wanted) return false;
      if (filter === "prefs" && !h.prefHit) return false;
      if (!words.length) return true;
      const hay = `${h.card.name} ${h.card.set_name} ${h.card.number} ${h.card.artist ?? ""}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    l = [...l].sort((a, b) =>
      sort === "value" ? (b.value ?? -1) - (a.value ?? -1)
        : sort === "newest" ? b.created_at.localeCompare(a.created_at)
          : sort === "name" ? a.card.name.localeCompare(b.card.name)
            : a.card.set_name.localeCompare(b.card.set_name) || a.card.number.localeCompare(b.card.number, undefined, { numeric: true }));
    return l;
  }, [items, q, filter, sort]);

  return (
    <section className={`stack binder-panel side-${side}`} aria-label={title}>
      <h2 className="binder-title">{title} <span className="muted small">· {items.length}</span></h2>
      {items.length === 0 ? <p className="small muted">{empty}</p> : (
        <>
          <label className="search-field">
            <span className="sr-only">Search {title.toLowerCase()}</span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, set or number" />
          </label>
          <div className="row" style={{ gap: 8 }}>
            <label className="grow"><span className="sr-only">Show</span>
              <select className="select" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
                <option value="all">All cards ({items.length})</option>
                <option value="wanted">On {whose} want list ({wantedN})</option>
                <option value="prefs">Fits {whose} favorites ({prefsN})</option>
              </select>
            </label>
            <label className="grow"><span className="sr-only">Sort</span>
              <select className="select" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                <option value="value">Highest value</option>
                <option value="newest">Newest listed</option>
                <option value="name">Name A–Z</option>
                <option value="set">By set</option>
              </select>
            </label>
          </div>
          {list.length === 0 && <p className="small muted">No cards match. Try fewer words or another filter.</p>}
          <div className="stack" style={{ gap: 8 }}>
            {list.slice(0, shown).map((h) => {
              const on = sel.has(h.id);
              return (
                <div key={h.id} className="select-item trade-row" data-on={on}>
                  <button type="button" className="row-thumb" onClick={() => onOpen(h)} aria-label={`Details for ${h.card.name}`}>
                    <Thumb card={h.card} /><Zoom />
                  </button>
                  <span className="grow stack" style={{ gap: 3, padding: "4px 0" }}>
                    <span className="bold ellipsis">{h.card.name}</span>
                    <span className="small muted ellipsis">{h.card.set_name} · #{h.card.number} · {CONDITION_NAMES[h.condition]}</span>
                    <PrintingBadges edition={h.edition} finish={h.finish} stamp={h.stamp} />
                    {h.wanted ? <span className="pill green" style={{ alignSelf: "flex-start" }}>On {whose} want list</span>
                      : h.prefHit ? <span className="pill blue" style={{ alignSelf: "flex-start" }}>Fits {whose} favorites: {h.prefHit}</span> : null}
                  </span>
                  <span className="stack" style={{ gap: 8, alignItems: "flex-end", justifyContent: "center", padding: "4px 4px 4px 0" }}>
                    <span className="bold small">{money(h.value)}</span>
                    <AddBtn on={on} name={h.card.name} onClick={() => onToggle(h.id)} />
                  </span>
                </div>
              );
            })}
          </div>
          {list.length > shown && (
            <button type="button" className="btn ghost block" onClick={() => setShown(shown + PAGE)}>
              Show more ({list.length - shown} left)
            </button>
          )}
        </>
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
  const [side, setSide] = useState<"get" | "give">("get");
  const [open, setOpen] = useState<{ h: Tagged; side: "get" | "give" } | null>(null);
  const [review, setReview] = useState(false);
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
      const sel = "id, user_id, condition, quantity, edition, finish, stamp, created_at, card:cards(*)";
      const [{ data: t }, { data: m }, { data: mw }, { data: tw }, mp, tp, lookups] = await Promise.all([
        supabase.from("haves").select(sel).eq("user_id", userId),
        supabase.from("haves").select(sel).eq("user_id", profile.id),
        supabase.from("wants").select("card_id, edition, finish").eq("user_id", profile.id),
        supabase.from("wants").select("card_id, edition, finish").eq("user_id", userId),
        loadPrefs(profile.id), loadPrefs(userId), loadLookups(),
      ]);
      const tl = (t ?? []) as unknown as Have[];
      const ml = (m ?? []) as unknown as Have[];
      setTheirs(tl); setMine(ml);
      setMyWants((mw ?? []) as WantRow[]); setTheirWants((tw ?? []) as WantRow[]);
      setMyPrefs(mp); setTheirPrefs(tp); setLk(lookups);
      const ids = [...new Set([...tl, ...ml].map((h) => h.card.id))];
      setPrices(await loadPrintingPrices(ids));
      // A card picked on its own page ("Propose a trade") starts in the tray. Matches are added on purpose.
      const pre = params.get("get");
      if (pre) setGet(new Set(tl.filter((h) => h.id === pre).map((h) => h.id)));
    })();
  }, [profile, userId, params]);

  const tag = (list: Have[], wants: WantRow[], prefs: Pref[]): Tagged[] =>
    list.map((h) => ({
      ...h,
      wanted: fitsWant(wants, h),
      prefHit: wants.some((w) => w.card_id === h.card.id) ? null : prefHit(prefs, h.card, lk),
      value: estValue(printingPrice(prices.get(h.card.id), h.edition, h.finish), h.condition),
    }));
  const theirTagged = useMemo(() => tag(theirs, myWants, myPrefs), [theirs, myWants, myPrefs, lk, prices]); // eslint-disable-line react-hooks/exhaustive-deps
  const myTagged = useMemo(() => tag(mine, theirWants, theirPrefs), [mine, theirWants, theirPrefs, lk, prices]); // eslint-disable-line react-hooks/exhaustive-deps
  const theyHaveIWant = useMemo(() => theirTagged.filter((h) => h.wanted).sort((a, b) => (b.value ?? 0) - (a.value ?? 0)), [theirTagged]);
  const iHaveTheyWant = useMemo(() => myTagged.filter((h) => h.wanted).sort((a, b) => (b.value ?? 0) - (a.value ?? 0)), [myTagged]);

  const sum = (list: Tagged[], sel: Set<string>) => list.filter((h) => sel.has(h.id)).reduce((s, h) => s + (h.value ?? 0), 0);
  const getV = sum(theirTagged, get);
  const giveV = sum(myTagged, give);
  const fairness = useMemo(() => {
    const total = getV + giveV;
    if (!total) return { pos: 50, label: "Add cards to see the balance", cls: "gray" };
    const pos = Math.max(4, Math.min(96, (getV / total) * 100));
    const diff = Math.abs(getV - giveV) / Math.max(getV, giveV);
    if (diff <= 0.1) return { pos, label: "Fair trade", cls: "green" };
    if (diff <= 0.25) return { pos, label: getV > giveV ? "Close · you get a bit more" : "Close · you give a bit more", cls: "amber" };
    return { pos, label: getV > giveV ? "Uneven · you get a lot more" : "Uneven · you give a lot more", cls: "red" };
  }, [getV, giveV]);

  // "Even it out": cards the other side would like that close most of the gap.
  const suggestions = useMemo(() => {
    const gap = getV - giveV;
    if (!getV || !giveV || Math.abs(gap) / Math.max(getV, giveV) <= 0.1) return { side: null as null | "get" | "give", cards: [] as Tagged[] };
    const pool = gap > 0 ? myTagged.filter((h) => !give.has(h.id)) : theirTagged.filter((h) => !get.has(h.id));
    const cards = pool.filter((h) => (h.wanted || h.prefHit) && h.value != null && h.value <= Math.abs(gap) * 1.25)
      .sort((a, b) => Math.abs((a.value ?? 0) - Math.abs(gap)) - Math.abs((b.value ?? 0) - Math.abs(gap))).slice(0, 3);
    return { side: gap > 0 ? "give" as const : "get" as const, cards };
  }, [getV, giveV, myTagged, theirTagged, get, give]);

  function toggle(set: Set<string>, id: string, fn: (s: Set<string>) => void) {
    const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); fn(n);
  }
  const toggleGet = (id: string) => toggle(get, id, setGet);
  const toggleGive = (id: string) => toggle(give, id, setGive);

  async function send() {
    if (!profile) return;
    setBusy(true); setError(null);
    const { data: trade, error: e1 } = await supabase.from("trades").insert({ proposer_id: profile.id, recipient_id: userId }).select("id").single();
    if (e1 || !trade) { setError(e1?.message ?? "Couldn't create the trade."); setBusy(false); return; }
    const row = (h: Tagged, owner: string) => ({ trade_id: trade.id, owner_id: owner, have_id: h.id, card_id: h.card.id, condition: h.condition, edition: h.edition, finish: h.finish, stamp: h.stamp, est_value: h.value });
    const items = [...theirTagged.filter((h) => get.has(h.id)).map((h) => row(h, userId)), ...myTagged.filter((h) => give.has(h.id)).map((h) => row(h, profile.id))];
    const { error: e2 } = await supabase.from("trade_items").insert(items);
    if (e2) { setError(e2.message); setBusy(false); return; }
    if (note.trim()) await supabase.from("trade_messages").insert({ trade_id: trade.id, sender_id: profile.id, body: note.trim() });
    nav(`/trades/${trade.id}`, { replace: true });
  }

  if (other === undefined) return <Loading />;
  if (other === null) return <div className="empty">Trader not found.</div>;

  const ready = profileReady(profile);
  const canSend = ready && get.size > 0 && give.size > 0 && !busy;
  const name = other.display_name;
  const openTag = (h: Tagged, s: "get" | "give") => {
    const whose = s === "get" ? "your" : "their";
    return h.wanted ? { text: `On ${whose} want list`, cls: "green" } : h.prefHit ? { text: `Fits ${whose} favorites: ${h.prefHit}`, cls: "blue" } : null;
  };
  const getList = theirTagged.filter((h) => get.has(h.id));
  const giveList = myTagged.filter((h) => give.has(h.id));

  return (
    <>
      <h1>Build your trade</h1>
      <Link to={`/u/${userId}`} className="card row" style={{ color: "var(--ink)" }}>
        <Avatar name={name} id={userId} size={48} />
        <div className="grow stack" style={{ gap: 4 }}>
          <span className="bold">{name}</span>
          <span className="small muted">{stats?.completed_trades ?? 0} trades{other.town ? ` · ${other.town}` : ""}</span>
        </div>
        <Stars value={stats?.avg_rating ?? null} />
      </Link>

      {theirPrefs.length > 0 && (
        <details className="card prefs-fold">
          <summary className="between">
            <span className="small"><b>{name} is also open to</b> {theirPrefs.length} favorite{theirPrefs.length === 1 ? "" : "s"}</span>
            <svg className="fold-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </summary>
          <div className="stack" style={{ gap: 8, marginTop: 10 }}>
            <div className="chips">{theirPrefs.map((p) => <span key={p.id} className="pill blue">{prefLabel(p, lk)}</span>)}</div>
            <span className="tiny muted">In your cards, pick "Fits their favorites" to see what you have from these.</span>
          </div>
        </details>
      )}

      {!ready && <Link to="/profile" className="notice">Confirm your age on your profile before sending a trade.</Link>}

      <section className="card stack" aria-labelledby="matches-h">
        <h2 id="matches-h" style={{ fontSize: 17 }}>Matches</h2>
        <MatchStrip title={`${name} has, you want`} items={theyHaveIWant} sel={get} onToggle={toggleGet}
          onAddAll={() => setGet(new Set([...get, ...theyHaveIWant.map((h) => h.id)]))} onOpen={(h) => setOpen({ h, side: "get" })}
          empty={`Nothing from your want list yet. Browse ${name}'s cards below.`} />
        <MatchStrip title={`You have, ${name} wants`} items={iHaveTheyWant} sel={give} onToggle={toggleGive}
          onAddAll={() => setGive(new Set([...give, ...iHaveTheyWant.map((h) => h.id)]))} onOpen={(h) => setOpen({ h, side: "give" })}
          empty={`None of your cards are on ${name}'s want list. Browse your cards below.`} />
      </section>

      <div className="seg browse-switch" role="tablist" aria-label="Whose cards to browse">
        <button role="tab" aria-selected={side === "get"} onClick={() => setSide("get")}>{name}'s cards · {theirTagged.length}</button>
        <button role="tab" aria-selected={side === "give"} onClick={() => setSide("give")}>Your cards · {myTagged.length}</button>
      </div>
      <div className="browse-split" data-side={side}>
        <Binder side="get" title={`${name}'s cards`} whose="your" items={theirTagged} sel={get} onToggle={toggleGet}
          onOpen={(h) => setOpen({ h, side: "get" })} empty={`${name} hasn't listed any cards yet.`} />
        <Binder side="give" title="Your cards" whose="their" items={myTagged} sel={give} onToggle={toggleGive}
          onOpen={(h) => setOpen({ h, side: "give" })} empty="Your haves list is empty. Add cards from search first." />
      </div>

      <div className="tray" role="region" aria-label="Your trade">
        <button type="button" className="tray-main" onClick={() => setReview(true)}>
          <span className="tray-counts">
            <span>You get <b>{get.size}</b> · {money(getV)}</span>
            <span>You give <b>{give.size}</b> · {money(giveV)}</span>
          </span>
          <span className="meter tray-meter" aria-hidden="true"><span className="zone" /><span className="dot" style={{ left: `${fairness.pos}%`, background: `var(--${fairness.cls === "green" ? "green" : fairness.cls === "red" ? "red" : "muted"})` }} /></span>
          <span className={`tray-label ${fairness.cls}`}>{fairness.label}</span>
        </button>
        <button type="button" className="btn" onClick={() => setReview(true)} disabled={!get.size && !give.size}>Review</button>
      </div>

      {open && (
        <CardSheet copy={open.h} owner={open.side === "get" ? `${name}'s card` : "Your card"} prices={prices.get(open.h.card.id)}
          selected={(open.side === "get" ? get : give).has(open.h.id)} tag={openTag(open.h, open.side)}
          onToggle={() => (open.side === "get" ? toggleGet : toggleGive)(open.h.id)} onClose={() => setOpen(null)} />
      )}

      {review && (
        <div className="sheet-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setReview(false); }}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="review-h">
            <div className="between">
              <h2 id="review-h" style={{ fontSize: 22 }}>Review your trade</h2>
              <button type="button" className="sheet-close" onClick={() => setReview(false)} aria-label="Close">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
              </button>
            </div>
            <div className="split">
              {([["You get", getList, toggleGet, `Nothing yet. Add cards from ${name}'s binder.`], ["You give", giveList, toggleGive, "Nothing yet. Add cards from your binder."]] as const).map(([label, list, tog, none]) => (
                <section key={label} className="stack" style={{ gap: 8 }}>
                  <div className="between"><span className="bold">{label} · {list.length}</span><span className="bold">{money(list.reduce((s, h) => s + (h.value ?? 0), 0))}</span></div>
                  {list.length === 0 ? <span className="small muted">{none}</span> : list.map((h) => (
                    <div key={h.id} className="row review-row">
                      <Thumb card={h.card} />
                      <span className="grow stack" style={{ gap: 2 }}>
                        <span className="bold small ellipsis">{h.card.name}</span>
                        <span className="tiny muted ellipsis">{h.card.set_name} · {CONDITION_NAMES[h.condition]}</span>
                      </span>
                      <span className="small">{money(h.value)}</span>
                      <button type="button" className="sheet-close" onClick={() => tog(h.id)} aria-label={`Remove ${h.card.name}`}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                      </button>
                    </div>
                  ))}
                </section>
              ))}
            </div>

            <div className="stack" style={{ gap: 8 }}>
              <div className="meter"><div className="zone" /><div className="dot" style={{ left: `${fairness.pos}%`, background: `var(--${fairness.cls === "green" ? "green" : fairness.cls === "red" ? "red" : "muted"})` }} /></div>
              <span className={`pill ${fairness.cls}`} style={{ alignSelf: "flex-start" }}>{fairness.label}</span>
            </div>

            {suggestions.side && suggestions.cards.length > 0 && (
              <div className="stack" style={{ gap: 8 }}>
                <span className="small bold">Even it out: {suggestions.side === "give" ? `add one of yours ${name} would like` : `ask for one more you'd like`}</span>
                {suggestions.cards.map((h) => (
                  <div key={h.id} className="row review-row">
                    <Thumb card={h.card} />
                    <span className="grow stack" style={{ gap: 2 }}>
                      <span className="bold small ellipsis">{h.card.name}</span>
                      <span className="tiny muted ellipsis">{h.wanted ? "On the want list" : `Fits favorites: ${h.prefHit}`}</span>
                    </span>
                    <span className="small">{money(h.value)}</span>
                    <AddBtn on={false} name={h.card.name} onClick={() => (suggestions.side === "give" ? toggleGive : toggleGet)(h.id)} />
                  </div>
                ))}
              </div>
            )}

            <p className="tiny muted">You'll pick the meetup spot and time together after {name} accepts.</p>
            <label className="field"><span>Note to {name} (optional)</span>
              <textarea className="textarea" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything they should know?" />
            </label>
            <ErrorBox message={error} />
            {!ready && <Link to="/profile" className="notice">Confirm your age on your profile before sending a trade.</Link>}
            <button className="btn block" disabled={!canSend} onClick={send}>{busy ? "Sending…" : "Send trade request"}</button>
            {!canSend && ready && <p className="tiny muted center">Add at least one card each way.</p>}
          </div>
        </div>
      )}
    </>
  );
}
