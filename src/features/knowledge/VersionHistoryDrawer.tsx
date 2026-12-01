import { ReactNode, useEffect, useMemo, useState } from 'react';
import {
  Clock,
  GitCompareArrows,
  History,
  Info,
  MessageSquareText,
  RotateCcw,
  ShieldAlert,
  Square,
  StickyNote,
  TriangleAlert,
  User,
  X,
} from 'lucide-react';
import {
  Article,
  ArticleBlock,
  ArticleSnapshot,
  ArticleVersion,
  ChecklistStep,
  ClientInfo,
  WarningTone,
} from '../../types/knowledge';
import { normalizeArticleBlocks } from '../../utils/articleBlocks';
import {
  createArticleSnapshot,
  getCurrentArticleVersionNumber,
} from '../../utils/articleVersions';
import { getClientName } from '../../utils/knowledgeSearch';
import { RichText } from '../../utils/richText';
import { sanitizeMediaUrl } from '../../utils/sanitize';
import {
  ChecklistStepDiffItem,
  computeArticleSnapshotDiff,
  findPreviousVersionForComparison,
} from '../../utils/versionDiff';

interface VersionHistoryDrawerProps {
  isOpen: boolean;
  article: Article;
  clients: ClientInfo[];
  onClose: () => void;
  onRequestRestore: (version: ArticleVersion) => void;
}

type SelectedItem =
  | { kind: 'current' }
  | { kind: 'archived'; versionId: string };

type PreviewViewMode = 'diff' | 'final';

const WARNING_PREVIEW_CLASSES: Record<
  WarningTone,
  { container: string; icon: string; title: string; body: string }
> = {
  red: {
    container: 'border-red-300 bg-red-50/85 dark:border-red-900/70 dark:bg-red-950/35',
    icon: 'text-red-600 dark:text-red-400',
    title: 'text-red-950 dark:text-red-200',
    body: 'text-red-900 dark:text-red-100/90',
  },
  amber: {
    container: 'border-amber-300 bg-amber-50/80 dark:border-amber-800/70 dark:bg-amber-950/30',
    icon: 'text-amber-600 dark:text-amber-400',
    title: 'text-amber-950 dark:text-amber-200',
    body: 'text-amber-900 dark:text-amber-100/90',
  },
  blue: {
    container: 'border-blue-300 bg-blue-50/80 dark:border-blue-800/70 dark:bg-blue-950/30',
    icon: 'text-blue-600 dark:text-blue-400',
    title: 'text-blue-950 dark:text-blue-200',
    body: 'text-blue-900 dark:text-blue-100/90',
  },
};

function DiffLineShell({
  kind,
  children,
  className = '',
}: {
  kind: 'added' | 'removed';
  children: ReactNode;
  className?: string;
}) {
  const isAdded = kind === 'added';
  return (
    <div
      className={`flex items-start gap-2.5 rounded-r-xl border-l-4 px-3.5 py-2.5 ${
        isAdded
          ? 'border-emerald-500 bg-emerald-500/10'
          : 'border-rose-500 bg-rose-500/10'
      } ${className}`}
    >
      <span
        aria-label={isAdded ? 'Добавлено' : 'Удалено'}
        className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-xs font-bold select-none ${
          isAdded
            ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
            : 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
        }`}
      >
        {isAdded ? '+' : '-'}
      </span>
      <div className={`min-w-0 flex-1 ${isAdded ? '' : 'line-through opacity-75'}`}>
        {children}
      </div>
    </div>
  );
}

function PreviewBlockContent({
  block,
  strikeText = false,
}: {
  block: ArticleBlock;
  strikeText?: boolean;
}) {
  if (block.type === 'text') {
    return (
      <section className="space-y-2">
        {block.heading && (
          <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {block.heading}
          </h4>
        )}
        {block.content && <RichText content={block.content} />}
      </section>
    );
  }

  if (block.type === 'warning') {
    const palette = WARNING_PREVIEW_CLASSES[block.tone] ?? WARNING_PREVIEW_CLASSES.amber;
    const IconComp = block.tone === 'blue' ? Info : TriangleAlert;
    return (
      <section className={`rounded-xl border p-4 ${palette.container}`}>
        <div className="flex items-start gap-2.5">
          <IconComp
            className={`mt-0.5 h-4 w-4 shrink-0 ${palette.icon}`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h4 className={`text-sm font-semibold ${palette.title}`}>
              {block.title || 'Важное предупреждение'}
            </h4>
            <div className={`mt-1 text-sm ${palette.body}`}>
              <RichText content={block.content} className="!text-inherit" />
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (block.type === 'checklist') {
    return (
      <section>
        <h4 className="mb-2.5 font-display text-base font-semibold text-slate-900 dark:text-white">
          {block.title || 'Пошаговая инструкция'}
        </h4>
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/40">
          {block.steps.map((step, idx) => (
            <div key={step.id || idx} className="px-4 py-3 space-y-2">
              <div className="flex items-start gap-3">
                <Square
                  className="mt-0.5 h-4 w-4 text-slate-400 shrink-0"
                  aria-hidden="true"
                />
                <span className="mt-0.5 font-mono text-xs text-slate-400 tabular-nums shrink-0">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <span
                  className={`text-sm text-slate-800 dark:text-slate-100 ${
                    strikeText ? 'line-through' : ''
                  }`}
                >
                  {step.text || `Шаг ${idx + 1}`}
                </span>
              </div>
              {(() => {
                const safeStepImg = sanitizeMediaUrl(step.imageUrl);
                if (!safeStepImg) return null;
                return (
                  <figure className="pl-11">
                    <img
                      src={safeStepImg}
                      alt={step.imageCaption || step.text || `Шаг ${idx + 1}`}
                      className="max-h-56 w-auto max-w-full rounded-lg border border-slate-200 object-contain dark:border-slate-800"
                    />
                    {step.imageCaption && (
                      <figcaption className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {step.imageCaption}
                      </figcaption>
                    )}
                  </figure>
                );
              })()}
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (block.type === 'image') {
    const safeBlockImg = sanitizeMediaUrl(block.imageUrl);
    if (!safeBlockImg) return null;
    return (
      <section className="space-y-2">
        {block.title && (
          <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {block.title}
          </h4>
        )}
        <figure>
          <img
            src={safeBlockImg}
            alt={block.caption || block.title || 'Иллюстрация'}
            className="max-h-72 w-auto max-w-full rounded-xl border border-slate-200 object-contain dark:border-slate-800"
          />
          {block.caption && (
            <figcaption className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              {block.caption}
            </figcaption>
          )}
        </figure>
      </section>
    );
  }

  if (block.type === 'reply_template') {
    return (
      <section className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:border-slate-800 dark:text-white">
          <MessageSquareText className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          <span>{block.title || 'Шаблон ответа клиенту'}</span>
        </div>
        <pre className="whitespace-pre-wrap p-4 font-sans text-sm text-slate-700 dark:text-slate-200">
          {block.content}
        </pre>
      </section>
    );
  }

  if (block.type === 'callout') {
    const isEsc = block.kind === 'escalation';
    return (
      <section className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/40">
        <div className="flex items-start gap-2.5">
          {isEsc ? (
            <ShieldAlert
              className="mt-0.5 h-4 w-4 text-slate-500 shrink-0"
              aria-hidden="true"
            />
          ) : (
            <StickyNote
              className="mt-0.5 h-4 w-4 text-slate-500 shrink-0"
              aria-hidden="true"
            />
          )}
          <div className="min-w-0">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
              {block.title || (isEsc ? 'Правила эскалации' : 'Заметка')}
            </h4>
            <div className="mt-1">
              <RichText content={block.content} />
            </div>
          </div>
        </div>
      </section>
    );
  }

  return null;
}

function ChecklistStepDiffRow({
  step,
  indexLabel,
  kind,
}: {
  step: ChecklistStep;
  indexLabel: string;
  kind: 'unchanged' | 'added' | 'removed';
}) {
  const isAdded = kind === 'added';
  const isRemoved = kind === 'removed';

  return (
    <div
      className={`px-4 py-3 space-y-2 ${
        isAdded
          ? 'bg-emerald-500/10 border-l-4 border-emerald-500'
          : isRemoved
          ? 'bg-rose-500/10 border-l-4 border-rose-500 line-through opacity-75'
          : ''
      }`}
    >
      <div className="flex items-start gap-2.5">
        {kind !== 'unchanged' && (
          <span
            aria-label={isAdded ? 'Шаг добавлен' : 'Шаг удалён'}
            className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-xs font-bold select-none no-underline ${
              isAdded
                ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
            }`}
          >
            {isAdded ? '+' : '-'}
          </span>
        )}
        <Square
          className="mt-0.5 h-4 w-4 text-slate-400 shrink-0"
          aria-hidden="true"
        />
        <span className="mt-0.5 font-mono text-xs text-slate-400 tabular-nums shrink-0">
          {indexLabel}
        </span>
        <span className="text-sm text-slate-800 dark:text-slate-100">
          {step.text || 'Шаг без текста'}
        </span>
      </div>
      {(() => {
        const safeStepImg = sanitizeMediaUrl(step.imageUrl);
        if (!safeStepImg) return null;
        return (
          <figure className={kind !== 'unchanged' ? 'pl-16' : 'pl-11'}>
            <img
              src={safeStepImg}
              alt={step.imageCaption || step.text || `Шаг ${indexLabel}`}
              className="max-h-56 w-auto max-w-full rounded-lg border border-slate-200 object-contain dark:border-slate-800"
            />
            {step.imageCaption && (
              <figcaption className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {step.imageCaption}
              </figcaption>
            )}
          </figure>
        );
      })()}
    </div>
  );
}

function renderChecklistDiffStepItems(steps: ChecklistStepDiffItem[]) {
  return steps.map((item, idx) => {
    const numberStr = item.afterNumber
      ? String(item.afterNumber).padStart(2, '0')
      : String(idx + 1).padStart(2, '0');

    if (item.status === 'unchanged' && item.after) {
      return (
        <ChecklistStepDiffRow
          key={item.key}
          step={item.after}
          indexLabel={numberStr}
          kind="unchanged"
        />
      );
    }

    if (item.status === 'added' && item.after) {
      return (
        <ChecklistStepDiffRow
          key={item.key}
          step={item.after}
          indexLabel={numberStr}
          kind="added"
        />
      );
    }

    if (item.status === 'removed' && item.before) {
      return (
        <ChecklistStepDiffRow
          key={item.key}
          step={item.before}
          indexLabel="—"
          kind="removed"
        />
      );
    }

    if (item.status === 'modified' && item.before && item.after) {
      return (
        <div key={item.key} className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
          <ChecklistStepDiffRow
            step={item.before}
            indexLabel={numberStr}
            kind="removed"
          />
          <ChecklistStepDiffRow
            step={item.after}
            indexLabel={numberStr}
            kind="added"
          />
        </div>
      );
    }

    return null;
  });
}

export function VersionHistoryDrawer({
  isOpen,
  article,
  clients,
  onClose,
  onRequestRestore,
}: VersionHistoryDrawerProps) {
  const archivedVersions = useMemo(
    () =>
      [...(article.versions ?? [])].sort(
        (a, b) => b.versionNumber - a.versionNumber
      ),
    [article.versions]
  );

  const currentVersionNumber = getCurrentArticleVersionNumber(article);

  const [selected, setSelected] = useState<SelectedItem>({ kind: 'current' });

  const [viewMode, setViewMode] = useState<PreviewViewMode>('diff');

  useEffect(() => {
    if (!isOpen) return;
    setViewMode('diff');
    setSelected({ kind: 'current' });
  }, [isOpen, article.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const selectedArchived =
    selected.kind === 'archived'
      ? archivedVersions.find((v) => v.id === selected.versionId) ?? null
      : null;

  const selectedVersionNumber = selectedArchived
    ? selectedArchived.versionNumber
    : currentVersionNumber;

  const previewSnapshot: ArticleSnapshot = useMemo(
    () =>
      selectedArchived
        ? selectedArchived.snapshot
        : createArticleSnapshot({
            ...article,
            blocks: normalizeArticleBlocks(article),
          }),
    [selectedArchived, article]
  );

  const previousVersion = useMemo(
    () => findPreviousVersionForComparison(selectedVersionNumber, archivedVersions),
    [selectedVersionNumber, archivedVersions]
  );

  const diffResult = useMemo(
    () =>
      computeArticleSnapshotDiff(
        previewSnapshot,
        previousVersion ? previousVersion.snapshot : null,
        previousVersion ? previousVersion.versionNumber : null
      ),
    [previewSnapshot, previousVersion]
  );

  if (!isOpen) return null;

  const previewBlocks = normalizeArticleBlocks({
    id: selectedArchived ? selectedArchived.id : article.id,
    blocks: previewSnapshot.blocks,
  });

  const formatMembershipLabel = (clientId: string) =>
    clientId === 'all' ? 'Общий регламент' : getClientName(clientId, clients);

  const previewMembership = formatMembershipLabel(previewSnapshot.clientId);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`История версий статьи «${article.title}»`}
      onClick={onClose}
      className="fixed inset-0 z-40 flex justify-end bg-slate-950/55 backdrop-blur-[1px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-5xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950"
      >
        {/* Drawer Header */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-900 dark:text-slate-300">
              <History className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                История версий
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {article.title}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть историю версий"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Two-Pane Body */}
        <div className="grid flex-1 min-h-0 grid-cols-1 md:grid-cols-[290px_1fr] overflow-hidden">
          {/* Left Pane: Versions Timeline (newest -> oldest) */}
          <aside
            aria-label="Список версий"
            className="min-h-0 border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/70 overflow-y-auto overscroll-contain p-3 pb-24 md:pb-16 space-y-2 dark:border-slate-800 dark:bg-slate-900/40"
          >
            {/* Current Active Version */}
            <button
              type="button"
              onClick={() => setSelected({ kind: 'current' })}
              className={`w-full rounded-xl border p-3 text-left transition-colors ${
                selected.kind === 'current'
                  ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/35'
                  : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">
                  v{currentVersionNumber} · Текущая
                </span>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {article.lastEditedAt ?? article.updatedAt}
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                <User className="h-3 w-3 text-slate-400 shrink-0" aria-hidden="true" />
                <span className="truncate">{article.lastEditedBy ?? '@admin_support'}</span>
              </div>
              {article.lastEditComment && (
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                  {article.lastEditComment}
                </p>
              )}
            </button>

            {archivedVersions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-white/60 p-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/30 dark:text-slate-400">
                Предыдущих версий пока нет. Они появятся после редактирования статьи.
              </div>
            ) : (
              archivedVersions.map((ver) => {
                const isSelected =
                  selected.kind === 'archived' && selected.versionId === ver.id;
                return (
                  <button
                    key={ver.id}
                    type="button"
                    onClick={() => setSelected({ kind: 'archived', versionId: ver.id })}
                    className={`w-full rounded-xl border p-3 text-left transition-colors ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/35'
                        : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-100">
                        v{ver.versionNumber}
                      </span>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {ver.savedAt}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                      <User className="h-3 w-3 text-slate-400 shrink-0" aria-hidden="true" />
                      <span className="truncate">{ver.author}</span>
                    </div>
                    {ver.comment && (
                      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                        {ver.comment}
                      </p>
                    )}
                  </button>
                );
              })
            )}
          </aside>

          {/* Right Pane: Snapshot Diff / Final Preview & Rollback */}
          <div className="flex flex-col min-h-0 overflow-hidden">
            {/* Preview Top Meta + Mode Switcher + Rollback Action */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-3.5 dark:border-slate-800 dark:bg-slate-950 shrink-0">
              <div className="space-y-1 text-xs text-slate-500 dark:text-slate-400 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {selectedArchived
                      ? `Версия v${selectedArchived.versionNumber}`
                      : `Актуальная версия v${currentVersionNumber}`}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    {selectedArchived
                      ? selectedArchived.savedAt
                      : article.lastEditedAt ?? article.updatedAt}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {selectedArchived
                      ? selectedArchived.author
                      : article.lastEditedBy ?? '@admin_support'}
                  </span>
                </div>

                {viewMode === 'diff' && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                      <GitCompareArrows className="h-3 w-3" aria-hidden="true" />
                      {diffResult.isInitialVersion
                        ? 'Первоначальное создание статьи (v1)'
                        : `Сравнение v${selectedVersionNumber} с v${diffResult.comparedAgainstVersionNumber}`}
                    </span>
                    {!diffResult.isInitialVersion && (
                      <>
                        {diffResult.stats.added > 0 && (
                          <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                            +{diffResult.stats.added}
                          </span>
                        )}
                        {diffResult.stats.removed > 0 && (
                          <span className="font-mono font-semibold text-rose-700 dark:text-rose-400">
                            -{diffResult.stats.removed}
                          </span>
                        )}
                        {diffResult.stats.modified > 0 && (
                          <span className="font-mono text-slate-600 dark:text-slate-300">
                            ~{diffResult.stats.modified} изм.
                          </span>
                        )}
                        {diffResult.stats.added === 0 &&
                          diffResult.stats.removed === 0 &&
                          diffResult.stats.modified === 0 && (
                            <span className="text-slate-400">Без изменений текста</span>
                          )}
                      </>
                    )}
                  </div>
                )}

                {(selectedArchived?.comment || (!selectedArchived && article.lastEditComment)) && (
                  <p className="text-slate-600 dark:text-slate-300">
                    Комментарий:{' '}
                    {selectedArchived ? selectedArchived.comment : article.lastEditComment}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {/* Diff / Final Mode Switcher */}
                <div
                  role="group"
                  aria-label="Режим просмотра версии"
                  className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <button
                    type="button"
                    aria-pressed={viewMode === 'diff'}
                    onClick={() => setViewMode('diff')}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      viewMode === 'diff'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    Изменения (Diff)
                  </button>
                  <button
                    type="button"
                    aria-pressed={viewMode === 'final'}
                    onClick={() => setViewMode('final')}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      viewMode === 'final'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    Итоговый вид
                  </button>
                </div>

                {selectedArchived && (
                  <button
                    type="button"
                    onClick={() => onRequestRestore(selectedArchived)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Восстановить эту версию</span>
                  </button>
                )}
              </div>
            </div>

            {/* Content Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 pt-6 pb-24 md:pb-16 sm:px-8">
              {viewMode === 'final' ? (
                /* CLEAN FINAL SNAPSHOT VIEW */
                <>
                  <header className="mb-6 border-b border-slate-200 pb-5 dark:border-slate-800">
                    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span
                        className={
                          previewSnapshot.clientId !== 'all'
                            ? 'font-semibold text-blue-600 dark:text-blue-400'
                            : 'font-medium text-slate-700 dark:text-slate-300'
                        }
                      >
                        {previewMembership}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{previewSnapshot.category}</span>
                    </div>

                    <h3 className="font-display text-xl sm:text-2xl font-semibold text-slate-900 dark:text-white">
                      {previewSnapshot.title}
                    </h3>
                    {previewSnapshot.summary && (
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {previewSnapshot.summary}
                      </p>
                    )}
                    {previewSnapshot.keywords.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-x-2.5 gap-y-1 text-xs text-slate-400 dark:text-slate-500">
                        {previewSnapshot.keywords.map((tag) => (
                          <span key={tag} className="font-mono">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </header>

                  <div className="space-y-6">
                    {previewBlocks.map((block) => (
                      <div key={block.id}>
                        <PreviewBlockContent block={block} />
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                /* DIFF VIEW */
                <>
                  <header className="mb-6 border-b border-slate-200 pb-5 space-y-3 dark:border-slate-800">
                    {/* Membership & Category Diff */}
                    {diffResult.membershipDiff.status === 'added' &&
                      diffResult.membershipDiff.after && (
                        <DiffLineShell kind="added" className="!py-1.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-emerald-800 dark:text-emerald-200">
                              {formatMembershipLabel(diffResult.membershipDiff.after.clientId)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-800 dark:text-emerald-200">
                              {diffResult.membershipDiff.after.category}
                            </span>
                          </div>
                        </DiffLineShell>
                      )}

                    {diffResult.membershipDiff.status === 'modified' &&
                      diffResult.membershipDiff.before &&
                      diffResult.membershipDiff.after && (
                        <div className="space-y-1.5">
                          <DiffLineShell kind="removed" className="!py-1.5">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-rose-900 dark:text-rose-200">
                              <span>
                                {formatMembershipLabel(diffResult.membershipDiff.before.clientId)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{diffResult.membershipDiff.before.category}</span>
                            </div>
                          </DiffLineShell>
                          <DiffLineShell kind="added" className="!py-1.5">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                              <span className="font-semibold">
                                {formatMembershipLabel(diffResult.membershipDiff.after.clientId)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{diffResult.membershipDiff.after.category}</span>
                            </div>
                          </DiffLineShell>
                        </div>
                      )}

                    {diffResult.membershipDiff.status === 'unchanged' && (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span
                          className={
                            previewSnapshot.clientId !== 'all'
                              ? 'font-semibold text-blue-600 dark:text-blue-400'
                              : 'font-medium text-slate-700 dark:text-slate-300'
                          }
                        >
                          {previewMembership}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{previewSnapshot.category}</span>
                      </div>
                    )}

                    {/* Title Diff */}
                    {diffResult.titleDiff.status === 'added' && (
                      <DiffLineShell kind="added">
                        <h3 className="font-display text-xl sm:text-2xl font-semibold text-slate-900 dark:text-white">
                          {diffResult.titleDiff.after}
                        </h3>
                      </DiffLineShell>
                    )}

                    {diffResult.titleDiff.status === 'modified' && (
                      <div className="space-y-2">
                        <DiffLineShell kind="removed">
                          <h3 className="font-display text-lg sm:text-xl font-semibold text-rose-950 dark:text-rose-200">
                            {diffResult.titleDiff.before}
                          </h3>
                        </DiffLineShell>
                        <DiffLineShell kind="added">
                          <h3 className="font-display text-xl sm:text-2xl font-semibold text-slate-900 dark:text-white">
                            {diffResult.titleDiff.after}
                          </h3>
                        </DiffLineShell>
                      </div>
                    )}

                    {diffResult.titleDiff.status === 'unchanged' && (
                      <h3 className="font-display text-xl sm:text-2xl font-semibold text-slate-900 dark:text-white">
                        {diffResult.titleDiff.after}
                      </h3>
                    )}

                    {/* Summary Diff */}
                    {diffResult.summaryDiff.status === 'added' &&
                      diffResult.summaryDiff.after && (
                        <DiffLineShell kind="added">
                          <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                            {diffResult.summaryDiff.after}
                          </p>
                        </DiffLineShell>
                      )}

                    {diffResult.summaryDiff.status === 'removed' &&
                      diffResult.summaryDiff.before && (
                        <DiffLineShell kind="removed">
                          <p className="text-sm leading-relaxed text-rose-900 dark:text-rose-200">
                            {diffResult.summaryDiff.before}
                          </p>
                        </DiffLineShell>
                      )}

                    {diffResult.summaryDiff.status === 'modified' && (
                      <div className="space-y-1.5">
                        <DiffLineShell kind="removed">
                          <p className="text-sm leading-relaxed text-rose-900 dark:text-rose-200">
                            {diffResult.summaryDiff.before}
                          </p>
                        </DiffLineShell>
                        <DiffLineShell kind="added">
                          <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                            {diffResult.summaryDiff.after}
                          </p>
                        </DiffLineShell>
                      </div>
                    )}

                    {diffResult.summaryDiff.status === 'unchanged' &&
                      diffResult.summaryDiff.after && (
                        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                          {diffResult.summaryDiff.after}
                        </p>
                      )}

                    {/* Tags / Keywords Diff */}
                    {diffResult.keywords.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {diffResult.keywords.map((item, idx) => {
                          if (item.status === 'added') {
                            return (
                              <span
                                key={`kw-add-${item.keyword}-${idx}`}
                                className="inline-flex items-center gap-1 rounded-r-md border-l-4 border-emerald-500 bg-emerald-500/10 px-2 py-0.5 font-mono text-xs text-emerald-800 dark:text-emerald-200"
                              >
                                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                  +
                                </span>
                                <span>#{item.keyword}</span>
                              </span>
                            );
                          }
                          if (item.status === 'removed') {
                            return (
                              <span
                                key={`kw-rem-${item.keyword}-${idx}`}
                                className="inline-flex items-center gap-1 rounded-r-md border-l-4 border-rose-500 bg-rose-500/10 px-2 py-0.5 font-mono text-xs text-rose-800 line-through opacity-75 dark:text-rose-200"
                              >
                                <span className="font-bold text-rose-600 dark:text-rose-400">
                                  -
                                </span>
                                <span>#{item.keyword}</span>
                              </span>
                            );
                          }
                          return (
                            <span
                              key={`kw-same-${item.keyword}-${idx}`}
                              className="font-mono text-xs text-slate-400 dark:text-slate-500"
                            >
                              #{item.keyword}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </header>

                  {/* Content Blocks Diff */}
                  <div className="space-y-6">
                    {diffResult.blocks.map((item) => {
                      if (item.status === 'unchanged') {
                        return (
                          <div key={item.key}>
                            <PreviewBlockContent block={item.block} />
                          </div>
                        );
                      }

                      if (item.status === 'added') {
                        if (
                          item.block.type === 'checklist' &&
                          item.checklistSteps &&
                          item.checklistSteps.length > 0
                        ) {
                          return (
                            <div key={item.key} className="space-y-2.5">
                              <DiffLineShell kind="added" className="!py-1.5">
                                <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                  {item.block.title || 'Пошаговая инструкция'}
                                </h4>
                              </DiffLineShell>
                              <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/40">
                                {renderChecklistDiffStepItems(item.checklistSteps)}
                              </div>
                            </div>
                          );
                        }
                        return (
                          <DiffLineShell key={item.key} kind="added">
                            <PreviewBlockContent block={item.block} />
                          </DiffLineShell>
                        );
                      }

                      if (item.status === 'removed') {
                        return (
                          <DiffLineShell key={item.key} kind="removed">
                            <PreviewBlockContent block={item.block} strikeText />
                          </DiffLineShell>
                        );
                      }

                      if (item.status === 'modified') {
                        return (
                          <div key={item.key} className="space-y-2">
                            <DiffLineShell kind="removed">
                              <PreviewBlockContent block={item.before} strikeText />
                            </DiffLineShell>
                            <DiffLineShell kind="added">
                              <PreviewBlockContent block={item.after} />
                            </DiffLineShell>
                          </div>
                        );
                      }

                      if (item.status === 'checklist_diff') {
                        return (
                          <section key={item.key} className="space-y-2.5">
                            {item.titleDiff.status === 'modified' ? (
                              <div className="space-y-1.5">
                                <DiffLineShell kind="removed" className="!py-1.5">
                                  <h4 className="font-display text-base font-semibold text-rose-950 dark:text-rose-200">
                                    {item.titleDiff.before}
                                  </h4>
                                </DiffLineShell>
                                <DiffLineShell kind="added" className="!py-1.5">
                                  <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                    {item.titleDiff.after}
                                  </h4>
                                </DiffLineShell>
                              </div>
                            ) : (
                              <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                {item.titleDiff.after || 'Пошаговая инструкция'}
                              </h4>
                            )}

                            <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/40">
                              {renderChecklistDiffStepItems(item.steps)}
                            </div>
                          </section>
                        );
                      }

                      return null;
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
