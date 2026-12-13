import { supabase } from "./supabase";

export type Person = { display_name: string; username: string; town: string | null };
export type Friendship = {
  id: string; requester_id: string; addressee_id: string; status: "pending" | "accepted";
  created_at: string; via_trade_id: string | null;
  requester: Person | null; addressee: Person | null;
};

export const FRIEND_SELECT = "id, requester_id, addressee_id, status, created_at, via_trade_id, " +
  "requester:profiles!friendships_requester_id_fkey(display_name, username, town), " +
  "addressee:profiles!friendships_addressee_id_fkey(display_name, username, town)";

export async function loadFriendships(): Promise<Friendship[]> {
  const { data } = await supabase.from("friendships").select(FRIEND_SELECT).order("created_at", { ascending: false });
  return (data ?? []) as unknown as Friendship[];
}

export async function friendIds(me: string): Promise<Set<string>> {
  const { data } = await supabase.from("friendships").select("requester_id, addressee_id").eq("status", "accepted");
  return new Set((data ?? []).map((f) => (f.requester_id === me ? f.addressee_id : f.requester_id)));
}

/** Pull a readable message out of a database error. */
export function friendlyError(message: string): string {
  if (/profiles_username_key|duplicate key/i.test(message)) return "That username is taken. Try another.";
  if (/profiles_username_format/i.test(message)) return "Usernames are 3 to 20 letters, numbers or underscores.";
  return message;
}

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
export const cleanUsername = (s: string) => s.trim().replace(/^@/, "").toLowerCase();
