import { supabase } from "./supabase";

export type LocalEvent = {
  id: string;
  title: string;
  venue: string;
  address: string | null;
  town: string | null;
  starts_at: string;
  ends_at: string | null;
  admission: string | null;
  details: string | null;
  link_url: string | null;
  flyer_url: string | null;
  tags: string[];
  status: "pending" | "approved" | "rejected";
  submitted_by: string | null;
};

const TZ = "America/New_York";

/** Upcoming approved events (still running or not started yet), soonest first. */
export async function loadUpcomingEvents(limit?: number): Promise<LocalEvent[]> {
  const now = new Date().toISOString();
  let q = supabase.from("events").select("*").eq("status", "approved")
    .or(`ends_at.gte.${now},and(ends_at.is.null,starts_at.gte.${new Date(Date.now() - 12 * 3600e3).toISOString()})`)
    .order("starts_at", { ascending: true });
  if (limit) q = q.limit(limit);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as LocalEvent[];
}

export function eventDateParts(iso: string) {
  const d = new Date(iso);
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, ...o }).format(d);
  return { month: f({ month: "short" }).toUpperCase(), day: f({ day: "numeric" }), weekday: f({ weekday: "long" }) };
}

export function eventWhen(e: LocalEvent) {
  const t = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" })
    .format(new Date(iso)).replace(":00", "").replace(" ", " ");
  const date = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", year: "numeric" })
    .format(new Date(e.starts_at));
  return `${date} · ${t(e.starts_at)}${e.ends_at ? `–${t(e.ends_at)}` : ""}`;
}

export function mapsUrl(e: LocalEvent) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.address || `${e.venue} ${e.town ?? ""} DE`)}`;
}

/** Downloads an .ics file so the event can be added to any calendar app. */
export function downloadIcs(e: LocalEvent) {
  const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/[,;]/g, (m) => "\\" + m).replace(/\n/g, "\\n");
  const end = e.ends_at ?? new Date(new Date(e.starts_at).getTime() + 3 * 3600e3).toISOString();
  const ics = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Swap Spot DE//Events//EN", "BEGIN:VEVENT",
    `UID:${e.id}@swap-spot-de`, `DTSTAMP:${stamp(new Date().toISOString())}`,
    `DTSTART:${stamp(e.starts_at)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(e.title)}`, `LOCATION:${esc([e.venue, e.address].filter(Boolean).join(", "))}`,
    `DESCRIPTION:${esc(e.details ?? "")}`, "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${e.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
