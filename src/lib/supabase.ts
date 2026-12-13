import { createClient } from "@supabase/supabase-js";

// Publishable values: safe to ship in the browser. Data is protected by row-level security.
const url = import.meta.env.VITE_SUPABASE_URL ?? "https://rbulufgvtscyvokjdwqd.supabase.co";
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_LUbo31NskqIjRC10RqRfwA_vdGRsFrw";

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
