import { FormEvent, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Moon,
  ShieldAlert,
  Sun,
  X,
} from 'lucide-react';
import { completeForcedPasswordChange } from '../../services/authService';
import { AppUser } from '../../types/knowledge';
import { translateError } from '../../utils/errorTranslator';
import { validateStrongPassword } from '../../utils/password';

interface ForcePasswordChangeScreenProps {
  currentUser: AppUser;
  isDark: boolean;
  onToggleTheme: () => void;
  onSignOut: () => void;
  onPasswordChanged: () => void;
}

export function ForcePasswordChangeScreen({
  currentUser,
  isDark,
  onToggleTheme,
  onSignOut,
  onPasswordChanged,
}: ForcePasswordChangeScreenProps) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validation = useMemo(
    () => validateStrongPassword(newPassword),
    [newPassword]
  );

  const passwordsMatch =
    confirmPassword.length > 0 && newPassword === confirmPassword;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!validation.isValid) {
      setError(validation.error || 'Пароль не соответствует требованиям безопасности.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Пароли не совпадают. Проверьте подтверждение пароля.');
      return;
    }

    setSaving(true);
    try {
      await completeForcedPasswordChange(currentUser.id, newPassword);
      onPasswordChanged();
    } catch (err) {
      setError(translateError(err));
    } finally {
      setSaving(false);
    }
  };

  const ruleItems = [
    { key: 'minLength', label: 'Минимум 8 символов', ok: validation.checks.minLength },
    {
      key: 'case',
      label: 'Заглавные и строчные латинские буквы',
      ok: validation.checks.hasUpper && validation.checks.hasLower,
    },
    { key: 'digit', label: 'Хотя бы одна цифра', ok: validation.checks.hasDigit },
    {
      key: 'special',
      label: 'Спецсимвол (!@#$%^&* и др.)',
      ok: validation.checks.hasSpecial,
    },
  ];

  return (
    <div className="h-[100dvh] w-screen overflow-y-auto overscroll-contain flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-6 dark:border-slate-800 dark:bg-slate-950">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950"
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
              <rect x="2" y="2" width="5" height="12" rx="1.2" fill="currentColor" />
              <rect x="9" y="2" width="5" height="5" rx="1.2" fill="currentColor" opacity="0.7" />
              <rect x="9" y="9" width="5" height="5" rx="1.2" fill="currentColor" />
            </svg>
          </span>
          <span className="font-display text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
            base
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Включить светлую тему' : 'Включить тёмную тему'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            {isDark ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-red-800 dark:hover:bg-red-950/50 dark:hover:text-red-300"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Выйти</span>
          </button>
        </div>
      </header>

      <main className="flex flex-1 min-h-0 items-center justify-center px-6 pt-6 pb-24 md:pb-16">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 sm:p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
          <div className="mb-6">
            <div className="mb-3 inline-flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              <span>Обязательная смена временного пароля</span>
            </div>

            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Установка постоянного пароля
            </h1>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              Вы вошли по одноразовому паролю ({currentUser.email || currentUser.username}).
              Чтобы открыть доступ к базе знаний и обучению, задайте собственный надёжный пароль.
            </p>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div>
              <label
                htmlFor="force-new-password"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Новый пароль <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="force-new-password"
                  type={showNewPassword ? 'text' : 'password'}
                  autoFocus
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Минимум 8 символов"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  aria-label={showNewPassword ? 'Скрыть пароль' : 'Показать пароль'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {showNewPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="force-confirm-password"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Подтвердите пароль <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="force-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Повторите новый пароль"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={showConfirmPassword ? 'Скрыть подтверждение' : 'Показать подтверждение'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Требования к паролю
              </div>
              <ul className="space-y-1">
                {ruleItems.map((rule) => (
                  <li
                    key={rule.key}
                    className={`flex items-center gap-2 text-xs ${
                      rule.ok
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {rule.ok ? (
                      <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <X className="h-3.5 w-3.5 shrink-0 opacity-50" aria-hidden="true" />
                    )}
                    <span>{rule.label}</span>
                  </li>
                ))}
                <li
                  className={`flex items-center gap-2 text-xs ${
                    passwordsMatch
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {passwordsMatch ? (
                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <X className="h-3.5 w-3.5 shrink-0 opacity-50" aria-hidden="true" />
                  )}
                  <span>Пароли совпадают</span>
                </li>
              </ul>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              <span>
                {saving ? 'Сохранение пароля...' : 'Сохранить постоянный пароль'}
              </span>
              {!saving && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
