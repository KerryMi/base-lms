import { ClipboardEvent, DragEvent, FormEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bold,
  Building2,
  CheckSquare,
  Eye,
  Folder,
  Globe,
  ImagePlus,
  Info,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  MessageSquareText,
  Plus,
  ShieldAlert,
  StickyNote,
  Tag,
  Trash2,
  TriangleAlert,
  Type as TypeIcon,
  Upload,
  X,
} from 'lucide-react';
import {
  Article,
  ArticleBlock,
  CalloutKind,
  CategoryInfo,
  ChecklistStep,
  ClientId,
  ClientInfo,
  FoldersByClient,
  WarningTone,
} from '../../types/knowledge';
import {
  createChecklistStep,
  createDefaultBlock,
  normalizeArticleBlocks,
} from '../../utils/articleBlocks';
import { uploadScreenshotToStorage } from '../../services/storageService';
import { buildIndentedCategoryOptions } from '../../utils/categoryTree';
import { translateError } from '../../utils/errorTranslator';
import {
  extractImageFileFromClipboard,
  extractImageFileFromDataTransfer,
} from '../../utils/imageUpload';
import { RichText } from '../../utils/richText';
import { sanitizeMediaUrl } from '../../utils/sanitize';
import { CustomSelect } from '../../components/CustomSelect';

interface ArticleEditorProps {
  mode: 'create' | 'edit';
  initialArticle: Article | null;
  defaultClientId: ClientId;
  defaultCategory?: string;
  defaultCategoryId?: string;
  clients: ClientInfo[];
  foldersByClient: FoldersByClient;
  categories?: CategoryInfo[];
  authorUsername: string;
  onCreateFolder: (
    clientId: ClientId,
    folderName: string,
    parentId?: string | null
  ) => Promise<CategoryInfo | null | void> | void;
  onSave: (
    articleData: Omit<Article, 'id' | 'updatedAt'>,
    existingId?: string,
    editComment?: string
  ) => void;
  onCancel: () => void;
  onRequestDelete?: (article: Article) => void;
}

const WARNING_TONE_OPTIONS: {
  value: WarningTone;
  label: string;
  dotClass: string;
  boxClass: string;
}[] = [
  {
    value: 'red',
    label: 'Красный',
    dotClass: 'bg-red-500',
    boxClass: 'border-red-300 bg-red-50/70 dark:border-red-900/70 dark:bg-red-950/30',
  },
  {
    value: 'amber',
    label: 'Жёлтый',
    dotClass: 'bg-amber-500',
    boxClass: 'border-amber-300 bg-amber-50/70 dark:border-amber-800/70 dark:bg-amber-950/30',
  },
  {
    value: 'blue',
    label: 'Синий',
    dotClass: 'bg-blue-500',
    boxClass: 'border-blue-300 bg-blue-50/70 dark:border-blue-800/70 dark:bg-blue-950/30',
  },
];

const BLOCK_TYPE_LABELS: Record<ArticleBlock['type'], string> = {
  text: 'Текст / Подзаголовок',
  warning: 'Важное предупреждение',
  checklist: 'Интерактивный чек-лист',
  image: 'Изображение / Скриншот',
  reply_template: 'Шаблон ответа клиенту',
  callout: 'Коллаут / Эскалация',
};

const EMPTY_CATEGORIES: CategoryInfo[] = [];

export function ArticleEditor({
  mode,
  initialArticle,
  defaultClientId,
  defaultCategory,
  defaultCategoryId,
  clients,
  foldersByClient,
  categories = EMPTY_CATEGORIES,
  authorUsername,
  onCreateFolder,
  onSave,
  onCancel,
  onRequestDelete,
}: ArticleEditorProps) {
  const initialTargetClient = initialArticle ? initialArticle.clientId : defaultClientId;
  const getFoldersForClient = (cid: ClientId): string[] => {
    const list = foldersByClient[cid];
    if (list && list.length > 0) return list;
    return foldersByClient['all'] && foldersByClient['all'].length > 0
      ? foldersByClient['all']
      : ['Общее'];
  };

  const resolveInitialSelection = (
    cid: ClientId,
    explicitName?: string,
    explicitId?: string
  ): { name: string; id?: string } => {
    const fallbackFolders = getFoldersForClient(cid);
    const options = buildIndentedCategoryOptions(categories, cid, fallbackFolders);
    if (explicitId) {
      const byId = options.find((o) => o.id === explicitId);
      if (byId) return { name: byId.name, id: byId.id };
    }
    if (explicitName) {
      const byName = options.find((o) => o.name === explicitName);
      if (byName) return { name: byName.name, id: byName.id };
      return { name: explicitName, id: explicitId };
    }
    const first = options[0];
    return first ? { name: first.name, id: first.id } : { name: fallbackFolders[0] };
  };

  const initialSelection = resolveInitialSelection(
    initialTargetClient,
    initialArticle?.category ?? defaultCategory,
    initialArticle?.categoryId ?? defaultCategoryId
  );

  const [title, setTitle] = useState(initialArticle?.title ?? '');
  const [summary, setSummary] = useState(initialArticle?.summary ?? '');
  const [clientId, setClientId] = useState<ClientId>(initialTargetClient);
  const [category, setCategory] = useState<string>(initialSelection.name);
  const [categoryId, setCategoryId] = useState<string | undefined>(initialSelection.id);
  const [keywords, setKeywords] = useState<string[]>(initialArticle?.keywords ?? []);
  const [tagInput, setTagInput] = useState('');
  const [blocks, setBlocks] = useState<ArticleBlock[]>(() =>
    initialArticle
      ? normalizeArticleBlocks(initialArticle)
      : [createDefaultBlock('text'), createDefaultBlock('checklist')]
  );

  const [previewBlocks, setPreviewBlocks] = useState<Record<string, boolean>>({});
  const [linkPopoverBlockId, setLinkPopoverBlockId] = useState<string | null>(null);
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('https://');
  const [newFolderInputOpen, setNewFolderInputOpen] = useState(false);
  const [newFolderDraft, setNewFolderDraft] = useState('');
  const [dragTargetKey, setDragTargetKey] = useState<string | null>(null);
  const [uploadingImagesCount, setUploadingImagesCount] = useState(0);
  const [imageError, setImageError] = useState<string | null>(null);
  const [editComment, setEditComment] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const textareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});

  useEffect(() => {
    if (initialArticle) {
      const resolved = resolveInitialSelection(
        initialArticle.clientId,
        initialArticle.category,
        initialArticle.categoryId
      );
      setTitle(initialArticle.title);
      setSummary(initialArticle.summary);
      setClientId(initialArticle.clientId);
      setCategory(resolved.name);
      setCategoryId(resolved.id);
      setKeywords(initialArticle.keywords ?? []);
      setBlocks(normalizeArticleBlocks(initialArticle));
    } else {
      const resolved = resolveInitialSelection(
        defaultClientId,
        defaultCategory,
        defaultCategoryId
      );
      setTitle('');
      setSummary('');
      setClientId(defaultClientId);
      setCategory(resolved.name);
      setCategoryId(resolved.id);
      setKeywords([]);
      setBlocks([createDefaultBlock('text'), createDefaultBlock('checklist')]);
    }
    setFormError(null);
    setImageError(null);
    setEditComment('');
    setPreviewBlocks({});
    setLinkPopoverBlockId(null);
    setDragTargetKey(null);
  }, [initialArticle, defaultClientId, defaultCategory, defaultCategoryId]);

  const fallbackFolderNames = Array.from(
    new Set([...getFoldersForClient(clientId), ...(category ? [category] : [])])
  );
  const indentedFolderOptions = buildIndentedCategoryOptions(
    categories,
    clientId,
    fallbackFolderNames
  );
  const selectedFolderValue =
    (categoryId && indentedFolderOptions.some((o) => o.value === categoryId)
      ? categoryId
      : indentedFolderOptions.find((o) => o.name === category)?.value) ?? category;

  const handleClientChange = (nextClientId: ClientId) => {
    setClientId(nextClientId);
    const nextOptions = buildIndentedCategoryOptions(
      categories,
      nextClientId,
      getFoldersForClient(nextClientId)
    );
    const existingMatch = nextOptions.find((o) => o.name === category);
    if (existingMatch) {
      setCategory(existingMatch.name);
      setCategoryId(existingMatch.id);
    } else if (nextOptions[0]) {
      setCategory(nextOptions[0].name);
      setCategoryId(nextOptions[0].id);
    } else {
      setCategory(getFoldersForClient(nextClientId)[0]);
      setCategoryId(undefined);
    }
  };

  const handleFolderSelectChange = (nextValue: string) => {
    const matched = indentedFolderOptions.find((o) => o.value === nextValue);
    if (matched) {
      setCategory(matched.name);
      setCategoryId(matched.id);
    } else {
      setCategory(nextValue);
      setCategoryId(undefined);
    }
  };

  const handleInlineCreateFolder = async () => {
    const clean = newFolderDraft.trim();
    if (clean) {
      const created = await onCreateFolder(clientId, clean);
      if (created && typeof created === 'object' && 'id' in created) {
        setCategory(created.name);
        setCategoryId(created.id);
      } else {
        setCategory(clean);
        setCategoryId(undefined);
      }
    }
    setNewFolderInputOpen(false);
    setNewFolderDraft('');
  };

  const handleAddTag = () => {
    const clean = tagInput.trim().toLowerCase();
    if (!clean) return;
    if (!keywords.includes(clean)) {
      setKeywords((prev) => [...prev, clean]);
    }
    setTagInput('');
  };

  const handleRemoveTag = (tag: string) => {
    setKeywords((prev) => prev.filter((t) => t !== tag));
  };

  const handleAddBlock = (type: ArticleBlock['type']) => {
    setBlocks((prev) => [...prev, createDefaultBlock(type)]);
  };

  const handleMoveBlock = (index: number, direction: -1 | 1) => {
    setBlocks((prev) => {
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
  };

  const handleDeleteBlock = (blockId: string) => {
    setBlocks((prev) => prev.filter((b) => b.id !== blockId));
  };

  const updateBlock = <T extends ArticleBlock>(
    blockId: string,
    updater: (block: T) => T
  ) => {
    setBlocks((prev) => prev.map((b) => (b.id === blockId ? updater(b as T) : b)));
  };

  const updateChecklistStep = (
    blockId: string,
    stepIdx: number,
    updater: (step: ChecklistStep) => ChecklistStep
  ) => {
    updateBlock<Extract<ArticleBlock, { type: 'checklist' }>>(blockId, (b) => ({
      ...b,
      steps: b.steps.map((s, idx) => (idx === stepIdx ? updater(s) : s)),
    }));
  };

  const processImageFile = async (file: File, onSuccess: (publicUrl: string) => void) => {
    setImageError(null);
    setUploadingImagesCount((c) => c + 1);
    try {
      const publicUrl = await uploadScreenshotToStorage(file);
      onSuccess(publicUrl);
    } catch (err) {
      setImageError(translateError(err));
    } finally {
      setUploadingImagesCount((c) => Math.max(0, c - 1));
    }
  };

  const handleStepFileChange = (
    blockId: string,
    stepIdx: number,
    fileList: FileList | null
  ) => {
    const file = fileList?.[0];
    if (!file) return;
    void processImageFile(file, (dataUrl) => {
      updateChecklistStep(blockId, stepIdx, (s) => ({ ...s, imageUrl: dataUrl }));
    });
  };

  const handleStepPaste = (
    e: ClipboardEvent<HTMLElement>,
    blockId: string,
    stepIdx: number
  ) => {
    const imageFile = extractImageFileFromClipboard(e.clipboardData);
    if (!imageFile) return;
    e.preventDefault();
    void processImageFile(imageFile, (dataUrl) => {
      updateChecklistStep(blockId, stepIdx, (s) => ({ ...s, imageUrl: dataUrl }));
    });
  };

  const handleStepDrop = (
    e: DragEvent<HTMLDivElement>,
    blockId: string,
    stepIdx: number
  ) => {
    e.preventDefault();
    setDragTargetKey(null);
    const imageFile = extractImageFileFromDataTransfer(e.dataTransfer);
    if (!imageFile) {
      setImageError('Перетащите файл изображения (PNG, JPG, WebP, GIF или SVG).');
      return;
    }
    void processImageFile(imageFile, (dataUrl) => {
      updateChecklistStep(blockId, stepIdx, (s) => ({ ...s, imageUrl: dataUrl }));
    });
  };

  const handleImageBlockFileChange = (blockId: string, fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    void processImageFile(file, (dataUrl) => {
      updateBlock<Extract<ArticleBlock, { type: 'image' }>>(blockId, (b) => ({
        ...b,
        imageUrl: dataUrl,
      }));
    });
  };

  const handleImageBlockPaste = (e: ClipboardEvent<HTMLDivElement>, blockId: string) => {
    const imageFile = extractImageFileFromClipboard(e.clipboardData);
    if (!imageFile) return;
    e.preventDefault();
    void processImageFile(imageFile, (dataUrl) => {
      updateBlock<Extract<ArticleBlock, { type: 'image' }>>(blockId, (b) => ({
        ...b,
        imageUrl: dataUrl,
      }));
    });
  };

  const handleImageBlockDrop = (e: DragEvent<HTMLDivElement>, blockId: string) => {
    e.preventDefault();
    setDragTargetKey(null);
    const imageFile = extractImageFileFromDataTransfer(e.dataTransfer);
    if (!imageFile) {
      setImageError('Перетащите файл изображения (PNG, JPG, WebP, GIF или SVG).');
      return;
    }
    void processImageFile(imageFile, (dataUrl) => {
      updateBlock<Extract<ArticleBlock, { type: 'image' }>>(blockId, (b) => ({
        ...b,
        imageUrl: dataUrl,
      }));
    });
  };

  const applyTextFormatting = (
    blockId: string,
    format: 'bold' | 'italic' | 'ul' | 'ol'
  ) => {
    const textarea = textareaRefs.current[blockId];
    const block = blocks.find((b) => b.id === blockId);
    if (!block || block.type !== 'text') return;

    const value = block.content;
    const start = textarea ? textarea.selectionStart : value.length;
    const end = textarea ? textarea.selectionEnd : value.length;
    const selected = value.slice(start, end);

    let replacement = '';
    if (format === 'bold') {
      replacement = `**${selected || 'жирный текст'}**`;
    } else if (format === 'italic') {
      replacement = `*${selected || 'курсив'}*`;
    } else if (format === 'ul') {
      if (selected) {
        replacement = selected
          .split('\n')
          .map((line) => (line.startsWith('- ') ? line : `- ${line}`))
          .join('\n');
      } else {
        const prefix = start > 0 && value[start - 1] !== '\n' ? '\n' : '';
        replacement = `${prefix}- Пункт списка`;
      }
    } else if (format === 'ol') {
      if (selected) {
        replacement = selected
          .split('\n')
          .map((line, i) => (/^\d+\.\s/.test(line) ? line : `${i + 1}. ${line}`))
          .join('\n');
      } else {
        const prefix = start > 0 && value[start - 1] !== '\n' ? '\n' : '';
        replacement = `${prefix}1. Пункт списка`;
      }
    }

    const nextValue = value.slice(0, start) + replacement + value.slice(end);
    updateBlock<Extract<ArticleBlock, { type: 'text' }>>(blockId, (b) => ({
      ...b,
      content: nextValue,
    }));

    requestAnimationFrame(() => {
      if (textarea) {
        textarea.focus();
        const cursorPos = start + replacement.length;
        textarea.setSelectionRange(cursorPos, cursorPos);
      }
    });
  };

  const handleOpenLinkPopover = (blockId: string) => {
    const textarea = textareaRefs.current[blockId];
    const block = blocks.find((b) => b.id === blockId);
    if (!block || block.type !== 'text') return;
    const selected = textarea
      ? block.content.slice(textarea.selectionStart, textarea.selectionEnd)
      : '';
    setLinkLabel(selected || '');
    setLinkUrl('https://');
    setLinkPopoverBlockId(blockId);
  };

  const handleInsertLink = (blockId: string) => {
    const block = blocks.find((b) => b.id === blockId);
    if (!block || block.type !== 'text') return;
    const textarea = textareaRefs.current[blockId];
    const cleanUrl = linkUrl.trim() || 'https://example.com';
    const cleanLabel = linkLabel.trim() || cleanUrl;
    const mdLink = `[${cleanLabel}](${cleanUrl})`;

    const start = textarea ? textarea.selectionStart : block.content.length;
    const end = textarea ? textarea.selectionEnd : block.content.length;
    const nextValue = block.content.slice(0, start) + mdLink + block.content.slice(end);

    updateBlock<Extract<ArticleBlock, { type: 'text' }>>(blockId, (b) => ({
      ...b,
      content: nextValue,
    }));
    setLinkPopoverBlockId(null);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (uploadingImagesCount > 0) {
      setFormError('Дождитесь завершения загрузки изображений в облачное хранилище.');
      return;
    }

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError('Укажите заголовок статьи.');
      return;
    }

    const sanitizedBlocks: ArticleBlock[] = blocks
      .map((block): ArticleBlock => {
        switch (block.type) {
          case 'text':
            return {
              ...block,
              heading: block.heading?.trim() || undefined,
              content: block.content.trim(),
            };
          case 'warning':
            return {
              ...block,
              title: block.title?.trim() || 'Важное предупреждение',
              content: block.content.trim(),
            };
          case 'checklist':
            return {
              ...block,
              title: block.title?.trim() || 'Пошаговая инструкция',
              steps: block.steps
                .map((step) => ({
                  id: step.id,
                  text: step.text.trim(),
                  imageUrl: step.imageUrl?.trim() || undefined,
                  imageCaption:
                    step.imageUrl?.trim() && step.imageCaption?.trim()
                      ? step.imageCaption.trim()
                      : undefined,
                }))
                .filter((step) => Boolean(step.text || step.imageUrl)),
            };
          case 'image':
            return {
              ...block,
              title: block.title?.trim() || undefined,
              imageUrl: block.imageUrl.trim(),
              caption: block.caption?.trim() || undefined,
            };
          case 'reply_template':
            return {
              ...block,
              title: block.title?.trim() || 'Шаблон ответа клиенту',
              content: block.content.trim(),
            };
          case 'callout':
            return {
              ...block,
              title:
                block.title?.trim() ||
                (block.kind === 'escalation' ? 'Правила эскалации' : 'Заметка'),
              content: block.content.trim(),
            };
        }
      })
      .filter((block) => {
        if (block.type === 'checklist') return block.steps.length > 0;
        if (block.type === 'image') return Boolean(block.imageUrl);
        if (block.type === 'text') return Boolean(block.heading || block.content);
        return Boolean(block.content);
      });

    if (sanitizedBlocks.length === 0) {
      setFormError('Добавьте и заполните хотя бы один блок контента.');
      return;
    }

    const finalKeywords =
      keywords.length > 0
        ? keywords
        : Array.from(
            new Set(
              `${cleanTitle} ${summary} ${category}`
                .toLowerCase()
                .split(/[\s,.;:!?()«»"]+/)
                .filter((w) => w.length >= 3)
            )
          ).slice(0, 10);

    onSave(
      {
        title: cleanTitle,
        clientId,
        category: category.trim() || 'Общее',
        ...(categoryId ? { categoryId } : {}),
        summary: summary.trim(),
        blocks: sanitizedBlocks,
        keywords: finalKeywords,
      },
      initialArticle?.id,
      editComment.trim() || undefined
    );
  };

  const clientOptions = clients.map((c) => ({
    value: c.id,
    label: c.id === 'all' ? 'Общий регламент' : c.name,
    description: c.shortDesc,
    icon:
      c.id === 'all' ? (
        <Globe className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Building2 className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
      ),
  }));

  const folderOptions = indentedFolderOptions.map((opt) => ({
    value: opt.value,
    label: opt.fullPath,
    icon: <Folder className="h-4 w-4" aria-hidden="true" />,
  }));

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-auto max-w-5xl px-4 pb-24 md:px-6 md:pb-16 xl:px-10"
    >
      {/* Top Action Bar */}
      <div className="sticky top-0 z-10 mb-6 sm:mb-8 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 border-b border-slate-200 bg-white/95 pt-4 sm:pt-6 pb-3.5 sm:pb-4 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Отмена</span>
          </button>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {mode === 'edit' ? 'Редактирование статьи' : 'Новая статья'}
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5">
          {mode === 'edit' && initialArticle && onRequestDelete && (
            <button
              type="button"
              onClick={() => onRequestDelete(initialArticle)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 hover:text-red-700 dark:border-red-900/70 dark:bg-slate-800/80 dark:text-red-400 dark:hover:border-red-800 dark:hover:bg-red-950/50 dark:hover:text-red-300 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Удалить статью</span>
              <span className="sm:hidden">Удалить</span>
            </button>
          )}
          <button
            type="submit"
            disabled={uploadingImagesCount > 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {uploadingImagesCount > 0 && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            )}
            <span>{uploadingImagesCount > 0 ? 'Загрузка фото...' : 'Сохранить статью'}</span>
          </button>
        </div>
      </div>

      {/* Document Header */}
      <div className="mb-8 space-y-5 border-b border-slate-200 pb-8 dark:border-slate-800">
        <div>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Заголовок статьи..."
            aria-label="Заголовок статьи"
            className="w-full bg-transparent font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 placeholder:text-slate-300 focus:outline-none dark:text-white dark:placeholder:text-slate-700"
          />
          <input
            type="text"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Краткое описание регламента (отображается в поиске и списке папки)..."
            aria-label="Краткое описание статьи"
            className="mt-2.5 w-full bg-transparent text-sm sm:text-base text-slate-600 placeholder:text-slate-400 focus:outline-none dark:text-slate-300 dark:placeholder:text-slate-600"
          />
        </div>

        {/* Metadata Controls: Custom Dropdowns */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="editor-client-select"
              className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              Принадлежность
            </label>
            <CustomSelect
              id="editor-client-select"
              value={clientId}
              onChange={handleClientChange}
              options={clientOptions}
              searchPlaceholder="Найти клиента..."
              ariaLabel="Принадлежность статьи"
            />
          </div>

          <div>
            <label
              htmlFor="editor-category-select"
              className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              Директория / категория
            </label>
            {newFolderInputOpen ? (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  autoFocus
                  value={newFolderDraft}
                  onChange={(e) => setNewFolderDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleInlineCreateFolder();
                    } else if (e.key === 'Escape') {
                      setNewFolderInputOpen(false);
                      setNewFolderDraft('');
                    }
                  }}
                  placeholder="Название новой папки..."
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600 dark:focus:border-blue-500 dark:focus:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => void handleInlineCreateFolder()}
                  className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-500"
                >
                  Создать
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewFolderInputOpen(false);
                    setNewFolderDraft('');
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  Отмена
                </button>
              </div>
            ) : (
              <CustomSelect
                id="editor-category-select"
                value={selectedFolderValue}
                onChange={handleFolderSelectChange}
                options={folderOptions}
                searchPlaceholder="Найти папку..."
                ariaLabel="Директория статьи"
                footerAction={(closeMenu) => (
                  <button
                    type="button"
                    onClick={() => {
                      closeMenu();
                      setNewFolderInputOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/50"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Создать новую папку</span>
                  </button>
                )}
              />
            )}
          </div>
        </div>

        {/* Tags Editor */}
        <div>
          <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
            <Tag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Теги для поиска</span>
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {keywords.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100/80 px-2 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <span>#{tag}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveTag(tag)}
                  aria-label={`Удалить тег ${tag}`}
                  className="rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            ))}
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTag();
                  }
                }}
                placeholder="Добавить тег + Enter"
                aria-label="Добавить тег"
                className="w-44 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600 dark:focus:border-blue-500 dark:focus:bg-slate-900"
              />
              {tagInput.trim() && (
                <button
                  type="button"
                  onClick={handleAddTag}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  Добавить
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {uploadingImagesCount > 0 && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-700 dark:border-blue-900/70 dark:bg-blue-950/40 dark:text-blue-300">
          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
          <span>Загрузка скриншота в Supabase Storage...</span>
        </div>
      )}

      {imageError && (
        <div
          role="alert"
          className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <span>{imageError}</span>
          <button
            type="button"
            onClick={() => setImageError(null)}
            aria-label="Скрыть предупреждение о файле"
            className="rounded p-1 hover:bg-amber-200/50 dark:hover:bg-amber-900/50"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Block Builder List */}
      <div className="space-y-4">
        {blocks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900/30 dark:text-slate-400">
            Список блоков пуст. Выберите тип блока на панели ниже, чтобы начать наполнение статьи.
          </div>
        ) : (
          blocks.map((block, index) => {
            const isPreview = Boolean(previewBlocks[block.id]);

            const warningToneMeta =
              block.type === 'warning'
                ? WARNING_TONE_OPTIONS.find((t) => t.value === block.tone) ??
                  WARNING_TONE_OPTIONS[1]
                : null;

            return (
              <div
                key={block.id}
                className={`rounded-xl border transition-colors ${
                  block.type === 'warning' && warningToneMeta
                    ? warningToneMeta.boxClass
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/40'
                }`}
              >
                {/* Block Controls Header */}
                <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 px-4 py-2.5 dark:border-slate-800/80">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span>{BLOCK_TYPE_LABELS[block.type]}</span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => handleMoveBlock(index, -1)}
                      aria-label={`Переместить блок ${index + 1} вверх`}
                      title="Вверх"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30 disabled:pointer-events-none dark:hover:bg-slate-800 dark:hover:text-slate-100"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={index === blocks.length - 1}
                      onClick={() => handleMoveBlock(index, 1)}
                      aria-label={`Переместить блок ${index + 1} вниз`}
                      title="Вниз"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30 disabled:pointer-events-none dark:hover:bg-slate-800 dark:hover:text-slate-100"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteBlock(block.id)}
                      aria-label={`Удалить блок ${index + 1}`}
                      title="Удалить блок"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Block Body */}
                <div className="p-4 space-y-3">
                  {block.type === 'text' && (
                    <>
                      <input
                        type="text"
                        value={block.heading ?? ''}
                        onChange={(e) =>
                          updateBlock<Extract<ArticleBlock, { type: 'text' }>>(
                            block.id,
                            (b) => ({ ...b, heading: e.target.value })
                          )
                        }
                        placeholder="Подзаголовок раздела (необязательно)..."
                        aria-label="Подзаголовок текстового блока"
                        className="w-full bg-transparent text-base font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-slate-500"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900">
                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() => applyTextFormatting(block.id, 'bold')}
                            aria-label="Жирный текст"
                            title="Жирный (**текст**)"
                            className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <Bold className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => applyTextFormatting(block.id, 'italic')}
                            aria-label="Курсив"
                            title="Курсив (*текст*)"
                            className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <Italic className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => applyTextFormatting(block.id, 'ul')}
                            aria-label="Маркированный список"
                            title="Маркированный список"
                            className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <List className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => applyTextFormatting(block.id, 'ol')}
                            aria-label="Нумерованный список"
                            title="Нумерованный список"
                            className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <ListOrdered className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenLinkPopover(block.id)}
                            aria-label="Вставить ссылку"
                            title="Ссылка"
                            className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setPreviewBlocks((prev) => ({
                              ...prev,
                              [block.id]: !prev[block.id],
                            }))
                          }
                          className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors ${
                            isPreview
                              ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
                              : 'text-slate-500 hover:bg-white hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                          }`}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isPreview ? 'Редактировать' : 'Предпросмотр'}</span>
                        </button>
                      </div>

                      {linkPopoverBlockId === block.id && (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/70 p-2.5 dark:border-blue-900/70 dark:bg-blue-950/30">
                          <input
                            type="text"
                            value={linkLabel}
                            onChange={(e) => setLinkLabel(e.target.value)}
                            placeholder="Текст ссылки"
                            aria-label="Текст ссылки"
                            className="min-w-[140px] flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600 dark:focus:border-blue-500 dark:focus:bg-slate-900"
                          />
                          <input
                            type="url"
                            value={linkUrl}
                            onChange={(e) => setLinkUrl(e.target.value)}
                            placeholder="https://..."
                            aria-label="URL ссылки"
                            className="min-w-[180px] flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600 dark:focus:border-blue-500 dark:focus:bg-slate-900"
                          />
                          <button
                            type="button"
                            onClick={() => handleInsertLink(block.id)}
                            className="rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-blue-500"
                          >
                            Вставить
                          </button>
                          <button
                            type="button"
                            onClick={() => setLinkPopoverBlockId(null)}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            Отмена
                          </button>
                        </div>
                      )}

                      {isPreview ? (
                        <div className="min-h-[96px] rounded-lg border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                          {block.content.trim() ? (
                            <RichText content={block.content} />
                          ) : (
                            <p className="text-xs text-slate-400">Пустой текстовый блок</p>
                          )}
                        </div>
                      ) : (
                        <textarea
                          ref={(el) => {
                            textareaRefs.current[block.id] = el;
                          }}
                          value={block.content}
                          onChange={(e) =>
                            updateBlock<Extract<ArticleBlock, { type: 'text' }>>(
                              block.id,
                              (b) => ({ ...b, content: e.target.value })
                            )
                          }
                          rows={4}
                          placeholder="Текст блока... Поддерживается **жирный**, *курсив*, - списки и [ссылки](https://...)"
                          aria-label="Содержимое текстового блока"
                          className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600 dark:focus:border-blue-500 dark:focus:bg-slate-900"
                        />
                      )}
                    </>
                  )}

                  {block.type === 'warning' && (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <input
                          type="text"
                          value={block.title ?? ''}
                          onChange={(e) =>
                            updateBlock<Extract<ArticleBlock, { type: 'warning' }>>(
                              block.id,
                              (b) => ({ ...b, title: e.target.value })
                            )
                          }
                          placeholder="Заголовок предупреждения (например: Стоп-фактор)..."
                          aria-label="Заголовок предупреждения"
                          className="min-w-[220px] flex-1 bg-transparent text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
                        />

                        <div className="flex items-center gap-1 rounded-lg border border-slate-200/80 bg-white/80 p-1 dark:border-slate-700 dark:bg-slate-900/80">
                          {WARNING_TONE_OPTIONS.map((toneOpt) => {
                            const active = block.tone === toneOpt.value;
                            return (
                              <button
                                key={toneOpt.value}
                                type="button"
                                onClick={() =>
                                  updateBlock<Extract<ArticleBlock, { type: 'warning' }>>(
                                    block.id,
                                    (b) => ({ ...b, tone: toneOpt.value })
                                  )
                                }
                                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                                  active
                                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                                }`}
                              >
                                <span
                                  className={`h-2 w-2 rounded-full ${toneOpt.dotClass}`}
                                  aria-hidden="true"
                                />
                                <span>{toneOpt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <textarea
                        value={block.content}
                        onChange={(e) =>
                          updateBlock<Extract<ArticleBlock, { type: 'warning' }>>(
                            block.id,
                            (b) => ({ ...b, content: e.target.value })
                          )
                        }
                        rows={3}
                        placeholder="Опишите критическое ограничение, стоп-фактор или особое требование..."
                        aria-label="Текст предупреждения"
                        className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600 dark:focus:border-blue-500 dark:focus:bg-slate-900"
                      />
                    </>
                  )}

                  {block.type === 'checklist' && (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={block.title ?? ''}
                          onChange={(e) =>
                            updateBlock<Extract<ArticleBlock, { type: 'checklist' }>>(
                              block.id,
                              (b) => ({ ...b, title: e.target.value })
                            )
                          }
                          placeholder="Название чек-листа (например: Пошаговая инструкция)..."
                          aria-label="Заголовок чек-листа"
                          className="flex-1 bg-transparent text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateBlock<Extract<ArticleBlock, { type: 'checklist' }>>(
                              block.id,
                              (b) => ({
                                ...b,
                                steps: [...b.steps, createChecklistStep('')],
                              })
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Добавить шаг</span>
                        </button>
                      </div>

                      <div className="space-y-3">
                        {block.steps.map((step, stepIdx) => {
                          const stepKey = `step:${block.id}:${step.id}`;
                          const isDragging = dragTargetKey === stepKey;

                          return (
                            <div
                              key={step.id}
                              onDragOver={(e) => {
                                e.preventDefault();
                                setDragTargetKey(stepKey);
                              }}
                              onDragLeave={() =>
                                setDragTargetKey((curr) =>
                                  curr === stepKey ? null : curr
                                )
                              }
                              onDrop={(e) => handleStepDrop(e, block.id, stepIdx)}
                              onPaste={(e) => handleStepPaste(e, block.id, stepIdx)}
                              className={`rounded-lg border p-3 transition-colors ${
                                isDragging
                                  ? 'border-blue-500 bg-blue-50/50 dark:border-blue-500 dark:bg-blue-950/30'
                                  : 'border-slate-200/80 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-950/40'
                              }`}
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="w-6 font-mono text-xs text-slate-400 tabular-nums shrink-0">
                                  {String(stepIdx + 1).padStart(2, '0')}.
                                </span>

                                <input
                                  type="text"
                                  value={step.text}
                                  onChange={(e) =>
                                    updateChecklistStep(block.id, stepIdx, (s) => ({
                                      ...s,
                                      text: e.target.value,
                                    }))
                                  }
                                  placeholder={`Шаг ${stepIdx + 1} (можно вставить скриншот через Ctrl+V)`}
                                  aria-label={`Шаг чек-листа ${stepIdx + 1}`}
                                  className="min-w-[200px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600 dark:focus:border-blue-500 dark:focus:bg-slate-900"
                                />

                                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-within:ring-2 focus-within:ring-blue-500/30 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0">
                                  <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>
                                    {step.imageUrl
                                      ? 'Заменить скриншот'
                                      : '+ Прикрепить скриншот'}
                                  </span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    aria-label={`Прикрепить скриншот к шагу ${stepIdx + 1}`}
                                    onChange={(e) => {
                                      handleStepFileChange(block.id, stepIdx, e.target.files);
                                      e.target.value = '';
                                    }}
                                    className="sr-only"
                                  />
                                </label>

                                <button
                                  type="button"
                                  onClick={() =>
                                    updateBlock<Extract<ArticleBlock, { type: 'checklist' }>>(
                                      block.id,
                                      (b) => ({
                                        ...b,
                                        steps:
                                          b.steps.length <= 1
                                            ? [createChecklistStep('')]
                                            : b.steps.filter((_, i) => i !== stepIdx),
                                      })
                                    )
                                  }
                                  aria-label={`Удалить шаг ${stepIdx + 1}`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800 dark:hover:text-red-400 shrink-0"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>

                              {step.imageUrl && (
                                <div className="mt-3 pl-8 space-y-2">
                                  <div className="relative inline-block max-w-full overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                                    <img
                                      src={sanitizeMediaUrl(step.imageUrl) ?? undefined}
                                      alt={
                                        step.imageCaption ||
                                        `Превью скриншота для шага ${stepIdx + 1}`
                                      }
                                      className="max-h-56 w-auto max-w-full object-contain"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateChecklistStep(block.id, stepIdx, (s) => ({
                                          ...s,
                                          imageUrl: undefined,
                                          imageCaption: undefined,
                                        }))
                                      }
                                      aria-label={`Удалить скриншот шага ${stepIdx + 1}`}
                                      title="Удалить скриншот"
                                      className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-md bg-slate-900/75 text-white transition-colors hover:bg-red-600"
                                    >
                                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  </div>

                                  <input
                                    type="text"
                                    value={step.imageCaption ?? ''}
                                    onChange={(e) =>
                                      updateChecklistStep(block.id, stepIdx, (s) => ({
                                        ...s,
                                        imageCaption: e.target.value,
                                      }))
                                    }
                                    placeholder="Подпись к скриншоту (необязательно)..."
                                    aria-label={`Подпись к скриншоту шага ${stepIdx + 1}`}
                                    className="block w-full max-w-md rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600 dark:focus:border-blue-500 dark:focus:bg-slate-900"
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}

                  {block.type === 'image' && (
                    <div
                      tabIndex={0}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragTargetKey(`image:${block.id}`);
                      }}
                      onDragLeave={() =>
                        setDragTargetKey((curr) =>
                          curr === `image:${block.id}` ? null : curr
                        )
                      }
                      onDrop={(e) => handleImageBlockDrop(e, block.id)}
                      onPaste={(e) => handleImageBlockPaste(e, block.id)}
                      className="space-y-3 focus:outline-none"
                    >
                      <input
                        type="text"
                        value={block.title ?? ''}
                        onChange={(e) =>
                          updateBlock<Extract<ArticleBlock, { type: 'image' }>>(
                            block.id,
                            (b) => ({ ...b, title: e.target.value })
                          )
                        }
                        placeholder="Заголовок иллюстрации (необязательно)..."
                        aria-label="Заголовок блока изображения"
                        className="w-full bg-transparent text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
                      />

                      {block.imageUrl ? (
                        <div className="space-y-2.5">
                          <div className="relative inline-block max-w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950">
                            <img
                              src={sanitizeMediaUrl(block.imageUrl) ?? undefined}
                              alt={block.caption || block.title || 'Загруженный скриншот'}
                              className="max-h-96 w-auto max-w-full object-contain"
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white">
                              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Заменить изображение</span>
                              <input
                                type="file"
                                accept="image/*"
                                aria-label="Заменить изображение в блоке"
                                onChange={(e) => {
                                  handleImageBlockFileChange(block.id, e.target.files);
                                  e.target.value = '';
                                }}
                                className="sr-only"
                              />
                            </label>

                            <button
                              type="button"
                              onClick={() =>
                                updateBlock<Extract<ArticleBlock, { type: 'image' }>>(
                                  block.id,
                                  (b) => ({ ...b, imageUrl: '' })
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 hover:text-red-700 dark:border-red-900/70 dark:bg-slate-800/80 dark:text-red-400 dark:hover:border-red-800 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Убрать картинку</span>
                            </button>
                          </div>

                          <input
                            type="text"
                            value={block.caption ?? ''}
                            onChange={(e) =>
                              updateBlock<Extract<ArticleBlock, { type: 'image' }>>(
                                block.id,
                                (b) => ({ ...b, caption: e.target.value })
                              )
                            }
                            placeholder="Подпись к скриншоту (необязательно)..."
                            aria-label="Подпись к изображению"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600 dark:focus:border-blue-500 dark:focus:bg-slate-900"
                          />
                        </div>
                      ) : (
                        <div
                          className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-8 text-center transition-colors ${
                            dragTargetKey === `image:${block.id}`
                              ? 'border-blue-500 bg-blue-50/60 dark:border-blue-400 dark:bg-blue-950/30'
                              : 'border-slate-300 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-950/40'
                          }`}
                        >
                          <ImagePlus
                            className="mb-2.5 h-7 w-7 text-slate-400 dark:text-slate-500"
                            aria-hidden="true"
                          />
                          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                            Перетащите скриншот сюда или вставьте из буфера (Ctrl+V)
                          </p>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Поддерживаются PNG, JPG, WebP, GIF и SVG
                          </p>
                          <label className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-500 focus-within:ring-2 focus-within:ring-blue-500/40">
                            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Выбрать файл</span>
                            <input
                              type="file"
                              accept="image/*"
                              aria-label="Загрузить изображение в блок"
                              onChange={(e) => {
                                handleImageBlockFileChange(block.id, e.target.files);
                                e.target.value = '';
                              }}
                              className="sr-only"
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  )}

                  {block.type === 'reply_template' && (
                    <>
                      <input
                        type="text"
                        value={block.title ?? ''}
                        onChange={(e) =>
                          updateBlock<Extract<ArticleBlock, { type: 'reply_template' }>>(
                            block.id,
                            (b) => ({ ...b, title: e.target.value })
                          )
                        }
                        placeholder="Заголовок шаблона (например: Шаблон ответа клиенту)..."
                        aria-label="Заголовок шаблона ответа"
                        className="w-full bg-transparent text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
                      />
                      <textarea
                        value={block.content}
                        onChange={(e) =>
                          updateBlock<Extract<ArticleBlock, { type: 'reply_template' }>>(
                            block.id,
                            (b) => ({ ...b, content: e.target.value })
                          )
                        }
                        rows={4}
                        placeholder="Здравствуйте!&#10;&#10;Текст готового ответа с [плейсхолдерами]..."
                        aria-label="Текст шаблона ответа клиенту"
                        className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600 dark:focus:border-blue-500 dark:focus:bg-slate-900"
                      />
                    </>
                  )}

                  {block.type === 'callout' && (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <input
                          type="text"
                          value={block.title ?? ''}
                          onChange={(e) =>
                            updateBlock<Extract<ArticleBlock, { type: 'callout' }>>(
                              block.id,
                              (b) => ({ ...b, title: e.target.value })
                            )
                          }
                          placeholder={
                            block.kind === 'escalation'
                              ? 'Правила эскалации'
                              : 'Заметка / коллаут'
                          }
                          aria-label="Заголовок коллаута"
                          className="min-w-[200px] flex-1 bg-transparent text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
                        />

                        <div className="w-56">
                          <CustomSelect
                            value={block.kind}
                            searchable={false}
                            onChange={(nextKind) =>
                              updateBlock<Extract<ArticleBlock, { type: 'callout' }>>(
                                block.id,
                                (b) => ({
                                  ...b,
                                  kind: nextKind as CalloutKind,
                                  title:
                                    nextKind === 'escalation' && b.title === 'Заметка'
                                      ? 'Правила эскалации'
                                      : nextKind === 'note' &&
                                        b.title === 'Правила эскалации'
                                      ? 'Заметка'
                                      : b.title,
                                })
                              )
                            }
                            options={[
                              {
                                value: 'note',
                                label: 'Коллаут / Заметка',
                                icon: (
                                  <StickyNote className="h-3.5 w-3.5" aria-hidden="true" />
                                ),
                              },
                              {
                                value: 'escalation',
                                label: 'Правила эскалации',
                                icon: (
                                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                                ),
                              },
                            ]}
                            ariaLabel="Тип коллаута"
                            triggerClassName="py-1 text-xs"
                          />
                        </div>
                      </div>

                      <textarea
                        value={block.content}
                        onChange={(e) =>
                          updateBlock<Extract<ArticleBlock, { type: 'callout' }>>(
                            block.id,
                            (b) => ({ ...b, content: e.target.value })
                          )
                        }
                        rows={3}
                        placeholder={
                          block.kind === 'escalation'
                            ? 'Очередь эскалации, обязательные логи/артефакты и сроки SLA...'
                            : 'Полезное примечание, нюанс или ссылка для специалиста...'
                        }
                        aria-label="Содержимое коллаута"
                        className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600 dark:focus:border-blue-500 dark:focus:bg-slate-900"
                      />
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add Block Palette */}
      <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-900/50">
        <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Добавить блок в статью
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleAddBlock('text')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <TypeIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Текст / Подзаголовок</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddBlock('warning')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <TriangleAlert className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Важное предупреждение</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddBlock('checklist')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Интерактивный чек-лист</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddBlock('image')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Изображение / Скриншот</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddBlock('reply_template')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Шаблон ответа клиенту</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddBlock('callout')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Коллаут / Эскалация</span>
          </button>
        </div>
      </div>

      {formError && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300"
        >
          {formError}
        </div>
      )}

      {/* Bottom Save Bar */}
      <div className="mt-8 border-t border-slate-200 pt-5 dark:border-slate-800 space-y-4">
        {mode === 'edit' && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
              Автор: <strong className="font-medium text-slate-700 dark:text-slate-200">{authorUsername}</strong>
            </span>
            <input
              type="text"
              value={editComment}
              onChange={(e) => setEditComment(e.target.value)}
              placeholder="Комментарий к правке (необязательно, сохранится в истории версий)..."
              aria-label="Комментарий к правке"
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600 dark:focus:border-blue-500 dark:focus:bg-slate-900"
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            Отмена
          </button>
          <button
            type="submit"
            disabled={uploadingImagesCount > 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60"
          >
            {uploadingImagesCount > 0 && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            <span>{uploadingImagesCount > 0 ? 'Загрузка фото...' : 'Сохранить статью'}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
