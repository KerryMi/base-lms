import { ClientId } from '../types/knowledge';
import { extractMissingColumnFromPgrstError, toDbClientId } from './supabaseMappers';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(raw: unknown): raw is string {
  return typeof raw === 'string' && UUID_PATTERN.test(raw.trim());
}

export function toValidUuidOrNull(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return UUID_PATTERN.test(trimmed) ? trimmed : null;
}

export function cleanUsernameHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '');
}

export function toServiceError(error: {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}): Error {
  const err = new Error(error.message || 'Database error');
  return Object.assign(err, {
    code: error.code,
    details: error.details,
    hint: error.hint,
  });
}

export async function executeResilientWrite<T>(
  initialPayload: Record<string, unknown>,
  runQuery: (
    payload: Record<string, unknown>
  ) => PromiseLike<{
    data: T | null;
    error: { code?: string; message?: string; details?: string; hint?: string } | null;
  }>
): Promise<T | null> {
  const payload = { ...initialPayload };
  for (let attempt = 0; attempt < 12; attempt++) {
    const { data, error } = await runQuery(payload);
    if (!error) return data;
    const missingCol = extractMissingColumnFromPgrstError(error);
    if (missingCol && missingCol in payload) {
      delete payload[missingCol];
      continue;
    }
    throw toServiceError(error);
  }
  throw new Error('Не удалось сохранить запись: несовместимая структура таблицы.');
}

export function applyClientIdFilter<
  Q extends {
    is: (column: string, value: null) => Q;
    eq: (column: string, value: string) => Q;
  }
>(query: Q, clientId: ClientId | null | undefined): Q {
  const dbClientId = toDbClientId(clientId);
  return dbClientId === null ? query.is('client_id', null) : query.eq('client_id', dbClientId);
}
