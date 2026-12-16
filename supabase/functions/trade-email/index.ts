// Emails a trader when something happens in one of their trades.
// Called by the database (trigger private.trade_email_hook) with a shared secret.
// Sends through Resend from notify.kindrootconsulting.com.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const APP = "https://swap-spot-de.netlify.app";
const FROM = "Swap Spot DE <trades@notify.kindrootconsulting.com>";
const TZ = "America/New_York";

type Person = { id: string; display_name: string; username: string | null; email_trades: boolean };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const money = (v: number) => v.toLocaleString("en-US", { style: "currency", currency: "USD" });
const when = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

function page(title: string, lines: string[], cta: string, url: string) {
  const body = lines.map((l) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5;color:#1d2133">${l}</p>`).join("");
  return `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#eef1f8;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden">
<tr><td style="background:#0a0e1c;padding:18px 24px;color:#ffd76a;font-size:18px;font-weight:800">Swap Spot DE</td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.25;color:#0a0e1c">${title}</h1>
${body}
<p style="margin:22px 0 6px"><a href="${url}" style="display:inline-block;background:#2f6bff;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:13px 22px;border-radius:24px">${cta}</a></p>
</td></tr>
<tr><td style="padding:16px 24px 22px;border-top:1px solid #e3e6ef;font-size:12px;line-height:1.5;color:#5b6070">
Card-for-card trading in Delaware. Meet only at approved public spots.<br>
Don't want these emails? Turn off <b>Email me about trades</b> in your <a href="${APP}/profile" style="color:#2f6bff">Profile</a>.
</td></tr></table></td></tr></table></body></html>`;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: secret } = await admin.rpc("trade_hook_secret");
  if (!secret || req.headers.get("x-hook-secret") !== secret) return json({ error: "Not allowed" }, 401);

  const { trade_id, event, key } = await req.json().catch(() => ({}));
  if (typeof trade_id !== "string" || typeof event !== "string") return json({ error: "Bad request" }, 400);
  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) return json({ error: "RESEND_API_KEY is not set" }, 500);

  // A new offer's cards are saved a moment after the trade itself
  if (event === "offer_new") await new Promise((r) => setTimeout(r, 4000));

  const { data: t } = await admin.from("trades")
    .select("id, status, proposer_id, recipient_id, meetup_at, suggested_at, suggested_by, " +
      "spot:meetup_spots!trades_meetup_spot_id_fkey(name, town), suggested:meetup_spots!trades_suggested_spot_id_fkey(name, town)")
    .eq("id", trade_id).maybeSingle();
  if (!t) return json({ error: "No such trade" }, 404);
  const trade = t as any;

  const { data: ppl } = await admin.from("profiles").select("id, display_name, username, email_trades").in("id", [trade.proposer_id, trade.recipient_id]);
  const byId = new Map(((ppl ?? []) as Person[]).map((p) => [p.id, p]));
  const proposer = byId.get(trade.proposer_id), recipient = byId.get(trade.recipient_id);
  if (!proposer || !recipient) return json({ error: "Missing traders" }, 404);
  const other = (p: Person) => (p.id === proposer.id ? recipient : proposer);
  const label = (p: Person) => esc(p.display_name) + (p.username ? ` (@${esc(p.username)})` : "");

  const { data: items } = await admin.from("trade_items").select("owner_id, est_value, card:cards(name, set_name)").eq("trade_id", trade_id);
  const side = (ownerId: string) => {
    const list = ((items ?? []) as any[]).filter((i) => i.owner_id === ownerId);
    const total = list.reduce((s, i) => s + (Number(i.est_value) || 0), 0);
    const names = list.slice(0, 4).map((i) => esc(`${i.card?.name ?? "Card"} (${i.card?.set_name ?? ""})`)).join(", ") + (list.length > 4 ? `, and ${list.length - 4} more` : "");
    return { n: list.length, total, names };
  };
  const url = `${APP}/trades/${trade_id}`;

  // Who hears about this event, and what they read
  const notes: Array<{ to: Person; subject: string; html: string; text: string }> = [];
  const add = (to: Person | undefined, subject: string, title: string, lines: string[], cta = "Open the trade") => {
    if (!to) return;
    notes.push({ to, subject, html: page(title, lines, cta, url), text: `${title}\n\n${lines.map((l) => l.replace(/<[^>]+>/g, "")).join("\n\n")}\n\n${cta}: ${url}` });
  };
  const yours = (p: Person) => side(p.id), theirs = (p: Person) => side(other(p).id);

  if (event === "offer_new") {
    const to = recipient, from = proposer, get = theirs(to), give = yours(to);
    add(to, `${from.display_name} sent you a trade offer`, `${esc(from.display_name)} wants to trade with you`, [
      `${label(from)} sent you an offer on Swap Spot.`,
      `<b>You'd get ${get.n} card${get.n === 1 ? "" : "s"}</b> (about ${money(get.total)}): ${get.names || "—"}`,
      `<b>You'd give ${give.n} card${give.n === 1 ? "" : "s"}</b> (about ${money(give.total)}): ${give.names || "—"}`,
      `Open it to accept, decline or chat. You'll pick a public meetup spot together after you accept.`,
    ], "Review the offer");
  } else if (event === "accepted") {
    add(proposer, `${recipient.display_name} accepted your trade`, `Your trade was accepted`, [
      `${label(recipient)} accepted your offer.`,
      `Next, pick where and when to meet. Each of you can suggest an approved public spot.`,
    ], "Pick a meetup spot");
  } else if (event === "declined") {
    add(proposer, `${recipient.display_name} declined your trade`, `Your offer was declined`, [
      `${label(recipient)} passed on this one. You can send a different offer anytime.`,
    ]);
  } else if (event === "meetup_suggested") {
    const by = byId.get(trade.suggested_by);
    const to = by ? other(by) : undefined;
    const spot = trade.suggested ? `${esc(trade.suggested.name)}${trade.suggested.town ? `, ${esc(trade.suggested.town)}` : ""}` : "a public spot";
    if (by) add(to, `${by.display_name} suggested a meetup`, `Meetup suggested`, [
      `${label(by)} suggested meeting at <b>${spot}</b>${trade.suggested_at ? ` on <b>${esc(when(trade.suggested_at))}</b>` : ""}.`,
      `Confirm it, or suggest something else that works for you.`,
    ], "Confirm or change");
  } else if (event === "meetup_confirmed") {
    const spot = trade.spot ? `${esc(trade.spot.name)}${trade.spot.town ? `, ${esc(trade.spot.town)}` : ""}` : "your meetup spot";
    for (const p of [proposer, recipient]) add(p, `Meetup set: ${when(trade.meetup_at)}`, `Your meetup is set`, [
      `You're meeting ${label(other(p))} at <b>${spot}</b> on <b>${esc(when(trade.meetup_at))}</b>.`,
      `Bring the cards in sleeves, check in when you arrive, and look the cards over together before you swap.`,
    ], "See the details");
  } else if (event === "completed") {
    for (const p of [proposer, recipient]) add(p, `Trade complete with ${other(p).display_name}`, `Trade complete`, [
      `Your trade with ${label(other(p))} is done. Enjoy the new cards!`,
      `Leave a quick review so other traders know who's great to trade with.`,
    ], "Leave a review");
  } else if (event === "cancelled") {
    for (const p of [proposer, recipient]) add(p, `Trade with ${other(p).display_name} was cancelled`, `Trade cancelled`, [
      `Your trade with ${label(other(p))} was cancelled. No cards change hands.`,
    ]);
  } else if (event === "disputed") {
    for (const p of [proposer, recipient]) add(p, `A problem was reported on your trade`, `A problem was reported`, [
      `A problem was reported on your trade with ${label(other(p))}. Open the trade to see what happened and reply.`,
    ]);
  } else {
    return json({ ok: true, skipped: event });
  }

  const results: unknown[] = [];
  for (const n of notes) {
    if (!n.to.email_trades) { results.push({ to: n.to.id, skipped: "emails off" }); continue; }
    const { data: claimed } = await admin.rpc("claim_trade_email", { p_trade: trade_id, p_event: event, p_user: n.to.id, p_key: String(key ?? "") });
    if (!claimed) { results.push({ to: n.to.id, skipped: "already sent" }); continue; }
    const { data: u } = await admin.auth.admin.getUserById(n.to.id);
    const email = u?.user?.email;
    if (!email) { results.push({ to: n.to.id, skipped: "no email" }); continue; }
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `${trade_id}-${event}-${n.to.id}-${key ?? ""}`.slice(0, 256) },
      body: JSON.stringify({
        from: FROM, to: [email], subject: n.subject, html: n.html, text: n.text,
        headers: { "List-Unsubscribe": `<${APP}/profile>` },
        tags: [{ name: "kind", value: "trade" }, { name: "event", value: event.replace(/[^a-z_]/g, "") }],
      }),
    });
    const body = await r.json().catch(() => ({}));
    await admin.rpc("finish_trade_email", { p_trade: trade_id, p_event: event, p_user: n.to.id, p_key: String(key ?? ""), p_resend: body?.id ?? null, p_error: r.ok ? null : JSON.stringify(body).slice(0, 500) });
    results.push({ to: n.to.id, ok: r.ok });
  }
  return json({ ok: true, results });
});
