import {
  Article,
  CategoryInfo,
  ClientId,
  ClientInfo,
  FoldersByClient,
  NavigationTreeData,
  QuickScenario,
  SearchMatch,
  SearchResult,
} from '../types/knowledge';
import { extractArticlePlainText, normalizeArticleBlocks } from './articleBlocks';
import { buildRecursiveCategoryGroups } from './categoryTree';

const STOP_WORDS = new Set([
  'как',
  'что',
  'где',
  'почему',
  'если',
  'или',
  'для',
  'при',
  'под',
  'над',
  'без',
  'через',
  'после',
  'перед',
  'это',
  'уже',
  'еще',
  'ещё',
  'наш',
  'наша',
  'вас',
  'нам',
  'может',
  'нужно',
  'можно',
  'добрый',
  'день',
  'здравствуйте',
  'привет',
  'коллеги',
  'пожалуйста',
  'подскажите',
  'помогите',
  'клиент',
  'сотрудник',
  'система',
  'работает',
  'не',
  'на',
  'в',
  'по',
  'с',
  'к',
  'у',
  'за',
  'из',
  'от',
  'до',
  'о',
  'об',
  'и',
  'а',
  'но',
]);

/**
 * Lightweight Russian stemmer/normalizer for crisp, zero-dependency deterministic matching
 * across titles, tags, checklist steps, and body blocks.
 */
export function normalizeRussianToken(raw: string): string {
  const cleaned = raw.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9-]/gi, '');
  if (cleaned.length <= 3) return cleaned;
  return cleaned
    .replace(/(иями|ями|ами|ого|ему|ыми|ими|ость|ение|ание|ться|ться|ется|ются)$/i, '')
    .replace(
      /(ов|ев|ей|ам|ям|ах|ях|ой|ей|ий|ый|ая|яя|ое|ее|ые|ие|ую|юю|ом|ем|им|ым|ить|ать|ять|ет|ут|ют|и|ы|а|я|у|ю|е|о)$/i,
      ''
    );
}

export function extractRawQueryTokens(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/ё/g, 'е')
    .split(/[\s,.;:!?()[\]{}"'«»/\\]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export function tokenizeQuery(query: string): string[] {
  const rawTokens = extractRawQueryTokens(query);
  const stems = new Set<string>();
  for (const token of rawTokens) {
    stems.add(token);
    const stem = normalizeRussianToken(token);
    if (stem.length >= 2) {
      stems.add(stem);
    }
  }
  return Array.from(stems);
}

export function getClientName(clientId: ClientId, clients: ClientInfo[] = []): string {
  if (clientId === 'all') return 'Общий регламент';
  return clients.find((c) => c.id === clientId)?.name ?? 'Общий регламент';
}

interface CandidateFragment {
  label: string;
  text: string;
  priorityBoost: number;
}

function stripMarkdownTokens(raw: string): string {
  return raw
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function collectArticleFragments(article: Article): CandidateFragment[] {
  const fragments: CandidateFragment[] = [];
  const blocks = normalizeArticleBlocks(article);

  if (article.summary.trim()) {
    fragments.push({
      label: 'Описание',
      text: article.summary.trim(),
      priorityBoost: 2,
    });
  }

  for (const block of blocks) {
    if (block.type === 'warning' && block.content.trim()) {
      fragments.push({
        label: block.title || 'Важное предупреждение',
        text: stripMarkdownTokens(block.content),
        priorityBoost: 3,
      });
    } else if (block.type === 'checklist') {
      for (const step of block.steps) {
        const combined = [step.text.trim(), step.imageCaption?.trim()]
          .filter(Boolean)
          .join(' — ');
        if (combined) {
          fragments.push({
            label: 'Шаг инструкции',
            text: stripMarkdownTokens(combined),
            priorityBoost: 4,
          });
        }
      }
    } else if (block.type === 'text') {
      const combined = [block.heading?.trim(), block.content.trim()]
        .filter(Boolean)
        .join(': ');
      if (combined) {
        fragments.push({
          label: 'Текст регламента',
          text: stripMarkdownTokens(combined),
          priorityBoost: 3,
        });
      }
    } else if (block.type === 'callout' && block.content.trim()) {
      fragments.push({
        label: block.title || (block.kind === 'escalation' ? 'Правила эскалации' : 'Заметка'),
        text: stripMarkdownTokens(block.content),
        priorityBoost: 2,
      });
    } else if (block.type === 'reply_template' && block.content.trim()) {
      fragments.push({
        label: 'Шаблон ответа',
        text: stripMarkdownTokens(block.content),
        priorityBoost: 1,
      });
    } else if (block.type === 'image') {
      const combined = [block.title?.trim(), block.caption?.trim()]
        .filter(Boolean)
        .join(': ');
      if (combined) {
        fragments.push({
          label: 'Иллюстрация',
          text: combined,
          priorityBoost: 2,
        });
      }
    }
  }

  return fragments;
}

function cropSnippetAroundMatch(text: string, terms: string[], maxLength = 190): string {
  if (text.length <= maxLength) return text;
  const normalizedLower = text.toLowerCase().replace(/ё/g, 'е');

  let firstMatchIdx = -1;
  for (const term of terms) {
    const idx = normalizedLower.indexOf(term);
    if (idx !== -1 && (firstMatchIdx === -1 || idx < firstMatchIdx)) {
      firstMatchIdx = idx;
    }
  }

  if (firstMatchIdx === -1) {
    return `${text.slice(0, maxLength - 1).trimEnd()}…`;
  }

  const start = Math.max(0, firstMatchIdx - 55);
  const end = Math.min(text.length, start + maxLength);
  const adjustedStart = start > 0 ? Math.max(0, end - maxLength) : 0;

  let slice = text.slice(adjustedStart, end).trim();
  if (adjustedStart > 0) slice = `…${slice}`;
  if (end < text.length) slice = `${slice}…`;
  return slice;
}

function evaluateArticleMatch(
  article: Article,
  rawQuery: string,
  rawTokens: string[],
  stems: string[]
): SearchMatch | null {
  const normalizedQuery = rawQuery.toLowerCase().replace(/ё/g, 'е').trim();
  const titleLower = article.title.toLowerCase().replace(/ё/g, 'е');
  const keywordsLower = article.keywords.join(' ').toLowerCase().replace(/ё/g, 'е');
  const categoryLower = article.category.toLowerCase().replace(/ё/g, 'е');
  const fullText = extractArticlePlainText(article).toLowerCase().replace(/ё/g, 'е');

  let score = 0;

  if (normalizedQuery.length >= 2 && titleLower.includes(normalizedQuery)) {
    score += 45;
  }
  if (normalizedQuery.length >= 3 && fullText.includes(normalizedQuery)) {
    score += 20;
  }

  const matchedTermsSet = new Set<string>();
  const wordsToScore =
    rawTokens.length > 0 ? rawTokens : normalizedQuery ? [normalizedQuery] : [];

  for (const rawTok of wordsToScore) {
    const stem = normalizeRussianToken(rawTok);
    const variants = stem && stem !== rawTok && stem.length >= 2 ? [rawTok, stem] : [rawTok];

    let inTitle = false;
    let inKeywords = false;
    let inCategory = false;
    let inFullText = false;

    for (const v of variants) {
      if (v.length < 2) continue;
      if (titleLower.includes(v)) {
        inTitle = true;
        matchedTermsSet.add(v);
      }
      if (keywordsLower.includes(v)) {
        inKeywords = true;
        matchedTermsSet.add(v);
      }
      if (categoryLower.includes(v)) {
        inCategory = true;
        matchedTermsSet.add(v);
      }
      if (fullText.includes(v)) {
        inFullText = true;
        matchedTermsSet.add(v);
      }
    }

    if (inTitle) score += 14;
    if (inKeywords) score += 12;
    if (inCategory) score += 6;
    if (inFullText) score += 5;
  }

  for (const stem of stems) {
    if (stem.length >= 2 && (fullText.includes(stem) || titleLower.includes(stem))) {
      matchedTermsSet.add(stem);
    }
  }

  if (score <= 0) return null;

  const highlightTerms = Array.from(matchedTermsSet);
  const fragments = collectArticleFragments(article);

  let bestFragment: CandidateFragment | null = null;
  let bestFragmentScore = 0;

  for (const fragment of fragments) {
    const lowerFrag = fragment.text.toLowerCase().replace(/ё/g, 'е');
    let fragScore = 0;
    if (normalizedQuery.length >= 3 && lowerFrag.includes(normalizedQuery)) {
      fragScore += 20;
    }
    for (const term of highlightTerms) {
      if (lowerFrag.includes(term)) {
        fragScore += 5;
      }
    }
    if (fragScore > 0) {
      fragScore += fragment.priorityBoost;
      if (fragScore > bestFragmentScore) {
        bestFragmentScore = fragScore;
        bestFragment = fragment;
      }
    }
  }

  let matchSourceLabel = 'Совпадение в тексте';
  if (bestFragment) {
    matchSourceLabel = bestFragment.label;
  } else if (highlightTerms.some((t) => titleLower.includes(t)) || titleLower.includes(normalizedQuery)) {
    matchSourceLabel = 'Заголовок статьи';
  } else if (highlightTerms.some((t) => keywordsLower.includes(t))) {
    matchSourceLabel = 'Теги';
  }

  const rawSnippetSource =
    bestFragment?.text ??
    (article.summary.trim() || fragments[0]?.text || article.title);

  const snippet = cropSnippetAroundMatch(rawSnippetSource, highlightTerms);

  return {
    article,
    snippet,
    matchedTerms: highlightTerms.length > 0 ? highlightTerms : [normalizedQuery],
    matchSourceLabel,
    score,
  };
}

/**
 * Performs strict deterministic document search inside the selected client context
 * (+ general regulations when a specific client is chosen; only general regulations when 'all').
 */
export function searchKnowledgeBase(
  query: string,
  selectedClientId: ClientId,
  articles: Article[],
  _clients: ClientInfo[] = []
): SearchResult {
  const trimmed = query.trim();
  if (!trimmed) {
    return {
      query: '',
      matches: [],
    };
  }

  const rawTokens = extractRawQueryTokens(trimmed);
  const stems = tokenizeQuery(trimmed);

  const scopedArticles = articles.filter((article) => {
    if (selectedClientId === 'all') {
      return article.clientId === 'all';
    }
    return article.clientId === selectedClientId || article.clientId === 'all';
  });

  const scored = scopedArticles
    .map((article) => evaluateArticleMatch(article, trimmed, rawTokens, stems))
    .filter((entry): entry is SearchMatch => entry !== null)
    .sort((a, b) => {
      const aBoost = a.article.clientId !== 'all' ? 35 : 0;
      const bBoost = b.article.clientId !== 'all' ? 35 : 0;
      return b.score + bBoost - (a.score + aBoost);
    });

  const topRawScore = scored.length > 0 ? scored[0].score : 0;
  const minThreshold = topRawScore >= 35 ? Math.max(12, Math.floor(topRawScore * 0.3)) : 1;
  const matches = scored.filter((entry) => entry.score >= minThreshold);

  return {
    query: trimmed,
    matches,
  };
}

export function resolveScenarioArticle(
  scenario: QuickScenario,
  selectedClientId: ClientId,
  articles: Article[]
): Article | undefined {
  if (selectedClientId !== 'all' && scenario.clientOverrides?.[selectedClientId]) {
    const overrideId = scenario.clientOverrides[selectedClientId];
    const clientArticle = articles.find((a) => a.id === overrideId);
    if (clientArticle) return clientArticle;
  }
  return articles.find((a) => a.id === scenario.targetGeneralId);
}

export function buildNavigationTree(
  articles: Article[],
  selectedClientId: ClientId,
  foldersByClient?: FoldersByClient,
  categories: CategoryInfo[] = []
): NavigationTreeData {
  const generalArticles = articles.filter((a) => a.clientId === 'all');
  const clientArticles =
    selectedClientId === 'all' ? [] : articles.filter((a) => a.clientId === selectedClientId);

  const generalFolders = foldersByClient?.['all'];
  const clientFolders =
    selectedClientId === 'all'
      ? undefined
      : foldersByClient?.[selectedClientId] ?? [];

  return {
    generalGroups: buildRecursiveCategoryGroups({
      articles: generalArticles,
      clientId: 'all',
      categories,
      declaredFolders: generalFolders,
    }),
    clientGroups:
      selectedClientId === 'all'
        ? []
        : buildRecursiveCategoryGroups({
            articles: clientArticles,
            clientId: selectedClientId,
            categories,
            declaredFolders: clientFolders,
          }),
  };
}
