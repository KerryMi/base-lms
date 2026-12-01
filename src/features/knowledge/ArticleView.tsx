import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRightLeft,
  Building2,
  Check,
  CheckSquare,
  ChevronRight,
  Copy,
  Folder,
  Globe,
  History,
  Info,
  Maximize2,
  Pencil,
  RotateCcw,
  ShieldAlert,
  Square,
  StickyNote,
  TriangleAlert,
  X,
} from 'lucide-react';
import {
  Article,
  CategoryInfo,
  ClientId,
  ClientInfo,
  FolderLocation,
  FoldersByClient,
  WarningTone,
} from '../../types/knowledge';
import { normalizeArticleBlocks } from '../../utils/articleBlocks';
import {
  buildIndentedCategoryOptions,
  getCategoryBreadcrumbChain,
} from '../../utils/categoryTree';
import { getClientName } from '../../utils/knowledgeSearch';
import { RichText } from '../../utils/richText';
import { sanitizeMediaUrl } from '../../utils/sanitize';
import { CustomSelect } from '../../components/CustomSelect';
import { ImageLightbox, LightboxImageData } from '../../components/ImageLightbox';

interface ArticleViewProps {
  article: Article;
  clients: ClientInfo[];
  foldersByClient: FoldersByClient;
  categories?: CategoryInfo[];
  canEdit: boolean;
  checklistProgress: Record<string, boolean[]>;
  onToggleStep: (progressKey: string, stepIndex: number, totalSteps: number) => void;
  onResetSteps: (progressKey: string) => void;
  onNavigateHome: () => void;
  onNavigateClient: (clientId: ClientId) => void;
  onNavigateFolder: (location: FolderLocation) => void;
  onEditArticle: (article: Article) => void;
  onOpenHistory: () => void;
  onMoveArticle: (
    articleId: string,
    nextClientId: ClientId,
    nextCategory: string,
    nextCategoryId?: string
  ) => void;
}

const WARNING_CLASSES: Record<
  WarningTone,
  { container: string; icon: string; title: string; body: string }
> = {
  red: {
    container:
      'border-red-300 bg-red-50/85 dark:border-red-900/70 dark:bg-red-950/35',
    icon: 'text-red-600 dark:text-red-400',
    title: 'text-red-950 dark:text-red-200',
    body: 'text-red-900 dark:text-red-100/90',
  },
  amber: {
    container:
      'border-amber-300 bg-amber-50/80 dark:border-amber-800/70 dark:bg-amber-950/30',
    icon: 'text-amber-600 dark:text-amber-400',
    title: 'text-amber-950 dark:text-amber-200',
    body: 'text-amber-900 dark:text-amber-100/90',
  },
  blue: {
    container:
      'border-blue-300 bg-blue-50/80 dark:border-blue-800/70 dark:bg-blue-950/30',
    icon: 'text-blue-600 dark:text-blue-400',
    title: 'text-blue-950 dark:text-blue-200',
    body: 'text-blue-900 dark:text-blue-100/90',
  },
};

const EMPTY_CATEGORIES: CategoryInfo[] = [];

export function ArticleView({
  article,
  clients,
  foldersByClient,
  categories = EMPTY_CATEGORIES,
  canEdit,
  checklistProgress,
  onToggleStep,
  onResetSteps,
  onNavigateHome,
  onNavigateClient,
  onNavigateFolder,
  onEditArticle,
  onOpenHistory,
  onMoveArticle,
}: ArticleViewProps) {
  const [copiedBlockId, setCopiedBlockId] = useState<string | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveClientId, setMoveClientId] = useState<ClientId>(article.clientId);
  const [moveFolderValue, setMoveFolderValue] = useState<string>(
    article.categoryId ?? article.category
  );
  const [lightboxImage, setLightboxImage] = useState<LightboxImageData | null>(null);

  const getFoldersForClient = (cid: ClientId) => {
    const list = foldersByClient[cid];
    if (list && list.length > 0) return list;
    return ['Без категории'];
  };

  const moveTargetOptions = useMemo(() => {
    const fallbackFolders = Array.from(
      new Set([
        ...getFoldersForClient(moveClientId),
        ...(moveClientId === article.clientId ? [article.category] : []),
      ])
    );
    return buildIndentedCategoryOptions(categories, moveClientId, fallbackFolders);
  }, [categories, moveClientId, foldersByClient, article.clientId, article.category]);

  useEffect(() => {
    setCopiedBlockId(null);
    setMoveOpen(false);
    setMoveClientId(article.clientId);
    const matchingCat = categories.find(
      (c) =>
        c.clientId === article.clientId &&
        (article.categoryId ? c.id === article.categoryId : c.name === article.category)
    );
    setMoveFolderValue(matchingCat?.id ?? article.categoryId ?? article.category);
    setLightboxImage(null);
  }, [article.id, article.clientId, article.category, article.categoryId]);

  useEffect(() => {
    if (!moveOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoveOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [moveOpen]);

  const membershipLabel =
    article.clientId === 'all' ? 'Общий регламент' : getClientName(article.clientId, clients);

  const blocks = normalizeArticleBlocks(article);

  const breadcrumbChain = useMemo(
    () =>
      getCategoryBreadcrumbChain({
        categoryId: article.categoryId,
        categoryName: article.category,
        clientId: article.clientId,
        categories,
      }),
    [article.categoryId, article.category, article.clientId, categories]
  );

  const categoryPathDisplay =
    breadcrumbChain.length > 0
      ? breadcrumbChain.map((c) => c.name).join(' / ')
      : article.category;

  const handleCopyText = async (blockId: string, text: string) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
    } catch {
      // Ignore clipboard failures in restricted frames
    }
    setCopiedBlockId(blockId);
    setTimeout(() => {
      setCopiedBlockId((current) => (current === blockId ? null : current));
    }, 2500);
  };

  return (
    <article className="mx-auto max-w-5xl px-4 pt-6 pb-24 md:px-6 md:pt-8 md:pb-16 xl:px-10 xl:pt-10">
      {/* Clickable Breadcrumbs & Action Controls */}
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
            onClick={() => onNavigateClient(article.clientId)}
            className="font-medium text-slate-600 transition-colors hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
          >
            {membershipLabel}
          </button>
          {breadcrumbChain.length > 0 ? (
            breadcrumbChain.map((crumb) => (
              <Fragment key={crumb.id}>
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() =>
                    onNavigateFolder({
                      clientId: article.clientId,
                      category: crumb.name,
                      categoryId: crumb.id,
                    })
                  }
                  className="font-medium text-slate-600 transition-colors hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                >
                  {crumb.name}
                </button>
              </Fragment>
            ))
          ) : (
            <>
              <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <button
                type="button"
                onClick={() =>
                  onNavigateFolder({ clientId: article.clientId, category: article.category })
                }
                className="font-medium text-slate-600 transition-colors hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
              >
                {article.category}
              </button>
            </>
          )}
          <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          <span className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[220px] sm:max-w-[340px]">
            {article.title}
          </span>
        </nav>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setMoveClientId(article.clientId);
                const matchingCat = categories.find(
                  (c) =>
                    c.clientId === article.clientId &&
                    (article.categoryId
                      ? c.id === article.categoryId
                      : c.name === article.category)
                );
                setMoveFolderValue(matchingCat?.id ?? article.categoryId ?? article.category);
                setMoveOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Перенести</span>
            </button>

            <button
              type="button"
              onClick={onOpenHistory}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              <span>История версий</span>
              {(article.versions?.length ?? 0) > 0 && (
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  ({article.versions!.length})
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onEditArticle(article)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Редактировать</span>
            </button>
          </div>
        )}
      </div>

      {/* Article Header */}
      <header className="mb-8 border-b border-slate-200 pb-6 dark:border-slate-800">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span
            className={
              article.clientId !== 'all'
                ? 'font-semibold text-blue-600 dark:text-blue-400'
                : 'font-medium text-slate-700 dark:text-slate-300'
            }
          >
            {membershipLabel}
          </span>
          <span aria-hidden="true">·</span>
          <span>{categoryPathDisplay}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">Обновлено {article.updatedAt}</span>
          {canEdit && article.versionNumber && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                v{article.versionNumber}
              </span>
            </>
          )}
        </div>

        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white text-balance">
          {article.title}
        </h1>
        {article.summary && (
          <p className="mt-2.5 text-base leading-relaxed text-slate-600 dark:text-slate-300">
            {article.summary}
          </p>
        )}

        {article.keywords.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            {article.keywords.map((tag) => (
              <span key={tag} className="font-mono">
                #{tag}
              </span>
            ))}
          </div>
        )}
      </header>

      {/* Dynamic Content Blocks */}
      <div className="space-y-8">
        {blocks.map((block, blockIndex) => {
          if (block.type === 'text') {
            return (
              <section key={block.id} className="space-y-2.5">
                {block.heading && (
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {block.heading}
                  </h2>
                )}
                {block.content && <RichText content={block.content} />}
              </section>
            );
          }

          if (block.type === 'warning') {
            const palette = WARNING_CLASSES[block.tone] ?? WARNING_CLASSES.amber;
            const IconComponent = block.tone === 'blue' ? Info : TriangleAlert;

            return (
              <section
                key={block.id}
                aria-label={block.title ?? 'Важное предупреждение'}
                className={`rounded-xl border p-4 sm:p-5 ${palette.container}`}
              >
                <div className="flex items-start gap-3">
                  <IconComponent
                    className={`mt-0.5 h-5 w-5 shrink-0 ${palette.icon}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <h2 className={`text-sm font-semibold ${palette.title}`}>
                      {block.title || 'Важно для этого клиента'}
                    </h2>
                    <div className={`mt-1 text-sm leading-relaxed ${palette.body}`}>
                      <RichText content={block.content} className="!text-inherit" />
                    </div>
                  </div>
                </div>
              </section>
            );
          }

          if (block.type === 'checklist') {
            const progressKey = `${article.id}:${block.id}`;
            const rawChecks =
              checklistProgress[progressKey] ??
              (blockIndex === blocks.findIndex((b) => b.type === 'checklist')
                ? checklistProgress[article.id]
                : undefined) ??
              [];
            const checkedSteps = block.steps.map((_, idx) => Boolean(rawChecks[idx]));
            const completedCount = checkedSteps.filter(Boolean).length;

            return (
              <section key={block.id}>
                <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {block.title || 'Пошаговая инструкция'}
                  </h2>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                      Выполнено: {completedCount} из {block.steps.length}
                    </span>
                    {completedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => onResetSteps(progressKey)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>Сбросить</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/40">
                  {block.steps.map((step, index) => {
                    const isChecked = checkedSteps[index];
                    return (
                      <div
                        key={step.id || index}
                        className={`px-4 py-3.5 transition-colors first:rounded-t-xl last:rounded-b-xl ${
                          isChecked ? 'bg-slate-50/70 dark:bg-slate-900/70' : ''
                        }`}
                      >
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={isChecked}
                          onClick={() =>
                            onToggleStep(progressKey, index, block.steps.length)
                          }
                          className="flex w-full items-start gap-3.5 text-left group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 rounded-md"
                        >
                          <span className="mt-0.5 shrink-0">
                            {isChecked ? (
                              <CheckSquare
                                className="h-5 w-5 text-blue-600 dark:text-blue-400"
                                aria-hidden="true"
                              />
                            ) : (
                              <Square
                                className="h-5 w-5 text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300"
                                aria-hidden="true"
                              />
                            )}
                          </span>
                          <span className="mt-0.5 font-mono text-xs text-slate-400 tabular-nums shrink-0">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <span
                            className={`text-sm leading-relaxed transition-colors ${
                              isChecked
                                ? 'text-slate-400 line-through dark:text-slate-500'
                                : 'text-slate-800 dark:text-slate-100'
                            }`}
                          >
                            {step.text || `Шаг ${index + 1}`}
                          </span>
                        </button>

                        {(() => {
                          const safeStepImg = sanitizeMediaUrl(step.imageUrl);
                          if (!safeStepImg) return null;
                          return (
                            <figure className="mt-3 pl-9 sm:pl-14 max-w-2xl">
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxImage({
                                    url: safeStepImg,
                                    caption: step.imageCaption,
                                    alt: step.text || `Скриншот к шагу ${index + 1}`,
                                  })
                                }
                                aria-label={`Открыть скриншот шага ${index + 1} в полном размере`}
                                className="group relative inline-block overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-left transition-all hover:border-blue-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-800 dark:bg-slate-950 dark:hover:border-blue-500"
                              >
                                <img
                                  src={safeStepImg}
                                  alt={step.imageCaption || step.text || `Шаг ${index + 1}`}
                                  className="max-h-72 w-auto max-w-full object-contain"
                                />
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute right-2.5 top-2.5 inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/70 text-white opacity-0 transition-opacity group-hover:opacity-100"
                                >
                                  <Maximize2 className="h-3.5 w-3.5" />
                                </span>
                              </button>
                              {step.imageCaption && (
                                <figcaption className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                                  {step.imageCaption}
                                </figcaption>
                              )}
                            </figure>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          }

          if (block.type === 'image') {
            const safeBlockImg = sanitizeMediaUrl(block.imageUrl);
            if (!safeBlockImg) return null;
            return (
              <section key={block.id} className="space-y-2.5">
                {block.title && (
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {block.title}
                  </h2>
                )}
                <figure>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxImage({
                        url: safeBlockImg,
                        caption: block.caption,
                        alt: block.caption || block.title || 'Иллюстрация регламента',
                      })
                    }
                    aria-label={
                      block.caption || block.title || 'Открыть изображение в полном размере'
                    }
                    className="group relative inline-block overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-left transition-all hover:border-blue-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-800 dark:bg-slate-950 dark:hover:border-blue-500"
                  >
                    <img
                      src={safeBlockImg}
                      alt={block.caption || block.title || 'Иллюстрация регламента'}
                      className="max-h-[480px] w-auto max-w-full object-contain"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900/70 text-white opacity-0 transition-opacity group-hover:opacity-100"
                    >
                      <Maximize2 className="h-4 w-4" />
                    </span>
                  </button>
                  {block.caption && (
                    <figcaption className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                      {block.caption}
                    </figcaption>
                  )}
                </figure>
              </section>
            );
          }

          if (block.type === 'reply_template') {
            const isCopied = copiedBlockId === block.id;
            return (
              <section key={block.id}>
                <div className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {block.title || 'Шаблон ответа клиенту'}
                    </h2>
                    <button
                      type="button"
                      onClick={() => handleCopyText(block.id, block.content)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        isCopied
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white'
                      }`}
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Скопировано</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Копировать</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="p-4">
                    <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                      {block.content}
                    </pre>
                  </div>
                </div>
              </section>
            );
          }

          if (block.type === 'callout') {
            const isEscalation = block.kind === 'escalation';
            return (
              <section key={block.id}>
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900/40">
                  <div className="flex items-start gap-3">
                    {isEscalation ? (
                      <ShieldAlert
                        className="mt-0.5 h-5 w-5 text-slate-500 dark:text-slate-400 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <StickyNote
                        className="mt-0.5 h-5 w-5 text-slate-500 dark:text-slate-400 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {block.title || (isEscalation ? 'Правила эскалации' : 'Заметка')}
                      </h2>
                      <div className="mt-1.5">
                        <RichText content={block.content} />
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            );
          }

          return null;
        })}
      </div>

      {moveOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="move-article-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMoveOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <ArrowRightLeft className="h-5 w-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <h2
                  id="move-article-modal-title"
                  className="font-display text-lg font-semibold text-slate-900 dark:text-white"
                >
                  Перенести статью
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setMoveOpen(false)}
                aria-label="Закрыть окно переноса статьи"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-4 p-6">
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Принадлежность
                </span>
                <CustomSelect
                  value={moveClientId}
                  onChange={(nextCid) => {
                    setMoveClientId(nextCid);
                    const nextOpts = buildIndentedCategoryOptions(
                      categories,
                      nextCid,
                      getFoldersForClient(nextCid)
                    );
                    if (!nextOpts.some((opt) => opt.value === moveFolderValue)) {
                      setMoveFolderValue(nextOpts[0]?.value ?? 'Без категории');
                    }
                  }}
                  options={clients.map((c) => ({
                    value: c.id,
                    label: c.id === 'all' ? 'Общий регламент' : c.name,
                    icon:
                      c.id === 'all' ? (
                        <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Building2
                          className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400"
                          aria-hidden="true"
                        />
                      ),
                  }))}
                  searchPlaceholder="Найти клиента..."
                  ariaLabel="Выбор принадлежности при переносе"
                />
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Директория
                </span>
                <CustomSelect
                  value={moveFolderValue}
                  onChange={setMoveFolderValue}
                  options={moveTargetOptions.map((opt) => ({
                    value: opt.value,
                    label: opt.fullPath,
                    icon: <Folder className="h-3.5 w-3.5" aria-hidden="true" />,
                  }))}
                  searchPlaceholder="Найти папку..."
                  ariaLabel="Выбор директории при переносе"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setMoveOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const selected = moveTargetOptions.find(
                      (opt) => opt.value === moveFolderValue
                    );
                    const nextCategoryName = selected?.name ?? moveFolderValue;
                    if (selected?.id) {
                      onMoveArticle(article.id, moveClientId, nextCategoryName, selected.id);
                    } else {
                      onMoveArticle(article.id, moveClientId, nextCategoryName);
                    }
                    setMoveOpen(false);
                  }}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-500"
                >
                  Применить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ImageLightbox image={lightboxImage} onClose={() => setLightboxImage(null)} />
    </article>
  );
}
