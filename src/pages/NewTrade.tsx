import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { profileReady, useAuth } from "../lib/auth";
import { CONDITION_NAMES, SPOT_KIND, estValue, money, type Card, type Condition, type Spot } from "../lib/types";
import { loadPrefs, loadSets, prefHit, prefLabel, type CardSet, type Pref } from "../lib/prefs";
import { Avatar, ErrorBox, Loading, Stars, Thumb } from "../components/ui";

type Have = { id: string; user_id: string; condition: Condition; quantity: number; card: Card };
type Stats = { avg_rating: number | null; review_count: number; completed_trades: number };
type Filter = "wants" | "prefs" | "all";
type Tagged = Have & { wanted: boolean; prefHit: string | null };

function nextSaturday2pm() {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T14:00`;
}

const sectionLabel = { fontFamily: "Inter", letterSpacing: "0.06em", textTransform: "uppercase" as const, fontWeight: 700, fontSize: 13 };

/** One side of the trade: filter tabs (wants / preferences / all), optional narrowing by a single preference, and the card list. */
function Side(props: {
  title: string; whose: string; items: Tagged[]; sel: Set<string>; onToggle: (id: string) => void;
  prefs: Pref[]; setsById: Map<string, CardSet>; prices: Map<string, number | null>; empty: string; initial: Filter;
}) {
  const { title, whose, items, sel, onToggle, prefs, setsById, prices, empty, initial } = props;
  const [filter, setFilter] = useState<Filter>(initial);
  const [onePref, setOnePref] = useState<string>("");
  useEffect(() => setFilter(initial), [initial]);

  const wantsN = items.filter((h) => h.wanted).length;
  const prefsN = items.filter((h) => h.prefHit).length;
  const matchesOnePref = (h: Tagged) => {
    if (!onePref) return true;
    const p = prefs.find((x) => x.id === onePref);
    if (!p) return true;
    const set = setsById.get(h.card.set_id);
    return p.kind === "set" ? h.card.set_id === p.value : set?.series === p.value;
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
            <div className="chips">
              <button className="chip" aria-pressed={!onePref} onClick={() => setOnePref("")}>All preferences</button>
              {prefs.map((p) => <button key={p.id} className="chip" aria-pressed={onePref === p.id} onClick={() => setOnePref(p.id)}>{prefLabel(p, setsById)}</button>)}
            </div>
          )}
          {filter === "prefs" && prefs.length === 0 && <p className="small muted">{whose === "Their" ? "They haven't" : "You haven't"} set any era or set preferences.</p>}
          {shown.length === 0 && filter !== "all" && <p className="small muted">Nothing here. Try another filter.</p>}
          <div className="stack" style={{ gap: 8 }}>
            {shown.map((h) => (
              <button key={h.id} type="button" className="select-item" aria-pressed={sel.has(h.id)} onClick={() => onToggle(h.id)}>
                <span className="check" aria-hidden="true">{sel.has(h.id) && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><path d="m5 12 5 5 9-10" /></svg>}</span>
                <Thumb card={h.card} />
                <span className="grow stack" style={{ gap: 3 }}>
                  <span className="bold ellipsis">{h.card.name}</span>
                  <span className="small muted ellipsis">{h.card.set_name} · {CONDITION_NAMES[h.condition]}</span>
                  {h.wanted ? <span className="pill green" style={{ alignSelf: "flex-start" }}>On {whose.toLowerCase()} want list</span>
                    : h.prefHit ? <span className="pill blue" style={{ alignSelf: "flex-start" }}>Fits {whose.toLowerCase()} prefs: {h.prefHit}</span> : null}
                </span>
                <span className="bold small">{money(estValue(prices.get(h.card.id), h.condition))}</span>
              </button>
            ))}
          </div>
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
  const [myWants, setMyWants] = useState<Set<string>>(new Set());
  const [theirWants, setTheirWants] = useState<Set<string>>(new Set());
  const [myPrefs, setMyPrefs] = useState<Pref[]>([]);
  const [theirPrefs, setTheirPrefs] = useState<Pref[]>([]);
  const [setsById, setSetsById] = useState<Map<string, CardSet>>(new Map());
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
      const [{ data: t }, { data: m }, { data: mw }, { data: tw }, { data: sp }, mp, tp, sets] = await Promise.all([
        supabase.from("haves").select(sel).eq("user_id", userId),
        supabase.from("haves").select(sel).eq("user_id", profile.id),
        supabase.from("wants").select("card_id").eq("user_id", profile.id),
        supabase.from("wants").select("card_id").eq("user_id", userId),
        supabase.from("meetup_spots").select("id, name, kind, address, town, county, phone, hours_note").order("county").order("town"),
        loadPrefs(profile.id), loadPrefs(userId), loadSets(),
      ]);
      const tl = (t ?? []) as unknown as Have[];
      const ml = (m ?? []) as unknown as Have[];
      const mwS = new Set((mw ?? []).map((w) => w.card_id));
      const twS = new Set((tw ?? []).map((w) => w.card_id));
      setTheirs(tl); setMine(ml); setSpots((sp ?? []) as Spot[]);
      setMyWants(mwS); setTheirWants(twS); setMyPrefs(mp); setTheirPrefs(tp);
      setSetsById(new Map(sets.map((s) => [s.id, s])));
      const ids = [...new Set([...tl, ...ml].map((h) => h.card.id))];
      const { data: p } = ids.length ? await supabase.from("card_market").select("card_id, market").in("card_id", ids) : { data: [] };
      setPrices(new Map((p ?? []).map((x: { card_id: string; market: number | null }) => [x.card_id, x.market])));
      const pre = params.get("get");
      // Only exact wants are pre-selected; preference matches are shown as suggestions.
      setGet(new Set(tl.filter((h) => mwS.has(h.card.id) || h.id === pre).map((h) => h.id)));
      setGive(new Set(ml.filter((h) => twS.has(h.card.id)).map((h) => h.id)));
    })();
  }, [profile, userId, params]);

  const tag = (list: Have[], wants: Set<string>, prefs: Pref[]): Tagged[] =>
    list.map((h) => ({ ...h, wanted: wants.has(h.card.id), prefHit: wants.has(h.card.id) ? null : prefHit(prefs, h.card.set_id, setsById) }))
      .sort((a, b) => Number(b.wanted) - Number(a.wanted) || Number(!!b.prefHit) - Number(!!a.prefHit));
  const theirTagged = useMemo(() => tag(theirs, myWants, myPrefs), [theirs, myWants, myPrefs, setsById]); // eslint-disable-line react-hooks/exhaustive-deps
  const myTagged = useMemo(() => tag(mine, theirWants, theirPrefs), [mine, theirWants, theirPrefs, setsById]); // eslint-disable-line react-hooks/exhaustive-deps

  const initialFor = (items: Tagged[]): Filter => items.some((h) => h.wanted) ? "wants" : items.some((h) => h.prefHit) ? "prefs" : "all";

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
        <div className="card stack" style={{ gap: 8 }}>
          <span className="small bold">{other.display_name} is also open to</span>
          <div className="chips">{theirPrefs.map((p) => <span key={p.id} className="pill blue">{prefLabel(p, setsById)}</span>)}</div>
          <span className="tiny muted">Cards you have from these are marked below so you can suggest them.</span>
        </div>
      )}

      {!ready && <Link to="/profile" className="notice">Confirm your age on your profile before sending a trade.</Link>}

      <Side title="You get" whose="Your" items={theirTagged} sel={get} onToggle={(id) => toggle(get, id, setGet)}
        prefs={myPrefs} setsById={setsById} prices={prices} initial={initialFor(theirTagged)}
        empty={`${other.display_name} hasn't listed any cards yet.`} />
      <Side title="You give" whose="Their" items={myTagged} sel={give} onToggle={(id) => toggle(give, id, setGive)}
        prefs={theirPrefs} setsById={setsById} prices={prices} initial={initialFor(myTagged)}
        empty="Your haves list is empty. Add cards from search first." />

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
