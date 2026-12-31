import { createClient } from "@supabase/supabase-js";

let cachedClient = null;

/**
 * Returns a server-only Supabase client configured with SUPABASE_SECRET_KEY.
 * Never expose this client or key to frontend code.
 */
export function getSupabaseClient() {
  if (cachedClient) return cachedClient;

  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY?.trim();

  if (!supabaseUrl || !supabaseSecretKey) {
    throw new Error("Supabase configuration missing: set SUPABASE_URL and SUPABASE_SECRET_KEY.");
  }

  cachedClient = createClient(supabaseUrl, supabaseSecretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return cachedClient;
}
