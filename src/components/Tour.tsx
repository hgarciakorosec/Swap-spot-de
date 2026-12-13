import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { profileReady, useAuth } from "../lib/auth";
import { Icon, SwapIcon } from "./ui";

type Step = { art: ReactNode; title: string; body: ReactNode };

const big = (name: Parameters<typeof Icon>[0]["name"]) => <Icon name={name} size={44} />;
const Glyph = ({ children }: { children: ReactNode }) => (
  <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

const STEPS: Step[] = [
  {
    art: <SwapIcon size={48} />,
    title: "Welcome to Swap Spot DE",
    body: <>Trade Pokémon cards with collectors around Delaware. <b>Card for card, no cash.</b> Here's how it works in a few quick steps.</>,
  },
  {
    art: big("binder"),
    title: "Fill your binder",
    body: <><b>Haves</b> are cards you'll trade. <b>Wants</b> are cards you're hunting. Search any card, then pick its printing and condition. Use <b>Bulk add</b> in your Binder to add a whole set or collection at once.</>,
  },
  {
    art: <Glyph><path d="m12 3 2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z" /></Glyph>,
    title: "Pick your favorites",
    body: <>In <b>Profile</b>, choose your favorite Pokémon, illustrators, eras and sets. Traders can then offer you cards you'd love even when they aren't on your want list.</>,
  },
  {
    art: big("home"),
    title: "See who matches",
    body: <><b>Home</b> lists traders who have cards you want. <b>Two-way</b> means you each have something the other wants. Switch to <b>New haves</b> or <b>New wants</b> to see what people just listed.</>,
  },
  {
    art: big("trades"),
    title: "Build a fair trade",
    body: <>Pick cards from both binders and send an offer. Estimated values from market prices show both sides so the swap stays even. Nothing is ever paid or shipped through the app.</>,
  },
  {
    art: <Glyph><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></Glyph>,
    title: "Meet up in public",
    body: <>Once you both accept, each of you suggests an approved public spot, like a Delaware card shop, and you agree on a time. At the meetup, check in, swap, then mark the trade complete. Under 18? A parent or guardian needs to say it's OK.</>,
  },
  {
    art: big("friends"),
    title: "Review and make friends",
    body: <>After a trade, leave a quick review so others know who's great to trade with. Add friends by username to see their binders anytime.</>,
  },
  {
    art: <Glyph><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></Glyph>,
    title: "Find local events",
    body: <>Card shows and trade nights are at the bottom of <b>Home</b>. Know of one? Suggest it on the Events page.</>,
  },
];

const TourCtx = createContext<{ openTour: () => void }>({ openTour: () => {} });
export const useTour = () => useContext(TourCtx);

/** Shows the tour the first time someone signs in, and lets any page reopen it. */
export function TourProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const [open, setOpen] = useState(false);
  const shownFor = useRef<string | null>(null);
  const seenKey = profile ? `tour-done-${profile.id}` : "";

  useEffect(() => {
    if (!profile || shownFor.current === profile.id) return;
    shownFor.current = profile.id;
    let seenHere = false;
    try { seenHere = localStorage.getItem(seenKey) === "1"; } catch { /* storage blocked */ }
    if (!profile.tour_done_at && !seenHere) setOpen(true);
  }, [profile, seenKey]);

  const close = useCallback(() => {
    setOpen(false);
    if (!profile) return;
    try { localStorage.setItem(seenKey, "1"); } catch { /* storage blocked */ }
    if (!profile.tour_done_at) supabase.from("profiles").update({ tour_done_at: new Date().toISOString() }).eq("id", profile.id).then(() => {});
  }, [profile, seenKey]);

  return (
    <TourCtx.Provider value={{ openTour: () => setOpen(true) }}>
      {children}
      {open && <TourDialog onClose={close} ready={!!profile && profileReady(profile)} />}
    </TourCtx.Provider>
  );
}

function TourDialog({ onClose, ready }: { onClose: () => void; ready: boolean }) {
  const [i, setI] = useState(0);
  const nav = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const last = i === STEPS.length - 1;
  const s = STEPS[i];

  useEffect(() => { box.current?.focus(); }, [i]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setI((n) => Math.min(n + 1, STEPS.length - 1));
      if (e.key === "ArrowLeft") setI((n) => Math.max(n - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [onClose]);

  const finish = (to: string) => { onClose(); nav(to); };

  return (
    <div className="tour-backdrop">
      <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title" tabIndex={-1} ref={box}>
        <div className="between">
          <span className="tiny muted bold">{i + 1} of {STEPS.length}</span>
          {!last && <button type="button" className="tour-skip" onClick={onClose}>Skip tour</button>}
        </div>
        <div className="tour-art" aria-hidden="true">{s.art}</div>
        <h2 id="tour-title" className="tour-title">{s.title}</h2>
        <p className="tour-body">{s.body}</p>
        {last && <p className="tiny muted center">You can replay this tour anytime with the <b>?</b> button at the top, or from your Profile.</p>}
        <div className="tour-dots" aria-hidden="true">
          {STEPS.map((_, n) => <button key={n} type="button" tabIndex={-1} className={n === i ? "on" : ""} onClick={() => setI(n)} />)}
        </div>
        <div className="row">
          {i > 0 && <button type="button" className="btn ghost" onClick={() => setI(i - 1)}>Back</button>}
          {!last ? (
            <button type="button" className="btn grow" onClick={() => setI(i + 1)}>{i === 0 ? "Show me around" : "Next"}</button>
          ) : ready ? (
            <button type="button" className="btn grow" onClick={() => finish("/search")}>Start adding cards</button>
          ) : (
            <button type="button" className="btn grow" onClick={() => finish("/profile")}>Finish my profile</button>
          )}
        </div>
      </div>
    </div>
  );
}
