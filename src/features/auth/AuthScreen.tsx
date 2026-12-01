import { FormEvent, useState } from 'react';
import { ArrowRight, CheckCircle2, KeyRound, Lock, Mail, Moon, ShieldCheck, Sun, User } from 'lucide-react';
import { signInWithEmailPassword, signUpOwner } from '../../services/authService';
import { translateError } from '../../utils/errorTranslator';

interface AuthScreenProps {
  hasOwner: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  onAuthSuccess: () => void;
}

export function AuthScreen({
  hasOwner,
  isDark,
  onToggleTheme,
  onAuthSuccess,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'setup' | 'login'>(hasOwner ? 'login' : 'setup');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationSentEmail, setConfirmationSentEmail] = useState<string | null>(null);

  const isSetup = mode === 'setup' && !hasOwner;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Укажите корректный корпоративный email.');
      return;
    }

    if (isSetup) {
      const cleanUser = username.trim().replace(/^@+/, '');
      if (cleanUser.length < 2) {
        setError('Укажите username (минимум 2 символа).');
        return;
      }
      if (password.length < 6) {
        setError('Пароль должен содержать минимум 6 символов.');
        return;
      }

      setLoading(true);
      try {
        const res = await signUpOwner({
          username: cleanUser,
          email: cleanEmail,
          password,
        });
        if (res.needsEmailConfirmation) {
          setConfirmationSentEmail(cleanEmail);
        } else {
          onAuthSuccess();
        }
      } catch (err) {
        setError(translateError(err));
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!password) {
      setError('Введите пароль.');
      return;
    }

    setLoading(true);
    try {
      await signInWithEmailPassword({
        email: cleanEmail,
        password,
      });
      onAuthSuccess();
    } catch (err) {
      setError(translateError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-[100dvh] w-screen overflow-y-auto overscroll-contain flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Minimal Top Bar */}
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

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Включить светлую тему' : 'Включить тёмную тему'}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
        </button>
      </header>

      {/* Centered Card */}
      <main className="flex flex-1 min-h-0 items-center justify-center px-6 pt-6 pb-24 md:pb-16">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 sm:p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
          {confirmationSentEmail ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                Подтвердите email
              </h1>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Аккаунт Владельца создан. Мы отправили письмо для подтверждения на{' '}
                <strong className="font-medium text-slate-900 dark:text-white">
                  {confirmationSentEmail}
                </strong>
                . После подтверждения войдите в систему.
              </p>
              <button
                type="button"
                onClick={() => {
                  setConfirmationSentEmail(null);
                  setMode('login');
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-500"
              >
                <span>Перейти ко входу</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <>
              <div className="mb-6">
                <div className="mb-3 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  {isSetup ? (
                    <>
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      <span>Первичная настройка системы</span>
                    </>
                  ) : (
                    <>
                      <KeyRound className="h-4 w-4" aria-hidden="true" />
                      <span>Корпоративный доступ</span>
                    </>
                  )}
                </div>

                <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                  {isSetup
                    ? 'Создание аккаунта Владельца'
                    : 'Вход в базу знаний base'}
                </h1>
                <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                  {isSetup
                    ? 'Первый зарегистрированный пользователь автоматически получит права Владельца и сможет выдавать доступы команде.'
                    : 'Введите корпоративный email и пароль, выданные администратором команды.'}
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {isSetup && (
                  <div>
                    <label
                      htmlFor="auth-username"
                      className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Username <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <User
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-username"
                        type="text"
                        autoFocus
                        autoComplete="username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="admin_support"
                        className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Корпоративный Email <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-email"
                      type="email"
                      autoFocus={!isSetup}
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.ru"
                      className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Пароль <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-password"
                      type="password"
                      autoComplete={isSetup ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={isSetup ? 'Минимум 6 символов' : 'Введите пароль'}
                      className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                    />
                  </div>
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
                  disabled={loading}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                >
                  <span>
                    {loading
                      ? isSetup
                        ? 'Создание аккаунта...'
                        : 'Выполняется вход...'
                      : isSetup
                      ? 'Создать аккаунт Владельца'
                      : 'Войти'}
                  </span>
                  {!loading && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
