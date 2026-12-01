import { supabase } from '../lib/supabase';
import {
  Article,
  ArticleSnapshot,
  ArticleVersion,
  CategoryInfo,
  ClientId,
  ClientInfo,
  FoldersByClient,
} from '../types/knowledge';
import { normalizeArticleBlocks } from '../utils/articleBlocks';
import { createArticleSnapshot, getCurrentArticleVersionNumber } from '../utils/articleVersions';
import { ArticleViewStats } from '../utils/articleViews';
import { normalizeParentId } from '../utils/categoryTree';
import {
  formatDbDateToDisplay,
  formatDbTimestampToVersion,
} from '../utils/dateFormat';
import { sanitizePlainText } from '../utils/sanitize';
import {
  applyClientIdFilter,
  executeResilientWrite,
  toServiceError,
  toValidUuidOrNull,
} from './supabaseHelpers';
import {
  buildArticleVersionPayload,
  buildCategoryLookups,
  containsBase64ImageUrl,
  ensureAllClientFirst,
  fromDbClientId,
  mapArticleRow,
  mapClientRow,
  mapLightweightArticleRow,
  mapUserArticleViewRows,
  mapVersionRow,
  resolveVersionAuthorUsername,
  toDbClientId,
} from './supabaseMappers';

export interface KnowledgeBaseBundle {
  clients: ClientInfo[];
  foldersByClient: FoldersByClient;
  categories: CategoryInfo[];
  categoryById: Map<string, CategoryInfo>;
  articles: Article[];
  articleViewStats: ArticleViewStats;
}

export async function fetchUserArticleViewsInDb(
  userId?: string | null
): Promise<Array<Record<string, unknown>>> {
  const safeUserId = toValidUuidOrNull(userId);
  if (!safeUserId) {
    return [];
  }
  const { data, error } = await supabase
    .from('user_article_views')
    .select('*')
    .eq('user_id', safeUserId);
  if (error) {
    return [];
  }
  return (data ?? []) as Array<Record<string, unknown>>;
}

export async function fetchKnowledgeBaseBundle(userId: string): Promise<KnowledgeBaseBundle> {
  const safeUserId = toValidUuidOrNull(userId);
  const [clientsRes, categoriesRes, articlesRes, viewRows] = await Promise.all([
    supabase.from('clients').select('*'),
    supabase.from('categories').select('*'),
    supabase
      .from('articles')
      .select('id, title, client_id, category_id, tags, updated_at')
      .order('updated_at', { ascending: false }),
    fetchUserArticleViewsInDb(safeUserId),
  ]);

  if (clientsRes.error) {
    throw toServiceError(clientsRes.error);
  }
  if (categoriesRes.error) {
    throw toServiceError(categoriesRes.error);
  }
  if (articlesRes.error) {
    throw toServiceError(articlesRes.error);
  }

  const rawClients = (clientsRes.data ?? []).map((r) =>
    mapClientRow(r as Record<string, unknown>)
  );
  const clients = ensureAllClientFirst(rawClients);
  const clientIds = clients.map((c) => c.id);

  const categoryLookups = buildCategoryLookups(
    (categoriesRes.data ?? []) as Array<Record<string, unknown>>,
    clientIds
  );
  const { categories, byId: categoryById, foldersByClient } = categoryLookups;

  const articles = (articlesRes.data ?? []).map((rawRow) => {
    const mapped = mapLightweightArticleRow(rawRow as Record<string, unknown>, categoryById);
    if (mapped.category && mapped.category !== 'Без категории') {
      const list = foldersByClient[mapped.clientId] ?? [];
      if (!list.includes(mapped.category)) {
        foldersByClient[mapped.clientId] = [...list, mapped.category];
      }
    }
    return mapped;
  });

  const articleViewStats = mapUserArticleViewRows(safeUserId ?? '', viewRows);

  return {
    clients,
    foldersByClient,
    categories,
    categoryById,
    articles,
    articleViewStats,
  };
}

export async function fetchArticleDetailsInDb(
  articleId: string,
  categoryById?: Map<string, CategoryInfo>
): Promise<Article | null> {
  const [articleRes, versionsRes] = await Promise.all([
    supabase.from('articles').select('*').eq('id', articleId).maybeSingle(),
    supabase
      .from('article_versions')
      .select('*')
      .eq('article_id', articleId)
      .order('version_number', { ascending: false }),
  ]);

  if (articleRes.error) {
    throw toServiceError(articleRes.error);
  }
  if (!articleRes.data) {
    return null;
  }
  if (versionsRes.error) {
    throw toServiceError(versionsRes.error);
  }

  const mappedVersions = (versionsRes.data ?? []).map((row) =>
    mapVersionRow(row as Record<string, unknown>, categoryById)
  );

  return mapArticleRow(
    articleRes.data as Record<string, unknown>,
    mappedVersions,
    categoryById
  );
}

export async function createClientInDb(data: Omit<ClientInfo, 'id'>): Promise<{
  client: ClientInfo;
  createdCategories: CategoryInfo[];
}> {
  const newId = crypto.randomUUID();
  const client: ClientInfo = {
    id: newId,
    name: sanitizePlainText(data.name),
    shortDesc: sanitizePlainText(data.shortDesc),
  };

  await executeResilientWrite(
    {
      id: client.id,
      name: client.name,
      short_desc: client.shortDesc,
    },
    (payload) => supabase.from('clients').insert(payload)
  );

  return { client, createdCategories: [] };
}

export async function updateClientInDb(client: ClientInfo): Promise<void> {
  if (client.id === 'all') return;

  await executeResilientWrite(
    {
      name: sanitizePlainText(client.name),
      short_desc: sanitizePlainText(client.shortDesc),
    },
    (payload) => supabase.from('clients').update(payload).eq('id', client.id)
  );
}

export async function createCategoryInDb(
  clientId: ClientId,
  name: string,
  parentId?: string | null
): Promise<CategoryInfo | null> {
  const clean = sanitizePlainText(name);
  if (!clean) return null;

  const dbClientId = toDbClientId(clientId);
  const dbParentId = toValidUuidOrNull(parentId);

  let existingQuery = supabase
    .from('categories')
    .select('id, client_id, parent_id, name')
    .eq('name', clean);
  existingQuery =
    dbClientId === null
      ? existingQuery.is('client_id', null)
      : existingQuery.eq('client_id', dbClientId);
  existingQuery =
    dbParentId === null
      ? existingQuery.is('parent_id', null)
      : existingQuery.eq('parent_id', dbParentId);

  const { data: existing, error: lookupError } = await existingQuery.maybeSingle();
  if (lookupError) {
    throw toServiceError(lookupError);
  }

  if (existing) {
    const row = existing as Record<string, unknown>;
    return {
      id: String(row.id ?? ''),
      clientId: fromDbClientId(row.client_id),
      parentId: normalizeParentId(row.parent_id ?? row.parentId) ?? dbParentId,
      name: clean,
    };
  }

  const newCatId = crypto.randomUUID();
  const inserted = await executeResilientWrite(
    {
      id: newCatId,
      client_id: dbClientId,
      parent_id: dbParentId,
      name: clean,
    },
    (payload) => supabase.from('categories').insert(payload).select().maybeSingle()
  );

  const insertedObj =
    inserted && typeof inserted === 'object' ? (inserted as Record<string, unknown>) : null;
  const insertedId =
    insertedObj && 'id' in insertedObj ? String(insertedObj.id) : newCatId;

  return {
    id: insertedId,
    clientId: fromDbClientId(dbClientId),
    parentId:
      (insertedObj ? normalizeParentId(insertedObj.parent_id ?? insertedObj.parentId) : null) ??
      dbParentId,
    name: clean,
  };
}

export async function renameCategoryInDb(
  clientId: ClientId,
  oldName: string,
  newName: string,
  categoryId?: string
): Promise<void> {
  const clean = sanitizePlainText(newName);
  if (!clean || clean === oldName) return;

  let query = supabase.from('categories').update({ name: clean });
  if (categoryId) {
    query = query.eq('id', categoryId);
  } else {
    query = applyClientIdFilter(query, clientId).eq('name', oldName);
  }

  const { error: catErr } = await query;
  if (catErr) {
    throw toServiceError(catErr);
  }
}

export async function deleteCategoryInDb(
  clientId: ClientId,
  folderName: string,
  moveArticlesToUncategorized: boolean,
  hasArticlesInFolder: boolean,
  categoryId?: string,
  descendantCategoryIds?: string[]
): Promise<{ fallbackCategory?: CategoryInfo | null }> {
  const fallbackCategoryName = 'Без категории';

  let resolvedCatId = categoryId;
  if (!resolvedCatId) {
    let lookup = supabase.from('categories').select('id').eq('name', folderName);
    lookup = applyClientIdFilter(lookup, clientId);
    const { data } = await lookup.maybeSingle();
    if (data && typeof data === 'object' && 'id' in data) {
      resolvedCatId = String((data as Record<string, unknown>).id);
    }
  }

  const targetCategoryIds =
    descendantCategoryIds && descendantCategoryIds.length > 0
      ? descendantCategoryIds
      : resolvedCatId
      ? [resolvedCatId]
      : [];

  let createdFallback: CategoryInfo | null = null;

  if (moveArticlesToUncategorized) {
    if (hasArticlesInFolder && targetCategoryIds.length > 0) {
      createdFallback = await createCategoryInDb(clientId, fallbackCategoryName);
      if (createdFallback) {
        let moveQuery = supabase
          .from('articles')
          .update({ category_id: createdFallback.id });
        moveQuery =
          targetCategoryIds.length === 1
            ? moveQuery.eq('category_id', targetCategoryIds[0])
            : moveQuery.in('category_id', targetCategoryIds);
        moveQuery = applyClientIdFilter(moveQuery, clientId);
        const { error: moveErr } = await moveQuery;
        if (moveErr) {
          throw toServiceError(moveErr);
        }
      }
    }
  } else if (targetCategoryIds.length > 0) {
    let fetchQuery = supabase.from('articles').select('id');
    fetchQuery =
      targetCategoryIds.length === 1
        ? fetchQuery.eq('category_id', targetCategoryIds[0])
        : fetchQuery.in('category_id', targetCategoryIds);
    fetchQuery = applyClientIdFilter(fetchQuery, clientId);
    const { data: toDelete } = await fetchQuery;

    for (const row of toDelete ?? []) {
      await deleteArticleInDb(String((row as Record<string, unknown>).id));
    }
  }

  if (resolvedCatId) {
    const { error } = await supabase.from('categories').delete().eq('id', resolvedCatId);
    if (error) {
      throw toServiceError(error);
    }
  } else {
    let delQuery = supabase.from('categories').delete().eq('name', folderName);
    delQuery = applyClientIdFilter(delQuery, clientId);
    const { error } = await delQuery;
    if (error) {
      throw toServiceError(error);
    }
  }

  return { fallbackCategory: createdFallback };
}

export async function deleteClientInDb(
  clientId: ClientId,
  moveArticlesToGeneral: boolean,
  categoriesToMove: string[]
): Promise<{ createdGeneralCategories: CategoryInfo[] }> {
  if (clientId === 'all') {
    return { createdGeneralCategories: [] };
  }

  const createdGeneralCategories: CategoryInfo[] = [];

  if (moveArticlesToGeneral) {
    const { data: clientCategories } = await supabase
      .from('categories')
      .select('id, name, parent_id')
      .eq('client_id', clientId);

    const oldRows = (clientCategories ?? []).map((row) => {
      const r = row as Record<string, unknown>;
      return {
        id: String(r.id ?? ''),
        name: String(r.name ?? ''),
        parentId: normalizeParentId(r.parent_id ?? r.parentId),
      };
    });

    const oldById = new Map(oldRows.map((r) => [r.id, r]));
    const generalCategoryByOldId = new Map<string, CategoryInfo>();
    const generalCategoryByName = new Map<string, CategoryInfo>();

    const ensureMigratedCategory = async (
      oldId: string,
      visiting = new Set<string>()
    ): Promise<CategoryInfo | null> => {
      const existing = generalCategoryByOldId.get(oldId);
      if (existing) return existing;
      if (visiting.has(oldId)) return null;
      visiting.add(oldId);

      const row = oldById.get(oldId);
      if (!row || !row.name) return null;

      let mappedParentId: string | null = null;
      if (row.parentId && oldById.has(row.parentId)) {
        const parentGen = await ensureMigratedCategory(row.parentId, visiting);
        mappedParentId = parentGen?.id ?? null;
      }

      const generalCat = await createCategoryInDb('all', row.name, mappedParentId);
      if (generalCat) {
        createdGeneralCategories.push(generalCat);
        generalCategoryByOldId.set(oldId, generalCat);
        if (!mappedParentId) {
          generalCategoryByName.set(row.name, generalCat);
        }
      }
      return generalCat;
    };

    for (const row of oldRows) {
      if (row.id) {
        await ensureMigratedCategory(row.id);
      }
    }

    for (const catName of Array.from(new Set(categoriesToMove.filter(Boolean)))) {
      if (!generalCategoryByName.has(catName) && !oldRows.some((r) => r.name === catName)) {
        const generalCat = await createCategoryInDb('all', catName);
        if (generalCat) {
          createdGeneralCategories.push(generalCat);
          generalCategoryByName.set(catName, generalCat);
        }
      }
    }

    const { data: clientArticles } = await supabase
      .from('articles')
      .select('id, category_id')
      .eq('client_id', clientId);

    for (const row of clientArticles ?? []) {
      const r = row as Record<string, unknown>;
      const artId = String(r.id ?? '');
      const oldCatId = typeof r.category_id === 'string' ? r.category_id : '';
      const oldCat = oldById.get(oldCatId);
      const targetGeneralCat =
        generalCategoryByOldId.get(oldCatId) ??
        (oldCat?.name ? generalCategoryByName.get(oldCat.name) : undefined);

      const updatePayload: Record<string, unknown> = { client_id: null };
      if (targetGeneralCat) {
        updatePayload.category_id = targetGeneralCat.id;
      }

      const { error: moveErr } = await supabase
        .from('articles')
        .update(updatePayload)
        .eq('id', artId);
      if (moveErr) {
        throw toServiceError(moveErr);
      }
    }
  } else {
    const { data: toDelete } = await supabase
      .from('articles')
      .select('id')
      .eq('client_id', clientId);

    for (const row of toDelete ?? []) {
      await deleteArticleInDb(String((row as Record<string, unknown>).id));
    }
  }

  await supabase.from('categories').delete().eq('client_id', clientId);
  const { error } = await supabase.from('clients').delete().eq('id', clientId);
  if (error) {
    throw toServiceError(error);
  }

  return { createdGeneralCategories };
}

async function insertVersionRow(params: {
  articleId: string;
  versionNumber: number;
  snapshot: ArticleSnapshot;
  categoryId?: string | null;
  editedByUsername?: string | null;
  comment?: string;
}): Promise<ArticleVersion> {
  const cleanAuthor = resolveVersionAuthorUsername(params.editedByUsername);
  const nowIso = new Date().toISOString();
  const versionId = crypto.randomUUID();

  const versionPayload = buildArticleVersionPayload({
    id: versionId,
    articleId: params.articleId,
    versionNumber: params.versionNumber,
    snapshot: params.snapshot,
    categoryId: params.categoryId,
    editedByUsername: cleanAuthor,
    comment: params.comment,
  });

  const data = await executeResilientWrite(versionPayload, (payload) =>
    supabase.from('article_versions').insert(payload).select().maybeSingle()
  );

  if (data && typeof data === 'object') {
    return mapVersionRow(data as Record<string, unknown>);
  }

  return {
    id: versionId,
    versionNumber: params.versionNumber,
    savedAt: formatDbTimestampToVersion(nowIso),
    author: cleanAuthor,
    comment: params.comment?.trim() || undefined,
    snapshot: params.snapshot,
  };
}

export async function createArticleInDb(
  articleData: Omit<Article, 'id' | 'updatedAt'>,
  authorUsername: string
): Promise<{ article: Article; resolvedCategory: CategoryInfo | null }> {
  const newId = crypto.randomUUID();
  const blocks = normalizeArticleBlocks({ id: newId, blocks: articleData.blocks });

  if (containsBase64ImageUrl(blocks)) {
    throw new Error(
      'Обнаружено несохранённое локальное изображение. Дождитесь завершения загрузки скриншотов в Storage.'
    );
  }

  const validExplicitCategoryId = toValidUuidOrNull(articleData.categoryId);
  const resolvedCategory = validExplicitCategoryId
    ? null
    : await createCategoryInDb(articleData.clientId, articleData.category);

  const nowIso = new Date().toISOString();
  const cleanAuthor = resolveVersionAuthorUsername(authorUsername);
  const dbClientId = toDbClientId(articleData.clientId);
  const resolvedCategoryId = validExplicitCategoryId ?? resolvedCategory?.id ?? null;
  const safeTitle = sanitizePlainText(articleData.title) || 'Без заголовка';

  await executeResilientWrite(
    {
      id: newId,
      title: safeTitle,
      client_id: dbClientId,
      category_id: resolvedCategoryId,
      summary: articleData.summary,
      blocks,
      tags: articleData.keywords,
      version_number: 1,
      updated_at: nowIso,
      last_edited_at: nowIso,
      last_edited_by: cleanAuthor,
    },
    (payload) => supabase.from('articles').insert(payload)
  );

  await insertVersionRow({
    articleId: newId,
    versionNumber: 1,
    categoryId: resolvedCategoryId,
    snapshot: {
      title: safeTitle,
      clientId: articleData.clientId,
      category: articleData.category,
      summary: articleData.summary,
      blocks,
      keywords: articleData.keywords,
    },
    editedByUsername: cleanAuthor,
    comment: 'Создание статьи',
  });

  return {
    resolvedCategory,
    article: {
      ...articleData,
      title: safeTitle,
      id: newId,
      categoryId: resolvedCategoryId ?? undefined,
      blocks,
      blocksLoaded: true,
      versionsLoaded: true,
      updatedAt: formatDbDateToDisplay(nowIso),
      versionNumber: 1,
      lastEditedAt: formatDbTimestampToVersion(nowIso),
      lastEditedBy: cleanAuthor,
      versions: [],
    },
  };
}

export async function saveArticleRevisionInDb(
  existingInput: Article,
  nextData: Omit<Article, 'id' | 'updatedAt'>,
  options: {
    authorUsername: string;
    comment?: string;
    categoryById?: Map<string, CategoryInfo>;
  }
): Promise<{ article: Article; resolvedCategory: CategoryInfo | null }> {
  const existing =
    existingInput.blocksLoaded === false || existingInput.versionsLoaded === false
      ? (await fetchArticleDetailsInDb(existingInput.id, options.categoryById)) ?? existingInput
      : existingInput;

  const normalizedNextBlocks = normalizeArticleBlocks({
    id: existing.id,
    blocks: nextData.blocks,
  });

  if (containsBase64ImageUrl(normalizedNextBlocks)) {
    throw new Error(
      'Обнаружено несохранённое локальное изображение. Дождитесь завершения загрузки скриншотов в Storage.'
    );
  }

  const validExplicitCategoryId = toValidUuidOrNull(nextData.categoryId);
  const resolvedCategory = validExplicitCategoryId
    ? null
    : await createCategoryInDb(nextData.clientId, nextData.category);
  const nextCategoryId = validExplicitCategoryId ?? resolvedCategory?.id ?? null;

  const nowIso = new Date().toISOString();
  const cleanAuthor = resolveVersionAuthorUsername(options.authorUsername);
  const cleanComment = options.comment?.trim() || undefined;
  const prevVersionNumber = getCurrentArticleVersionNumber(existing);
  const nextVersionNumber = prevVersionNumber + 1;
  const existingArchived = existing.versions ?? [];
  const safeNextTitle = sanitizePlainText(nextData.title) || 'Без заголовка';

  const matchedPrevCat = Array.from(options.categoryById?.values() ?? []).find(
    (c) => c.clientId === existing.clientId && c.name === existing.category
  );
  const prevCategoryId = existing.categoryId ?? matchedPrevCat?.id ?? null;

  const hasPrevArchived = existingArchived.some(
    (v) => v.versionNumber === prevVersionNumber
  );
  let updatedArchivedList = [...existingArchived];

  if (!hasPrevArchived) {
    const { data: existingRow } = await supabase
      .from('article_versions')
      .select('id')
      .eq('article_id', existing.id)
      .eq('version_number', prevVersionNumber)
      .maybeSingle();

    const prevSnap = createArticleSnapshot({
      ...existing,
      blocks: normalizeArticleBlocks(existing),
    });

    if (!existingRow) {
      const archivedPrev = await insertVersionRow({
        articleId: existing.id,
        versionNumber: prevVersionNumber,
        categoryId: prevCategoryId,
        snapshot: prevSnap,
        editedByUsername: existing.lastEditedBy?.trim() || cleanAuthor,
        comment: existing.lastEditComment || 'Предыдущая редакция',
      });
      updatedArchivedList = [archivedPrev, ...updatedArchivedList];
    } else {
      updatedArchivedList = [
        {
          id: String((existingRow as Record<string, unknown>).id),
          versionNumber: prevVersionNumber,
          savedAt: existing.lastEditedAt ?? `${existing.updatedAt}, 09:00`,
          author: existing.lastEditedBy ?? cleanAuthor,
          comment: existing.lastEditComment || 'Предыдущая редакция',
          snapshot: prevSnap,
        },
        ...updatedArchivedList,
      ];
    }
  }

  const dbClientId = toDbClientId(nextData.clientId);

  await executeResilientWrite(
    {
      title: safeNextTitle,
      client_id: dbClientId,
      category_id: nextCategoryId,
      summary: nextData.summary,
      blocks: normalizedNextBlocks,
      tags: nextData.keywords,
      version_number: nextVersionNumber,
      updated_at: nowIso,
      last_edited_at: nowIso,
      last_edited_by: cleanAuthor,
      last_edit_comment: cleanComment ?? null,
    },
    (payload) => supabase.from('articles').update(payload).eq('id', existing.id)
  );

  await insertVersionRow({
    articleId: existing.id,
    versionNumber: nextVersionNumber,
    categoryId: nextCategoryId,
    snapshot: {
      title: safeNextTitle,
      clientId: nextData.clientId,
      category: nextData.category,
      summary: nextData.summary,
      blocks: normalizedNextBlocks,
      keywords: nextData.keywords,
    },
    editedByUsername: cleanAuthor,
    comment: cleanComment,
  });

  updatedArchivedList.sort((a, b) => b.versionNumber - a.versionNumber);

  return {
    resolvedCategory,
    article: {
      ...nextData,
      title: safeNextTitle,
      id: existing.id,
      categoryId: nextCategoryId ?? undefined,
      blocks: normalizedNextBlocks,
      blocksLoaded: true,
      versionsLoaded: true,
      updatedAt: formatDbDateToDisplay(nowIso),
      versionNumber: nextVersionNumber,
      lastEditedAt: formatDbTimestampToVersion(nowIso),
      lastEditedBy: cleanAuthor,
      lastEditComment: cleanComment,
      versions: updatedArchivedList,
    },
  };
}

export async function restoreArticleVersionInDb(
  existing: Article,
  targetVersion: ArticleVersion,
  authorUsername: string,
  categoryById?: Map<string, CategoryInfo>
): Promise<{ article: Article; resolvedCategory: CategoryInfo | null }> {
  return saveArticleRevisionInDb(
    existing,
    {
      title: targetVersion.snapshot.title,
      clientId: targetVersion.snapshot.clientId,
      category: targetVersion.snapshot.category,
      summary: targetVersion.snapshot.summary,
      blocks: targetVersion.snapshot.blocks,
      keywords: targetVersion.snapshot.keywords,
    },
    {
      authorUsername,
      comment: `Восстановлено из версии v${targetVersion.versionNumber}`,
      categoryById,
    }
  );
}

export async function deleteArticleInDb(articleId: string): Promise<void> {
  await supabase.from('user_article_views').delete().eq('article_id', articleId);
  await supabase.from('article_versions').delete().eq('article_id', articleId);
  const { error } = await supabase.from('articles').delete().eq('id', articleId);
  if (error) {
    throw toServiceError(error);
  }
}

export async function recordArticleViewInDb(
  userId: string,
  articleId: string,
  nextCount: number
): Promise<void> {
  const safeUserId = toValidUuidOrNull(userId);
  const safeArticleId = toValidUuidOrNull(articleId);
  if (!safeUserId || !safeArticleId) {
    return;
  }

  const nowIso = new Date().toISOString();

  const { error } = await supabase.from('user_article_views').upsert(
    {
      user_id: safeUserId,
      article_id: safeArticleId,
      view_count: nextCount,
      last_viewed_at: nowIso,
    },
    { onConflict: 'user_id,article_id' }
  );

  if (error) {
    const { data: existing } = await supabase
      .from('user_article_views')
      .select('id, view_count')
      .eq('user_id', safeUserId)
      .eq('article_id', safeArticleId)
      .maybeSingle();

    if (existing) {
      await supabase
        .from('user_article_views')
        .update({ view_count: nextCount, last_viewed_at: nowIso })
        .eq('user_id', safeUserId)
        .eq('article_id', safeArticleId);
    } else {
      await supabase.from('user_article_views').insert({
        id: crypto.randomUUID(),
        user_id: safeUserId,
        article_id: safeArticleId,
        view_count: nextCount,
        last_viewed_at: nowIso,
      });
    }
  }
}
