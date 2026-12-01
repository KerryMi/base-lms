import { describe, expect, it } from 'vitest';
import { Article, CategoryInfo } from '../../types/knowledge';
import {
  buildCategoryPathLabel,
  buildIndentedCategoryOptions,
  buildRecursiveCategoryGroups,
  countTreeGroupArticles,
  findFolderExpansionKeys,
  getCategoryAncestorIds,
  getCategoryBreadcrumbChain,
  getCategoryDescendantIds,
  normalizeParentId,
} from '../categoryTree';
import { buildNavigationTree } from '../knowledgeSearch';

const categories: CategoryInfo[] = [
  { id: 'cat-root', clientId: 'all', name: 'Корневая', parentId: null },
  { id: 'cat-sub', clientId: 'all', name: 'Подпапка', parentId: 'cat-root' },
  { id: 'cat-leaf', clientId: 'all', name: 'Глубокая', parentId: 'cat-sub' },
  { id: 'cat-other', clientId: 'c1', name: 'Клиентская', parentId: null },
  { id: 'cat-other-sub', clientId: 'c1', name: 'Тарифы', parentId: 'cat-other' },
];

const sampleArticles: Article[] = [
  {
    id: 'art-root',
    title: 'Корневая статья',
    clientId: 'all',
    categoryId: 'cat-root',
    category: 'Корневая',
    summary: '',
    keywords: [],
    updatedAt: '01.11.2026',
    blocks: [],
  },
  {
    id: 'art-leaf',
    title: 'Глубокая статья',
    clientId: 'all',
    categoryId: 'cat-leaf',
    category: 'Глубокая',
    summary: '',
    keywords: [],
    updatedAt: '01.11.2026',
    blocks: [],
  },
];

describe('categoryTree utilities', () => {
  it('normalizes parentId values safely', () => {
    expect(normalizeParentId(null)).toBeNull();
    expect(normalizeParentId(undefined)).toBeNull();
    expect(normalizeParentId('   ')).toBeNull();
    expect(normalizeParentId('  cat-root  ')).toBe('cat-root');
  });

  it('builds recursive multi-level tree and counts nested articles', () => {
    const tree = buildNavigationTree(sampleArticles, 'c1', { all: [], c1: [] }, categories);
    expect(tree.generalGroups).toHaveLength(1);

    const rootNode = tree.generalGroups[0];
    expect(rootNode.id).toBe('cat-root');
    expect(rootNode.articles.map((a) => a.id)).toEqual(['art-root']);
    expect(countTreeGroupArticles(rootNode)).toBe(2);

    const subNode = rootNode.children?.[0];
    expect(subNode?.id).toBe('cat-sub');
    expect(subNode?.articles).toEqual([]);

    const leafNode = subNode?.children?.[0];
    expect(leafNode?.id).toBe('cat-leaf');
    expect(leafNode?.articles.map((a) => a.id)).toEqual(['art-leaf']);

    expect(tree.clientGroups[0]?.id).toBe('cat-other');
    expect(tree.clientGroups[0]?.children?.[0]?.id).toBe('cat-other-sub');
  });

  it('builds breadcrumb chains, ancestor IDs, descendant IDs, and path labels', () => {
    const chain = getCategoryBreadcrumbChain({
      categoryId: 'cat-leaf',
      clientId: 'all',
      categories,
    });
    expect(chain.map((c) => c.name)).toEqual(['Корневая', 'Подпапка', 'Глубокая']);

    expect(getCategoryAncestorIds('cat-leaf', categories)).toEqual([
      'cat-root',
      'cat-sub',
      'cat-leaf',
    ]);
    expect(getCategoryAncestorIds('missing', categories)).toEqual([]);

    expect(getCategoryDescendantIds('cat-root', categories)).toEqual([
      'cat-root',
      'cat-sub',
      'cat-leaf',
    ]);

    expect(buildCategoryPathLabel('cat-leaf', categories)).toBe(
      'Корневая / Подпапка / Глубокая'
    );
    expect(buildCategoryPathLabel(undefined, categories, 'Фоллбек')).toBe('Фоллбек');
  });

  it('protects against circular parent references without infinite loops', () => {
    const cyclic: CategoryInfo[] = [
      { id: 'c-a', clientId: 'all', name: 'A', parentId: 'c-b' },
      { id: 'c-b', clientId: 'all', name: 'B', parentId: 'c-a' },
    ];

    const groups = buildRecursiveCategoryGroups({
      articles: [],
      clientId: 'all',
      categories: cyclic,
    });
    expect(groups.length).toBeGreaterThan(0);

    const chain = getCategoryBreadcrumbChain({
      categoryId: 'c-a',
      clientId: 'all',
      categories: cyclic,
    });
    expect(chain.map((c) => c.id)).toEqual(['c-b', 'c-a']);

    const descendants = getCategoryDescendantIds('c-a', cyclic);
    expect(descendants).toEqual(['c-a', 'c-b']);
  });

  it('produces depth-first indented options and locates expansion keys for nested articles', () => {
    const options = buildIndentedCategoryOptions(categories, 'all', ['Доп']);
    expect(options.map((o) => o.fullPath)).toEqual([
      'Корневая',
      'Корневая / Подпапка',
      'Корневая / Подпапка / Глубокая',
      'Доп',
    ]);
    expect(options[2].depth).toBe(2);

    const tree = buildRecursiveCategoryGroups({
      articles: sampleArticles,
      clientId: 'all',
      categories,
    });
    const keys = findFolderExpansionKeys(tree, 'all', (g) =>
      g.articles.some((a) => a.id === 'art-leaf')
    );
    expect(keys).toEqual(['id:cat-root', 'id:cat-sub', 'id:cat-leaf']);
  });
});
