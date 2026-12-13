import { useState } from "react";
import { downloadIcs, eventDateParts, eventWhen, mapsUrl, type LocalEvent } from "../lib/events";

const TAG: Record<string, string> = { pokemon: "Pokémon", sports: "Sports cards", tcg: "Other TCGs", trade: "Trade night" };

export function EventCard({ event: e, compact = false }: { event: LocalEvent; compact?: boolean }) {
  const [open, setOpen] = useState(!compact);
  const [flyer, setFlyer] = useState(false);
  const d = eventDateParts(e.starts_at);
  return (
    <article className="card event-card">
      <div className="row" style={{ alignItems: "flex-start" }}>
        <div className="event-date" aria-hidden="true"><span>{d.month}</span><b>{d.day}</b></div>
        <div className="grow stack" style={{ gap: 4 }}>
          <span className="bold">{e.title}</span>
          <span className="small muted">{eventWhen(e)}</span>
          <span className="small">{e.venue}{e.town ? `, ${e.town}` : ""}</span>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            {e.admission && <span className="pill green">{/^free/i.test(e.admission) ? "Free admission" : e.admission}</span>}
            {e.tags.map((t) => <span key={t} className="pill gray">{TAG[t] ?? t}</span>)}
            {e.status === "pending" && <span className="pill amber">Waiting for review</span>}
          </div>
        </div>
        {e.flyer_url && (
          <button type="button" className="event-flyer" onClick={() => setFlyer(true)} aria-label={`Open the flyer for ${e.title}`}>
            <img src={e.flyer_url} alt="" loading="lazy" />
          </button>
        )}
      </div>

      {compact && !open ? (
        <button type="button" className="linkish small bold" onClick={() => setOpen(true)}>Details</button>
      ) : (
        <div className="stack" style={{ gap: 10, marginTop: 10 }}>
          {e.details && <p className="small" style={{ whiteSpace: "pre-line" }}>{e.details}</p>}
          {e.address && <span className="small muted">{e.address}</span>}
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <a className="btn small ghost" href={mapsUrl(e)} target="_blank" rel="noopener noreferrer">Directions</a>
            <button type="button" className="btn small ghost" onClick={() => downloadIcs(e)}>Add to calendar</button>
            {e.link_url && <a className="btn small ghost" href={e.link_url} target="_blank" rel="noopener noreferrer">Event page</a>}
          </div>
        </div>
      )}

      {flyer && e.flyer_url && (
        <div className="lightbox" role="dialog" aria-label={`${e.title} flyer`} onClick={() => setFlyer(false)}>
          <img src={e.flyer_url} alt={`Flyer for ${e.title}`} />
          <button type="button" className="btn small" onClick={() => setFlyer(false)}>Close</button>
        </div>
      )}
    </article>
  );
}
