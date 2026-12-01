import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  KeyRound,
  Loader2,
  Mail,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { CustomSelect } from '../../components/CustomSelect';
import {
  createEmployeeAccount,
  deleteEmployeeAccess,
  fetchAllProfiles,
  updateEmployeeRole,
} from '../../services/userService';
import { CreateEmployeeResult } from '../../types/auth';
import { AppUser } from '../../types/knowledge';
import { formatDbDateToDisplay } from '../../utils/dateFormat';
import { translateError } from '../../utils/errorTranslator';

interface UsersPageProps {
  currentUserId: string;
  onNavigateHome: () => void;
  onProfilesUpdated?: (profiles: AppUser[]) => void;
}

export function UsersPage({
  currentUserId,
  onNavigateHome,
  onProfilesUpdated,
}: UsersPageProps) {
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Add employee form (password is auto-generated cryptographically)
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<'editor' | 'reader'>('reader');
  const [creating, setCreating] = useState(false);

  // One-time temporary credentials notice shown right after creation
  const [oneTimeCredentials, setOneTimeCredentials] =
    useState<CreateEmployeeResult | null>(null);
  const [copiedPassword, setCopiedPassword] = useState(false);

  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);

  const loadProfiles = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchAllProfiles();
      setUsers(list);
      onProfilesUpdated?.(list);
    } catch (err) {
      setError(translateError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProfiles();
  }, []);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q)
    );
  }, [users, searchQuery]);

  const handleCopyTempPassword = async (passwordValue: string) => {
    setError(null);
    let copied = false;

    const prevActive = document.activeElement as HTMLElement | null;
    const textarea = document.createElement('textarea');
    textarea.value = passwordValue;
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);

    try {
      textarea.focus({ preventScroll: true });
      textarea.select();
      textarea.setSelectionRange(0, passwordValue.length);
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    } finally {
      document.body.removeChild(textarea);
      if (prevActive && typeof prevActive.focus === 'function') {
        prevActive.focus({ preventScroll: true });
      }
    }

    if (!copied && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(passwordValue);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedPassword(true);
      setTimeout(() => setCopiedPassword(false), 2000);
    } else {
      setError('Не удалось скопировать пароль в буфер обмена.');
    }
  };

  const handleAddEmployee = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setOneTimeCredentials(null);
    setCopiedPassword(false);

    const cleanEmail = email.trim();
    const cleanUser = username.trim().replace(/^@+/, '');

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Укажите корректный корпоративный email сотрудника.');
      return;
    }
    if (cleanUser.length < 2) {
      setError('Укажите username сотрудника (минимум 2 символа).');
      return;
    }

    setCreating(true);
    try {
      const result = await createEmployeeAccount({
        email: cleanEmail,
        username: cleanUser,
        role,
      });
      setEmail('');
      setUsername('');
      setRole('reader');
      setOneTimeCredentials(result);
      await loadProfiles();
    } catch (err) {
      setError(translateError(err));
    } finally {
      setCreating(false);
    }
  };

  const handleRoleChange = async (userId: string, nextRole: 'editor' | 'reader') => {
    setBusyUserId(userId);
    setError(null);
    setSuccessMessage(null);
    try {
      await updateEmployeeRole(userId, nextRole);
      setUsers((prev) =>
        prev.map((u) =>
          u.id === userId
            ? {
                ...u,
                role: nextRole,
                displayName: nextRole === 'editor' ? 'Редактор' : 'Читатель',
              }
            : u
        )
      );
      setSuccessMessage('Права доступа сотрудника обновлены.');
    } catch (err) {
      setError(translateError(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleDeleteAccess = async (userId: string) => {
    setBusyUserId(userId);
    setError(null);
    setSuccessMessage(null);
    try {
      await deleteEmployeeAccess(userId);
      setUsers((prev) => {
        const next = prev.filter((u) => u.id !== userId);
        onProfilesUpdated?.(next);
        return next;
      });
      setConfirmDeleteUserId(null);
      setSuccessMessage('Доступ сотрудника удалён.');
    } catch (err) {
      setError(translateError(err));
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 pt-6 pb-24 md:px-6 md:pt-8 md:pb-16 xl:px-10 xl:pt-10 space-y-6 sm:space-y-8">
      {/* Breadcrumbs & Back Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label="Хлебные крошки"
          className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"
        >
          <button
            type="button"
            onClick={onNavigateHome}
            className="inline-flex items-center gap-1 font-medium text-slate-600 transition-colors hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>base</span>
          </button>
          <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          <span className="font-medium text-slate-900 dark:text-slate-100">Пользователи</span>
        </nav>

        <button
          type="button"
          onClick={onNavigateHome}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>К базе знаний</span>
        </button>
      </div>

      {/* Page Header */}
      <header className="border-b border-slate-200 pb-6 dark:border-slate-800">
        <div className="mb-2 flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
          <Users className="h-4 w-4" aria-hidden="true" />
          <span>Администрирование</span>
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Управление пользователями и доступами
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Создание учётных записей сотрудников с автоматической генерацией временного пароля, настройка ролей и отзыв доступа.
        </p>
      </header>

      {/* Add Employee Card */}
      <section aria-labelledby="add-employee-heading">
        <form
          onSubmit={(e) => void handleAddEmployee(e)}
          className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 sm:p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900/40"
        >
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <h2
              id="add-employee-heading"
              className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300"
            >
              Добавить сотрудника
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 min-[1150px]:grid-cols-3">
            <div>
              <label
                htmlFor="emp-email"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Корпоративный Email
              </label>
              <input
                id="emp-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="agent@company.ru"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-950"
              />
            </div>

            <div>
              <label
                htmlFor="emp-username"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Username
              </label>
              <input
                id="emp-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="ivan_petrov"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-950"
              />
            </div>

            <div className="sm:col-span-2 min-[1150px]:col-span-1">
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Роль в системе
              </label>
              <CustomSelect
                value={role}
                searchable={false}
                ariaLabel="Выбор роли нового сотрудника"
                onChange={(val) => setRole(val as 'editor' | 'reader')}
                options={[
                  { value: 'reader', label: 'Сотрудник поддержки' },
                  { value: 'editor', label: 'Редактор' },
                ]}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <KeyRound className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span>
                Временный 12-символьный пароль сгенерируется автоматически и отправится на почту сотрудника.
              </span>
            </p>

            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {creating ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <UserPlus className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{creating ? 'Создание...' : 'Создать доступ'}</span>
            </button>
          </div>
        </form>
      </section>

      {oneTimeCredentials && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-emerald-200 bg-emerald-50/90 p-4 sm:p-5 text-slate-900 dark:border-emerald-900/70 dark:bg-emerald-950/30 dark:text-slate-100"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2 min-w-0">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Сотрудник {oneTimeCredentials.username} добавлен
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                При первом входе система потребует сменить временный пароль на постоянный. Сохраните пароль сейчас — повторно посмотреть его нельзя.
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs dark:border-emerald-800 dark:bg-slate-900">
                  <span className="text-slate-500 dark:text-slate-400">Временный пароль:</span>
                  <code
                    data-testid="generated-temp-password"
                    className="font-mono text-sm font-semibold text-slate-900 dark:text-white select-all"
                  >
                    {oneTimeCredentials.temporaryPassword}
                  </code>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    void handleCopyTempPassword(oneTimeCredentials.temporaryPassword)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
                >
                  {copiedPassword ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      <span>Скопировано</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Скопировать</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {oneTimeCredentials.emailNotification.delivered
                    ? `Приглашение отправлено на ${oneTimeCredentials.email} (${oneTimeCredentials.emailNotification.message})`
                    : `Данные сформированы для ${oneTimeCredentials.email}. ${oneTimeCredentials.emailNotification.message}`}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setOneTimeCredentials(null)}
              aria-label="Закрыть одноразовое уведомление с паролем"
              className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-emerald-100 hover:text-slate-800 dark:hover:bg-emerald-900/50 dark:hover:text-white shrink-0"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {successMessage && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300">
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Employees Table */}
      <section aria-labelledby="employees-list-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            id="employees-list-heading"
            className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
          >
            Сотрудники ({filteredUsers.length}
            {searchQuery.trim() ? ` из ${users.length}` : ''})
          </h2>

          <div className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск по email или username..."
              aria-label="Поиск сотрудников"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Сбросить поиск сотрудников"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 py-12 text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span>Загрузка списка сотрудников...</span>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
            {searchQuery.trim()
              ? `По запросу «${searchQuery.trim()}» сотрудники не найдены.`
              : 'Сотрудники ещё не добавлены.'}
          </div>
        ) : (
          <div className="space-y-3 min-[1150px]:space-y-0 min-[1150px]:overflow-visible min-[1150px]:rounded-xl min-[1150px]:border min-[1150px]:border-slate-200 min-[1150px]:bg-white min-[1150px]:dark:border-slate-800 min-[1150px]:dark:bg-slate-900/30">
            <div className="hidden min-[1150px]:grid min-[1150px]:grid-cols-[minmax(200px,1.5fr)_minmax(210px,1fr)_130px_130px] items-center gap-4 border-b border-slate-200 bg-slate-50/80 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400 rounded-t-xl">
              <span>Сотрудник</span>
              <span>Роль</span>
              <span>Регистрация</span>
              <span className="text-right">Доступ</span>
            </div>

            <div className="space-y-3 min-[1150px]:space-y-0 min-[1150px]:divide-y min-[1150px]:divide-slate-200 min-[1150px]:dark:divide-slate-800">
              {filteredUsers.map((member) => {
                const isSelf = member.id === currentUserId;
                const isOwnerRow = member.role === 'owner';
                const isBusy = busyUserId === member.id;
                const confirmingDelete = confirmDeleteUserId === member.id;
                const regDate = member.createdAt
                  ? formatDbDateToDisplay(member.createdAt)
                  : '—';

                return (
                  <div
                    key={member.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/30 min-[1150px]:rounded-none min-[1150px]:border-0 min-[1150px]:bg-transparent min-[1150px]:dark:bg-transparent grid grid-cols-1 gap-3 min-[1150px]:grid-cols-[minmax(200px,1.5fr)_minmax(210px,1fr)_130px_130px] min-[1150px]:items-center min-[1150px]:gap-4 min-[1150px]:px-4 min-[1150px]:py-3.5"
                  >
                    {/* Employee identity */}
                    <div className="flex items-start justify-between gap-3 min-w-0 min-[1150px]:block">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-slate-900 dark:text-white break-all">
                            {member.username}
                          </span>
                          {isSelf && (
                            <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                              Это вы
                            </span>
                          )}
                          {member.mustChangePassword && (
                            <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                              · Ожидает смены пароля
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {member.email || 'Email не указан'}
                        </p>
                      </div>

                      <div className="shrink-0 text-right text-xs text-slate-500 dark:text-slate-400 tabular-nums min-[1150px]:hidden">
                        <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                          Регистрация
                        </span>
                        {regDate}
                      </div>
                    </div>

                    {/* Role */}
                    <div className="flex flex-wrap items-center justify-between gap-2 min-[1150px]:block">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400 min-[1150px]:hidden">
                        Роль
                      </span>
                      {isOwnerRow ? (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 dark:border-blue-900/70 dark:bg-blue-950/40 dark:text-blue-300">
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Владелец</span>
                        </span>
                      ) : (
                        <div className="w-full sm:w-56 min-[1150px]:w-full min-[1150px]:max-w-[216px]">
                          <CustomSelect
                            value={member.role}
                            searchable={false}
                            ariaLabel={`Роль для ${member.username}`}
                            onChange={(val) =>
                              void handleRoleChange(member.id, val as 'editor' | 'reader')
                            }
                            options={[
                              { value: 'editor', label: 'Редактор' },
                              { value: 'reader', label: 'Сотрудник поддержки' },
                            ]}
                          />
                        </div>
                      )}
                    </div>

                    {/* Registration date (desktop table column) */}
                    <div className="hidden min-[1150px]:block text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {regDate}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800/70 min-[1150px]:border-0 min-[1150px]:pt-0 min-[1150px]:justify-end">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400 min-[1150px]:hidden">
                        Доступ
                      </span>
                      {!isOwnerRow && !isSelf ? (
                        confirmingDelete ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeleteAccess(member.id)}
                              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-red-500 disabled:opacity-60"
                            >
                              Удалить
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteUserId(null)}
                              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
                            >
                              Отмена
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteUserId(member.id)}
                            aria-label={`Удалить доступ для ${member.username}`}
                            title="Удалить доступ"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-red-800 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Удалить</span>
                          </button>
                        )
                      ) : (
                        <span className="text-xs text-slate-400 dark:text-slate-600">—</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
