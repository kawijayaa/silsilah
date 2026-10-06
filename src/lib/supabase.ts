import { createClient, type SupabaseClient } from '@supabase/supabase-js';
let current: { url: string; key: string; client: SupabaseClient } | undefined;
export function databaseClient() {
  const url = process.env.SUPABASE_URL!,
    key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  if (!current || current.url !== url || current.key !== key)
    current = {
      url,
      key,
      client: createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
        // Revision probes and account checks must bypass framework fetch caching.
        global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
      }),
    };
  return current.client;
}
