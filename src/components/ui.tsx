import { NavLink, Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { AgreementGate } from "./Agreement";
import { useTradeUpdates } from "../lib/tradeUpdates";
import { TourProvider, useTour } from "./Tour";
import { useEffect, useState, type ReactNode } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { initials, type Card, money } from "../lib/types";

export function SwapIcon({ color = "#FFC83D", size = 20 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 7h11l-3-3" /><path d="M17 17H6l3 3" />
    </svg>
  );
}

const icons: Record<string, ReactNode> = {
  home: <path d="M3 10.5 12 3l9 7.5V21H3z" />,
  binder: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6" /></>,
  trades: <><path d="M7 7h11l-3-3" /><path d="M17 17H6l3 3" /></>,
  profile: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>,
  friends: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c1-3.5 3.5-5.5 6.5-5.5s5.5 2 6.5 5.5" /><circle cx="17" cy="9" r="2.8" /><path d="M16 14.6c2.6 0 4.6 1.6 5.5 4.4" /></>,
};

function useIncomingRequests() {
  const { profile } = useAuth();
  const [n, setN] = useState(0);
  const loc = useLocation();
  useEffect(() => {
    if (!profile) return;
    supabase.from("friendships").select("id", { count: "exact", head: true })
      .eq("addressee_id", profile.id).eq("status", "pending")
      .then(({ count }) => setN(count ?? 0));
  }, [profile, loc.pathname]);
  return n;
}

export function Icon({ name, size = 22 }: { name: keyof typeof icons; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {icons[name]}
    </svg>
  );
}

const TOP_LEVEL = ["/", "/binder", "/trades", "/friends", "/profile"];

/** Where Back goes when there is no earlier page in this visit (e.g. opened from a link or the Home Screen). */
function fallbackFor(path: string): string {
  if (path.startsWith("/card/")) return "/search";
  if (path.startsWith("/trades/")) return "/trades";
  if (path.startsWith("/u/")) return "/friends";
  if (path.startsWith("/binder/")) return "/binder";
  return "/";
}

function BackButton() {
  const nav = useNavigate();
  const loc = useLocation();
  const canGoBack = (window.history.state?.idx ?? 0) > 0;
  return (
    <button type="button" className="back-btn" aria-label="Back"
      onClick={() => (canGoBack ? nav(-1) : nav(fallbackFor(loc.pathname), { replace: true }))}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
      <span>Back</span>
    </button>
  );
}

export function Layout() {
  return <AgreementGate><TourProvider><LayoutInner /></TourProvider></AgreementGate>;
}

function HelpButton() {
  const { openTour } = useTour();
  return (
    <button type="button" className="help-btn" onClick={openTour} aria-label="Take the app tour" title="App tour">?</button>
  );
}

function LayoutInner() {
  const requests = useIncomingRequests();
  const tradeNews = useTradeUpdates().size;
  const loc = useLocation();
  const isTop = TOP_LEVEL.includes(loc.pathname);
  // Each new page starts at the top
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  return (
    <div className="app">
      <header className="topbar">
        {isTop ? (
          <Link to="/" className="brand" aria-label="Swap Spot DE home">
            <span className="brand-mark"><SwapIcon /></span>
            <span className="brand-name">Swap Spot DE</span>
          </Link>
        ) : <BackButton />}
        <div className="row" style={{ gap: 8 }}>
          <HelpButton />
          <Link to="/search" className="btn small ghost">Find cards</Link>
        </div>
      </header>
      <nav className="nav" aria-label="Main">
        <NavLink to="/" end><Icon name="home" /><span>Home</span></NavLink>
        <NavLink to="/binder"><Icon name="binder" /><span>Binder</span></NavLink>
        <NavLink to="/trades" aria-label={tradeNews ? `Trades, ${tradeNews} with updates` : "Trades"}>
          <Icon name="trades" /><span>Trades</span>{tradeNews > 0 && <span className="nav-badge" aria-hidden="true">{tradeNews}</span>}
        </NavLink>
        <NavLink to="/friends" aria-label={requests ? `Friends, ${requests} new requests` : "Friends"}>
          <Icon name="friends" /><span>Friends</span>{requests > 0 && <span className="nav-badge" aria-hidden="true">{requests}</span>}
        </NavLink>
        <NavLink to="/profile"><Icon name="profile" /><span>Profile</span></NavLink>
      </nav>
      <main className="main"><div className="page"><Outlet /></div></main>
    </div>
  );
}

const tints = ["#FFC83D", "#B8C8FF", "#C9EBD6", "#F6B49A", "#F3C1DC", "#D8CCFF"];
export function Avatar({ name, id, size = 44 }: { name: string; id?: string; size?: number }) {
  const t = tints[(id ?? name).split("").reduce((a, c) => a + c.charCodeAt(0), 0) % tints.length];
  return <span className="avatar" style={{ background: t, width: size, height: size, fontSize: size * 0.34 }} aria-hidden="true">{initials(name)}</span>;
}

export function CardTile({ card, market, to }: { card: Card; market?: number | null; to?: string }) {
  return (
    <Link to={to ?? `/card/${card.id}`} className="card-tile">
      {card.image_small ? <img src={card.image_small} alt="" loading="lazy" /> : <span className="card-tile-img" />}
      <span className="bold small" style={{ lineHeight: 1.2 }}>{card.name}</span>
      <span className="tiny muted">{card.set_name} · {card.number}</span>
      {market !== undefined && <span className="tiny muted">Est. {money(market)}</span>}
    </Link>
  );
}

export function Thumb({ card }: { card: Pick<Card, "image_small"> | null | undefined }) {
  return card?.image_small ? <img className="thumb" src={card.image_small} alt="" loading="lazy" /> : <span className="thumb" />;
}

export function Stars({ value }: { value: number | null }) {
  if (value == null) return <span className="tiny muted">No reviews yet</span>;
  return <span className="tiny muted">★ {value.toFixed(1)}</span>;
}

export function Loading() {
  return <p className="muted small center" style={{ padding: 24 }}>Loading…</p>;
}

export function ErrorBox({ message }: { message: string | null }) {
  return message ? <div className="error" role="alert">{message}</div> : null;
}

/** Badges that make a card's printing obvious: 1st Edition, Holo / Reverse Holo, stamps. */
export function PrintingBadges({ edition, finish, stamp, any }: { edition?: string | null; finish?: string | null; stamp?: string | null; any?: boolean }) {
  const ed = edition === "1st" ? "1st Edition" : edition === "unlimited" ? "Unlimited" : null;
  const fin = finish === "holo" ? "Holo" : finish === "reverse" ? "Reverse Holo" : finish === "normal" ? "Non-holo" : null;
  const st = stamp ? ({ promo: "Promo stamp", prerelease: "Prerelease stamp", staff: "Staff stamp", league: "League stamp", championship: "Championship stamp", other: "Stamped" } as Record<string, string>)[stamp] : null;
  if (!ed && !fin && !st) return any ? <span className="pill gray">Any printing</span> : null;
  return (
    <span className="chips" style={{ gap: 4 }}>
      {ed && <span className={`pill ${edition === "1st" ? "gold" : "gray"}`}>{ed}</span>}
      {fin && finish !== "normal" && <span className={`pill ${finish === "reverse" ? "rev" : "holo"}`}>{fin}</span>}
      {fin && finish === "normal" && <span className="pill gray">{fin}</span>}
      {st && <span className="pill stamp">{st}</span>}
    </span>
  );
}
