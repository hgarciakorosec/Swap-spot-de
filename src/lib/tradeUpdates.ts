import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { supabase } from "./supabase";
import { useAuth } from "./auth";

/**
 * Trades with something new from the other trader since you last opened them
 * (a new offer, an answer, a meetup suggestion, a message, a check-in).
 * Refreshes on every page change, when the app comes back to the front, and each minute.
 */
export function useTradeUpdates(): Set<string> {
  const { profile } = useAuth();
  const loc = useLocation();
  const [ids, setIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!profile) return;
    let live = true;
    const load = () => supabase.rpc("my_trade_updates").then(({ data }) => {
      if (live && data) setIds(new Set((data as Array<{ trade_id: string }>).map((r) => r.trade_id)));
    });
    load();
    const t = window.setInterval(load, 60000);
    const onShow = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { live = false; window.clearInterval(t); document.removeEventListener("visibilitychange", onShow); };
  }, [profile, loc.pathname]);
  return ids;
}
