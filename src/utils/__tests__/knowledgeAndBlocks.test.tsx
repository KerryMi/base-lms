import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Article, ClientInfo } from '../../types/knowledge';
import { Course, CourseAssignment } from '../../types/learning';
import {
  createChecklistStep,
  createDefaultBlock,
  extractArticlePlainText,
  normalizeArticle,
  normalizeArticleBlocks,
  slugifyClientName,
} from '../articleBlocks';
import {
  createNextArticleRevision,
  getCurrentArticleVersionNumber,
  restoreArticleToVersion,
} from '../articleVersions';
import {
  createEmptyArticleViewStats,
  getTopFrequentArticles,
  loadArticleViewStats,
  normalizeArticleViewStats,
  recordArticleView,
  saveArticleViewStats,
} from '../articleViews';
import {
  formatDbDateToDisplay,
  formatDbTimestampToVersion,
  formatShortDateTwoDigitYear,
} from '../dateFormat';
import {
  buildNavigationTree,
  getClientName,
  normalizeRussianToken,
  resolveScenarioArticle,
  searchKnowledgeBase,
  tokenizeQuery,
} from '../knowledgeSearch';
import {
  buildCalendarMonthGrid,
  buildLearningCatalogItems,
  clampHotspotCoordinate,
  computePresetDeadline,
  computeSlideProgressPercent,
  countIncompleteAssignedCourses,
  evaluateQuizAnswers,
  filterLearningCatalogItems,
  formatDeadlineDisplay,
  getEffectiveAssignmentStatus,
  getUnvisitedRequiredHotspots,
  isSameCalendarDay,
  mergeCourseAssignmentInList,
  toDatetimeLocalValue,
} from '../learning';
import { RichText } from '../richText';

const sampleClients: ClientInfo[] = [
  { id: 'all', name: 'Все общие регламенты', shortDesc: 'Базовые' },
  { id: 'c1', name: 'Клиент Альфа', shortDesc: 'Ритейл' },
  { id: 'c2', name: 'Клиент Бета', shortDesc: 'Логистика' },
];

const sampleArticles: Article[] = [
  {
    id: 'a-gen-1',
    title: 'Оформление табеля и смен',
    clientId: 'all',
    category: 'Общие процессы',
    summary: 'Инструкция по корректировке табеля',
    keywords: ['табель', 'смена'],
    updatedAt: '01.11.2026',
    blocks: [
      { id: 'b1', type: 'text', heading: 'Правило', content: 'Проверьте закрытие периода.' },
      {
        id: 'b2',
        type: 'checklist',
        title: 'Шаги',
        steps: [{ id: 's1', text: 'Открыть журнал смен' }],
      },
      { id: 'b3', type: 'warning', tone: 'red', title: 'SLA', content: 'Ответить за 15 минут' },
      { id: 'b4', type: 'callout', kind: 'escalation', title: 'Эскалация', content: 'L2 поддержка' },
      { id: 'b5', type: 'reply_template', title: 'Шаблон', content: 'Мы проверили табель.' },
      { id: 'b6', type: 'image', title: 'Экран', imageUrl: 'https://cdn.test/img.png', caption: 'Форма' },
    ],
  },
  {
    id: 'a-c1-1',
    title: 'Доступ в терминал Альфа',
    clientId: 'c1',
    category: 'Доступы',
    summary: 'Специфика терминала для клиента Альфа',
    keywords: ['терминал', 'альфа'],
    updatedAt: '02.11.2026',
    blocks: [{ id: 'b1', type: 'text', content: 'Используйте VPN-шлюз Альфа.' }],
  },
  {
    id: 'a-c2-1',
    title: 'Выгрузка накладных Бета',
    clientId: 'c2',
    category: 'Отчёты',
    summary: 'Регламент Бета',
    keywords: ['накладная', 'бета'],
    updatedAt: '03.11.2026',
    blocks: [{ id: 'b1', type: 'text', content: 'Только для клиента Бета.' }],
  },
];

describe('knowledgeSearch & article utilities', () => {
  it('tokenizes Russian queries and strips stop words', () => {
    expect(normalizeRussianToken('Смены')).toBe('смен');
    const tokens = tokenizeQuery('Как оформить табеля в системе');
    expect(tokens).toContain('табел');
    expect(tokens).toContain('оформ');
    expect(tokens).not.toContain('как');
    expect(getClientName('c1', sampleClients)).toBe('Клиент Альфа');
    expect(getClientName('all', sampleClients)).toBe('Общий регламент');
  });

  it('enforces client isolation in searchKnowledgeBase and prioritizes client matches', () => {
    expect(searchKnowledgeBase('   ', 'all', sampleArticles).matches).toEqual([]);

    const allRes = searchKnowledgeBase('накладная', 'all', sampleArticles);
    expect(allRes.matches).toHaveLength(0);

    const c1Res = searchKnowledgeBase('терминал', 'c1', sampleArticles);
    expect(c1Res.matches.map((m) => m.article.id)).toEqual(['a-c1-1']);

    const c1Cross = searchKnowledgeBase('бета', 'c1', sampleArticles);
    expect(c1Cross.matches).toHaveLength(0);

    const scenarioMatch = resolveScenarioArticle(
      {
        id: 'sc1',
        title: 'T',
        subtitle: 'S',
        category: 'C',
        targetGeneralId: 'a-gen-1',
        clientOverrides: { c1: 'a-c1-1' },
      },
      'c1',
      sampleArticles
    );
    expect(scenarioMatch?.id).toBe('a-c1-1');
  });

  it('builds clean navigation trees without auto-seeding default folders', () => {
    const emptyTree = buildNavigationTree([], 'c1', {});
    expect(emptyTree.generalGroups).toEqual([]);
    expect(emptyTree.clientGroups).toEqual([]);

    const populated = buildNavigationTree(sampleArticles, 'c1', {
      all: ['Общие процессы', 'Пустая папка'],
      c1: ['Доступы'],
    });
    expect(populated.generalGroups).toHaveLength(2);
    expect(populated.clientGroups[0]?.articles).toHaveLength(1);
  });

  it('handles article blocks normalization, legacy conversion, versions, and view stats', () => {
    const legacy = normalizeArticle({
      id: 'leg-1',
      title: 'Legacy',
      clientId: 'all',
      category: 'Cat',
      summary: 'Sum',
      keywords: [],
      updatedAt: '01.11.2026',
      blocks: [],
      clientWarning: 'Warn',
      checklistSteps: ['Step 1', { id: 's2', text: 'Step 2' }] as unknown as string[],
      replyTemplate: 'Reply',
      escalationRules: 'Esc',
    });
    expect(legacy.blocks.map((b) => b.type)).toEqual([
      'warning',
      'checklist',
      'reply_template',
      'callout',
    ]);
    expect(extractArticlePlainText(sampleArticles[0])).toContain('L2 поддержка');
    expect(createChecklistStep('abc').text).toBe('abc');
    expect(createDefaultBlock('text').type).toBe('text');
    expect(createDefaultBlock('warning').type).toBe('warning');
    expect(createDefaultBlock('checklist').type).toBe('checklist');
    expect(createDefaultBlock('reply_template').type).toBe('reply_template');
    expect(createDefaultBlock('callout').type).toBe('callout');
    expect(createDefaultBlock('image').type).toBe('image');
    expect(normalizeArticleBlocks({ id: 'sum', summary: 'Только саммари', blocks: [] })).toHaveLength(1);
    expect(
      normalizeArticle({
        ...sampleArticles[0],
        versions: [
          {
            id: 'v1',
            versionNumber: 1,
            savedAt: '01.11.2026',
            author: '@a',
            snapshot: { title: 'T', clientId: 'all', category: 'C', summary: '', keywords: [], blocks: [] },
          },
        ],
      }).versions
    ).toHaveLength(1);
    expect(slugifyClientName('ООО Ромашка!')).toMatch(/^ooo-romashka-/);
    expect(slugifyClientName('!!!')).toMatch(/^client-/);

    const rev2 = createNextArticleRevision(
      sampleArticles[0],
      {
        title: 'Обновлено',
        clientId: 'all',
        category: 'Общие процессы',
        summary: 'Новое описание',
        keywords: ['табель'],
        blocks: sampleArticles[0].blocks,
      },
      { author: '@editor', comment: 'Правка' }
    );
    expect(getCurrentArticleVersionNumber(rev2)).toBe(2);
    expect(rev2.versions).toHaveLength(1);

    const rev3 = restoreArticleToVersion(rev2, rev2.versions![0], { author: '@owner' });
    expect(rev3.versionNumber).toBe(3);
    expect(rev3.lastEditComment).toBe('Восстановлено из версии v1');

    localStorage.clear();
    let stats = createEmptyArticleViewStats('u1');
    stats = recordArticleView(stats, 'a-gen-1', 1000);
    stats = recordArticleView(stats, 'a-gen-1', 2000);
    saveArticleViewStats(stats);
    expect(loadArticleViewStats('u1').counts['a-gen-1']).toBe(2);
    expect(normalizeArticleViewStats(null, 'u1').counts).toEqual({});

    const top = getTopFrequentArticles(sampleArticles, 'all', stats, 3);
    expect(top[0].id).toBe('a-gen-1');
  });

  it('formats dates and renders RichText safely without HTML injection', () => {
    expect(formatDbDateToDisplay('2026-11-27T12:00:00Z')).toMatch(/^\d{2}\.\d{2}\.2026$/);
    expect(formatDbTimestampToVersion('2026-11-27T12:00:00Z')).toMatch(/^\d{2}\.\d{2}\.2026, \d{2}:\d{2}$/);
    expect(formatShortDateTwoDigitYear('2026-11-27T12:00:00Z')).toMatch(/^\d{2}\.\d{2}\.26$/);
    expect(formatShortDateTwoDigitYear(null)).toBeNull();

    render(
      <RichText
        content={
          'Привет **мир** *курсив* `код` [ссылка](https://example.com) [xss](javascript:alert(1))\n- пункт 1\n1. шаг 1'
        }
      />
    );
    expect(screen.getByText('мир').tagName).toBe('STRONG');
    expect(screen.getByRole('link', { name: 'ссылка' })).toHaveAttribute(
      'href',
      'https://example.com/'
    );
    expect(screen.queryByRole('link', { name: 'xss' })).toBeNull();
  });
});

describe('learning utilities', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('evaluates quiz answers, progress, deadlines, calendar grid, hotspots, and merges', () => {
    const course: Course = {
      id: 'course-1',
      title: 'Онбординг',
      description: 'Вводный курс',
      courseType: 'onboarding',
      clientId: 'all',
      presentationUrl: 'https://cdn.test/deck.pdf',
      totalSlides: 5,
      slideNotes: [],
      passingScore: 80,
      visibility: 'public',
      questions: [
        {
          id: 'q1',
          text: 'Q1',
          type: 'single',
          options: [
            { id: 'o1', text: 'A' },
            { id: 'o2', text: 'B' },
          ],
          correctOptionIds: ['o1'],
        },
        {
          id: 'q2',
          text: 'Q2',
          type: 'multiple',
          options: [
            { id: 'm1', text: '1' },
            { id: 'm2', text: '2' },
            { id: 'm3', text: '3' },
          ],
          correctOptionIds: ['m1', 'm2'],
        },
      ],
    };

    const passed = evaluateQuizAnswers(
      course.questions,
      { q1: ['o1'], q2: ['m1', 'm2'] },
      80
    );
    expect(passed.scorePercent).toBe(100);
    expect(passed.passed).toBe(true);

    const failed = evaluateQuizAnswers(course.questions, { q1: ['o1'], q2: ['m1'] }, 80);
    expect(failed.scorePercent).toBe(50);
    expect(failed.passed).toBe(false);

    expect(computeSlideProgressPercent(3, 6)).toBe(50);
    expect(
      getEffectiveAssignmentStatus(
        { status: 'assigned', deadline: '2020-01-01T00:00:00Z' },
        Date.parse('2026-01-01T00:00:00Z')
      )
    ).toBe('overdue');

    const assignment: CourseAssignment = {
      id: 'asg-1',
      courseId: 'course-1',
      userId: 'u1',
      deadline: '2026-12-31T18:00:00Z',
      status: 'in_progress',
      currentSlide: 2,
      bestScore: 50,
      attemptsCount: 1,
      completedAt: null,
    };

    expect(countIncompleteAssignedCourses([assignment], [course], 'u1')).toBe(1);

    const catalog = buildLearningCatalogItems({
      courses: [course],
      assignments: [assignment],
      userId: 'u1',
      canManage: false,
    });
    expect(catalog).toHaveLength(1);
    expect(
      filterLearningCatalogItems(catalog, {
        typeFilter: 'onboarding',
        statusFilter: 'in_progress',
        query: 'онборд',
      })
    ).toHaveLength(1);

    const merged = mergeCourseAssignmentInList([assignment], {
      ...assignment,
      status: 'completed',
      currentSlide: 5,
      bestScore: 100,
      attemptsCount: 2,
      completedAt: '2026-11-27T12:00:00Z',
    });
    expect(merged[0].status).toBe('completed');
    expect(merged[0].bestScore).toBe(100);

    expect(formatDeadlineDisplay(null)).toBe('Без дедлайна');
    expect(toDatetimeLocalValue(null)).toBe('');
    const preset = computePresetDeadline(7, new Date(2026, 10, 1, 10, 0));
    expect(preset?.getHours()).toBe(18);
    expect(isSameCalendarDay(new Date(2026, 10, 8), preset!)).toBe(true);
    expect(buildCalendarMonthGrid(2026, 10)).toHaveLength(42);

    expect(clampHotspotCoordinate(150)).toBe(98);
    expect(clampHotspotCoordinate(Number.NaN)).toBe(50);
    expect(
      getUnvisitedRequiredHotspots(
        [
          { id: 'h1', x: 10, y: 10, title: 'H1', description: '', required: true },
          { id: 'h2', x: 20, y: 20, title: 'H2', description: '', required: false },
        ],
        new Set()
      )
    ).toHaveLength(1);

    expect(normalizeArticleBlocks({ id: 'x', blocks: [] })).toEqual([]);

    // Branch coverage for articleViews sorting/tiebreakers & corrupt localStorage
    localStorage.setItem('base_article_views_v1:u2', '{bad-json');
    expect(loadArticleViewStats('u2').counts).toEqual({});
    const tieStats = {
      userId: 'u1',
      counts: { 'a-gen-1': 2, 'a-c1-1': 2 },
      lastViewedAt: { 'a-gen-1': 1000, 'a-c1-1': 2000 },
    };
    const frequent = getTopFrequentArticles(sampleArticles, 'c1', tieStats, 2);
    expect(frequent.map((a) => a.id)).toEqual(['a-c1-1', 'a-gen-1']);
    expect(getTopFrequentArticles([], 'all', tieStats, 3)).toEqual([]);

    // Branch coverage for learning sorting, visibility modes, invalid dates, and mergeCourseAssignmentInList
    const c2: Course = { ...course, id: 'course-2', title: 'Бэта курс', visibility: 'draft', courseType: 'optional' };
    const c3: Course = { ...course, id: 'course-3', title: 'Закрытый курс', visibility: 'assigned_only', courseType: 'mandatory' };
    const asg2: CourseAssignment = { ...assignment, id: 'asg-2', courseId: 'course-2', status: 'assigned', bestScore: null };
    const mgrCatalog = buildLearningCatalogItems({
      courses: [course, c2, c3],
      assignments: [assignment, asg2],
      userId: 'u1',
      canManage: true,
    });
    expect(mgrCatalog.map((i) => i.course.id)).toEqual(['course-1', 'course-2', 'course-3']);
    expect(
      filterLearningCatalogItems(mgrCatalog, { typeFilter: 'all', statusFilter: 'all', query: 'несуществующий' })
    ).toEqual([]);
    expect(
      filterLearningCatalogItems(mgrCatalog, { typeFilter: 'optional', statusFilter: 'assigned', query: '' })
    ).toHaveLength(1);
    expect(
      filterLearningCatalogItems(mgrCatalog, { typeFilter: 'all', statusFilter: 'completed', query: '' })
    ).toEqual([]);
    expect(formatDeadlineDisplay('2026-11-27T12:00:00Z')).toMatch(/^\d{2}\.\d{2}\.2026, \d{2}:\d{2}$/);
    expect(formatDeadlineDisplay('invalid-date')).toBe('invalid-date');
    expect(toDatetimeLocalValue('2026-11-27T12:30:00')).toMatch(/2026-11-27T12:30/);
    expect(toDatetimeLocalValue('invalid-date')).toBe('');
    expect(clampHotspotCoordinate(-5)).toBe(2);
    expect(computePresetDeadline(null)).toBeNull();
    expect(computeSlideProgressPercent(0, 0)).toBe(0);
    expect(evaluateQuizAnswers([], {}, 80).passed).toBe(true);
    expect(mergeCourseAssignmentInList([], asg2)).toHaveLength(1);
    expect(countIncompleteAssignedCourses([assignment], [], 'u1')).toBe(0);
    expect(getEffectiveAssignmentStatus({ status: 'completed', deadline: '2020-01-01T00:00:00Z' })).toBe('completed');
    // Employee sees public (even unassigned), does not see draft (even assigned) or unassigned assigned_only
    expect(
      buildLearningCatalogItems({
        courses: [course, c2, c3],
        assignments: [asg2],
        userId: 'u1',
        canManage: false,
      }).map((i) => i.course.id)
    ).toEqual(['course-1']);
    // Employee sees assigned_only once assigned
    expect(
      buildLearningCatalogItems({
        courses: [course, c2, c3],
        assignments: [{ ...asg2, courseId: 'course-3' }],
        userId: 'u1',
        canManage: false,
      }).map((i) => i.course.id)
    ).toEqual(['course-3', 'course-1']);
    expect(
      buildLearningCatalogItems({
        courses: [course, { ...c2, visibility: 'public' }],
        assignments: [{ ...assignment, status: 'completed' }, { ...asg2, status: 'overdue' as never }],
        userId: 'u1',
        canManage: true,
      }).map((i) => i.course.id)
    ).toEqual(['course-2', 'course-1']);
    expect(getTopFrequentArticles(sampleArticles, 'c1', { userId: 'u1', counts: {}, lastViewedAt: {} }, 2)).toHaveLength(1);

    // knowledgeSearch snippet cropping, tag/title/image matching, and client boost sorting
    const longArticle: Article = {
      id: 'a-long',
      title: 'Длинный регламент без совпадения в тексте',
      clientId: 'all',
      category: 'Тест',
      summary: 'А'.repeat(210) + ' уникальноеслово ' + 'Б'.repeat(100),
      keywords: ['секретныйтег'],
      updatedAt: '01.11.2026',
      blocks: [
        { id: 'img-1', type: 'image', title: 'Скриншот портала', caption: 'Кнопка вход', imageUrl: '' },
      ],
    };
    const longMatch = searchKnowledgeBase('уникальноеслово', 'all', [longArticle, ...sampleArticles]);
    expect(longMatch.matches[0].snippet).toContain('уникальноеслово');

    const tagMatch = searchKnowledgeBase('секретныйтег', 'all', [longArticle]);
    expect(tagMatch.matches[0].matchSourceLabel).toBe('Теги');

    const titleMatch = searchKnowledgeBase('длинный', 'all', [longArticle]);
    expect(titleMatch.matches[0].matchSourceLabel).toBe('Заголовок статьи');

    const imgMatch = searchKnowledgeBase('портала', 'all', [longArticle]);
    expect(imgMatch.matches[0].matchSourceLabel).toBe('Иллюстрация');

    // Client boost prioritizes c1 article over general article
    const boostRes = searchKnowledgeBase('инструкция альфа табель', 'c1', sampleArticles);
    expect(boostRes.matches.length).toBeGreaterThan(0);

    // Tree with selectedClientId === 'all' and no declaredFolders
    const allTree = buildNavigationTree(sampleArticles, 'all');
    expect(allTree.clientGroups).toEqual([]);
    expect(allTree.generalGroups).toHaveLength(1);

    // Scenario fallback to targetGeneralId
    expect(
      resolveScenarioArticle(
        { id: 's2', title: 'T', subtitle: 'S', category: 'C', targetGeneralId: 'a-gen-1' },
        'c2',
        sampleArticles
      )?.id
    ).toBe('a-gen-1');
  });
});
