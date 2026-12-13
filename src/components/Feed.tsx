import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { CONDITION_NAMES, estValue, money, type Card, type Condition } from "../lib/types";
import { emptyLookups, loadLookups, loadPrefs, prefHit, type Pref, type PrefLookups } from "../lib/prefs";
import { Avatar, Loading, PrintingBadges, Thumb } from "./ui";
import { loadPrintingPrices, printingPrice, type Edition, type Finish, type Printing, type Stamp } from "../lib/printing";
import { friendIds } from "../lib/friends";

type Row = {
  id: string; user_id: string; created_at: string;
  condition?: Condition; min_condition?: Condition; edition?: Edition | null; finish?: Finish | null; stamp?: Stamp | null;
  card: Card | null; owner: { display_name: string; town: string | null } | null;
};

function ago(iso: string) {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60); if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24); if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** Recently listed haves or wants from other traders. */
export function Feed({ kind, me }: { kind: "haves" | "wants"; me: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [prices, setPrices] = useState<Map<string, Printing[]>>(new Map());
  const [myHaves, setMyHaves] = useState<Set<string>>(new Set());
  const [myWants, setMyWants] = useState<Set<string>>(new Set());
  const [myPrefs, setMyPrefs] = useState<Pref[]>([]);
  const [lk, setLk] = useState<PrefLookups>(emptyLookups);
  const [filter, setFilter] = useState<"all" | "me" | "friends">("all");
  const [friends, setFriends] = useState<Set<string>>(new Set());

  useEffect(() => {
    setRows(null);
    const cond = kind === "haves" ? "condition, edition, finish, stamp" : "min_condition, edition, finish";
    (async () => {
      const [{ data }, { data: h }, { data: w }, prefs, lookups] = await Promise.all([
        supabase.from(kind).select(`id, user_id, created_at, ${cond}, card:cards(*), owner:profiles(display_name, town)`)
          .neq("user_id", me).order("created_at", { ascending: false }).limit(50),
        supabase.from("haves").select("card_id").eq("user_id", me),
        supabase.from("wants").select("card_id").eq("user_id", me),
        loadPrefs(me), loadLookups(),
      ]);
      setFriends(await friendIds(me));
      const list = ((data ?? []) as unknown as Row[]).filter((r) => r.card);
      const ids = [...new Set(list.map((r) => r.card!.id))];
      setPrices(await loadPrintingPrices(ids));
      setMyHaves(new Set((h ?? []).map((x) => x.card_id)));
      setMyWants(new Set((w ?? []).map((x) => x.card_id)));
      setMyPrefs(prefs);
      setLk(lookups);
      setRows(list);
    })();
  }, [kind, me]);

  const tagged = useMemo(() => (rows ?? []).map((r) => {
    const card = r.card!;
    if (kind === "haves") {
      const wanted = myWants.has(card.id);
      const pref = wanted ? null : prefHit(myPrefs, card, lk);
      return { r, forMe: wanted || !!pref, tag: wanted ? { cls: "green", text: "On your want list" } : pref ? { cls: "blue", text: `Fits your prefs: ${pref}` } : null };
    }
    const iHave = myHaves.has(card.id);
    return { r, forMe: iHave, tag: iHave ? { cls: "green", text: "You have this" } : null };
  }), [rows, kind, myWants, myHaves, myPrefs, lk]);

  if (!rows) return <Loading />;
  const shown = filter === "me" ? tagged.filter((t) => t.forMe) : filter === "friends" ? tagged.filter((t) => friends.has(t.r.user_id)) : tagged;
  const friendCount = tagged.filter((t) => friends.has(t.r.user_id)).length;
  const forMeCount = tagged.filter((t) => t.forMe).length;

  return (
    <div className="stack">
      <div className="chips">
        <button className="chip" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>Everyone · {tagged.length}</button>
        <button className="chip" aria-pressed={filter === "friends"} onClick={() => setFilter("friends")}>Friends · {friendCount}</button>
        <button className="chip" aria-pressed={filter === "me"} onClick={() => setFilter("me")}>
          {kind === "haves" ? "Fits my wants & prefs" : "Cards I have"} · {forMeCount}
        </button>
      </div>

      {shown.length === 0 ? (
        <div className="empty">
          {tagged.length === 0
            ? `No one has listed ${kind === "haves" ? "cards to trade" : "wants"} yet. Check back soon.`
            : filter === "friends" ? "Your friends haven't listed anything recently."
            : kind === "haves" ? "Nothing new fits your wants or preferences yet." : "Nobody is looking for cards you have yet."}
        </div>
      ) : <div className="list-grid">{shown.map(({ r, tag }) => {
        const card = r.card!;
        const name = r.owner?.display_name ?? "Trader";
        const to = kind === "haves" ? `/trade/new/${r.user_id}?get=${r.id}`
          : myHaves.has(card.id) ? `/trade/new/${r.user_id}` : `/card/${card.id}`;
        const value = kind === "haves" ? estValue(printingPrice(prices.get(card.id), r.edition, r.finish), r.condition!) : printingPrice(prices.get(card.id), r.edition, r.finish);
        return (
          <div key={r.id} className="card stack" style={{ gap: 10, padding: 12 }}>
            <Link to={`/u/${r.user_id}`} className="row" style={{ gap: 8, color: "var(--ink)" }}>
              <Avatar name={name} id={r.user_id} size={28} />
              <span className="small grow ellipsis">
                <b>{name}</b>{friends.has(r.user_id) && <span className="pill green" style={{ marginLeft: 6, padding: "2px 6px" }}>Friend</span>} <span className="muted">{kind === "haves" ? "listed a card" : "is looking for"}{r.owner?.town ? ` · ${r.owner.town}` : ""}</span>
              </span>
              <span className="tiny muted">{ago(r.created_at)}</span>
            </Link>
            <Link to={to} className="row" style={{ color: "var(--ink)" }}>
              <Thumb card={card} />
              <span className="grow stack" style={{ gap: 3 }}>
                <span className="bold ellipsis">{card.name}</span>
                <span className="small muted ellipsis">{card.set_name} · {card.number}</span>
                <span className="tiny muted">
                  {kind === "haves" ? CONDITION_NAMES[r.condition!] : `Accepts ${r.min_condition} or better`} · Est. {money(value)}
                </span>
                <PrintingBadges edition={r.edition} finish={r.finish} stamp={r.stamp} any={kind === "wants"} />
                {tag && <span className={`pill ${tag.cls}`} style={{ alignSelf: "flex-start" }}>{tag.text}</span>}
              </span>
              <span className="small bold" style={{ color: "var(--blue)" }}>
                {kind === "haves" || myHaves.has(card.id) ? "Trade" : "View"}
              </span>
            </Link>
          </div>
        );
      })}</div>}
    </div>
  );
}
