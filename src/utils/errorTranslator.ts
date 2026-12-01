const GENERIC_ERROR_MESSAGE =
  'Ошибка при выполнении операции. Попробуйте еще раз или обратитесь к администратору.';

const ALLOWED_LATIN_TERMS_IN_RU = new Set([
  'email',
  'sla',
  'storage',
  'supabase',
  'uuid',
  'username',
  'base',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'svg',
  'json',
  'p1',
  'p2',
  'v1',
]);

interface ExtractedErrorDetails {
  message: string;
  code: string;
  combinedLower: string;
}

function extractErrorDetails(error: unknown): ExtractedErrorDetails {
  if (typeof error === 'string') {
    const trimmed = error.trim();
    return {
      message: trimmed,
      code: '',
      combinedLower: trimmed.toLowerCase(),
    };
  }

  if (error instanceof Error) {
    const extra = error as Error & {
      code?: unknown;
      details?: unknown;
      hint?: unknown;
      status?: unknown;
      error_description?: unknown;
      originalError?: unknown;
      cause?: unknown;
    };
    const nested = [
      extra.originalError ? extractErrorDetails(extra.originalError).combinedLower : '',
      extra.cause ? extractErrorDetails(extra.cause).combinedLower : '',
    ].filter(Boolean);
    const parts = [
      extra.name,
      extra.message,
      typeof extra.details === 'string' ? extra.details : '',
      typeof extra.hint === 'string' ? extra.hint : '',
      typeof extra.error_description === 'string' ? extra.error_description : '',
      ...nested,
    ].filter((p): p is string => typeof p === 'string' && p.trim().length > 0);
    const code = typeof extra.code === 'string' || typeof extra.code === 'number'
      ? String(extra.code).trim()
      : '';
    const message = extra.message?.trim() || parts[0] || '';
    return {
      message,
      code,
      combinedLower: `${code} ${parts.join(' ')}`.toLowerCase(),
    };
  }

  if (error && typeof error === 'object') {
    const obj = error as Record<string, unknown>;
    const rawMsg =
      (typeof obj.message === 'string' && obj.message) ||
      (typeof obj.error_description === 'string' && obj.error_description) ||
      (typeof obj.msg === 'string' && obj.msg) ||
      (typeof obj.error === 'string' && obj.error) ||
      '';
    const parts = [
      rawMsg,
      typeof obj.details === 'string' ? obj.details : '',
      typeof obj.hint === 'string' ? obj.hint : '',
    ].filter((p) => p.trim().length > 0);
    const code =
      typeof obj.code === 'string' || typeof obj.code === 'number'
        ? String(obj.code).trim()
        : '';
    return {
      message: rawMsg.trim(),
      code,
      combinedLower: `${code} ${parts.join(' ')}`.toLowerCase(),
    };
  }

  return {
    message: '',
    code: '',
    combinedLower: '',
  };
}

function isPureLocalizedRussianMessage(message: string): boolean {
  if (!message || !/[а-яА-ЯёЁ]/.test(message)) {
    return false;
  }

  // Strip known UI acronyms/terms and check if any unexpected English words remain
  const latinWords = message.match(/[a-zA-Z][a-zA-Z0-9_-]*/g) ?? [];
  for (const word of latinWords) {
    if (!ALLOWED_LATIN_TERMS_IN_RU.has(word.toLowerCase())) {
      return false;
    }
  }
  return true;
}

/**
 * Translates technical Supabase / PostgreSQL / Auth / network errors into
 * clear Russian messages for end users, logging raw details to console.error.
 */
export function translateError(error: unknown): string {
  const { message, code, combinedLower } = extractErrorDetails(error);

  if (!combinedLower) {
    console.error('[base error]', error);
    return GENERIC_ERROR_MESSAGE;
  }

  // Auth errors
  if (
    combinedLower.includes('invalid login credentials') ||
    combinedLower.includes('invalid_credentials')
  ) {
    console.error('[base error]', error);
    return 'Неверный email или пароль';
  }

  if (combinedLower.includes('email not confirmed')) {
    console.error('[base error]', error);
    return 'Email ещё не подтверждён. Проверьте почту и перейдите по ссылке подтверждения';
  }

  if (
    combinedLower.includes('user already registered') ||
    combinedLower.includes('already been registered') ||
    combinedLower.includes('email_exists') ||
    combinedLower.includes('user_already_exists')
  ) {
    console.error('[base error]', error);
    return 'Пользователь с таким email уже зарегистрирован';
  }

  if (
    combinedLower.includes('password should be at least') ||
    combinedLower.includes('weak_password')
  ) {
    console.error('[base error]', error);
    return 'Пароль должен содержать минимум 6 символов';
  }

  if (
    combinedLower.includes('unable to validate email address') ||
    combinedLower.includes('invalid email')
  ) {
    console.error('[base error]', error);
    return 'Укажите корректный email-адрес';
  }

  if (
    combinedLower.includes('rate limit') ||
    combinedLower.includes('too many requests') ||
    combinedLower.includes('over_email_send_rate_limit') ||
    combinedLower.includes('over_request_rate_limit')
  ) {
    console.error('[base error]', error);
    return 'Слишком много попыток. Повторите запрос через минуту';
  }

  if (
    combinedLower.includes('jwt expired') ||
    combinedLower.includes('invalid jwt') ||
    combinedLower.includes('refresh_token_not_found') ||
    combinedLower.includes('session_not_found')
  ) {
    console.error('[base error]', error);
    return 'Сессия истекла. Войдите в систему заново';
  }

  if (
    combinedLower.includes('signup is disabled') ||
    combinedLower.includes('signups not allowed')
  ) {
    console.error('[base error]', error);
    return 'Самостоятельная регистрация отключена администратором';
  }

  // PostgreSQL / PostgREST constraint & permission errors
  if (
    combinedLower.includes('violates not-null constraint') ||
    code === '23502'
  ) {
    console.error('[base error]', error);
    return 'Не заполнено обязательное поле при сохранении данных';
  }

  if (
    combinedLower.includes('violates foreign key constraint') ||
    code === '23503'
  ) {
    console.error('[base error]', error);
    return 'Ошибка связи данных: выбранный раздел или клиент не найден';
  }

  if (
    combinedLower.includes('violates unique constraint') ||
    combinedLower.includes('duplicate key value') ||
    code === '23505'
  ) {
    console.error('[base error]', error);
    return 'Запись с такими данными уже существует';
  }

  if (
    combinedLower.includes('invalid input syntax for type uuid') ||
    code === '22P02'
  ) {
    console.error('[base error]', error);
    return 'Некорректный идентификатор записи. Обновите страницу и повторите попытку';
  }

  if (
    combinedLower.includes('permission denied') ||
    combinedLower.includes('row-level security') ||
    combinedLower.includes('insufficient_privilege') ||
    code === '42501'
  ) {
    console.error('[base error]', error);
    return 'Недостаточно прав для выполнения этого действия';
  }

  if (
    combinedLower.includes('the result contains 0 rows') ||
    code === 'PGRST116'
  ) {
    console.error('[base error]', error);
    return 'Запрашиваемая запись не найдена';
  }

  if (
    combinedLower.includes('payload too large') ||
    combinedLower.includes('entity too large')
  ) {
    console.error('[base error]', error);
    return 'Размер загружаемых данных превышает допустимый лимит';
  }

  // Network / fetch / HTTP2 / Storage errors
  if (
    combinedLower.includes('err_http2_protocol_error') ||
    combinedLower.includes('http2_protocol_error') ||
    combinedLower.includes('storageunknownerror')
  ) {
    console.error('[base error]', error);
    return 'Ошибка сети при загрузке файла в Storage. Повторите попытку или укажите прямую ссылку на PDF';
  }

  if (
    combinedLower.includes('failed to fetch') ||
    combinedLower.includes('networkerror') ||
    combinedLower.includes('network request failed') ||
    combinedLower.includes('load failed') ||
    combinedLower.includes('fetcherror') ||
    combinedLower.includes('err_internet_disconnected') ||
    combinedLower.includes('err_name_not_resolved') ||
    combinedLower.includes('econnrefused') ||
    combinedLower.includes('enotfound') ||
    combinedLower.includes('timed out') ||
    combinedLower.includes('network timeout')
  ) {
    console.error('[base error]', error);
    return 'Ошибка соединения с сервером базы данных';
  }

  // Intentional Russian UI validation errors pass through unchanged
  if (isPureLocalizedRussianMessage(message)) {
    return message;
  }

  // Unknown technical / English error fallback
  console.error('[base error]', error);
  return GENERIC_ERROR_MESSAGE;
}
