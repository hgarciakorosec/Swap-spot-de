import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { cleanUsername, loadFriendships, USERNAME_RE, type Friendship } from "../lib/friends";
import { Avatar, ErrorBox, Loading } from "../components/ui";

export default function Friends() {
  const { profile } = useAuth();
  const [rows, setRows] = useState<Friendship[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => setRows(await loadFriendships()), []);
  useEffect(() => { load(); }, [load]);

  async function add(e: FormEvent) {
    e.preventDefault();
    const u = cleanUsername(name);
    setMsg(null); setError(null);
    if (!USERNAME_RE.test(u)) { setError("Usernames are 3 to 20 letters, numbers or underscores."); return; }
    if (u === profile?.username) { setError("That's your own username."); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc("send_friend_request_by_username", { p_username: u });
    if (error) setError(error.message);
    else { setMsg(data === "accepted" ? `You and @${u} are now friends.` : `Friend request sent to @${u}.`); setName(""); }
    await load(); setBusy(false);
  }

  async function act(fn: string, args: Record<string, unknown>) {
    setError(null);
    const { error } = await supabase.rpc(fn, args);
    if (error) setError(error.message);
    load();
  }

  if (!profile) return null;
  const other = (f: Friendship) => (f.requester_id === profile.id
    ? { id: f.addressee_id, p: f.addressee } : { id: f.requester_id, p: f.requester });
  const incoming = (rows ?? []).filter((f) => f.status === "pending" && f.addressee_id === profile.id);
  const sent = (rows ?? []).filter((f) => f.status === "pending" && f.requester_id === profile.id);
  const friends = (rows ?? []).filter((f) => f.status === "accepted");

  const Person = ({ f, children }: { f: Friendship; children: React.ReactNode }) => {
    const o = other(f);
    return (
      <div className="card row" style={{ padding: 12, flexWrap: "wrap" }}>
        <Link to={`/u/${o.id}`} className="row grow" style={{ color: "var(--ink)", minWidth: 180 }}>
          <Avatar name={o.p?.display_name ?? "Trader"} id={o.id} size={40} />
          <span className="stack grow" style={{ gap: 2 }}>
            <span className="bold ellipsis">{o.p?.display_name ?? "Trader"}</span>
            <span className="small muted ellipsis">@{o.p?.username}{o.p?.town ? ` · ${o.p.town}` : ""}{f.via_trade_id ? " · met trading" : ""}</span>
          </span>
        </Link>
        <div className="row" style={{ gap: 8 }}>{children}</div>
      </div>
    );
  };

  return (
    <>
      <h1>Friends</h1>

      <form className="card stack" onSubmit={add}>
        <label className="field"><span>Add a friend by username</span>
          <div className="row">
            <input className="input grow" value={name} onChange={(e) => setName(e.target.value)} placeholder="@username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={21} />
            <button className="btn" disabled={busy || cleanUsername(name).length < 3}>Send</button>
          </div>
        </label>
        <p className="tiny muted">Your username is <b>@{profile.username}</b>. Share it with people you trade with. <Link to="/profile">Change it</Link></p>
        {msg && <p className="small" role="status" style={{ color: "var(--green)" }}>{msg}</p>}
        <ErrorBox message={error} />
      </form>

      {rows === null ? <Loading /> : (
        <>
          {incoming.length > 0 && (
            <section className="stack">
              <h2>Friend requests · {incoming.length}</h2>
              <div className="list-grid">{incoming.map((f) => (
                <Person key={f.id} f={f}>
                  <button className="btn small" onClick={() => act("respond_friend_request", { p_id: f.id, p_accept: true })}>Accept</button>
                  <button className="btn small ghost" onClick={() => act("respond_friend_request", { p_id: f.id, p_accept: false })}>Decline</button>
                </Person>
              ))}</div>
            </section>
          )}

          <section className="stack">
            <h2>Your friends{friends.length ? ` · ${friends.length}` : ""}</h2>
            {friends.length === 0 ? (
              <div className="empty">No friends yet. Add someone by username, or tap "Add as a friend" after a trade.</div>
            ) : <div className="list-grid">{friends.map((f) => (
              <Person key={f.id} f={f}>
                <Link className="btn small ghost" to={`/u/${other(f).id}`}>Binder</Link>
                <Link className="btn small" to={`/trade/new/${other(f).id}`}>Trade</Link>
                <button className="linkbtn small" style={{ color: "var(--red)" }} onClick={() => act("remove_friendship", { p_id: f.id })}>Remove</button>
              </Person>
            ))}</div>}
          </section>

          {sent.length > 0 && (
            <section className="stack">
              <h2>Waiting for them</h2>
              <div className="list-grid">{sent.map((f) => (
                <Person key={f.id} f={f}>
                  <span className="pill amber">Sent</span>
                  <button className="linkbtn small" onClick={() => act("remove_friendship", { p_id: f.id })}>Cancel</button>
                </Person>
              ))}</div>
            </section>
          )}
        </>
      )}
    </>
  );
}
