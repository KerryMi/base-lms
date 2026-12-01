import { Article, ArticleBlock, ChecklistStep } from '../types/knowledge';

export function createBlockId(prefix = 'blk'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createChecklistStep(text = ''): ChecklistStep {
  return {
    id: createBlockId('step'),
    text,
  };
}

export function formatTodayDate(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

export function createDefaultBlock(type: ArticleBlock['type']): ArticleBlock {
  const id = createBlockId(type);
  switch (type) {
    case 'text':
      return { id, type: 'text', heading: '', content: '' };
    case 'warning':
      return {
        id,
        type: 'warning',
        tone: 'amber',
        title: 'Важно для этого клиента',
        content: '',
      };
    case 'checklist':
      return {
        id,
        type: 'checklist',
        title: 'Пошаговая инструкция',
        steps: [createChecklistStep('')],
      };
    case 'reply_template':
      return {
        id,
        type: 'reply_template',
        title: 'Шаблон ответа клиенту',
        content: '',
      };
    case 'callout':
      return {
        id,
        type: 'callout',
        kind: 'note',
        title: 'Заметка',
        content: '',
      };
    case 'image':
      return {
        id,
        type: 'image',
        title: '',
        imageUrl: '',
        caption: '',
      };
  }
}

function normalizeChecklistSteps(rawSteps: unknown, prefix: string): ChecklistStep[] {
  if (!Array.isArray(rawSteps)) return [];
  return rawSteps
    .map((step, index): ChecklistStep | null => {
      if (typeof step === 'string') {
        const clean = step.trim();
        return clean ? { id: `${prefix}-s${index}`, text: clean } : null;
      }
      if (step && typeof step === 'object') {
        const obj = step as Partial<ChecklistStep>;
        const text = typeof obj.text === 'string' ? obj.text : '';
        const imageUrl = typeof obj.imageUrl === 'string' && obj.imageUrl ? obj.imageUrl : undefined;
        const imageCaption =
          typeof obj.imageCaption === 'string' && obj.imageCaption.trim()
            ? obj.imageCaption.trim()
            : undefined;
        if (!text.trim() && !imageUrl) return null;
        return {
          id: typeof obj.id === 'string' && obj.id ? obj.id : `${prefix}-s${index}`,
          text,
          imageUrl,
          imageCaption,
        };
      }
      return null;
    })
    .filter((s): s is ChecklistStep => s !== null);
}

/**
 * Converts legacy fixed-field articles into ordered ArticleBlock arrays,
 * or normalizes existing blocks (including legacy string[] checklist steps).
 */
export function normalizeArticleBlocks(article: Partial<Article>): ArticleBlock[] {
  if (Array.isArray(article.blocks) && article.blocks.length > 0) {
    return article.blocks.map((block) => {
      if (block.type === 'checklist') {
        return {
          ...block,
          steps: normalizeChecklistSteps(block.steps, block.id),
        };
      }
      return block;
    });
  }

  const blocks: ArticleBlock[] = [];

  if (article.clientWarning && article.clientWarning.trim().length > 0) {
    blocks.push({
      id: `${article.id ?? 'art'}-warn`,
      type: 'warning',
      tone: 'amber',
      title: 'Важно для этого клиента',
      content: article.clientWarning.trim(),
    });
  }

  if (Array.isArray(article.checklistSteps) && article.checklistSteps.length > 0) {
    const normalizedSteps = normalizeChecklistSteps(
      article.checklistSteps,
      `${article.id ?? 'art'}-chk`
    );
    if (normalizedSteps.length > 0) {
      blocks.push({
        id: `${article.id ?? 'art'}-chk`,
        type: 'checklist',
        title: 'Пошаговая инструкция',
        steps: normalizedSteps,
      });
    }
  }

  if (article.replyTemplate && article.replyTemplate.trim().length > 0) {
    blocks.push({
      id: `${article.id ?? 'art'}-tpl`,
      type: 'reply_template',
      title: 'Шаблон ответа клиенту',
      content: article.replyTemplate.trim(),
    });
  }

  if (article.escalationRules && article.escalationRules.trim().length > 0) {
    blocks.push({
      id: `${article.id ?? 'art'}-esc`,
      type: 'callout',
      kind: 'escalation',
      title: 'Правила эскалации',
      content: article.escalationRules.trim(),
    });
  }

  if (blocks.length === 0 && article.summary) {
    blocks.push({
      id: `${article.id ?? 'art'}-txt`,
      type: 'text',
      heading: 'Описание регламента',
      content: article.summary,
    });
  }

  return blocks;
}

export function normalizeArticle(raw: Article): Article {
  const normalizedVersions = Array.isArray(raw.versions)
    ? raw.versions.map((ver) => ({
        ...ver,
        snapshot: {
          ...ver.snapshot,
          blocks: normalizeArticleBlocks({ id: ver.id, blocks: ver.snapshot?.blocks ?? [] }),
          keywords: Array.isArray(ver.snapshot?.keywords) ? ver.snapshot.keywords : [],
        },
      }))
    : undefined;

  return {
    ...raw,
    blocks: normalizeArticleBlocks(raw),
    keywords: Array.isArray(raw.keywords) ? raw.keywords : [],
    versions: normalizedVersions,
  };
}

export function extractArticlePlainText(article: Article): string {
  const blocks = normalizeArticleBlocks(article);
  const parts: string[] = [
    article.title,
    article.category,
    article.summary,
    article.keywords.join(' '),
  ];

  for (const block of blocks) {
    switch (block.type) {
      case 'text':
        if (block.heading) parts.push(block.heading);
        parts.push(block.content);
        break;
      case 'warning':
        if (block.title) parts.push(block.title);
        parts.push(block.content);
        break;
      case 'checklist':
        if (block.title) parts.push(block.title);
        parts.push(
          block.steps
            .map((s) => `${s.text} ${s.imageCaption ?? ''}`.trim())
            .join(' ')
        );
        break;
      case 'reply_template':
        if (block.title) parts.push(block.title);
        parts.push(block.content);
        break;
      case 'callout':
        if (block.title) parts.push(block.title);
        parts.push(block.content);
        break;
      case 'image':
        if (block.title) parts.push(block.title);
        if (block.caption) parts.push(block.caption);
        break;
    }
  }

  return parts.join(' ');
}

export { sanitizeExternalUrl } from './sanitize';

export function slugifyClientName(name: string): string {
  const translitMap: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
    и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
    с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch',
    ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  };

  const ascii = name
    .toLowerCase()
    .split('')
    .map((ch) => (ch in translitMap ? translitMap[ch] : ch))
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const base = ascii || 'client';
  return `${base}-${Date.now().toString(36).slice(-4)}`;
}
