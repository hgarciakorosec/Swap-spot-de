import { useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import { ErrorBox, SwapIcon } from "../components/ui";
import { cleanUsername, USERNAME_RE } from "../lib/friends";

export default function Login() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError(error.message);
    } else {
      const u = cleanUsername(username);
      if (!USERNAME_RE.test(u)) { setError("Usernames are 3 to 20 letters, numbers or underscores."); setBusy(false); return; }
      const { data: free } = await supabase.rpc("username_available", { p_username: u });
      if (free === false) { setError(`@${u} is taken. Try another username.`); setBusy(false); return; }
      const { data, error } = await supabase.auth.signUp({
        email, password,
        options: { data: { display_name: name.trim(), username: u }, emailRedirectTo: window.location.origin },
      });
      if (error) setError(/rate limit/i.test(error.message)
        ? "Lots of people are signing up right now, so we can't send your confirmation email yet. Please try again in about an hour."
        : error.message);
      else if (!data.session) setSent(true);
    }
    setBusy(false);
  }

  return (
    <div className="auth-wrap">
      <div className="auth-box">
        <div className="row">
          <span className="brand-mark" style={{ width: 44, height: 44 }}><SwapIcon size={24} /></span>
          <div>
            <h1>Swap Spot DE</h1>
            <p className="muted small">Trade Pokémon cards with players near you in Delaware.</p>
          </div>
        </div>

        {sent ? (
          <div className="card stack">
            <h2>Check your email</h2>
            <p className="muted small">We sent a link to {email}. Tap it to finish creating your account, then come back and sign in.</p>
            <button className="linkbtn" onClick={() => { setSent(false); setMode("in"); }}>Back to sign in</button>
          </div>
        ) : (
          <form className="card stack" onSubmit={submit}>
            <div className="seg" role="tablist">
              <button type="button" role="tab" aria-selected={mode === "in"} onClick={() => setMode("in")}>Sign in</button>
              <button type="button" role="tab" aria-selected={mode === "up"} onClick={() => setMode("up")}>Create account</button>
            </div>
            {mode === "up" && (
              <label className="field">
                <span>Trader name (shown to others)</span>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={40} autoComplete="nickname" />
              </label>
            )}
            {mode === "up" && (
              <label className="field">
                <span>Username (friends add you with this)</span>
                <input className="input" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} required minLength={3} maxLength={21}
                  autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="letters, numbers, _" />
              </label>
            )}
            <label className="field">
              <span>Email</span>
              <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
            </label>
            <label className="field">
              <span>Password</span>
              <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8}
                autoComplete={mode === "in" ? "current-password" : "new-password"} />
            </label>
            <ErrorBox message={error} />
            <button className="btn block" disabled={busy}>{busy ? "One moment…" : mode === "in" ? "Sign in" : "Create account"}</button>
            {mode === "up" && <p className="tiny muted">Under 18? You'll need a parent or guardian's OK before you can trade.</p>}
          </form>
        )}
      </div>
    </div>
  );
}
