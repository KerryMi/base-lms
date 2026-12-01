import { describe, expect, it, vi } from 'vitest';
import {
  buildCourseAssignmentInsertPayload,
  buildCoursePayload,
  mapAssignmentRow,
  mapCourseRow,
  normalizeAssignmentStatus,
  normalizeCourseType,
  normalizeQuizQuestions,
  normalizeSlideHotspots,
  normalizeSlideNotes,
} from '../learningMappers';
import { applyClientIdFilter, executeResilientWrite, toServiceError } from '../supabaseHelpers';
import {
  buildArticleVersionPayload,
  buildCategoryLookups,
  containsBase64ImageUrl,
  ensureAllClientFirst,
  extractMissingColumnFromPgrstError,
  formatUsernameHandle,
  fromDbClientId,
  getRoleDisplayName,
  mapArticleRow,
  mapCategoryRowsToFolders,
  mapClientRow,
  mapLightweightArticleRow,
  mapProfileRow,
  mapUserArticleViewRows,
  mapVersionRow,
  normalizeRole,
  resolveVersionAuthorUsername,
  toDbClientId,
  translateSupabaseAuthError,
} from '../supabaseMappers';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';

describe('supabaseHelpers & supabaseMappers', () => {
  it('strips missing columns on PostgREST/Postgres schema errors and throws on fatal errors', async () => {
    const seenPayloads: Array<Record<string, unknown>> = [];
    const res = await executeResilientWrite(
      { id: '1', extra_col: 'x', name: 'Test' },
      async (payload) => {
        seenPayloads.push({ ...payload });
        if ('extra_col' in payload) {
          return {
            data: null,
            error: { message: "Could not find the 'extra_col' column of 'clients' in the schema cache" },
          };
        }
        return { data: { id: '1' }, error: null };
      }
    );
    expect(res).toEqual({ id: '1' });
    expect(seenPayloads[0]).toHaveProperty('extra_col');
    expect(seenPayloads[1]).not.toHaveProperty('extra_col');

    await expect(
      executeResilientWrite({ id: '1', col2: 'y' }, async (payload) => {
        if ('col2' in payload) {
          return { data: null, error: { message: 'column "col2" of relation "t" does not exist' } };
        }
        return { data: null, error: { code: '42501', message: 'permission denied' } };
      })
    ).rejects.toMatchObject({ code: '42501' });

    expect(toServiceError({ code: 'X', details: 'D', hint: 'H' }).message).toBe('Database error');

    const mockQuery = {
      is: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
    };
    applyClientIdFilter(mockQuery, 'all');
    expect(mockQuery.is).toHaveBeenCalledWith('client_id', null);
    applyClientIdFilter(mockQuery, UUID_1);
    expect(mockQuery.eq).toHaveBeenCalledWith('client_id', UUID_1);
  });

  it('maps client IDs, roles, profiles, clients, categories, versions, articles, and views', () => {
    expect(toDbClientId('all')).toBeNull();
    expect(toDbClientId(UUID_1)).toBe(UUID_1);
    expect(fromDbClientId(null)).toBe('all');
    expect(fromDbClientId(UUID_1)).toBe(UUID_1);

    expect(normalizeRole('owner')).toBe('owner');
    expect(normalizeRole('unknown')).toBe('reader');
    expect(getRoleDisplayName('owner')).toBe('Владелец');
    expect(getRoleDisplayName('editor')).toBe('Редактор');
    expect(getRoleDisplayName('reader')).toBe('Читатель');
    expect(formatUsernameHandle('', 'ivan@corp.ru')).toBe('@ivan');
    expect(formatUsernameHandle('', '')).toBe('@user');
    expect(resolveVersionAuthorUsername('')).toBe('admin');
    expect(resolveVersionAuthorUsername('editor')).toBe('@editor');

    expect(mapProfileRow({ id: 'p1', email: 'a@b.ru', username: '@a', role: 'owner' }).displayName).toBe(
      'Владелец'
    );
    expect(mapClientRow({ id: 'c1', name: 'ACME', description: 'Desc' }).shortDesc).toBe('Desc');
    expect(ensureAllClientFirst([{ id: 'c1', name: 'ACME', shortDesc: '' }])[0].id).toBe('all');

    const lookups = buildCategoryLookups(
      [
        { id: 'cat1', client_id: null, name: 'Общее' },
        { id: 'cat2', client_id: 'c1', name: 'Доступы' },
        { id: 'cat3', client_id: 'c1', name: '   ' },
      ],
      ['c1']
    );
    expect(lookups.categories).toHaveLength(2);
    expect(mapCategoryRowsToFolders([{ id: 'cat1', client_id: null, name: 'Общее' }]).all).toEqual([
      'Общее',
    ]);

    expect(
      containsBase64ImageUrl([
        {
          id: 'chk',
          type: 'checklist',
          title: 'S',
          steps: [{ id: 's1', text: 'step', imageUrl: 'data:image/png;base64,AAA' }],
        },
      ])
    ).toBe(true);

    const payload = buildArticleVersionPayload({
      id: 'v1',
      articleId: 'a1',
      versionNumber: 1,
      snapshot: {
        title: ' ',
        clientId: 'all',
        category: 'Общее',
        summary: '',
        keywords: ['k1'],
        blocks: [],
      },
    });
    expect(payload.title).toBe('Без заголовка');

    const mappedVer = mapVersionRow(
      {
        id: 'v1',
        version_number: 1,
        category_id: 'cat1',
        tags: ['t1'],
        snapshot: { title: 'Snap', client_id: null, blocks: [{ id: 'b', type: 'text', content: 'hi' }] },
      },
      lookups.byId
    );
    expect(mappedVer.snapshot.category).toBe('Общее');
    expect(mappedVer.snapshot.keywords).toEqual(['t1']);

    const light = mapLightweightArticleRow(
      { id: 'a1', title: 'L', client_id: 'c1', category_id: 'cat2', keywords: ['k'] },
      lookups.byId
    );
    expect(light.blocksLoaded).toBe(false);
    expect(light.category).toBe('Доступы');

    const full = mapArticleRow(
      {
        id: 'a1',
        title: 'Full',
        client_id: null,
        category_id: 'cat1',
        blocks: [],
        edited_by_username: 'adm',
      },
      [mappedVer],
      lookups.byId
    );
    expect(full.versionNumber).toBe(2);
    expect(full.lastEditedBy).toBe('@adm');
    expect(full.versions).toHaveLength(1);

    const views = mapUserArticleViewRows('u1', [
      { article_id: 'a1', view_count: 3, last_viewed_at: '2026-11-27T10:00:00Z' },
      { article_id: '' },
    ]);
    expect(views.counts.a1).toBe(3);

    expect(extractMissingColumnFromPgrstError(null)).toBeNull();
    expect(translateSupabaseAuthError('Invalid login credentials')).toBe('Неверный email или пароль');
  });
});

describe('learningMappers', () => {
  it('normalizes course types, assignment statuses, hotspots, slide notes, and quiz questions', () => {
    expect(normalizeCourseType('optional')).toBe('optional');
    expect(normalizeCourseType('other')).toBe('mandatory');
    expect(normalizeAssignmentStatus('completed')).toBe('completed');
    expect(normalizeAssignmentStatus('other')).toBe('assigned');

    const hotspots = normalizeSlideHotspots(
      [
        null,
        { x: -10, y: 120, title: 'H', text: 'Desc', article_id: 'a1', article_title: 'Art', required: 1 },
      ],
      1
    );
    expect(hotspots).toHaveLength(1);
    expect(hotspots[0]).toMatchObject({ x: 0, y: 100, description: 'Desc', articleId: 'a1', required: true });

    const notesFromArr = normalizeSlideNotes([
      null,
      { slide_number: 0 },
      { slide_number: 3, note: 'N3', article_id: 'a3', article_title: 'Art 3', hotspots: [{ x: 'NaN', y: 50, title: 'H' }] },
      { slide: 1, note: 'N1' },
    ]);
    expect(notesFromArr.map((n) => n.slideNumber)).toEqual([1, 3]);
    expect(notesFromArr[1].hotspots?.[0].x).toBe(50);

    const notesFromObj = normalizeSlideNotes({
      '2': { note: 'N2', articleId: 'a2', hotspots: [{ x: 10, y: 20, title: 'T', description: 'D' }] },
      '1': 'N1',
      bad: 'ignored',
    });
    expect(notesFromObj.map((n) => n.slideNumber)).toEqual([1, 2]);
    expect(normalizeSlideNotes('bad')).toEqual([]);

    const questions = normalizeQuizQuestions([
      null,
      {
        text: 'Q1',
        type: 'multiple',
        options: ['Opt A', { id: 'o2', text: 'Opt B' }, null, {}],
        correct_option_ids: ['o2'],
        explanation: 'Exp',
      },
      { options: 'bad' },
    ]);
    expect(questions).toHaveLength(2);
    expect(questions[0].options).toHaveLength(3);
    expect(questions[0].correctOptionIds).toEqual(['o2']);

    const course = mapCourseRow({
      id: UUID_1,
      title: 'C',
      type: 'onboarding',
      presentationUrl: 'https://cdn/p.pdf',
      totalSlides: 5,
      slideNotes: [],
      questions: [],
      passingScore: 90,
      isPublished: true,
    });
    expect(course.courseType).toBe('onboarding');
    expect(course.visibility).toBe('assigned_only');
    expect(mapCourseRow({ id: UUID_1, visibility: 'public', is_published: false }).visibility).toBe('public');
    expect(mapCourseRow({ id: UUID_1, is_published: false }).visibility).toBe('draft');
    expect(mapCourseRow({ id: UUID_1 }).visibility).toBe('public');

    const payload = buildCoursePayload(
      {
        title: ' ',
        description: ' d ',
        courseType: 'mandatory',
        clientId: 'all',
        presentationUrl: ' https://x.pdf ',
        totalSlides: 0,
        slideNotes: [],
        questions: [],
        passingScore: 150,
        visibility: 'draft',
      },
      { id: UUID_1, createdByUserId: UUID_2 }
    );
    expect(payload.title).toBe('Новый курс');
    expect(payload.passing_score).toBe(100);
    expect(payload.visibility).toBe('draft');
    expect(payload.is_published).toBe(false);

    expect(() =>
      buildCourseAssignmentInsertPayload({
        id: 'bad',
        courseId: UUID_1,
        userId: UUID_2,
        deadline: null,
      })
    ).toThrow('Некорректный идентификатор');

    expect(
      mapAssignmentRow({
        id: UUID_1,
        courseId: UUID_2,
        userId: UUID_2,
        status: 'in_progress',
        currentSlide: 3,
        bestScore: 85,
        attemptsCount: 2,
      }).bestScore
    ).toBe(85);

    // Additional fallback branches in mappers
    expect(mapClientRow({ id: 'c2' })).toEqual({ id: 'c2', name: 'Без названия', shortDesc: '' });
    expect(
      containsBase64ImageUrl([
        { id: 'i1', type: 'image', imageUrl: 'https://cdn.test/a.png' },
        { id: 'c1', type: 'checklist', title: 'T', steps: [{ id: 's', text: 'x', imageUrl: 'https://cdn.test/b.png' }] },
      ])
    ).toBe(false);
    const verNoSnap = mapVersionRow({
      id: 'v2',
      version_number: 2,
      blocks: [{ id: 'b', type: 'text', content: 'body' }],
      keywords: ['kw1'],
      edited_by_username: 'bob',
    });
    expect(verNoSnap.author).toBe('@bob');
    expect(verNoSnap.snapshot.keywords).toEqual(['kw1']);
    expect(
      mapArticleRow(
        { id: 'a2', title: 'NoVer', last_edited_by: 'alice', last_edit_comment: 'init' },
        []
      ).lastEditComment
    ).toBe('init');
  });
});
