import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { ErrorBox } from "./ui";

type Point = { key: string; heading: string; text: string };
type Version = { version: string; title: string; points: Point[] };
type State = { loading: boolean; current: Version | null; acceptedAt: string | null };

const Ctx = createContext<{ state: State; reload: () => void }>({ state: { loading: true, current: null, acceptedAt: null }, reload: () => {} });
export const useAgreement = () => useContext(Ctx);

/**
 * Every player must accept the current "Trade at your own risk and stay safe" agreement
 * before using the app. Each acceptance is saved with its version, time and device.
 */
export function AgreementGate({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const [state, setState] = useState<State>({ loading: true, current: null, acceptedAt: null });

  const reload = useCallback(async () => {
    if (!profile) return;
    const { data: v } = await supabase.rpc("current_agreement_version");
    const version = typeof v === "string" ? v : null;
    if (!version) { setState({ loading: false, current: null, acceptedAt: null }); return; }
    const [{ data: text }, { data: mine }] = await Promise.all([
      supabase.from("agreement_versions").select("version, title, points").eq("version", version).maybeSingle(),
      supabase.from("agreement_acceptances").select("accepted_at").eq("user_id", profile.id).eq("version", version).maybeSingle(),
    ]);
    setState({ loading: false, current: (text as Version | null) ?? null, acceptedAt: (mine as { accepted_at: string } | null)?.accepted_at ?? null });
  }, [profile]);

  useEffect(() => { reload(); }, [reload]);

  const mustAccept = !!profile && !state.loading && !!state.current && !state.acceptedAt;
  return (
    <Ctx.Provider value={{ state, reload }}>
      <div aria-hidden={mustAccept || undefined}>{children}</div>
      {mustAccept && state.current && <AgreementDialog version={state.current} onDone={reload} />}
    </Ctx.Provider>
  );
}

function AgreementDialog({ version, onDone }: { version: Version; onDone: () => void }) {
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const all = version.points.every((p) => ticked.has(p.key));

  useEffect(() => {
    box.current?.focus();
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);

  const toggle = (k: string) => setTicked((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  async function accept() {
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc("accept_agreement", {
      p_version: version.version, p_points: [...ticked], p_user_agent: navigator.userAgent,
    });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    onDone();
  }

  return (
    <div className="sheet-backdrop agree-backdrop">
      <div className="sheet agree" role="dialog" aria-modal="true" aria-labelledby="agree-h" aria-describedby="agree-sub" tabIndex={-1} ref={box}>
        <h2 id="agree-h" style={{ fontSize: 22 }}>{version.title}</h2>
        <p id="agree-sub" className="small muted">Before you trade, please read and tick each point. You only need to do this once.</p>
        <div className="stack" style={{ gap: 10 }}>
          {version.points.map((p) => (
            <label key={p.key} className={`agree-point ${ticked.has(p.key) ? "on" : ""}`}>
              <input type="checkbox" checked={ticked.has(p.key)} onChange={() => toggle(p.key)} />
              <span className="stack" style={{ gap: 4 }}>
                <span className="bold">{p.heading}</span>
                <span className="small" style={{ lineHeight: 1.5 }}>{p.text}</span>
              </span>
            </label>
          ))}
        </div>
        <ErrorBox message={err} />
        <button type="button" className="btn block" disabled={!all || busy} onClick={accept}>
          {busy ? "Saving…" : all ? "I agree and want to continue" : `Tick all ${version.points.length} points to continue`}
        </button>
        <button type="button" className="linkbtn small" style={{ alignSelf: "center" }} onClick={() => supabase.auth.signOut()}>Not now, sign me out</button>
      </div>
    </div>
  );
}

/** Profile card showing when the player accepted, with the full text. */
export function AgreementRecord() {
  const { state } = useAgreement();
  if (!state.current || !state.acceptedAt) return null;
  const when = new Date(state.acceptedAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  return (
    <details className="card prefs-fold">
      <summary className="between">
        <span className="small"><b>{state.current.title}</b><br /><span className="muted">You agreed on {when}</span></span>
        <svg className="fold-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </summary>
      <div className="stack" style={{ gap: 10, marginTop: 10 }}>
        {state.current.points.map((p) => (
          <div key={p.key} className="stack" style={{ gap: 2 }}>
            <span className="small bold">{p.heading}</span>
            <span className="small muted" style={{ lineHeight: 1.5 }}>{p.text}</span>
          </div>
        ))}
      </div>
    </details>
  );
}
