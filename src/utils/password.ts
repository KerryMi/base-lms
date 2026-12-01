import { PasswordValidationResult } from '../types/auth';

export const TEMP_PASSWORD_LENGTH = 12;
export const MIN_PERMANENT_PASSWORD_LENGTH = 8;

const UPPERCASE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWERCASE_CHARS = 'abcdefghijklmnopqrstuvwxyz';
const DIGIT_CHARS = '0123456789';
const SPECIAL_CHARS = '!@#$%^&*-_=+?';
const ALL_PASSWORD_CHARS = `${UPPERCASE_CHARS}${LOWERCASE_CHARS}${DIGIT_CHARS}${SPECIAL_CHARS}`;

function getCryptoRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 0) {
    throw new RangeError('maxExclusive must be positive');
  }
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
    throw new Error('Криптографический генератор случайных чисел недоступен.');
  }

  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
  const buf = new Uint32Array(1);
  while (true) {
    cryptoObj.getRandomValues(buf);
    if (buf[0] < limit) {
      return buf[0] % maxExclusive;
    }
  }
}

function pickRandomChar(alphabet: string): string {
  return alphabet.charAt(getCryptoRandomInt(alphabet.length));
}

/**
 * Generates a cryptographically strong temporary password (default 12 chars)
 * containing uppercase, lowercase, digits, and special characters using crypto.getRandomValues.
 */
export function generateTemporaryPassword(length: number = TEMP_PASSWORD_LENGTH): string {
  const targetLength = Math.max(TEMP_PASSWORD_LENGTH, Math.floor(length));
  const chars: string[] = [
    pickRandomChar(UPPERCASE_CHARS),
    pickRandomChar(LOWERCASE_CHARS),
    pickRandomChar(DIGIT_CHARS),
    pickRandomChar(SPECIAL_CHARS),
  ];

  while (chars.length < targetLength) {
    chars.push(pickRandomChar(ALL_PASSWORD_CHARS));
  }

  // Unbiased Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = getCryptoRandomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

/**
 * Validates permanent password strength (min 8 chars + uppercase + lowercase + digit + special char).
 */
export function validateStrongPassword(password: string): PasswordValidationResult {
  const checks = {
    minLength: password.length >= MIN_PERMANENT_PASSWORD_LENGTH,
    hasUpper: /[A-Z]/.test(password),
    hasLower: /[a-z]/.test(password),
    hasDigit: /\d/.test(password),
    hasSpecial: /[^A-Za-z0-9\s]/.test(password),
  };

  if (!checks.minLength) {
    return {
      isValid: false,
      checks,
      error: `Пароль должен содержать минимум ${MIN_PERMANENT_PASSWORD_LENGTH} символов.`,
    };
  }
  if (!checks.hasUpper || !checks.hasLower) {
    return {
      isValid: false,
      checks,
      error: 'Пароль должен содержать заглавные и строчные латинские буквы.',
    };
  }
  if (!checks.hasDigit) {
    return {
      isValid: false,
      checks,
      error: 'Пароль должен содержать хотя бы одну цифру.',
    };
  }
  if (!checks.hasSpecial) {
    return {
      isValid: false,
      checks,
      error: 'Пароль должен содержать хотя бы один спецсимвол (например, !@#$%^&*).',
    };
  }

  return {
    isValid: true,
    checks,
    error: null,
  };
}
