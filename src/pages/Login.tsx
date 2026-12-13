import { useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import { ErrorBox, SwapIcon } from "../components/ui";

export default function Login() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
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
      const { data, error } = await supabase.auth.signUp({
        email, password,
        options: { data: { display_name: name.trim() }, emailRedirectTo: window.location.origin },
      });
      if (error) setError(error.message);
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
