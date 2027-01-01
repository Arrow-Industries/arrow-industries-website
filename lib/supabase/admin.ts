/**
 * Server-only Supabase client using the SECRET key.
 *
 * Bypasses Row Level Security — use ONLY in trusted server code (server
 * actions / route handlers where we've validated the input ourselves).
 * NEVER import this from a "use client" component, and never expose the
 * secret key via a NEXT_PUBLIC_* variable.
 *
 * Returns `null` when Supabase isn't configured (e.g. local dev or before
 * the env vars are set in Vercel) so callers can no-op gracefully instead
 * of crashing. Required env:
 *   - NEXT_PUBLIC_SUPABASE_URL
 *   - SUPABASE_SECRET_KEY (starts sb_secret_), or the older
 *     SUPABASE_SERVICE_ROLE_KEY while that one is empty. Supabase retires the
 *     older kind in 2027; both work side by side until then.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** The new key once it is there and is the right kind; the old one otherwise. */
function supabaseSecretKey(): string | undefined {
  const next = process.env.SUPABASE_SECRET_KEY?.trim();
  if (next?.startsWith("sb_secret_")) return next;
  return process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || undefined;
}

let cached: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient | null {
  if (cached) return cached;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = supabaseSecretKey();
  if (!url || !key) return null;

  cached = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}
