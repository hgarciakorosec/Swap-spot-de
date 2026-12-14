import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { CONDITION_NAMES, estValue, money, type Card, type Condition } from "../lib/types";
import { printingPrice, printingText, type Edition, type Finish, type Printing, type Stamp } from "../lib/printing";
import { PrintingBadges } from "./ui";

export type SheetCopy = {
  card: Card; condition: Condition; quantity: number;
  edition: Edition | null; finish: Finish; stamp: Stamp | null;
};

/** A pop-up with one listed copy's details while building a trade, with an add/remove button. */
export function CardSheet(props: {
  copy: SheetCopy; owner: string; prices: Printing[] | undefined; selected: boolean;
  tag: { text: string; cls: string } | null; onToggle: () => void; onClose: () => void;
}) {
  const { copy, owner, prices, selected, tag, onToggle, onClose } = props;
  const { card } = copy;
  const box = useRef<HTMLDivElement>(null);
  const [artist, setArtist] = useState<string | null>(card.artist ?? null);
  const [big, setBig] = useState(false);

  useEffect(() => {
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [onClose]);

  useEffect(() => {
    if (card.artist) return;
    supabase.from("card_details").select("artist").eq("id", card.id).maybeSingle()
      .then(({ data }) => { if (data?.artist) setArtist(data.artist); });
  }, [card.id, card.artist]);

  const nm = printingPrice(prices, copy.edition, copy.finish);
  const value = estValue(nm, copy.condition);
  const img = card.image_large ?? card.image_small;

  return (
    <div className="sheet-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabIndex={-1} ref={box}>
        <div className="between">
          <span className="tiny muted bold">{owner}</span>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>

        <div className="sheet-body">
          <button type="button" className="sheet-img" onClick={() => img && setBig(true)} aria-label={img ? `Enlarge ${card.name}` : undefined} disabled={!img}>
            {img ? <img src={img} alt={`${card.name}, ${card.set_name}`} /> : <span className="sheet-noimg">No photo yet</span>}
          </button>

          <div className="stack" style={{ gap: 10, minWidth: 0 }}>
            <div className="stack" style={{ gap: 2 }}>
              <h2 id="sheet-title" style={{ fontSize: 24 }}>{card.name}</h2>
              <span className="small muted">{card.set_name} · #{card.number}{card.rarity ? ` · ${card.rarity}` : ""}</span>
            </div>
            <PrintingBadges edition={copy.edition} finish={copy.finish} stamp={copy.stamp} />
            {tag && <span className={`pill ${tag.cls}`} style={{ alignSelf: "flex-start" }}>{tag.text}</span>}

            <dl className="sheet-facts">
              <dt>Condition</dt><dd>{CONDITION_NAMES[copy.condition]}</dd>
              <dt>Printing</dt><dd>{printingText(copy.edition, copy.finish, copy.stamp, { showNormal: true }) || "Standard"}</dd>
              {copy.quantity > 1 && <><dt>Copies listed</dt><dd>{copy.quantity}</dd></>}
              {artist && <><dt>Illustrator</dt><dd>{artist}</dd></>}
              <dt>Est. value</dt><dd className="bold">{money(value)}{nm != null && copy.condition !== "NM" ? <span className="muted small" style={{ display: "block", fontWeight: 400 }}>{money(nm)} if Near Mint</span> : null}</dd>
            </dl>
            <span className="tiny muted">Values are estimates from recent TCGplayer market prices for this printing, adjusted for condition.</span>
          </div>
        </div>

        <div className="row">
          <button type="button" className="btn ghost" onClick={onClose}>Close</button>
          <button type="button" className={`btn grow ${selected ? "danger" : ""}`} onClick={() => { onToggle(); onClose(); }}>
            {selected ? "Remove from trade" : "Add to trade"}
          </button>
        </div>
      </div>

      {big && img && (
        <div className="lightbox" role="dialog" aria-label={`${card.name} large photo`} onClick={() => setBig(false)}>
          <img src={img} alt={`${card.name}, ${card.set_name}`} />
          <button type="button" className="btn small" onClick={() => setBig(false)}>Close</button>
        </div>
      )}
    </div>
  );
}
