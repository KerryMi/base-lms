/**
 * Generates a strictly ASCII-safe filename (`<timestamp>_<random>.pdf`) without
 * spaces or Cyrillic characters for Supabase Storage uploads.
 */
export function buildSafePdfFileName(
  nowMs: number = Date.now(),
  randomPart?: string
): string {
  const rawSuffix =
    randomPart ?? Math.random().toString(36).slice(2, 8);
  const cleanSuffix = rawSuffix
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 8) || 'file';
  return `${Math.floor(nowMs)}_${cleanSuffix}.pdf`;
}

function collectErrorStrings(error: unknown, depth: number = 0): string[] {
  if (!error || depth > 3) return [];
  if (typeof error === 'string') return [error];
  if (typeof error !== 'object') return [];

  const obj = error as Record<string, unknown>;
  const out: string[] = [];
  for (const key of ['name', 'message', 'code', 'details', 'hint', 'error']) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) {
      out.push(val);
    }
  }
  if (obj.originalError) {
    out.push(...collectErrorStrings(obj.originalError, depth + 1));
  }
  if (obj.cause) {
    out.push(...collectErrorStrings(obj.cause, depth + 1));
  }
  return out;
}

export function isRetryableNetworkError(error: unknown): boolean {
  const combined = collectErrorStrings(error).join(' ').toLowerCase();
  if (!combined) return false;

  return (
    combined.includes('failed to fetch') ||
    combined.includes('err_http2_protocol_error') ||
    combined.includes('http2_protocol_error') ||
    combined.includes('storageunknownerror') ||
    combined.includes('networkerror') ||
    combined.includes('network request failed') ||
    combined.includes('load failed') ||
    combined.includes('fetcherror') ||
    combined.includes('econnreset') ||
    combined.includes('timed out') ||
    combined.includes('network timeout')
  );
}

export async function runWithRetry<T>(
  operation: () => Promise<T>,
  options?: {
    maxRetries?: number;
    delayMs?: number;
    shouldRetry?: (error: unknown) => boolean;
    sleepFn?: (ms: number) => Promise<void>;
  }
): Promise<T> {
  const maxRetries = options?.maxRetries ?? 3;
  const delayMs = options?.delayMs ?? 1000;
  const shouldRetry = options?.shouldRetry ?? isRetryableNetworkError;
  const sleepFn =
    options?.sleepFn ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt >= maxRetries || !shouldRetry(error)) {
        throw error;
      }
      await sleepFn(delayMs);
    }
  }

  throw lastError;
}
