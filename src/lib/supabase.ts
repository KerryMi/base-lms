import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseConfig, isSupabaseConfigured } from '../config/supabase';

const { url, anonKey } = getSupabaseConfig();

const SAFE_FALLBACK_URL = 'https://unconfigured.supabase.invalid';
const SAFE_FALLBACK_KEY = 'unconfigured-anon-key';

const resolvedUrl = url || SAFE_FALLBACK_URL;
const resolvedAnonKey = anonKey || SAFE_FALLBACK_KEY;

if (!isSupabaseConfigured() && typeof window !== 'undefined') {
  console.warn(
    '[base] Переменные VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY не заданы в окружении.'
  );
}

export const supabase: SupabaseClient = createClient(resolvedUrl, resolvedAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

/**
 * Creates a temporary non-persisting Supabase client so an Owner can register
 * new employees without overwriting their active browser session.
 */
export function createEphemeralAuthClient(): SupabaseClient {
  return createClient(resolvedUrl, resolvedAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: `sb-ephemeral-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    },
  });
}
