import { describe, expect, it } from 'vitest';
import {
  MIN_PERMANENT_PASSWORD_LENGTH,
  TEMP_PASSWORD_LENGTH,
  generateTemporaryPassword,
  validateStrongPassword,
} from '../password';

describe('password utilities', () => {
  it('generates a 12-char password containing uppercase, lowercase, digits, and special characters', () => {
    const pwd = generateTemporaryPassword();
    expect(pwd).toHaveLength(TEMP_PASSWORD_LENGTH);
    expect(/[A-Z]/.test(pwd)).toBe(true);
    expect(/[a-z]/.test(pwd)).toBe(true);
    expect(/\d/.test(pwd)).toBe(true);
    expect(/[!@#$%^&*\-_=+?]/.test(pwd)).toBe(true);
    expect(validateStrongPassword(pwd).isValid).toBe(true);
  });

  it('supports longer custom password lengths and produces unique values', () => {
    const generated = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const pwd = generateTemporaryPassword(16);
      expect(pwd).toHaveLength(16);
      expect(validateStrongPassword(pwd).isValid).toBe(true);
      generated.add(pwd);
    }
    expect(generated.size).toBe(20);
  });

  it('validates strong permanent passwords and returns localized Russian errors for weak ones', () => {
    const shortRes = validateStrongPassword('Ab1!');
    expect(shortRes.isValid).toBe(false);
    expect(shortRes.checks.minLength).toBe(false);
    expect(shortRes.error).toContain(String(MIN_PERMANENT_PASSWORD_LENGTH));

    const noUpperRes = validateStrongPassword('abcdefg1!');
    expect(noUpperRes.isValid).toBe(false);
    expect(noUpperRes.checks.hasUpper).toBe(false);

    const noLowerRes = validateStrongPassword('ABCDEFG1!');
    expect(noLowerRes.isValid).toBe(false);
    expect(noLowerRes.checks.hasLower).toBe(false);

    const noDigitRes = validateStrongPassword('Abcdefgh!');
    expect(noDigitRes.isValid).toBe(false);
    expect(noDigitRes.checks.hasDigit).toBe(false);

    const noSpecialRes = validateStrongPassword('Abcdefg12');
    expect(noSpecialRes.isValid).toBe(false);
    expect(noSpecialRes.checks.hasSpecial).toBe(false);

    const okRes = validateStrongPassword('StrongPass9!');
    expect(okRes.isValid).toBe(true);
    expect(okRes.error).toBeNull();
  });
});
