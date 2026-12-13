import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { CONDITION_NAMES, estValue, money, type Card, type Condition } from "../lib/types";
import { Loading, PrintingBadges, Thumb } from "./ui";
import { loadPrintingPrices, printingPrice, type Edition, type Finish, type Printing, type Stamp } from "../lib/printing";

type Row = { id: string; condition?: Condition; min_condition?: Condition; edition?: Edition | null; finish?: Finish | null; stamp?: Stamp | null; card: Card | null };

/** A friend's full haves and wants, shown only once you're friends. */
export function FriendBinder({ userId, name }: { userId: string; name: string }) {
  const { profile } = useAuth();
  const [isFriend, setIsFriend] = useState<boolean | null>(null);
  const [tab, setTab] = useState<"haves" | "wants">("haves");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [prices, setPrices] = useState<Map<string, Printing[]>>(new Map());
  const [myWants, setMyWants] = useState<Set<string>>(new Set());
  const [myHaves, setMyHaves] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!profile || profile.id === userId) { setIsFriend(false); return; }
    supabase.from("friendships").select("id").eq("status", "accepted")
      .or(`and(requester_id.eq.${profile.id},addressee_id.eq.${userId}),and(requester_id.eq.${userId},addressee_id.eq.${profile.id})`)
      .maybeSingle().then(({ data }) => setIsFriend(!!data));
    Promise.all([
      supabase.from("wants").select("card_id").eq("user_id", profile.id),
      supabase.from("haves").select("card_id").eq("user_id", profile.id),
    ]).then(([w, h]) => {
      setMyWants(new Set((w.data ?? []).map((x) => x.card_id)));
      setMyHaves(new Set((h.data ?? []).map((x) => x.card_id)));
    });
  }, [profile, userId]);

  useEffect(() => {
    if (!isFriend) return;
    setRows(null);
    const sel = tab === "haves" ? "id, condition, edition, finish, stamp, card:cards(*)" : "id, min_condition, edition, finish, card:cards(*)";
    supabase.from(tab).select(sel).eq("user_id", userId).order("created_at", { ascending: false }).limit(200)
      .then(async ({ data }) => {
        const list = ((data ?? []) as unknown as Row[]).filter((r) => r.card);
        const ids = [...new Set(list.map((r) => r.card!.id))];
        setPrices(await loadPrintingPrices(ids));
        setRows(list);
      });
  }, [isFriend, tab, userId]);

  if (!isFriend) return null;

  return (
    <section className="stack">
      <h2>{name}'s binder</h2>
      <div className="seg" role="tablist">
        <button role="tab" aria-selected={tab === "haves"} onClick={() => setTab("haves")}>Haves</button>
        <button role="tab" aria-selected={tab === "wants"} onClick={() => setTab("wants")}>Wants</button>
      </div>
      {rows === null ? <Loading /> : rows.length === 0 ? (
        <div className="empty">{name} hasn't listed any {tab} yet.</div>
      ) : (
        <div className="stack" style={{ gap: 8 }}>
          {rows.map((r) => {
            const c = r.card!;
            const tag = tab === "haves"
              ? (myWants.has(c.id) ? { cls: "green", text: "On your want list" } : null)
              : (myHaves.has(c.id) ? { cls: "green", text: "You have this" } : null);
            const to = tab === "haves" ? `/trade/new/${userId}?get=${r.id}` : `/card/${c.id}`;
            return (
              <Link key={r.id} to={to} className="card row" style={{ padding: 10, color: "var(--ink)" }}>
                <Thumb card={c} />
                <span className="grow stack" style={{ gap: 3 }}>
                  <span className="bold ellipsis">{c.name}</span>
                  <span className="small muted ellipsis">{c.set_name} · {tab === "haves" ? CONDITION_NAMES[r.condition!] : `Accepts ${r.min_condition} or better`}</span>
                  <PrintingBadges edition={r.edition} finish={r.finish} stamp={r.stamp} any={tab === "wants"} />
                  {tag && <span className={`pill ${tag.cls}`} style={{ alignSelf: "flex-start" }}>{tag.text}</span>}
                </span>
                <span className="bold small">{money(tab === "haves" ? estValue(printingPrice(prices.get(c.id), r.edition, r.finish), r.condition!) : printingPrice(prices.get(c.id), r.edition, r.finish))}</span>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
