import { BookOpen, GraduationCap, LogOut, Menu, Moon, Plus, Search, ShieldCheck, Sun, Users, X } from 'lucide-react';
import { AppUser } from '../types/knowledge';
import { AppSection } from '../types/learning';

interface HeaderProps {
  currentUser: AppUser;
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  incompleteCoursesCount: number;
  isUsersPageActive?: boolean;
  onOpenUsersPage: () => void;
  onSignOut: () => void;
  onNavigateHome: () => void;
  onOpenNewArticle: () => void;
  showMenuButton?: boolean;
  isSidebarOpen?: boolean;
  onToggleSidebar?: () => void;
  showQuickSearch?: boolean;
  searchQuery?: string;
  onGlobalSearchChange?: (value: string) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export function Header({
  currentUser,
  activeSection,
  onSelectSection,
  incompleteCoursesCount,
  isUsersPageActive = false,
  onOpenUsersPage,
  onSignOut,
  onNavigateHome,
  onOpenNewArticle,
  showMenuButton = false,
  isSidebarOpen = false,
  onToggleSidebar,
  showQuickSearch = false,
  searchQuery = '',
  onGlobalSearchChange,
  isDark,
  onToggleTheme,
}: HeaderProps) {
  const isOwner = currentUser.role === 'owner';
  const canEdit = currentUser.role === 'owner' || currentUser.role === 'editor';

  return (
    <header className="z-30 flex h-14 shrink-0 items-center justify-between gap-1 sm:gap-2 border-b border-slate-200 bg-white px-2 sm:px-4 xl:px-6 dark:border-slate-800 dark:bg-slate-950">
      <div className="flex items-center gap-1 sm:gap-2.5 xl:gap-3 shrink-0">
        {showMenuButton && onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={isSidebarOpen ? 'Закрыть меню навигации' : 'Открыть меню навигации'}
            aria-expanded={isSidebarOpen}
            title="Меню навигации"
            className="inline-flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white min-[860px]:hidden"
          >
            {isSidebarOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onNavigateHome}
          aria-label="base — на главную"
          className="group flex items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
        >
          <span
            aria-hidden="true"
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-white transition-colors group-hover:bg-blue-600 dark:bg-slate-100 dark:text-slate-950 dark:group-hover:bg-blue-500 dark:group-hover:text-white"
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
              <rect x="2" y="2" width="5" height="12" rx="1.2" fill="currentColor" />
              <rect x="9" y="2" width="5" height="5" rx="1.2" fill="currentColor" opacity="0.7" />
              <rect x="9" y="9" width="5" height="5" rx="1.2" fill="currentColor" />
            </svg>
          </span>
          <span className="hidden min-[440px]:inline font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            base
          </span>
        </button>

        <nav
          aria-label="Основные разделы"
          className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-900 shrink-0"
        >
          <button
            type="button"
            onClick={() => onSelectSection('knowledge')}
            aria-label="База знаний"
            title="База знаний"
            aria-current={activeSection === 'knowledge' && !isUsersPageActive ? 'page' : undefined}
            className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 sm:px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeSection === 'knowledge' && !isUsersPageActive
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">База знаний</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectSection('learning')}
            aria-label="Обучение"
            title="Обучение"
            aria-current={activeSection === 'learning' ? 'page' : undefined}
            className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 sm:px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeSection === 'learning'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <GraduationCap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Обучение</span>
            {incompleteCoursesCount > 0 && (
              <span
                aria-label={`Непройденных курсов: ${incompleteCoursesCount}`}
                className="inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-md bg-blue-600 px-1 text-[10px] font-semibold text-white tabular-nums dark:bg-blue-500"
              >
                {incompleteCoursesCount}
              </span>
            )}
          </button>
        </nav>
      </div>

      <div className="flex-1 min-w-0" />

      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        {activeSection === 'knowledge' && showQuickSearch && onGlobalSearchChange && (
          <div className="relative hidden xl:block w-44 2xl:w-60 shrink-0">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onGlobalSearchChange(e.target.value)}
              placeholder="Поиск по базе..."
              aria-label="Быстрый поиск по базе знаний"
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-7 text-xs text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onGlobalSearchChange('')}
                aria-label="Очистить быстрый поиск"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {isOwner && (
          <button
            type="button"
            onClick={onOpenUsersPage}
            aria-label="Пользователи"
            title="Пользователи"
            aria-current={isUsersPageActive ? 'page' : undefined}
            className={`inline-flex h-8 w-8 sm:h-9 sm:w-9 xl:w-auto xl:px-3 items-center justify-center gap-1.5 rounded-lg border text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0 ${
              isUsersPageActive
                ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white'
            }`}
          >
            <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden xl:inline">Пользователи</span>
          </button>
        )}

        {activeSection === 'knowledge' && canEdit && (
          <button
            type="button"
            onClick={onOpenNewArticle}
            aria-label="Новая статья"
            title="Новая статья"
            className="inline-flex h-8 w-8 sm:h-9 sm:w-auto items-center justify-center gap-1.5 rounded-lg bg-blue-600 sm:px-3 xl:px-3.5 text-xs xl:text-sm font-medium text-white transition-colors hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:max-xl:inline">Статья</span>
            <span className="hidden xl:inline">Новая статья</span>
          </button>
        )}

        <div
          title={`${currentUser.email || currentUser.username} · ${currentUser.displayName}`}
          className="hidden xl:inline-flex h-9 max-w-[210px] 2xl:max-w-[260px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 shrink-0"
        >
          {isOwner && (
            <ShieldCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
          )}
          <span className="font-mono font-medium text-slate-800 dark:text-slate-100 shrink-0">
            {currentUser.username}
          </span>
          <span className="text-slate-400 shrink-0" aria-hidden="true">·</span>
          <span className="truncate text-slate-500 dark:text-slate-400">
            {currentUser.displayName}
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Включить светлую тему' : 'Включить тёмную тему'}
          title={isDark ? 'Светлая тема' : 'Тёмная тема'}
          className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white shrink-0"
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
          aria-label="Выйти из аккаунта"
          title="Выйти"
          className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-red-800 dark:hover:bg-red-950/50 dark:hover:text-red-300 shrink-0"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
