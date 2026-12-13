import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";

type Row = { id: string; requester_id: string; addressee_id: string; status: "pending" | "accepted" };

/** Add / accept / cancel a friendship with one trader. */
export function FriendButton({ userId, name, tradeId, block }: { userId: string; name: string; tradeId?: string; block?: boolean }) {
  const { profile } = useAuth();
  const [row, setRow] = useState<Row | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!profile) return;
    const { data } = await supabase.from("friendships").select("id, requester_id, addressee_id, status")
      .or(`and(requester_id.eq.${profile.id},addressee_id.eq.${userId}),and(requester_id.eq.${userId},addressee_id.eq.${profile.id})`)
      .maybeSingle();
    setRow((data as Row | null) ?? null);
  }, [profile, userId]);

  useEffect(() => { load(); }, [load]);

  async function run(fn: string, args: Record<string, unknown>) {
    setBusy(true); setError(null);
    const { error } = await supabase.rpc(fn, args);
    if (error) setError(error.message);
    await load(); setBusy(false);
  }

  if (!profile || profile.id === userId || row === undefined) return null;
  const cls = `btn small ${block ? "block" : ""}`;

  let button;
  if (!row) button = <button className={cls} disabled={busy} onClick={() => run("send_friend_request", { p_user: userId, p_trade: tradeId ?? null })}>Add {name} as a friend</button>;
  else if (row.status === "accepted") button = <span className="pill green" style={{ alignSelf: "flex-start", padding: "8px 12px" }}>✓ Friends with {name}</span>;
  else if (row.addressee_id === profile.id) button = (
    <div className="row" style={{ gap: 8 }}>
      <button className={cls} disabled={busy} onClick={() => run("respond_friend_request", { p_id: row.id, p_accept: true })}>Accept friend request</button>
      <button className="btn small ghost" disabled={busy} onClick={() => run("respond_friend_request", { p_id: row.id, p_accept: false })}>Decline</button>
    </div>
  );
  else button = (
    <div className="row" style={{ gap: 8 }}>
      <span className="pill amber" style={{ padding: "8px 12px" }}>Friend request sent</span>
      <button className="linkbtn small" disabled={busy} onClick={() => run("remove_friendship", { p_id: row.id })}>Cancel</button>
    </div>
  );

  return (
    <div className="stack" style={{ gap: 6 }}>
      {button}
      {error && <span className="tiny" style={{ color: "var(--red)" }}>{error}</span>}
    </div>
  );
}
