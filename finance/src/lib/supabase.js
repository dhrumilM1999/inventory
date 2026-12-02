import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabaseConfigured = Boolean(url && anonKey);

// Own storage key: signing in here never signs you in to the Orders app, and the other way round.
export const supabase = supabaseConfigured
  ? createClient(url, anonKey, { auth: { storageKey: "stockwise-hisab-auth" } })
  : null;
