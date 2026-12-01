import {
  AppUser,
  Article,
  ArticleBlock,
  ArticleSnapshot,
  ArticleVersion,
  CategoryInfo,
  ClientId,
  ClientInfo,
  FoldersByClient,
  UserRole,
} from '../types/knowledge';
import { normalizeArticleBlocks } from '../utils/articleBlocks';
import { ArticleViewStats } from '../utils/articleViews';
import { normalizeParentId } from '../utils/categoryTree';
import { formatDbDateToDisplay, formatDbTimestampToVersion } from '../utils/dateFormat';
import { translateError } from '../utils/errorTranslator';

export { formatDbDateToDisplay, formatDbTimestampToVersion };

export const GENERAL_CLIENT_FALLBACK: ClientInfo = {
  id: 'all',
  name: 'Все общие регламенты',
  shortDesc: 'Базовые стандарты и общие инструкции поддержки',
};

/**
 * Converts UI client selector ID ('all') to PostgreSQL nullable UUID (`null`).
 * Never passes the literal string "all" to UUID columns in Supabase.
 */
export function toDbClientId(clientId: ClientId | null | undefined): string | null {
  if (!clientId || clientId === 'all') {
    return null;
  }
  return clientId;
}

/**
 * Converts PostgreSQL nullable UUID (`null`) back to UI selector ID ('all').
 */
export function fromDbClientId(raw: unknown): ClientId {
  if (typeof raw === 'string' && raw.trim().length > 0 && raw.trim() !== 'all') {
    return raw.trim();
  }
  return 'all';
}

/**
 * Checks whether any block or checklist step still contains an inline base64 data URI
 * instead of a Supabase Storage public URL.
 */
export function containsBase64ImageUrl(blocks: ArticleBlock[]): boolean {
  for (const block of blocks) {
    if (block.type === 'image') {
      if (typeof block.imageUrl === 'string' && block.imageUrl.trim().startsWith('data:image/')) {
        return true;
      }
    } else if (block.type === 'checklist') {
      for (const step of block.steps) {
        if (typeof step.imageUrl === 'string' && step.imageUrl.trim().startsWith('data:image/')) {
          return true;
        }
      }
    }
  }
  return false;
}

export function normalizeRole(raw: unknown): UserRole {
  if (raw === 'owner' || raw === 'editor' || raw === 'reader') {
    return raw;
  }
  return 'reader';
}

export function formatUsernameHandle(raw: unknown, fallbackEmail?: string): string {
  const str = typeof raw === 'string' ? raw.trim() : '';
  if (str) {
    return str.startsWith('@') ? str : `@${str}`;
  }
  const emailPrefix = (fallbackEmail ?? '').split('@')[0]?.trim();
  return emailPrefix ? `@${emailPrefix}` : '@user';
}

export function getRoleDisplayName(role: UserRole): string {
  switch (role) {
    case 'owner':
      return 'Владелец';
    case 'editor':
      return 'Редактор';
    case 'reader':
      return 'Читатель';
  }
}

export function mapProfileRow(row: Record<string, unknown>): AppUser {
  const email = typeof row.email === 'string' ? row.email : '';
  const role = normalizeRole(row.role);
  const username = formatUsernameHandle(row.username, email);
  const mustChangePassword = Boolean(
    row.must_change_password ?? row.mustChangePassword ?? false
  );
  return {
    id: String(row.id ?? ''),
    email,
    username,
    displayName: getRoleDisplayName(role),
    role,
    mustChangePassword,
    createdAt: typeof row.created_at === 'string' ? row.created_at : undefined,
  };
}

export function mapClientRow(row: Record<string, unknown>): ClientInfo {
  return {
    id: String(row.id ?? ''),
    name: typeof row.name === 'string' ? row.name : 'Без названия',
    shortDesc:
      typeof row.short_desc === 'string'
        ? row.short_desc
        : typeof row.description === 'string'
        ? row.description
        : typeof row.shortDesc === 'string'
        ? row.shortDesc
        : '',
  };
}

export function ensureAllClientFirst(clients: ClientInfo[]): ClientInfo[] {
  const others = clients.filter((c) => c.id !== 'all');
  return [GENERAL_CLIENT_FALLBACK, ...others];
}

export interface CategoryLookups {
  categories: CategoryInfo[];
  byId: Map<string, CategoryInfo>;
  foldersByClient: FoldersByClient;
}

export function buildCategoryLookups(
  rows: Array<Record<string, unknown>>,
  clientIds: ClientId[] = []
): CategoryLookups {
  const categories: CategoryInfo[] = [];
  const byId = new Map<string, CategoryInfo>();
  const foldersByClient: FoldersByClient = {};

  for (const cid of clientIds) {
    if (!foldersByClient[cid]) foldersByClient[cid] = [];
  }
  if (!foldersByClient.all) foldersByClient.all = [];

  for (const row of rows) {
    const id = typeof row.id === 'string' ? row.id : String(row.id ?? '');
    const clientId = fromDbClientId(row.client_id ?? row.clientId);
    const parentId = normalizeParentId(row.parent_id ?? row.parentId);
    const name = typeof row.name === 'string' ? row.name.trim() : '';
    if (!name) continue;

    if (id) {
      const info: CategoryInfo = { id, clientId, parentId, name };
      categories.push(info);
      byId.set(id, info);
    }

    if (!foldersByClient[clientId]) {
      foldersByClient[clientId] = [];
    }
    if (!foldersByClient[clientId].includes(name)) {
      foldersByClient[clientId].push(name);
    }
  }

  return { categories, byId, foldersByClient };
}

export function mapCategoryRowsToFolders(
  rows: Array<Record<string, unknown>>,
  clientIds: ClientId[] = []
): FoldersByClient {
  return buildCategoryLookups(rows, clientIds).foldersByClient;
}

export interface BuildArticleVersionPayloadParams {
  id: string;
  articleId: string;
  versionNumber: number;
  snapshot: ArticleSnapshot;
  categoryId?: string | null;
  editedByUsername?: string | null;
  comment?: string;
}

export function resolveVersionAuthorUsername(raw: unknown): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return 'admin';
  }
  return formatUsernameHandle(trimmed);
}

export function buildArticleVersionPayload(
  params: BuildArticleVersionPayloadParams
): Record<string, unknown> {
  const dbClientId = toDbClientId(params.snapshot.clientId);
  const safeTitle = params.snapshot.title.trim() || 'Без заголовка';
  const tags = Array.isArray(params.snapshot.keywords) ? params.snapshot.keywords : [];
  const blocks = Array.isArray(params.snapshot.blocks) ? params.snapshot.blocks : [];
  const cleanAuthor = resolveVersionAuthorUsername(params.editedByUsername);
  const dbSnapshot = {
    ...params.snapshot,
    title: safeTitle,
    clientId: dbClientId,
    keywords: tags,
    blocks,
  };

  return {
    id: params.id,
    article_id: params.articleId,
    version_number: params.versionNumber,
    title: safeTitle,
    client_id: dbClientId,
    category_id: params.categoryId ?? null,
    summary: params.snapshot.summary ?? '',
    tags,
    blocks,
    edited_by_username: cleanAuthor,
    comment: params.comment?.trim() || null,
    snapshot: dbSnapshot,
  };
}

export function mapVersionRow(
  row: Record<string, unknown>,
  categoryById?: Map<string, CategoryInfo>
): ArticleVersion {
  const rawSnapshot = (row.snapshot ?? {}) as Partial<ArticleSnapshot> & {
    client_id?: string | null;
    category_id?: string | null;
    tags?: string[];
  };
  const id = String(row.id ?? `ver-${row.article_id ?? 'art'}-v${row.version_number ?? 1}`);
  const rawBlocksSource = Array.isArray(rawSnapshot.blocks)
    ? rawSnapshot.blocks
    : Array.isArray(row.blocks)
    ? row.blocks
    : [];
  const blocks = normalizeArticleBlocks({
    id,
    blocks: rawBlocksSource as ArticleBlock[],
  });
  const rawKeywords = Array.isArray(rawSnapshot.keywords)
    ? rawSnapshot.keywords
    : Array.isArray(rawSnapshot.tags)
    ? rawSnapshot.tags
    : Array.isArray(row.tags)
    ? row.tags
    : Array.isArray(row.keywords)
    ? row.keywords
    : [];

  const resolvedTitle =
    typeof rawSnapshot.title === 'string' && rawSnapshot.title.trim()
      ? rawSnapshot.title
      : typeof row.title === 'string'
      ? row.title
      : '';

  const resolvedCategoryId =
    typeof rawSnapshot.category_id === 'string' && rawSnapshot.category_id.trim()
      ? rawSnapshot.category_id.trim()
      : typeof row.category_id === 'string' && row.category_id.trim()
      ? row.category_id.trim()
      : undefined;
  const matchedCat = resolvedCategoryId ? categoryById?.get(resolvedCategoryId) : undefined;
  const resolvedCategory =
    typeof rawSnapshot.category === 'string' && rawSnapshot.category.trim()
      ? rawSnapshot.category
      : matchedCat?.name ??
        (typeof row.category === 'string' && row.category.trim()
          ? row.category.trim()
          : 'Без категории');

  const resolvedSummary =
    typeof rawSnapshot.summary === 'string'
      ? rawSnapshot.summary
      : typeof row.summary === 'string'
      ? row.summary
      : '';

  return {
    id,
    versionNumber: Number(row.version_number ?? 1),
    savedAt: formatDbTimestampToVersion(row.saved_at ?? row.created_at),
    author: formatUsernameHandle(row.edited_by_username ?? row.author ?? 'admin'),
    comment: typeof row.comment === 'string' && row.comment.trim() ? row.comment : undefined,
    snapshot: {
      title: resolvedTitle,
      clientId: fromDbClientId(
        rawSnapshot.clientId ?? rawSnapshot.client_id ?? row.client_id ?? row.clientId
      ),
      category: resolvedCategory,
      summary: resolvedSummary,
      blocks,
      keywords: rawKeywords.filter((k): k is string => typeof k === 'string'),
    },
  };
}

function resolveArticleTags(row: Record<string, unknown>): string[] {
  const source = Array.isArray(row.tags)
    ? row.tags
    : Array.isArray(row.keywords)
    ? row.keywords
    : [];
  return source.filter((k): k is string => typeof k === 'string');
}

function resolveArticleCategory(
  row: Record<string, unknown>,
  categoryById?: Map<string, CategoryInfo>
): { categoryId?: string; category: string } {
  const categoryId =
    typeof row.category_id === 'string' && row.category_id.trim()
      ? row.category_id.trim()
      : undefined;
  const matched = categoryId ? categoryById?.get(categoryId) : undefined;
  const fallbackName =
    typeof row.category === 'string' && row.category.trim() ? row.category.trim() : 'Без категории';

  return {
    categoryId,
    category: matched?.name ?? fallbackName,
  };
}

/**
 * Maps lightweight sidebar/list article fields (`id, title, client_id, category_id, tags, updated_at`)
 * without fetching heavy JSONB `blocks`.
 */
export function mapLightweightArticleRow(
  row: Record<string, unknown>,
  categoryById?: Map<string, CategoryInfo>
): Article {
  const id = String(row.id ?? '');
  const { categoryId, category } = resolveArticleCategory(row, categoryById);

  return {
    id,
    title: typeof row.title === 'string' ? row.title : 'Без заголовка',
    clientId: fromDbClientId(row.client_id ?? row.clientId),
    categoryId,
    category,
    summary: typeof row.summary === 'string' ? row.summary : '',
    blocks: [],
    blocksLoaded: false,
    versionsLoaded: false,
    keywords: resolveArticleTags(row),
    updatedAt: formatDbDateToDisplay(row.updated_at ?? row.created_at),
  };
}

export function mapArticleRow(
  row: Record<string, unknown>,
  allVersions: ArticleVersion[] = [],
  categoryById?: Map<string, CategoryInfo>
): Article {
  const id = String(row.id ?? '');
  const rawBlocks = Array.isArray(row.blocks) ? (row.blocks as ArticleBlock[]) : [];
  const rawKeywords = resolveArticleTags(row);
  const { categoryId, category } = resolveArticleCategory(row, categoryById);

  const versions = [...allVersions].sort((a, b) => b.versionNumber - a.versionNumber);
  const maxArchivedVer = versions.reduce((m, v) => Math.max(m, v.versionNumber), 0);
  const explicitVer = Number(row.version_number ?? row.versionNumber ?? 0);
  const versionNumber =
    explicitVer >= 1
      ? explicitVer
      : maxArchivedVer > 0
      ? maxArchivedVer + 1
      : 1;

  // Archived versions shown in drawer timeline exclude any duplicate of current active version
  const archivedOnly = versions.filter((v) => v.versionNumber < versionNumber);
  const latestMatchingCurrent = versions.find((v) => v.versionNumber === versionNumber);

  const lastEditedAt =
    typeof row.last_edited_at === 'string'
      ? formatDbTimestampToVersion(row.last_edited_at)
      : latestMatchingCurrent?.savedAt ??
        formatDbTimestampToVersion(row.updated_at ?? row.created_at);

  const lastEditedBy =
    typeof row.last_edited_by === 'string'
      ? formatUsernameHandle(row.last_edited_by)
      : typeof row.edited_by_username === 'string'
      ? formatUsernameHandle(row.edited_by_username)
      : latestMatchingCurrent?.author;

  const lastEditComment =
    typeof row.last_edit_comment === 'string' && row.last_edit_comment.trim()
      ? row.last_edit_comment
      : latestMatchingCurrent?.comment;

  return {
    id,
    title: typeof row.title === 'string' ? row.title : 'Без заголовка',
    clientId: fromDbClientId(row.client_id ?? row.clientId),
    categoryId,
    category,
    summary: typeof row.summary === 'string' ? row.summary : '',
    blocks: normalizeArticleBlocks({ id, blocks: rawBlocks }),
    blocksLoaded: true,
    versionsLoaded: true,
    keywords: rawKeywords,
    updatedAt: formatDbDateToDisplay(row.updated_at ?? row.created_at),
    versionNumber,
    lastEditedAt,
    lastEditedBy,
    lastEditComment,
    versions: archivedOnly,
  };
}

export function mapUserArticleViewRows(
  userId: string,
  rows: Array<Record<string, unknown>>
): ArticleViewStats {
  const counts: Record<string, number> = {};
  const lastViewedAt: Record<string, number> = {};

  for (const row of rows) {
    const articleId = String(row.article_id ?? row.articleId ?? '');
    if (!articleId) continue;
    const count = Number(row.view_count ?? row.count ?? 0);
    if (count > 0) {
      counts[articleId] = count;
    }
    const rawTs = row.last_viewed_at ?? row.updated_at;
    const ts = typeof rawTs === 'string' ? Date.parse(rawTs) : Number(rawTs);
    if (Number.isFinite(ts) && ts > 0) {
      lastViewedAt[articleId] = ts;
    }
  }

  return { userId, counts, lastViewedAt };
}

export function extractMissingColumnFromPgrstError(
  error: { code?: string; message?: string } | null | undefined
): string | null {
  if (!error?.message) return null;
  // PostgREST schema cache error: Could not find the 'xyz' column of 'table' in the schema cache
  const pgrstMatch = error.message.match(/Could not find the '([^']+)' column/i);
  if (pgrstMatch?.[1]) return pgrstMatch[1];
  // Postgres undefined column error: column "xyz" of relation "table" does not exist
  const pgMatch = error.message.match(/column "([^"]+)" (?:of relation [^\s]+ )?does not exist/i);
  if (pgMatch?.[1]) return pgMatch[1];
  return null;
}

export function translateSupabaseAuthError(message: string): string {
  return translateError(message);
}
