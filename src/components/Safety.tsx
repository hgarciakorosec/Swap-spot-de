import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { ErrorBox } from "./ui";

type Kind = "user" | "trade" | "message" | "review" | "event";
const REASONS: [string, string][] = [
  ["scam", "Scam or trying to get money"],
  ["fake_cards", "Fake or misdescribed cards"],
  ["no_show", "Didn't show up"],
  ["harassment", "Harassment or bullying"],
  ["inappropriate", "Inappropriate words or pictures"],
  ["unsafe", "Made me feel unsafe"],
  ["underage", "May be under 18 without a parent"],
  ["other", "Something else"],
];

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="safety-h" tabIndex={-1} ref={box}>
        <div className="between">
          <h2 id="safety-h" style={{ fontSize: 20 }}>{title}</h2>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** "Report" link that opens a short form. Reports go to the Swap Spot team for review. */
export function ReportButton(props: { kind: Kind; targetUserId: string | null; targetId?: string; label?: string; name?: string; className?: string }) {
  const { kind, targetUserId, targetId, label = "Report", name, className = "linkbtn tiny" } = props;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [blockNext, setBlockNext] = useState(false);
  const close = () => { setOpen(false); setDone(false); setReason(""); setDetails(""); setErr(null); };

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!reason) { setErr("Pick what happened."); return; }
    setBusy(true); setErr(null);
    const { error } = await supabase.from("reports").insert({ kind, target_user_id: targetUserId, target_id: targetId ?? null, reason, details: details.trim() || null });
    setBusy(false);
    if (error) { setErr("Couldn't send the report. Please try again."); return; }
    setDone(true);
  }

  const what = { user: "this trader", trade: "this trade", message: "this message", review: "this review", event: "this event" }[kind];
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>
      {open && (
        <Sheet title={done ? "Thanks for telling us" : `Report ${what}`} onClose={close}>
          {done ? (
            <div className="stack">
              <p className="small">We'll look into it. If you ever feel unsafe, leave and call 911.</p>
              {targetUserId && <button type="button" className="btn ghost" onClick={() => { close(); setBlockNext(true); }}>Block {name ?? "this trader"}</button>}
              <button type="button" className="btn ghost" onClick={close}>Done</button>
            </div>
          ) : (
            <form className="stack" onSubmit={send}>
              <fieldset className="stack" style={{ gap: 8, border: 0, padding: 0, margin: 0 }}>
                <legend className="small muted" style={{ marginBottom: 8 }}>What happened?</legend>
                {REASONS.map(([k, t]) => (
                  <label key={k} className={`agree-point ${reason === k ? "on" : ""}`} style={{ padding: 12, alignItems: "center" }}>
                    <input type="radio" name="reason" value={k} checked={reason === k} onChange={() => setReason(k)} />
                    <span className="small">{t}</span>
                  </label>
                ))}
              </fieldset>
              <label className="field"><span>More details (optional)</span>
                <textarea className="textarea" rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
              </label>
              <ErrorBox message={err} />
              <button className="btn block" disabled={busy}>{busy ? "Sending…" : "Send report"}</button>
              <p className="tiny muted center">The person you report isn't told who reported them.</p>
            </form>
          )}
        </Sheet>
      )}
      {blockNext && targetUserId && <BlockButton userId={targetUserId} name={name} startOpen hideTrigger onCancel={() => setBlockNext(false)} />}
    </>
  );
}

/** Block: they can't trade, chat or friend you, and you disappear from each other's matches. */
export function BlockButton({ userId, name, after, className = "btn ghost small", startOpen = false, hideTrigger = false, onCancel }: {
  userId: string; name?: string; after?: () => void; className?: string; startOpen?: boolean; hideTrigger?: boolean; onCancel?: () => void;
}) {
  const nav = useNavigate();
  const [ask, setAskState] = useState(startOpen);
  const setAsk = (v: boolean) => { setAskState(v); if (!v) onCancel?.(); };
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function block() {
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc("block_user", { p_user: userId });
    setBusy(false);
    if (error) { setErr("Couldn't block. Please try again."); return; }
    setAsk(false); after?.();
    nav("/", { replace: true });
  }
  return (
    <>
      {!hideTrigger && <button type="button" className={className} onClick={() => setAsk(true)}>Block{name ? ` ${name}` : ""}</button>}
      {ask && (
        <Sheet title={`Block ${name ?? "this trader"}?`} onClose={() => setAsk(false)}>
          <ul className="small stack" style={{ gap: 6, paddingLeft: 18, margin: 0 }}>
            <li>They can't send you trades, messages or friend requests.</li>
            <li>You won't see each other's cards, matches or listings.</li>
            <li>Open trades between you are cancelled, and you're no longer friends.</li>
            <li>They aren't told. You can unblock anytime in Profile.</li>
          </ul>
          <ErrorBox message={err} />
          <div className="row">
            <button type="button" className="btn ghost" onClick={() => setAsk(false)}>Cancel</button>
            <button type="button" className="btn danger grow" disabled={busy} onClick={block}>{busy ? "Blocking…" : "Block"}</button>
          </div>
        </Sheet>
      )}
    </>
  );
}

/** Profile section: people you've blocked, with Unblock. */
export function BlockedList() {
  const { profile } = useAuth();
  const [rows, setRows] = useState<Array<{ blocked_id: string; who: { display_name: string; username: string } | null }> | null>(null);
  const load = () => {
    if (!profile) return;
    supabase.from("blocks").select("blocked_id, who:profiles!blocks_blocked_id_fkey(display_name, username)").eq("blocker_id", profile.id)
      .then(({ data }) => setRows((data ?? []) as never));
  };
  useEffect(load, [profile]);
  if (!rows || rows.length === 0) return null;
  return (
    <section className="card stack" style={{ gap: 8 }}>
      <span className="bold">Blocked</span>
      {rows.map((r) => (
        <div key={r.blocked_id} className="between">
          <span className="small">{r.who?.display_name ?? "Trader"} <span className="muted">@{r.who?.username}</span></span>
          <button type="button" className="btn ghost small" onClick={async () => {
            await supabase.from("blocks").delete().eq("blocker_id", profile!.id).eq("blocked_id", r.blocked_id);
            load();
          }}>Unblock</button>
        </div>
      ))}
    </section>
  );
}

/** Profile section: permanently delete the account after typing DELETE. */
export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function del(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc("delete_my_account", { p_confirm: word });
    if (error) { setBusy(false); setErr(error.message.includes("DELETE") ? "Type DELETE to confirm." : "Couldn't delete your account. Please try again."); return; }
    await supabase.auth.signOut();
  }
  return (
    <>
      <button type="button" className="linkbtn small" style={{ color: "var(--red)" }} onClick={() => setOpen(true)}>Delete my account</button>
      {open && (
        <Sheet title="Delete your account?" onClose={() => setOpen(false)}>
          <p className="small">This can't be undone. It permanently removes your profile, binder, wants, favorites, friends, messages and reviews. Open trades are cancelled. Past trades stay in the other trader's history without your name.</p>
          <form className="stack" onSubmit={del}>
            <label className="field"><span>Type DELETE to confirm</span>
              <input className="input" value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" autoCapitalize="characters" />
            </label>
            <ErrorBox message={err} />
            <div className="row">
              <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Keep my account</button>
              <button className="btn danger grow" disabled={busy || word.trim().toUpperCase() !== "DELETE"}>{busy ? "Deleting…" : "Delete forever"}</button>
            </div>
          </form>
        </Sheet>
      )}
    </>
  );
}
