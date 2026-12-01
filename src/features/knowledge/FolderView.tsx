import { Fragment, useMemo } from 'react';
import { ArrowLeft, ChevronRight, FileText, Folder, FolderOpen, Plus } from 'lucide-react';
import {
  Article,
  CategoryInfo,
  ClientId,
  ClientInfo,
  FolderLocation,
} from '../../types/knowledge';
import { getCategoryBreadcrumbChain } from '../../utils/categoryTree';
import { getClientName } from '../../utils/knowledgeSearch';

interface FolderViewProps {
  clientId: ClientId;
  category: string;
  categoryId?: string;
  categories?: CategoryInfo[];
  clients: ClientInfo[];
  articles: Article[];
  canEdit: boolean;
  onSelectArticle: (article: Article) => void;
  onSelectFolder?: (location: FolderLocation) => void;
  onNavigateHome: () => void;
  onNavigateClient: (clientId: ClientId) => void;
  onCreateArticleInFolder: (
    clientId: ClientId,
    category: string,
    categoryId?: string
  ) => void;
}

const EMPTY_CATEGORIES: CategoryInfo[] = [];

export function FolderView({
  clientId,
  category,
  categoryId,
  categories = EMPTY_CATEGORIES,
  clients,
  articles,
  canEdit,
  onSelectArticle,
  onSelectFolder,
  onNavigateHome,
  onNavigateClient,
  onCreateArticleInFolder,
}: FolderViewProps) {
  const membershipLabel =
    clientId === 'all' ? 'Общий регламент' : getClientName(clientId, clients);

  const breadcrumbChain = useMemo(
    () =>
      getCategoryBreadcrumbChain({
        categoryId,
        categoryName: category,
        clientId,
        categories,
      }),
    [categoryId, category, clientId, categories]
  );

  const resolvedCategoryId =
    categoryId ??
    (breadcrumbChain.length > 0
      ? breadcrumbChain[breadcrumbChain.length - 1].id
      : undefined);

  const childFolders = useMemo(() => {
    if (!resolvedCategoryId) return [];
    return categories.filter(
      (c) => c.clientId === clientId && c.parentId === resolvedCategoryId
    );
  }, [categories, clientId, resolvedCategoryId]);

  const folderArticles = articles.filter((a) => {
    if (a.clientId !== clientId) return false;
    if (resolvedCategoryId && a.categoryId) {
      return a.categoryId === resolvedCategoryId;
    }
    return a.category === category;
  });

  const handleCreateInCurrentFolder = () => {
    if (resolvedCategoryId) {
      onCreateArticleInFolder(clientId, category, resolvedCategoryId);
    } else {
      onCreateArticleInFolder(clientId, category);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 pt-6 pb-24 md:px-6 md:pt-8 md:pb-16 xl:px-10 xl:pt-10">
      {/* Clickable Breadcrumbs */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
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
          <button
            type="button"
            onClick={() => onNavigateClient(clientId)}
            className="font-medium text-slate-600 transition-colors hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
          >
            {membershipLabel}
          </button>
          {breadcrumbChain.length > 1 ? (
            breadcrumbChain.map((crumb, idx) => {
              const isLast = idx === breadcrumbChain.length - 1;
              return (
                <Fragment key={crumb.id}>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  {isLast || !onSelectFolder ? (
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {crumb.name}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        onSelectFolder({
                          clientId,
                          category: crumb.name,
                          categoryId: crumb.id,
                        })
                      }
                      className="font-medium text-slate-600 transition-colors hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                    >
                      {crumb.name}
                    </button>
                  )}
                </Fragment>
              );
            })
          ) : (
            <>
              <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span className="font-medium text-slate-900 dark:text-slate-100">{category}</span>
            </>
          )}
        </nav>

        {canEdit && (
          <button
            type="button"
            onClick={handleCreateInCurrentFolder}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Создать статью в папке</span>
          </button>
        )}
      </div>

      {/* Folder Header */}
      <header className="mb-8 border-b border-slate-200 pb-6 dark:border-slate-800">
        <div className="mb-2 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <FolderOpen className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <span className={clientId !== 'all' ? 'font-medium text-blue-600 dark:text-blue-400' : ''}>
            {membershipLabel}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{folderArticles.length} статей</span>
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
          {category}
        </h1>
      </header>

      {/* Nested Subfolders */}
      {childFolders.length > 0 && (
        <section className="mb-6" aria-label="Вложенные подпапки">
          <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Подпапки ({childFolders.length})
          </h2>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {childFolders.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() =>
                  onSelectFolder?.({
                    clientId,
                    category: sub.name,
                    categoryId: sub.id,
                  })
                }
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50/40 hover:text-blue-700 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-200 dark:hover:border-blue-800 dark:hover:bg-blue-950/30 dark:hover:text-blue-300"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Folder className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  <span className="truncate">{sub.name}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Articles List */}
      {folderArticles.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-10 text-center dark:border-slate-800 dark:bg-slate-900/40">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            В директории «{category}» пока нет статей.
          </p>
          {canEdit && (
            <>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Создайте первый регламент прямо в этой папке.
              </p>
              <button
                type="button"
                onClick={handleCreateInCurrentFolder}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-500"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Создать статью</span>
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/40">
          {folderArticles.map((article) => (
            <button
              key={article.id}
              type="button"
              onClick={() => onSelectArticle(article)}
              className="group flex w-full items-start justify-between gap-4 p-5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 first:rounded-t-xl last:rounded-b-xl"
            >
              <div className="min-w-0">
                <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{membershipLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">Обновлено {article.updatedAt}</span>
                  {article.blocksLoaded !== false ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{article.blocks.length} блоков</span>
                    </>
                  ) : article.keywords.length > 0 ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{article.keywords.length} тегов</span>
                    </>
                  ) : null}
                </div>
                <h2 className="text-base font-semibold text-slate-900 transition-colors group-hover:text-blue-600 dark:text-white dark:group-hover:text-blue-400">
                  {article.title}
                </h2>
                {article.summary && (
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 line-clamp-2">
                    {article.summary}
                  </p>
                )}
              </div>
              <FileText
                className="mt-1 h-4 w-4 text-slate-400 transition-colors group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0"
                aria-hidden="true"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
