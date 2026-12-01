export interface SupabaseConnectionConfig {
  url: string;
  anonKey: string;
}

/**
 * Strips any trailing `/rest/v1/` path and trailing slashes so @supabase/supabase-js
 * receives the clean Supabase project origin URL.
 */
export function normalizeSupabaseOriginUrl(rawUrl: string): string {
  return rawUrl
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

function readViteEnv(): Record<string, string | undefined> {
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    return import.meta.env as Record<string, string | undefined>;
  }
  return {};
}

export function isSupabaseConfigured(): boolean {
  const env = readViteEnv();
  return Boolean(env.VITE_SUPABASE_URL?.trim() && env.VITE_SUPABASE_ANON_KEY?.trim());
}

export function getSupabaseConfig(): SupabaseConnectionConfig {
  const env = readViteEnv();
  const rawUrl = env.VITE_SUPABASE_URL?.trim() ?? '';
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

  return {
    url: rawUrl ? normalizeSupabaseOriginUrl(rawUrl) : '',
    anonKey,
  };
}

export function getAppPortalUrl(): string {
  const env = readViteEnv();
  const configured = env.VITE_APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return '';
}
