import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecordedQueryCall, createChainableQuery } from './supabaseMock';

const recordedCalls: RecordedQueryCall[] = [];
let tableHandler: (call: RecordedQueryCall) => { data: unknown; error: any } = () => ({
  data: null,
  error: null,
});

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) =>
      createChainableQuery(table, (c) => tableHandler(c), recordedCalls),
  },
}));

import {
  createArticleInDb,
  createCategoryInDb,
  createClientInDb,
  deleteArticleInDb,
  deleteCategoryInDb,
  deleteClientInDb,
  fetchArticleDetailsInDb,
  fetchKnowledgeBaseBundle,
  fetchUserArticleViewsInDb,
  recordArticleViewInDb,
  renameCategoryInDb,
  restoreArticleVersionInDb,
  saveArticleRevisionInDb,
  updateClientInDb,
} from '../knowledgeService';

const VALID_USER_UUID = '11111111-1111-4111-8111-111111111111';
const VALID_ARTICLE_UUID = '22222222-2222-4222-8222-222222222222';
const VALID_ARTICLE_UUID_2 = '33333333-3333-4333-8333-333333333333';

describe('knowledgeService', () => {
  beforeEach(() => {
    recordedCalls.length = 0;
    tableHandler = () => ({ data: null, error: null });
  });

  it('fetches clean empty knowledge base bundle without mock/default folders or articles', async () => {
    tableHandler = () => ({ data: [], error: null });
    const bundle = await fetchKnowledgeBaseBundle(VALID_USER_UUID);

    expect(bundle.clients).toHaveLength(1);
    expect(bundle.clients[0].id).toBe('all');
    expect(bundle.categories).toEqual([]);
    expect(bundle.foldersByClient).toEqual({ all: [] });
    expect(bundle.articles).toEqual([]);
  });

  it('creates a client without auto-generating any default folders', async () => {
    const res = await createClientInDb({ name: 'Клиент Гамма', shortDesc: 'Склад' });
    expect(res.client.name).toBe('Клиент Гамма');
    expect(res.createdCategories).toEqual([]);
    expect(recordedCalls.filter((c) => c.table === 'categories')).toEqual([]);

    await updateClientInDb({ ...res.client, shortDesc: 'Логистика' });
    expect(recordedCalls.some((c) => c.table === 'clients' && c.op === 'update')).toBe(true);
  });

  it('manages categories, renames, moves/deletes articles cleanly', async () => {
    tableHandler = (call) => {
      if (call.table === 'categories' && call.op === 'select') {
        return { data: null, error: null };
      }
      if (call.table === 'categories' && call.op === 'insert') {
        return { data: { id: 'cat-1', client_id: null, name: 'Новая папка' }, error: null };
      }
      return { data: null, error: null };
    };

    const created = await createCategoryInDb('all', 'Новая папка');
    expect(created?.id).toBe('cat-1');

    await renameCategoryInDb('all', 'Новая папка', 'Переименованная', 'cat-1');
    expect(recordedCalls.some((c) => c.table === 'categories' && c.op === 'update')).toBe(true);

    tableHandler = (call) => {
      if (call.table === 'categories' && call.op === 'insert') {
        return { data: { id: 'cat-fallback', client_id: null, name: 'Без категории' }, error: null };
      }
      return { data: null, error: null };
    };
    const delRes = await deleteCategoryInDb('all', 'Переименованная', true, true, 'cat-1');
    expect(delRes.fallbackCategory?.name).toBe('Без категории');
  });

  it('creates articles, saves revisions, restores versions, fetches details, and records views', async () => {
    tableHandler = (call) => {
      if (call.table === 'categories' && call.op === 'select') {
        return { data: { id: 'cat-1', client_id: null, name: 'Процессы' }, error: null };
      }
      if (call.table === 'article_versions' && call.op === 'insert') {
        const p = call.payload as Record<string, unknown>;
        return { data: p, error: null };
      }
      return { data: null, error: null };
    };

    const created = await createArticleInDb(
      {
        title: 'Статья 1',
        clientId: 'all',
        category: 'Процессы',
        summary: 'Кратко',
        keywords: ['тег'],
        blocks: [{ id: 'b1', type: 'text', heading: 'H', content: 'Текст' }],
      },
      '@owner'
    );
    expect(created.article.versionNumber).toBe(1);
    expect(created.article.lastEditedBy).toBe('@owner');

    await expect(
      createArticleInDb(
        {
          title: 'Bad',
          clientId: 'all',
          category: 'Процессы',
          summary: '',
          keywords: [],
          blocks: [{ id: 'img', type: 'image', imageUrl: 'data:image/png;base64,AAA' }],
        },
        '@owner'
      )
    ).rejects.toThrow('несохранённое локальное изображение');

    const revised = await saveArticleRevisionInDb(
      created.article,
      {
        title: 'Статья 1 (v2)',
        clientId: 'all',
        category: 'Процессы',
        summary: 'Обновлено',
        keywords: ['тег', 'новый'],
        blocks: [{ id: 'b1', type: 'text', heading: 'H', content: 'Новый текст' }],
      },
      { authorUsername: '@editor', comment: 'Редакция 2' }
    );
    expect(revised.article.versionNumber).toBe(2);
    expect(revised.article.versions).toHaveLength(1);

    const restored = await restoreArticleVersionInDb(
      revised.article,
      revised.article.versions![0],
      '@owner'
    );
    expect(restored.article.versionNumber).toBe(3);

    tableHandler = (call) => {
      if (call.table === 'articles' && call.op === 'select') {
        return {
          data: {
            id: 'art-9',
            title: 'Детали',
            client_id: null,
            category_id: 'cat-1',
            blocks: [],
            tags: [],
            version_number: 1,
          },
          error: null,
        };
      }
      if (call.table === 'article_versions' && call.op === 'select') {
        return { data: [], error: null };
      }
      return { data: null, error: null };
    };
    const details = await fetchArticleDetailsInDb(VALID_ARTICLE_UUID);
    expect(details?.title).toBe('Детали');

    await recordArticleViewInDb(VALID_USER_UUID, VALID_ARTICLE_UUID, 4);
    expect(recordedCalls.some((c) => c.table === 'user_article_views' && c.op === 'upsert')).toBe(
      true
    );

    await deleteArticleInDb(VALID_ARTICLE_UUID);
    expect(recordedCalls.some((c) => c.table === 'articles' && c.op === 'delete')).toBe(true);
  });

  it('deletes a client with or without migrating articles to general regulations', async () => {
    tableHandler = (call) => {
      if (call.table === 'categories' && call.op === 'select') {
        return { data: [{ id: 'c-old', name: 'Доступы' }], error: null };
      }
      if (call.table === 'categories' && call.op === 'insert') {
        return { data: { id: 'c-gen', client_id: null, name: 'Доступы' }, error: null };
      }
      if (call.table === 'articles' && call.op === 'select') {
        return { data: [{ id: 'art-1', category_id: 'c-old' }], error: null };
      }
      return { data: null, error: null };
    };

    const migrated = await deleteClientInDb('client-1', true, ['Доступы']);
    expect(migrated.createdGeneralCategories).toHaveLength(1);
    expect(
      recordedCalls.some(
        (c) =>
          c.table === 'articles' &&
          c.op === 'update' &&
          (c.payload as Record<string, unknown>).client_id === null
      )
    ).toBe(true);
  });

  it('covers error handling, lazy revision fetch, delete without moving, and view fallback', async () => {
    tableHandler = (call) => {
      if (call.table === 'clients') {
        return { data: null, error: { message: 'clients fail' } };
      }
      return { data: [], error: null };
    };
    await expect(fetchKnowledgeBaseBundle('u1')).rejects.toThrow('clients fail');

    await updateClientInDb({ id: 'all', name: 'All', shortDesc: '' });

    tableHandler = (call) => {
      if (call.table === 'categories' && call.op === 'select') {
        return { data: { id: 'cat-existing', client_id: null, name: 'Уже есть' }, error: null };
      }
      return { data: null, error: null };
    };
    const existingCat = await createCategoryInDb('all', 'Уже есть');
    expect(existingCat?.id).toBe('cat-existing');

    tableHandler = (call) => {
      if (call.table === 'articles' && call.op === 'select') {
        return { data: [{ id: 'art-del-1' }], error: null };
      }
      return { data: null, error: null };
    };
    await deleteCategoryInDb('c1', 'Папка', false, true, 'cat-del-1');
    expect(recordedCalls.some((c) => c.table === 'articles' && c.op === 'delete')).toBe(true);

    await deleteClientInDb('c1', false, []);
    expect(recordedCalls.some((c) => c.table === 'clients' && c.op === 'delete')).toBe(true);

    // recordArticleViewInDb fallback when upsert fails
    tableHandler = (call) => {
      if (call.table === 'user_article_views' && call.op === 'upsert') {
        return { data: null, error: { message: 'constraint missing' } };
      }
      if (call.table === 'user_article_views' && call.op === 'select') {
        return { data: null, error: null };
      }
      return { data: null, error: null };
    };
    await recordArticleViewInDb(VALID_USER_UUID, VALID_ARTICLE_UUID_2, 1);
    expect(recordedCalls.some((c) => c.table === 'user_article_views' && c.op === 'insert')).toBe(
      true
    );
  });

  it('handles full bundle hydration, category errors, name-based renames/deletes, and existing version row', async () => {
    // Error paths in fetchKnowledgeBaseBundle
    tableHandler = (call) =>
      call.table === 'categories'
        ? { data: null, error: { message: 'cat fail' } }
        : { data: [], error: null };
    await expect(fetchKnowledgeBaseBundle('u1')).rejects.toThrow('cat fail');

    tableHandler = (call) =>
      call.table === 'articles'
        ? { data: null, error: { message: 'art fail' } }
        : { data: [], error: null };
    await expect(fetchKnowledgeBaseBundle('u1')).rejects.toThrow('art fail');

    // Hydrated bundle with clients, categories, articles (including uncategorized -> folder injection), and views
    tableHandler = (call) => {
      if (call.table === 'clients') {
        return { data: [{ id: 'c1', name: 'Альфа', short_desc: 'Desc' }], error: null };
      }
      if (call.table === 'categories') {
        return { data: [{ id: 'cat-1', client_id: 'c1', name: 'Доступы' }], error: null };
      }
      if (call.table === 'articles') {
        return {
          data: [
            {
              id: 'a1',
              title: 'Статья',
              client_id: 'c1',
              category_id: 'cat-1',
              tags: ['vpn'],
              updated_at: '2026-11-27T10:00:00Z',
            },
          ],
          error: null,
        };
      }
      if (call.table === 'user_article_views') {
        return {
          data: [{ article_id: 'a1', view_count: 5, last_viewed_at: '2026-11-27T11:00:00Z' }],
          error: null,
        };
      }
      return { data: null, error: null };
    };
    const fullBundle = await fetchKnowledgeBaseBundle(VALID_USER_UUID);
    expect(fullBundle.clients).toHaveLength(2);
    expect(fullBundle.articles[0].category).toBe('Доступы');
    expect(fullBundle.articleViewStats.counts.a1).toBe(5);
    expect(
      recordedCalls.some(
        (c) =>
          c.table === 'user_article_views' &&
          c.filters.some((f) => f.method === 'eq' && f.args[0] === 'user_id' && f.args[1] === VALID_USER_UUID)
      )
    ).toBe(true);

    // fetchArticleDetailsInDb null & error branches
    tableHandler = () => ({ data: null, error: null });
    expect(await fetchArticleDetailsInDb('missing')).toBeNull();

    tableHandler = (call) =>
      call.table === 'articles'
        ? { data: null, error: { message: 'art detail err' } }
        : { data: null, error: null };
    await expect(fetchArticleDetailsInDb('a1')).rejects.toThrow('art detail err');

    // createCategoryInDb empty name & lookup error
    expect(await createCategoryInDb('all', '   ')).toBeNull();

    // renameCategoryInDb without categoryId + error
    tableHandler = () => ({ data: null, error: { message: 'rename err' } });
    await expect(renameCategoryInDb('c1', 'Old', 'New')).rejects.toThrow('rename err');

    // deleteCategoryInDb without categoryId (fallback delete by name) + error
    tableHandler = () => ({ data: null, error: null });
    await deleteCategoryInDb('all', 'GhostFolder', false, false);

    // saveArticleRevisionInDb when blocksLoaded=false and existing version row exists
    tableHandler = (call) => {
      if (call.table === 'articles' && call.op === 'select') {
        return {
          data: {
            id: 'art-lazy',
            title: 'Lazy',
            client_id: null,
            category_id: 'cat-1',
            blocks: [],
            tags: [],
            version_number: 1,
          },
          error: null,
        };
      }
      if (call.table === 'article_versions' && call.op === 'select') {
        const isIdLookup = call.filters.some((f) => f.method === 'select' && f.args[0] === 'id');
        return { data: isIdLookup ? { id: 'ver-existing-1' } : [], error: null };
      }
      return { data: null, error: null };
    };

    const lazyRes = await saveArticleRevisionInDb(
      {
        id: 'art-lazy',
        title: 'Lazy',
        clientId: 'all',
        category: 'Общее',
        summary: '',
        keywords: [],
        updatedAt: '27.11.2026',
        blocks: [],
        blocksLoaded: false,
        versionsLoaded: false,
      },
      {
        title: '',
        clientId: 'all',
        category: 'Общее',
        summary: 'Upd',
        keywords: [],
        blocks: [],
      },
      { authorUsername: '' }
    );
    expect(lazyRes.article.title).toBe('Без заголовка');
    expect(lazyRes.article.versions).toHaveLength(1);
  });

  it('skips user_article_views queries and returns [] when userId or articleId is missing or not a valid UUID', async () => {
    expect(await fetchUserArticleViewsInDb('1')).toEqual([]);
    expect(await fetchUserArticleViewsInDb('')).toEqual([]);
    expect(await fetchUserArticleViewsInDb(null)).toEqual([]);
    expect(await fetchUserArticleViewsInDb('local-user')).toEqual([]);

    tableHandler = () => ({ data: [], error: null });
    const invalidBundle = await fetchKnowledgeBaseBundle('1');
    expect(invalidBundle.articleViewStats).toEqual({
      userId: '',
      counts: {},
      lastViewedAt: {},
    });

    await recordArticleViewInDb('1', VALID_ARTICLE_UUID, 2);
    await recordArticleViewInDb(VALID_USER_UUID, 'not-a-uuid', 2);

    expect(recordedCalls.some((c) => c.table === 'user_article_views')).toBe(false);
  });

  it('creates nested child categories with parent_id, preserves subfolder categoryId on article save, and deletes subtrees', async () => {
    const parentUuid = '44444444-4444-4444-8444-444444444444';
    const childUuid = '55555555-5555-4555-8555-555555555555';

    tableHandler = (call) => {
      if (call.table === 'categories' && call.op === 'select') {
        return { data: null, error: null };
      }
      if (call.table === 'categories' && call.op === 'insert') {
        const p = call.payload as Record<string, unknown>;
        return {
          data: {
            id: childUuid,
            client_id: p.client_id,
            parent_id: p.parent_id,
            name: p.name,
          },
          error: null,
        };
      }
      return { data: null, error: null };
    };

    const subfolder = await createCategoryInDb('all', 'Подпапка', parentUuid);
    expect(subfolder?.id).toBe(childUuid);
    expect(subfolder?.parentId).toBe(parentUuid);

    const insertCall = recordedCalls.find(
      (c) => c.table === 'categories' && c.op === 'insert'
    );
    expect((insertCall?.payload as Record<string, unknown>).parent_id).toBe(parentUuid);

    // Explicit valid categoryId on createArticleInDb skips root category lookup/creation
    recordedCalls.length = 0;
    tableHandler = () => ({ data: null, error: null });
    const createdArt = await createArticleInDb(
      {
        title: 'Вложенная статья',
        clientId: 'all',
        category: 'Подпапка',
        categoryId: childUuid,
        summary: '',
        keywords: [],
        blocks: [{ id: 'b1', type: 'text', content: 'Текст' }],
      },
      '@editor'
    );
    expect(createdArt.article.categoryId).toBe(childUuid);
    expect(recordedCalls.some((c) => c.table === 'categories')).toBe(false);

    // Deleting a parent folder with descendantCategoryIds moves articles via .in()
    recordedCalls.length = 0;
    tableHandler = (call) => {
      if (call.table === 'categories' && call.op === 'insert') {
        return {
          data: { id: 'cat-fallback', client_id: null, parent_id: null, name: 'Без категории' },
          error: null,
        };
      }
      return { data: null, error: null };
    };
    await deleteCategoryInDb('all', 'Корневая', true, true, parentUuid, [
      parentUuid,
      childUuid,
    ]);
    expect(
      recordedCalls.some(
        (c) =>
          c.table === 'articles' &&
          c.op === 'update' &&
          c.filters.some((f) => f.method === 'in' && f.args[0] === 'category_id')
      )
    ).toBe(true);
  });
});

