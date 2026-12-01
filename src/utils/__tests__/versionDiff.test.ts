import { describe, expect, it } from 'vitest';
import { ArticleSnapshot, ArticleVersion } from '../../types/knowledge';
import {
  computeArticleSnapshotDiff,
  findPreviousVersionForComparison,
} from '../versionDiff';

function makeSnapshot(overrides: Partial<ArticleSnapshot> = {}): ArticleSnapshot {
  return {
    title: 'Регламент смены',
    clientId: 'all',
    category: 'Общие процессы',
    summary: 'Базовое описание',
    keywords: ['смена', 'табель'],
    blocks: [
      { id: 'b-text', type: 'text', heading: 'Введение', content: 'Проверьте данные.' },
      {
        id: 'b-chk',
        type: 'checklist',
        title: 'Шаги',
        steps: [
          { id: 's1', text: 'Открыть карточку' },
          { id: 's2', text: 'Подтвердить смену' },
        ],
      },
      { id: 'b-warn', type: 'warning', tone: 'amber', title: 'Внимание', content: 'SLA 15 минут' },
    ],
    ...overrides,
  };
}

describe('versionDiff', () => {
  it('finds immediately preceding archived version or null for v1', () => {
    const versions: ArticleVersion[] = [
      { id: 'v3', versionNumber: 3, savedAt: '03.01.2026, 10:00', author: '@a', snapshot: makeSnapshot() },
      { id: 'v1', versionNumber: 1, savedAt: '01.01.2026, 10:00', author: '@a', snapshot: makeSnapshot() },
      { id: 'v2', versionNumber: 2, savedAt: '02.01.2026, 10:00', author: '@a', snapshot: makeSnapshot() },
    ];

    expect(findPreviousVersionForComparison(1, versions)).toBeNull();
    expect(findPreviousVersionForComparison(3, versions)?.versionNumber).toBe(2);
    expect(findPreviousVersionForComparison(2, versions)?.versionNumber).toBe(1);
    expect(findPreviousVersionForComparison(2, [])).toBeNull();
  });

  it('computes initial v1 diff when prevSnapshot is null', () => {
    const snap = makeSnapshot();
    const diff = computeArticleSnapshotDiff(snap, null);

    expect(diff.isInitialVersion).toBe(true);
    expect(diff.comparedAgainstVersionNumber).toBeNull();
    expect(diff.titleDiff.status).toBe('added');
    expect(diff.membershipDiff.status).toBe('added');
    expect(diff.summaryDiff.status).toBe('added');
    expect(diff.keywords.every((k) => k.status === 'added')).toBe(true);
    expect(diff.blocks).toHaveLength(3);
    expect(diff.stats.removed).toBe(0);
    expect(diff.stats.added).toBeGreaterThan(5);
  });

  it('computes added, removed, and modified fields, keywords, checklist steps, and blocks', () => {
    const prev = makeSnapshot();
    const next = makeSnapshot({
      title: 'Регламент смены (обновлённый)',
      clientId: 'client-1',
      category: 'Смены',
      summary: '',
      keywords: ['табель', 'график'],
      blocks: [
        { id: 'b-text', type: 'text', heading: 'Введение', content: 'Проверьте данные и статус.' },
        {
          id: 'b-chk',
          type: 'checklist',
          title: 'Шаги проверки',
          steps: [
            { id: 's1', text: 'Открыть карточку сотрудника' },
            { id: 's3', text: 'Сохранить лог' },
          ],
        },
        { id: 'b-reply', type: 'reply_template', title: 'Ответ', content: 'Готово!' },
      ],
    });

    const diff = computeArticleSnapshotDiff(next, prev, 1);

    expect(diff.isInitialVersion).toBe(false);
    expect(diff.comparedAgainstVersionNumber).toBe(1);
    expect(diff.membershipDiff.status).toBe('modified');
    expect(diff.titleDiff.status).toBe('modified');
    expect(diff.summaryDiff.status).toBe('removed');

    expect(diff.keywords).toEqual([
      { keyword: 'смена', status: 'removed' },
      { keyword: 'табель', status: 'unchanged' },
      { keyword: 'график', status: 'added' },
    ]);

    const textDiff = diff.blocks.find((b) => b.key.startsWith('mod-b-text'));
    expect(textDiff?.status).toBe('modified');

    const checklistDiff = diff.blocks.find((b) => b.status === 'checklist_diff');
    expect(checklistDiff?.status).toBe('checklist_diff');
    if (checklistDiff?.status === 'checklist_diff') {
      expect(checklistDiff.hasChanges).toBe(true);
      expect(checklistDiff.titleDiff.status).toBe('modified');
      expect(checklistDiff.steps.map((s) => s.status)).toEqual([
        'modified',
        'removed',
        'added',
      ]);
    }

    expect(diff.blocks.some((b) => b.status === 'removed')).toBe(true);
    expect(diff.blocks.some((b) => b.status === 'added')).toBe(true);
    expect(diff.stats.added).toBeGreaterThan(0);
    expect(diff.stats.removed).toBeGreaterThan(0);
    expect(diff.stats.modified).toBeGreaterThan(0);
  });

  it('reports zero changes when snapshots are identical', () => {
    const snap = makeSnapshot({
      blocks: [
        { id: 't1', type: 'text', heading: 'H', content: 'C' },
        { id: 'c1', type: 'callout', kind: 'note', title: 'N', content: 'Note' },
        { id: 'r1', type: 'reply_template', title: 'R', content: 'Reply' },
        { id: 'i1', type: 'image', title: 'I', imageUrl: 'https://example.com/a.png', caption: 'cap' },
      ],
    });
    const diff = computeArticleSnapshotDiff(snap, snap, 1);
    expect(diff.stats).toEqual({ added: 0, removed: 0, modified: 0 });
  });

  it('diffs modified warning, callout, reply_template, and image blocks across versions', () => {
    const prev = makeSnapshot({
      blocks: [
        { id: 'w1', type: 'warning', tone: 'amber', title: 'W', content: 'Old' },
        { id: 'c1', type: 'callout', kind: 'note', title: 'C', content: 'Old note' },
        { id: 'r1', type: 'reply_template', title: 'R', content: 'Old reply' },
        { id: 'i1', type: 'image', title: 'I', imageUrl: 'https://cdn.test/1.png', caption: 'C1' },
      ],
    });
    const next = makeSnapshot({
      blocks: [
        { id: 'w1', type: 'warning', tone: 'red', title: 'W2', content: 'New' },
        { id: 'c1', type: 'callout', kind: 'escalation', title: 'C2', content: 'New esc' },
        { id: 'r1', type: 'reply_template', title: 'R2', content: 'New reply' },
        { id: 'i1', type: 'image', title: 'I2', imageUrl: 'https://cdn.test/2.png', caption: 'C2' },
        { id: 'chk-new', type: 'checklist', title: 'New', steps: [{ id: 's', text: 'Step' }] },
      ],
    });
    const diff = computeArticleSnapshotDiff(next, prev, 1);
    expect(diff.stats.modified).toBe(4);
    expect(diff.stats.added).toBeGreaterThan(0);

    const initCheck = computeArticleSnapshotDiff(next, null);
    expect(initCheck.blocks.every((b) => b.status === 'added')).toBe(true);

    const removedDiff = computeArticleSnapshotDiff(prev, next, 2);
    expect(removedDiff.blocks.some((b) => b.status === 'removed')).toBe(true);
  });
});
