import {
  Article,
  ArticleBlock,
  ArticleSnapshot,
  ArticleVersion,
} from '../types/knowledge';

export function formatVersionTimestamp(date: Date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day}.${month}.${year}, ${hours}:${minutes}`;
}

export function formatShortDate(date: Date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}.${month}.${year}`;
}

export function cloneArticleBlocks(blocks: ArticleBlock[]): ArticleBlock[] {
  return blocks.map((block) => {
    if (block.type === 'checklist') {
      return {
        ...block,
        steps: block.steps.map((step) => ({ ...step })),
      };
    }
    return { ...block };
  });
}

export function createArticleSnapshot(article: Pick<
  Article,
  'title' | 'clientId' | 'category' | 'summary' | 'blocks' | 'keywords'
>): ArticleSnapshot {
  return {
    title: article.title,
    clientId: article.clientId,
    category: article.category,
    summary: article.summary,
    blocks: cloneArticleBlocks(article.blocks),
    keywords: [...(article.keywords ?? [])],
  };
}

export function getCurrentArticleVersionNumber(article: Article): number {
  if (typeof article.versionNumber === 'number' && article.versionNumber >= 1) {
    return article.versionNumber;
  }
  const existingVersions = article.versions ?? [];
  if (existingVersions.length === 0) return 1;
  const maxArchived = existingVersions.reduce(
    (max, v) => Math.max(max, v.versionNumber),
    0
  );
  return maxArchived + 1;
}

export function createNextArticleRevision(
  existing: Article,
  nextData: Omit<Article, 'id' | 'updatedAt'>,
  options: {
    author: string;
    comment?: string;
    now?: Date;
  }
): Article {
  const now = options.now ?? new Date();
  const timestamp = formatVersionTimestamp(now);
  const shortDate = formatShortDate(now);
  const existingVersions = existing.versions ?? [];
  const prevVersionNumber = getCurrentArticleVersionNumber(existing);
  const nextVersionNumber = prevVersionNumber + 1;

  const archivedPrevious: ArticleVersion = {
    id: `ver-${existing.id}-v${prevVersionNumber}-${now.getTime()}`,
    versionNumber: prevVersionNumber,
    savedAt: existing.lastEditedAt ?? `${existing.updatedAt}, 09:00`,
    author: existing.lastEditedBy ?? options.author,
    comment: existing.lastEditComment || 'Предыдущая редакция',
    snapshot: createArticleSnapshot(existing),
  };

  const cleanComment = options.comment?.trim();

  return {
    ...nextData,
    id: existing.id,
    updatedAt: shortDate,
    versionNumber: nextVersionNumber,
    lastEditedAt: timestamp,
    lastEditedBy: options.author,
    lastEditComment: cleanComment || undefined,
    versions: [archivedPrevious, ...existingVersions],
  };
}

export function restoreArticleToVersion(
  existing: Article,
  targetVersion: ArticleVersion,
  options: {
    author: string;
    now?: Date;
  }
): Article {
  const now = options.now ?? new Date();
  const restoredData: Omit<Article, 'id' | 'updatedAt'> = {
    title: targetVersion.snapshot.title,
    clientId: targetVersion.snapshot.clientId,
    category: targetVersion.snapshot.category,
    summary: targetVersion.snapshot.summary,
    blocks: cloneArticleBlocks(targetVersion.snapshot.blocks),
    keywords: [...targetVersion.snapshot.keywords],
  };

  return createNextArticleRevision(existing, restoredData, {
    author: options.author,
    comment: `Восстановлено из версии v${targetVersion.versionNumber}`,
    now,
  });
}
