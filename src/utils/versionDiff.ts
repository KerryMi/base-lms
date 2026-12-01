import {
  ArticleBlock,
  ArticleSnapshot,
  ArticleVersion,
  ChecklistStep,
} from '../types/knowledge';
import { normalizeArticleBlocks } from './articleBlocks';

export type DiffStatus = 'unchanged' | 'added' | 'removed' | 'modified';

export interface ScalarFieldDiff<T = string> {
  status: DiffStatus;
  before?: T;
  after?: T;
}

export interface KeywordDiffItem {
  keyword: string;
  status: 'unchanged' | 'added' | 'removed';
}

export interface ChecklistStepDiffItem {
  key: string;
  status: DiffStatus;
  before?: ChecklistStep;
  after?: ChecklistStep;
  afterNumber?: number;
}

export type BlockDiffItem =
  | {
      key: string;
      status: 'unchanged' | 'added' | 'removed';
      block: ArticleBlock;
      checklistSteps?: ChecklistStepDiffItem[];
    }
  | {
      key: string;
      status: 'modified';
      blockType: ArticleBlock['type'];
      before: ArticleBlock;
      after: ArticleBlock;
    }
  | {
      key: string;
      status: 'checklist_diff';
      titleDiff: ScalarFieldDiff<string>;
      steps: ChecklistStepDiffItem[];
      hasChanges: boolean;
    };

export interface VersionDiffResult {
  isInitialVersion: boolean;
  comparedAgainstVersionNumber: number | null;
  membershipDiff: ScalarFieldDiff<{ clientId: string; category: string }>;
  titleDiff: ScalarFieldDiff<string>;
  summaryDiff: ScalarFieldDiff<string>;
  keywords: KeywordDiffItem[];
  blocks: BlockDiffItem[];
  stats: {
    added: number;
    removed: number;
    modified: number;
  };
}

/**
 * Finds the immediately preceding archived version to compare against.
 * Returns null if the selected version is v1 or has no earlier revision.
 */
export function findPreviousVersionForComparison(
  selectedVersionNumber: number,
  archivedVersions: ArticleVersion[]
): ArticleVersion | null {
  if (selectedVersionNumber <= 1) return null;
  const earlier = archivedVersions
    .filter((v) => v.versionNumber < selectedVersionNumber)
    .sort((a, b) => b.versionNumber - a.versionNumber);
  return earlier[0] ?? null;
}

function lcsMatchIndices<T>(
  a: T[],
  b: T[],
  isEqual: (itemA: T, itemB: T) => boolean
): Array<[number, number]> {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    Array(n + 1).fill(0)
  );

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (isEqual(a[i], b[j])) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const pairs: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (isEqual(a[i], b[j])) {
      pairs.push([i, j]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  return pairs;
}

function diffKeywords(
  prevKeywords: string[] | null,
  nextKeywords: string[]
): KeywordDiffItem[] {
  if (!prevKeywords) {
    return nextKeywords.map((keyword) => ({ keyword, status: 'added' }));
  }

  const pairs = lcsMatchIndices(prevKeywords, nextKeywords, (a, b) => a === b);
  const result: KeywordDiffItem[] = [];
  let prevIdx = 0;
  let nextIdx = 0;

  for (const [matchPrev, matchNext] of pairs) {
    while (prevIdx < matchPrev) {
      result.push({ keyword: prevKeywords[prevIdx], status: 'removed' });
      prevIdx++;
    }
    while (nextIdx < matchNext) {
      result.push({ keyword: nextKeywords[nextIdx], status: 'added' });
      nextIdx++;
    }
    result.push({ keyword: nextKeywords[matchNext], status: 'unchanged' });
    prevIdx++;
    nextIdx++;
  }

  while (prevIdx < prevKeywords.length) {
    result.push({ keyword: prevKeywords[prevIdx], status: 'removed' });
    prevIdx++;
  }
  while (nextIdx < nextKeywords.length) {
    result.push({ keyword: nextKeywords[nextIdx], status: 'added' });
    nextIdx++;
  }

  return result;
}

function areChecklistStepsEqual(a: ChecklistStep, b: ChecklistStep): boolean {
  return (
    a.text.trim() === b.text.trim() &&
    (a.imageUrl ?? '') === (b.imageUrl ?? '') &&
    (a.imageCaption ?? '').trim() === (b.imageCaption ?? '').trim()
  );
}

function canPairSteps(a: ChecklistStep, b: ChecklistStep): boolean {
  if (a.id && b.id && a.id === b.id) return true;
  return false;
}

function diffChecklistSteps(
  prevSteps: ChecklistStep[],
  nextSteps: ChecklistStep[]
): ChecklistStepDiffItem[] {
  const pairs = lcsMatchIndices(prevSteps, nextSteps, canPairSteps);
  const items: ChecklistStepDiffItem[] = [];

  let prevIdx = 0;
  let nextIdx = 0;

  const pushRemovedAndAddedGap = (endPrev: number, endNext: number) => {
    while (prevIdx < endPrev) {
      items.push({
        key: `rem-${prevSteps[prevIdx].id}-${prevIdx}`,
        status: 'removed',
        before: prevSteps[prevIdx],
      });
      prevIdx++;
    }
    while (nextIdx < endNext) {
      items.push({
        key: `add-${nextSteps[nextIdx].id}-${nextIdx}`,
        status: 'added',
        after: nextSteps[nextIdx],
        afterNumber: nextIdx + 1,
      });
      nextIdx++;
    }
  };

  for (const [matchPrev, matchNext] of pairs) {
    pushRemovedAndAddedGap(matchPrev, matchNext);
    const before = prevSteps[matchPrev];
    const after = nextSteps[matchNext];
    items.push({
      key: `same-${after.id}-${matchNext}`,
      status: areChecklistStepsEqual(before, after) ? 'unchanged' : 'modified',
      before,
      after,
      afterNumber: matchNext + 1,
    });
    prevIdx = matchPrev + 1;
    nextIdx = matchNext + 1;
  }

  pushRemovedAndAddedGap(prevSteps.length, nextSteps.length);
  return items;
}

function areNonChecklistBlocksEqual(a: ArticleBlock, b: ArticleBlock): boolean {
  if (a.type !== b.type) return false;
  switch (a.type) {
    case 'text':
      return (
        b.type === 'text' &&
        (a.heading ?? '').trim() === (b.heading ?? '').trim() &&
        a.content.trim() === b.content.trim()
      );
    case 'warning':
      return (
        b.type === 'warning' &&
        a.tone === b.tone &&
        (a.title ?? '').trim() === (b.title ?? '').trim() &&
        a.content.trim() === b.content.trim()
      );
    case 'reply_template':
      return (
        b.type === 'reply_template' &&
        (a.title ?? '').trim() === (b.title ?? '').trim() &&
        a.content.trim() === b.content.trim()
      );
    case 'callout':
      return (
        b.type === 'callout' &&
        a.kind === b.kind &&
        (a.title ?? '').trim() === (b.title ?? '').trim() &&
        a.content.trim() === b.content.trim()
      );
    case 'image':
      return (
        b.type === 'image' &&
        (a.title ?? '').trim() === (b.title ?? '').trim() &&
        a.imageUrl === b.imageUrl &&
        (a.caption ?? '').trim() === (b.caption ?? '').trim()
      );
    case 'checklist':
      return false;
  }
}

function canPairBlocks(a: ArticleBlock, b: ArticleBlock): boolean {
  return a.type === b.type && Boolean(a.id) && a.id === b.id;
}

export function computeArticleSnapshotDiff(
  nextSnapshot: ArticleSnapshot,
  prevSnapshot: ArticleSnapshot | null,
  comparedAgainstVersionNumber: number | null = null
): VersionDiffResult {
  const nextBlocks = normalizeArticleBlocks({
    id: 'next',
    blocks: nextSnapshot.blocks,
  });

  if (!prevSnapshot) {
    const blocks: BlockDiffItem[] = nextBlocks.map((block, index) => {
      if (block.type === 'checklist') {
        return {
          key: `init-${block.id}-${index}`,
          status: 'added',
          block,
          checklistSteps: block.steps.map((step, sIdx) => ({
            key: `init-step-${step.id}-${sIdx}`,
            status: 'added',
            after: step,
            afterNumber: sIdx + 1,
          })),
        };
      }
      return {
        key: `init-${block.id}-${index}`,
        status: 'added',
        block,
      };
    });

    const keywords = diffKeywords(null, nextSnapshot.keywords ?? []);
    const statsAdded =
      1 + // title
      1 + // membership
      (nextSnapshot.summary.trim() ? 1 : 0) +
      keywords.length +
      blocks.reduce(
        (acc, b) =>
          acc +
          (b.status === 'added' && b.block.type === 'checklist'
            ? b.block.steps.length
            : 1),
        0
      );

    return {
      isInitialVersion: true,
      comparedAgainstVersionNumber: null,
      membershipDiff: {
        status: 'added',
        after: {
          clientId: nextSnapshot.clientId,
          category: nextSnapshot.category,
        },
      },
      titleDiff: {
        status: 'added',
        after: nextSnapshot.title,
      },
      summaryDiff: nextSnapshot.summary.trim()
        ? { status: 'added', after: nextSnapshot.summary }
        : { status: 'unchanged', after: '' },
      keywords,
      blocks,
      stats: {
        added: statsAdded,
        removed: 0,
        modified: 0,
      },
    };
  }

  const prevBlocks = normalizeArticleBlocks({
    id: 'prev',
    blocks: prevSnapshot.blocks,
  });

  const membershipDiff: ScalarFieldDiff<{ clientId: string; category: string }> =
    prevSnapshot.clientId !== nextSnapshot.clientId ||
    prevSnapshot.category !== nextSnapshot.category
      ? {
          status: 'modified',
          before: {
            clientId: prevSnapshot.clientId,
            category: prevSnapshot.category,
          },
          after: {
            clientId: nextSnapshot.clientId,
            category: nextSnapshot.category,
          },
        }
      : {
          status: 'unchanged',
          after: {
            clientId: nextSnapshot.clientId,
            category: nextSnapshot.category,
          },
        };

  const titleDiff: ScalarFieldDiff<string> =
    prevSnapshot.title !== nextSnapshot.title
      ? {
          status: 'modified',
          before: prevSnapshot.title,
          after: nextSnapshot.title,
        }
      : {
          status: 'unchanged',
          after: nextSnapshot.title,
        };

  const prevSummary = prevSnapshot.summary.trim();
  const nextSummary = nextSnapshot.summary.trim();
  let summaryDiff: ScalarFieldDiff<string>;
  if (prevSummary === nextSummary) {
    summaryDiff = { status: 'unchanged', after: nextSnapshot.summary };
  } else if (!prevSummary && nextSummary) {
    summaryDiff = { status: 'added', after: nextSnapshot.summary };
  } else if (prevSummary && !nextSummary) {
    summaryDiff = { status: 'removed', before: prevSnapshot.summary };
  } else {
    summaryDiff = {
      status: 'modified',
      before: prevSnapshot.summary,
      after: nextSnapshot.summary,
    };
  }

  const keywords = diffKeywords(
    prevSnapshot.keywords ?? [],
    nextSnapshot.keywords ?? []
  );

  // Align blocks using LCS over (id, type)
  const blockPairs = lcsMatchIndices(prevBlocks, nextBlocks, canPairBlocks);
  const diffBlocks: BlockDiffItem[] = [];
  let prevIdx = 0;
  let nextIdx = 0;

  const pushMatchedBlockPair = (before: ArticleBlock, after: ArticleBlock, idxKey: string) => {
    if (before.type === 'checklist' && after.type === 'checklist') {
      const prevTitle = (before.title ?? 'Пошаговая инструкция').trim();
      const nextTitle = (after.title ?? 'Пошаговая инструкция').trim();
      const titleFieldDiff: ScalarFieldDiff<string> =
        prevTitle !== nextTitle
          ? { status: 'modified', before: prevTitle, after: nextTitle }
          : { status: 'unchanged', after: nextTitle };
      const stepDiffs = diffChecklistSteps(before.steps, after.steps);
      const hasChanges =
        titleFieldDiff.status !== 'unchanged' ||
        stepDiffs.some((s) => s.status !== 'unchanged');

      diffBlocks.push({
        key: `chk-${after.id}-${idxKey}`,
        status: 'checklist_diff',
        titleDiff: titleFieldDiff,
        steps: stepDiffs,
        hasChanges,
      });
      return;
    }

    if (areNonChecklistBlocksEqual(before, after)) {
      diffBlocks.push({
        key: `same-${after.id}-${idxKey}`,
        status: 'unchanged',
        block: after,
      });
    } else {
      diffBlocks.push({
        key: `mod-${after.id}-${idxKey}`,
        status: 'modified',
        blockType: after.type,
        before,
        after,
      });
    }
  };

  for (const [matchPrev, matchNext] of blockPairs) {
    while (prevIdx < matchPrev) {
      const blk = prevBlocks[prevIdx];
      diffBlocks.push({
        key: `rem-${blk.id}-${prevIdx}`,
        status: 'removed',
        block: blk,
      });
      prevIdx++;
    }
    while (nextIdx < matchNext) {
      const blk = nextBlocks[nextIdx];
      diffBlocks.push({
        key: `add-${blk.id}-${nextIdx}`,
        status: 'added',
        block: blk,
      });
      nextIdx++;
    }
    pushMatchedBlockPair(
      prevBlocks[matchPrev],
      nextBlocks[matchNext],
      `${matchPrev}-${matchNext}`
    );
    prevIdx++;
    nextIdx++;
  }

  while (prevIdx < prevBlocks.length) {
    const blk = prevBlocks[prevIdx];
    diffBlocks.push({
      key: `rem-${blk.id}-${prevIdx}`,
      status: 'removed',
      block: blk,
    });
    prevIdx++;
  }
  while (nextIdx < nextBlocks.length) {
    const blk = nextBlocks[nextIdx];
    diffBlocks.push({
      key: `add-${blk.id}-${nextIdx}`,
      status: 'added',
      block: blk,
    });
    nextIdx++;
  }

  // Tally stats
  let added = 0;
  let removed = 0;
  let modified = 0;

  if (membershipDiff.status === 'modified') modified++;
  if (titleDiff.status === 'modified') modified++;
  if (summaryDiff.status === 'added') added++;
  else if (summaryDiff.status === 'removed') removed++;
  else if (summaryDiff.status === 'modified') modified++;

  for (const kw of keywords) {
    if (kw.status === 'added') added++;
    else if (kw.status === 'removed') removed++;
  }

  for (const blk of diffBlocks) {
    if (blk.status === 'added') {
      added += blk.block.type === 'checklist' ? Math.max(1, blk.block.steps.length) : 1;
    } else if (blk.status === 'removed') {
      removed += blk.block.type === 'checklist' ? Math.max(1, blk.block.steps.length) : 1;
    } else if (blk.status === 'modified') {
      modified++;
    } else if (blk.status === 'checklist_diff') {
      if (blk.titleDiff.status === 'modified') modified++;
      for (const s of blk.steps) {
        if (s.status === 'added') added++;
        else if (s.status === 'removed') removed++;
        else if (s.status === 'modified') modified++;
      }
    }
  }

  return {
    isInitialVersion: false,
    comparedAgainstVersionNumber,
    membershipDiff,
    titleDiff,
    summaryDiff,
    keywords,
    blocks: diffBlocks,
    stats: { added, removed, modified },
  };
}
