import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { CONDITION_NAMES, estValue, money, type Card, type Condition } from "../lib/types";
import { Loading, PrintingBadges, Thumb } from "../components/ui";
import { loadPrintingPrices, printingPrice, type Edition, type Finish, type Printing, type Stamp } from "../lib/printing";

type Row = { id: string; condition?: Condition; min_condition?: Condition; quantity?: number; edition?: Edition | null; finish?: Finish | null; stamp?: Stamp | null; card: Card | null };

export default function Binder() {
  const { profile } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "wants" ? "wants" : "haves";
  const [rows, setRows] = useState<Row[] | null>(null);
  const [prices, setPrices] = useState<Map<string, Printing[]>>(new Map());
  const [counts, setCounts] = useState({ haves: 0, wants: 0 });

  const load = useCallback(async () => {
    if (!profile) return;
    setRows(null);
    const sel = tab === "haves" ? "id, condition, quantity, edition, finish, stamp, card:cards(*)" : "id, min_condition, edition, finish, card:cards(*)";
    const { data } = await supabase.from(tab).select(sel).eq("user_id", profile.id).order("created_at", { ascending: false });
    const list = (data ?? []) as unknown as Row[];
    const ids = list.map((r) => r.card?.id).filter(Boolean) as string[];
    setPrices(await loadPrintingPrices(ids));
    setRows(list);
    const [h, w] = await Promise.all([
      supabase.from("haves").select("id", { count: "exact", head: true }).eq("user_id", profile.id),
      supabase.from("wants").select("id", { count: "exact", head: true }).eq("user_id", profile.id),
    ]);
    setCounts({ haves: h.count ?? 0, wants: w.count ?? 0 });
  }, [profile, tab]);

  useEffect(() => { load(); }, [load]);

  async function remove(id: string) {
    await supabase.from(tab).delete().eq("id", id);
    load();
  }

  const total = (rows ?? []).reduce((s, r) => s + (r.card && r.condition ? estValue(printingPrice(prices.get(r.card.id), r.edition, r.finish), r.condition, r.quantity ?? 1) ?? 0 : 0), 0);

  return (
    <>
      <div className="between" style={{ flexWrap: "wrap" }}>
        <h1>My binder</h1>
        <div className="row" style={{ gap: 8 }}>
          <Link to={`/binder/bulk?to=${tab}`} className="btn small ghost">Bulk add</Link>
          <Link to="/search" className="btn small">Add cards</Link>
        </div>
      </div>
      <div className="seg" role="tablist">
        <button role="tab" aria-selected={tab === "haves"} onClick={() => setParams({})}>My haves · {counts.haves}</button>
        <button role="tab" aria-selected={tab === "wants"} onClick={() => setParams({ tab: "wants" })}>My wants · {counts.wants}</button>
      </div>
      {tab === "haves" && rows && rows.length > 0 && <p className="small muted">Estimated binder value: <b style={{ color: "var(--ink)" }}>{money(total)}</b></p>}
      {rows === null ? <Loading /> : rows.length === 0 ? (
        <div className="empty">
          {tab === "haves" ? "List cards you're willing to trade." : "List cards you're looking for."}
          <Link to="/search" className="btn small">Find cards</Link>
        </div>
      ) : (
        <div className="list-grid">
          {rows.map((r) => r.card && (
            <div key={r.id} className="card row" style={{ padding: 10 }}>
              <Link to={`/card/${r.card.id}`}><Thumb card={r.card} /></Link>
              <Link to={`/card/${r.card.id}`} className="grow stack" style={{ gap: 2, color: "var(--ink)" }}>
                <span className="bold ellipsis">{r.card.name}</span>
                <span className="small muted ellipsis">{r.card.set_name} · {r.card.number}</span>
                <span className="tiny muted">{tab === "haves" ? `${CONDITION_NAMES[r.condition!]}${(r.quantity ?? 1) > 1 ? ` · x${r.quantity}` : ""}` : `Accepts ${r.min_condition} or better`}</span>
                <PrintingBadges edition={r.edition} finish={r.finish} stamp={r.stamp} any={tab === "wants"} />
              </Link>
              <div className="stack" style={{ alignItems: "flex-end", gap: 4 }}>
                <span className="bold small">{money(tab === "haves" ? estValue(printingPrice(prices.get(r.card.id), r.edition, r.finish), r.condition!, r.quantity ?? 1) : printingPrice(prices.get(r.card.id), r.edition, r.finish ?? undefined))}</span>
                <button className="linkbtn tiny" style={{ color: "var(--red)", padding: 4 }} onClick={() => remove(r.id)} aria-label={`Remove ${r.card.name}`}>Remove</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
