import { useEffect, useRef } from 'react';
import { Building2, FileText, Globe, Plus, Search, X } from 'lucide-react';
import {
  Article,
  ClientId,
  ClientInfo,
  QuickScenario,
  SearchResult,
} from '../../types/knowledge';
import { getClientName, resolveScenarioArticle } from '../../utils/knowledgeSearch';
import { HighlightText } from '../../components/HighlightText';

interface HomeSearchViewProps {
  query: string;
  onQueryChange: (value: string) => void;
  focusTrigger?: number;
  clients: ClientInfo[];
  selectedClient: ClientInfo;
  selectedClientId: ClientId;
  searchResult: SearchResult;
  topFrequentArticles: Article[];
  scenarios?: QuickScenario[];
  articles: Article[];
  canEdit: boolean;
  onSelectArticle: (article: Article) => void;
  onOpenNewArticle: () => void;
}

export function HomeSearchView({
  query,
  onQueryChange,
  focusTrigger = 0,
  clients,
  selectedClient,
  selectedClientId,
  searchResult,
  topFrequentArticles,
  scenarios = [],
  articles,
  canEdit,
  onSelectArticle,
  onOpenNewArticle,
}: HomeSearchViewProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusTrigger > 0 && searchInputRef.current) {
      const el = searchInputRef.current;
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
    }
  }, [focusTrigger]);

  const hasQuery = query.trim().length > 0;
  const clientArticles =
    selectedClientId !== 'all'
      ? articles.filter((a) => a.clientId === selectedClientId)
      : [];
  const generalArticles = articles.filter((a) => a.clientId === 'all');

  const resolvedScenarios = scenarios
    .map((scenario) => ({
      scenario,
      target: resolveScenarioArticle(scenario, selectedClientId, articles),
    }))
    .filter((entry): entry is { scenario: QuickScenario; target: Article } => Boolean(entry.target));

  return (
    <div className="mx-auto max-w-5xl px-4 pt-6 pb-24 md:px-6 md:pt-8 md:pb-16 xl:px-10 xl:pt-12">
      <div className="mb-8">
        <div className="mb-2.5 inline-flex flex-wrap items-center gap-2 rounded-lg border border-slate-200/80 bg-slate-50/80 px-2.5 py-1 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
          {selectedClientId === 'all' ? (
            <Globe className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          ) : (
            <Building2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
          )}
          <span>Контекст поиска:</span>
          <span className="font-medium text-slate-800 dark:text-slate-200">
            {selectedClient.name}
          </span>
          {selectedClientId !== 'all' && selectedClient.shortDesc.trim() && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-slate-600 dark:text-slate-300">
                {selectedClient.shortDesc}
              </span>
            </>
          )}
        </div>

        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white text-balance">
          Поиск по базе знаний
        </h1>
        <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400">
          Мгновенный поиск по заголовкам, тегам, шагам инструкций и тексту регламентов в выбранном контексте.
        </p>
      </div>

      <div className="mb-8">
        <div className="relative flex h-[50px] items-center rounded-xl border border-slate-300 bg-white shadow-xs transition-colors focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15 dark:border-slate-700 dark:bg-slate-900 dark:focus-within:border-blue-500">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Поиск по заголовку, тегам, шагам или тексту регламента..."
            aria-label="Поиск по базе знаний"
            className="h-full w-full rounded-xl bg-transparent pl-12 pr-12 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          {hasQuery && (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label="Очистить поиск"
              className="absolute right-3 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {!hasQuery && topFrequentArticles.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="shrink-0">Примеры запросов:</span>
            {topFrequentArticles.map((article) => (
              <button
                key={article.id}
                type="button"
                onClick={() => onSelectArticle(article)}
                title={article.title}
                className="text-left text-slate-600 underline decoration-slate-300 underline-offset-4 transition-colors hover:text-slate-900 hover:decoration-slate-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-slate-400 dark:decoration-slate-700 dark:hover:text-white dark:hover:decoration-slate-400"
              >
                {article.title}
              </button>
            ))}
          </div>
        )}
      </div>

      {hasQuery ? (
        <section aria-labelledby="search-results-heading">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2
              id="search-results-heading"
              className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              Результаты поиска ({searchResult.matches.length})
            </h2>
            <span className="text-xs text-slate-400">
              {selectedClientId === 'all'
                ? 'Общие регламенты'
                : `${selectedClient.name} + общие регламенты`}
            </span>
          </div>

          {searchResult.matches.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center dark:border-slate-800 dark:bg-slate-900/50">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                По запросу «{searchResult.query}» в текущем контексте регламенты не найдены.
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Попробуйте изменить запрос, выбрать другого клиента или создать новую статью.
              </p>
              <div className="mt-4 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => onQueryChange('')}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  Сбросить запрос
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={onOpenNewArticle}
                    className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-500"
                  >
                    Создать статью
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {searchResult.matches.map((match) => {
                const { article, snippet, matchedTerms, matchSourceLabel } = match;
                const isClientArticle = article.clientId !== 'all';

                return (
                  <button
                    key={article.id}
                    type="button"
                    onClick={() => onSelectArticle(article)}
                    className="group flex w-full items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 text-left transition-colors hover:border-blue-500 hover:bg-slate-50/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-blue-500 dark:hover:bg-slate-900"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span
                          className={
                            isClientArticle
                              ? 'inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400'
                              : 'inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300'
                          }
                        >
                          {isClientArticle ? (
                            <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>
                            {isClientArticle
                              ? getClientName(article.clientId, clients)
                              : 'Общий регламент'}
                          </span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{article.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {matchSourceLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums text-slate-400">
                          Обновлено {article.updatedAt}
                        </span>
                      </div>

                      <h3 className="text-base font-semibold text-slate-900 transition-colors group-hover:text-blue-600 dark:text-white dark:group-hover:text-blue-400">
                        <HighlightText text={article.title} terms={matchedTerms} />
                      </h3>

                      {snippet && (
                        <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                          <HighlightText text={snippet} terms={matchedTerms} />
                        </p>
                      )}

                      {article.keywords.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400 dark:text-slate-500">
                          {article.keywords.slice(0, 6).map((tag) => (
                            <span key={tag} className="font-mono">
                              #<HighlightText text={tag} terms={matchedTerms} />
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <FileText
                      className="mt-1 h-4 w-4 text-slate-400 transition-colors group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0"
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <div className="space-y-10">
          {selectedClientId !== 'all' && (
            <section aria-labelledby="client-overview-heading">
              <div className="mb-3 flex items-center justify-between">
                <h2
                  id="client-overview-heading"
                  className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400"
                >
                  Регламенты клиента: {selectedClient.name}
                </h2>
                <span className="text-xs text-slate-400 tabular-nums">
                  {clientArticles.length} статей
                </span>
              </div>

              {clientArticles.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6 text-center dark:border-slate-800 dark:bg-slate-900/40">
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Для клиента «{selectedClient.name}» пока нет отдельных регламентов.
                  </p>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={onOpenNewArticle}
                      className="mt-3 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-500"
                    >
                      Создать статью для клиента
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {clientArticles.map((article) => (
                    <button
                      key={article.id}
                      type="button"
                      onClick={() => onSelectArticle(article)}
                      className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-blue-500 hover:bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-blue-500 dark:hover:bg-slate-900"
                    >
                      <div>
                        <div className="mb-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span>{article.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{article.updatedAt}</span>
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900 group-hover:text-blue-600 dark:text-white dark:group-hover:text-blue-400">
                          {article.title}
                        </h3>
                        {article.summary && (
                          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-2">
                            {article.summary}
                          </p>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {articles.length === 0 ? (
            <section className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center dark:border-slate-700 dark:bg-slate-900/40">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-blue-600 dark:border-slate-800 dark:bg-slate-950 dark:text-blue-400">
                <FileText className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                База знаний пока пуста
              </h2>
              <p className="mx-auto mt-1.5 max-w-lg text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {canEdit
                  ? 'Создайте первую инструкцию или регламент для вашей команды поддержки.'
                  : 'Регламенты ещё не добавлены. Обратитесь к редактору или владельцу базы знаний.'}
              </p>

              {canEdit && (
                <div className="mt-5 flex justify-center">
                  <button
                    type="button"
                    onClick={onOpenNewArticle}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-500"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Создать первую статью</span>
                  </button>
                </div>
              )}
            </section>
          ) : resolvedScenarios.length > 0 ? (
            <section aria-labelledby="quick-scenarios-heading">
              <div className="mb-4 flex items-center justify-between">
                <h2
                  id="quick-scenarios-heading"
                  className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                >
                  Частые сценарии
                </h2>
                <span className="text-xs text-slate-400 tabular-nums">
                  {resolvedScenarios.length} сценариев
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {resolvedScenarios.map(({ scenario, target }) => {
                  const isClientSpecific = target.clientId !== 'all';

                  return (
                    <button
                      key={scenario.id}
                      type="button"
                      onClick={() => onSelectArticle(target)}
                      className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-blue-500 hover:bg-slate-50/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-blue-500 dark:hover:bg-slate-900"
                    >
                      <div>
                        <div className="mb-1.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span>{scenario.category}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              isClientSpecific
                                ? 'font-medium text-blue-600 dark:text-blue-400'
                                : ''
                            }
                          >
                            {isClientSpecific
                              ? getClientName(target.clientId, clients)
                              : 'Общий регламент'}
                          </span>
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900 group-hover:text-blue-600 dark:text-white dark:group-hover:text-blue-400">
                          {scenario.title}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {scenario.subtitle}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : (
            generalArticles.length > 0 && (
              <section aria-labelledby="general-articles-heading">
                <div className="mb-4 flex items-center justify-between">
                  <h2
                    id="general-articles-heading"
                    className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                  >
                    Общие регламенты
                  </h2>
                  <span className="text-xs text-slate-400 tabular-nums">
                    {generalArticles.length} статей
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {generalArticles.map((article) => (
                    <button
                      key={article.id}
                      type="button"
                      onClick={() => onSelectArticle(article)}
                      className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-blue-500 hover:bg-slate-50/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-blue-500 dark:hover:bg-slate-900"
                    >
                      <div>
                        <div className="mb-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span>{article.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{article.updatedAt}</span>
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900 group-hover:text-blue-600 dark:text-white dark:group-hover:text-blue-400">
                          {article.title}
                        </h3>
                        {article.keywords.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-x-2 gap-y-1 text-xs text-slate-400 dark:text-slate-500">
                            {article.keywords.slice(0, 4).map((tag) => (
                              <span key={tag} className="font-mono">
                                #{tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )
          )}
        </div>
      )}
    </div>
  );
}
