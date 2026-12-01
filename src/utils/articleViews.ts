import { Article, ClientId } from '../types/knowledge';

export const DEFAULT_LOCAL_USER_ID = 'local-user';
const STORAGE_KEY_PREFIX = 'base_article_views_v1';

export interface ArticleViewStats {
  userId: string;
  counts: Record<string, number>;
  lastViewedAt: Record<string, number>;
}

export function getArticleViewsStorageKey(userId: string = DEFAULT_LOCAL_USER_ID): string {
  return `${STORAGE_KEY_PREFIX}:${userId}`;
}

export function createEmptyArticleViewStats(
  userId: string = DEFAULT_LOCAL_USER_ID
): ArticleViewStats {
  return {
    userId,
    counts: {},
    lastViewedAt: {},
  };
}

export function normalizeArticleViewStats(
  raw: unknown,
  userId: string = DEFAULT_LOCAL_USER_ID
): ArticleViewStats {
  const empty = createEmptyArticleViewStats(userId);
  if (!raw || typeof raw !== 'object') return empty;

  const candidate = raw as Partial<ArticleViewStats>;
  const counts: Record<string, number> = {};
  const lastViewedAt: Record<string, number> = {};

  if (candidate.counts && typeof candidate.counts === 'object') {
    for (const [articleId, value] of Object.entries(candidate.counts)) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        counts[articleId] = Math.floor(value);
      }
    }
  }

  if (candidate.lastViewedAt && typeof candidate.lastViewedAt === 'object') {
    for (const [articleId, value] of Object.entries(candidate.lastViewedAt)) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        lastViewedAt[articleId] = value;
      }
    }
  }

  return {
    userId: typeof candidate.userId === 'string' && candidate.userId.trim() ? candidate.userId : userId,
    counts,
    lastViewedAt,
  };
}

export function loadArticleViewStats(
  userId: string = DEFAULT_LOCAL_USER_ID
): ArticleViewStats {
  try {
    const raw = localStorage.getItem(getArticleViewsStorageKey(userId));
    if (!raw) return createEmptyArticleViewStats(userId);
    return normalizeArticleViewStats(JSON.parse(raw), userId);
  } catch {
    return createEmptyArticleViewStats(userId);
  }
}

export function saveArticleViewStats(stats: ArticleViewStats): void {
  try {
    localStorage.setItem(
      getArticleViewsStorageKey(stats.userId),
      JSON.stringify(stats)
    );
  } catch {
    // Ignore storage quota or restricted frame errors
  }
}

export function recordArticleView(
  stats: ArticleViewStats,
  articleId: string,
  timestamp: number = Date.now()
): ArticleViewStats {
  if (!articleId) return stats;
  const currentCount = stats.counts[articleId] ?? 0;
  return {
    userId: stats.userId,
    counts: {
      ...stats.counts,
      [articleId]: currentCount + 1,
    },
    lastViewedAt: {
      ...stats.lastViewedAt,
      [articleId]: timestamp,
    },
  };
}

export function getTopFrequentArticles(
  articles: Article[],
  selectedClientId: ClientId,
  stats: ArticleViewStats,
  limit: number = 3
): Article[] {
  if (limit <= 0 || articles.length === 0) return [];

  const scopedArticles =
    selectedClientId === 'all'
      ? articles.filter((a) => a.clientId === 'all')
      : articles.filter((a) => a.clientId === selectedClientId || a.clientId === 'all');

  if (scopedArticles.length === 0) return [];

  const viewed = scopedArticles
    .filter((a) => (stats.counts[a.id] ?? 0) > 0)
    .sort((a, b) => {
      const countDiff = (stats.counts[b.id] ?? 0) - (stats.counts[a.id] ?? 0);
      if (countDiff !== 0) return countDiff;

      const timeDiff = (stats.lastViewedAt[b.id] ?? 0) - (stats.lastViewedAt[a.id] ?? 0);
      if (timeDiff !== 0) return timeDiff;

      const aIsClient = selectedClientId !== 'all' && a.clientId === selectedClientId ? 1 : 0;
      const bIsClient = selectedClientId !== 'all' && b.clientId === selectedClientId ? 1 : 0;
      return bIsClient - aIsClient;
    });

  const picked: Article[] = viewed.slice(0, limit);
  if (picked.length >= limit) return picked;

  const pickedIds = new Set(picked.map((a) => a.id));
  const generalPool = scopedArticles.filter(
    (a) => a.clientId === 'all' && !pickedIds.has(a.id)
  );

  for (const article of generalPool) {
    if (picked.length >= limit) break;
    picked.push(article);
    pickedIds.add(article.id);
  }

  return picked;
}
