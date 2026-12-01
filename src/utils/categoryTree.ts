import { Article, CategoryInfo, ClientId, TreeCategoryGroup } from '../types/knowledge';

export interface CategorySelectOption {
  id?: string;
  value: string;
  name: string;
  fullPath: string;
  indentedLabel: string;
  depth: number;
  parentId: string | null;
}

export function normalizeParentId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toCategoryLookupMap(
  categories: CategoryInfo[] | Map<string, CategoryInfo>
): Map<string, CategoryInfo> {
  if (categories instanceof Map) return categories;
  const map = new Map<string, CategoryInfo>();
  for (const cat of categories) {
    if (cat.id) map.set(cat.id, cat);
  }
  return map;
}

/**
 * Resolves the ancestor chain `[rootCategory, ..., leafCategory]` for a folder or article.
 * Protected against circular parent references via a visited Set.
 */
export function getCategoryBreadcrumbChain(params: {
  categoryId?: string;
  categoryName?: string;
  clientId: ClientId;
  categories: CategoryInfo[] | Map<string, CategoryInfo>;
}): CategoryInfo[] {
  const { categoryId, categoryName, clientId, categories } = params;
  const map = toCategoryLookupMap(categories);
  if (map.size === 0) return [];

  let current: CategoryInfo | undefined = categoryId ? map.get(categoryId) : undefined;
  if (!current && categoryName) {
    for (const candidate of map.values()) {
      if (candidate.clientId === clientId && candidate.name === categoryName) {
        current = candidate;
        break;
      }
    }
  }

  if (!current) return [];

  const chain: CategoryInfo[] = [];
  const visited = new Set<string>();

  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    chain.unshift(current);
    const nextParentId = normalizeParentId(current.parentId);
    if (!nextParentId) break;
    const parent = map.get(nextParentId);
    if (!parent || parent.clientId !== current.clientId) break;
    current = parent;
  }

  return chain;
}

/**
 * Returns the ordered array of category IDs from root down to `categoryId`.
 */
export function getCategoryAncestorIds(
  categoryId: string | undefined,
  categories: CategoryInfo[] | Map<string, CategoryInfo>
): string[] {
  if (!categoryId) return [];
  const map = toCategoryLookupMap(categories);
  const start = map.get(categoryId);
  if (!start) return [];
  return getCategoryBreadcrumbChain({
    categoryId: start.id,
    clientId: start.clientId,
    categories: map,
  }).map((c) => c.id);
}

/**
 * Returns `[rootCategoryId, ...allDescendantIds]` for cascading updates/deletes in UI state.
 */
export function getCategoryDescendantIds(
  rootCategoryId: string,
  categories: CategoryInfo[]
): string[] {
  const childrenByParent = new Map<string, CategoryInfo[]>();
  for (const cat of categories) {
    const pid = normalizeParentId(cat.parentId);
    if (!pid) continue;
    const list = childrenByParent.get(pid) ?? [];
    list.push(cat);
    childrenByParent.set(pid, list);
  }

  const result: string[] = [];
  const visited = new Set<string>();
  const stack: string[] = [rootCategoryId];

  while (stack.length > 0) {
    const currentId = stack.pop()!;
    if (visited.has(currentId)) continue;
    visited.add(currentId);
    result.push(currentId);

    const children = childrenByParent.get(currentId) ?? [];
    for (let i = children.length - 1; i >= 0; i -= 1) {
      if (!visited.has(children[i].id)) {
        stack.push(children[i].id);
      }
    }
  }

  return result;
}

/**
 * Formats full hierarchical folder path like "Корневая папка / Подпапка".
 */
export function buildCategoryPathLabel(
  categoryId: string | undefined,
  categories: CategoryInfo[] | Map<string, CategoryInfo>,
  fallbackName = ''
): string {
  const map = toCategoryLookupMap(categories);
  const target = categoryId ? map.get(categoryId) : undefined;
  if (!target) return fallbackName;

  const chain = getCategoryBreadcrumbChain({
    categoryId: target.id,
    clientId: target.clientId,
    categories: map,
  });
  return chain.length > 0 ? chain.map((c) => c.name).join(' / ') : fallbackName;
}

/**
 * Counts articles across a folder node and all of its nested subfolders.
 */
export function countTreeGroupArticles(group: TreeCategoryGroup): number {
  let total = group.articles.length;
  if (group.children) {
    for (const child of group.children) {
      total += countTreeGroupArticles(child);
    }
  }
  return total;
}

/**
 * Builds recursive category tree groups for a single client scope ('all' or client UUID),
 * preserving any legacy string-only folders or uncategorized articles.
 */
export function buildRecursiveCategoryGroups(params: {
  articles: Article[];
  clientId: ClientId;
  categories: CategoryInfo[];
  declaredFolders?: string[];
}): TreeCategoryGroup[] {
  const { articles, clientId, categories, declaredFolders } = params;
  const clientCategories = categories.filter((c) => c.clientId === clientId);

  if (clientCategories.length === 0) {
    const orderedCategories: string[] = [];
    const seen = new Set<string>();
    const pushCategory = (cat: string) => {
      if (cat && !seen.has(cat)) {
        seen.add(cat);
        orderedCategories.push(cat);
      }
    };

    if (declaredFolders !== undefined) {
      for (const cat of declaredFolders) pushCategory(cat);
    }
    for (const article of articles) {
      pushCategory(article.category);
    }

    const map = new Map<string, Article[]>();
    for (const cat of orderedCategories) map.set(cat, []);
    for (const article of articles) {
      const list = map.get(article.category) ?? [];
      list.push(article);
      map.set(article.category, list);
    }

    return orderedCategories
      .map((category) => ({
        category,
        articles: map.get(category) ?? [],
      }))
      .filter((group) => (declaredFolders ? true : group.articles.length > 0));
  }

  const byId = new Map<string, CategoryInfo>();
  const childrenByParent = new Map<string | null, CategoryInfo[]>();
  const rootByName = new Map<string, CategoryInfo>();

  for (const cat of clientCategories) {
    byId.set(cat.id, cat);
  }

  for (const cat of clientCategories) {
    const rawParent = normalizeParentId(cat.parentId);
    const effectiveParent =
      rawParent && rawParent !== cat.id && byId.has(rawParent) ? rawParent : null;
    const siblings = childrenByParent.get(effectiveParent) ?? [];
    siblings.push(cat);
    childrenByParent.set(effectiveParent, siblings);
    if (effectiveParent === null && !rootByName.has(cat.name)) {
      rootByName.set(cat.name, cat);
    }
  }

  const articlesByCategoryId = new Map<string, Article[]>();
  const fallbackArticlesByName = new Map<string, Article[]>();

  for (const article of articles) {
    if (article.categoryId && byId.has(article.categoryId)) {
      const list = articlesByCategoryId.get(article.categoryId) ?? [];
      list.push(article);
      articlesByCategoryId.set(article.categoryId, list);
      continue;
    }

    const matchedByName =
      rootByName.get(article.category) ??
      clientCategories.find((c) => c.name === article.category);
    if (matchedByName) {
      const list = articlesByCategoryId.get(matchedByName.id) ?? [];
      list.push(article);
      articlesByCategoryId.set(matchedByName.id, list);
    } else {
      const list = fallbackArticlesByName.get(article.category) ?? [];
      list.push(article);
      fallbackArticlesByName.set(article.category, list);
    }
  }

  const visited = new Set<string>();
  const buildNode = (cat: CategoryInfo): TreeCategoryGroup | null => {
    if (visited.has(cat.id)) return null;
    visited.add(cat.id);

    const rawChildren = childrenByParent.get(cat.id) ?? [];
    const childNodes = rawChildren
      .map((child) => buildNode(child))
      .filter((node): node is TreeCategoryGroup => node !== null);

    return {
      id: cat.id,
      parentId: normalizeParentId(cat.parentId),
      category: cat.name,
      articles: articlesByCategoryId.get(cat.id) ?? [],
      children: childNodes,
    };
  };

  const rootCategories = childrenByParent.get(null) ?? [];
  const treeGroups: TreeCategoryGroup[] = rootCategories
    .map((root) => buildNode(root))
    .filter((node): node is TreeCategoryGroup => node !== null);

  // Include any cycle remnants whose nodes weren't reached from roots
  for (const cat of clientCategories) {
    if (!visited.has(cat.id)) {
      const orphanNode = buildNode(cat);
      if (orphanNode) treeGroups.push(orphanNode);
    }
  }

  // Append any unmapped fallback folder names (e.g. 'Без категории')
  const knownNames = new Set(clientCategories.map((c) => c.name));
  const extraNames = new Set<string>();
  if (declaredFolders) {
    for (const folderName of declaredFolders) {
      if (folderName && !knownNames.has(folderName)) {
        extraNames.add(folderName);
      }
    }
  }
  for (const name of fallbackArticlesByName.keys()) {
    if (name) extraNames.add(name);
  }

  for (const extraName of extraNames) {
    treeGroups.push({
      category: extraName,
      articles: fallbackArticlesByName.get(extraName) ?? [],
      children: [],
    });
  }

  return treeGroups;
}

/**
 * Produces depth-first flattened folder options with full path and indentation labels
 * for ArticleEditor and Move Article modal selectors.
 */
export function buildIndentedCategoryOptions(
  categories: CategoryInfo[],
  clientId: ClientId,
  fallbackFolders: string[] = []
): CategorySelectOption[] {
  const clientCategories = categories.filter((c) => c.clientId === clientId);
  const byId = new Map<string, CategoryInfo>();
  const childrenByParent = new Map<string | null, CategoryInfo[]>();

  for (const cat of clientCategories) {
    byId.set(cat.id, cat);
  }

  for (const cat of clientCategories) {
    const rawParent = normalizeParentId(cat.parentId);
    const effectiveParent =
      rawParent && rawParent !== cat.id && byId.has(rawParent) ? rawParent : null;
    const list = childrenByParent.get(effectiveParent) ?? [];
    list.push(cat);
    childrenByParent.set(effectiveParent, list);
  }

  const options: CategorySelectOption[] = [];
  const visited = new Set<string>();

  const visit = (cat: CategoryInfo, depth: number, ancestorNames: string[]) => {
    if (visited.has(cat.id)) return;
    visited.add(cat.id);

    const pathSegments = [...ancestorNames, cat.name];
    const fullPath = pathSegments.join(' / ');
    const prefix = depth > 0 ? `${'  '.repeat(depth)}↳ ` : '';

    options.push({
      id: cat.id,
      value: cat.id,
      name: cat.name,
      fullPath,
      indentedLabel: `${prefix}${cat.name}`,
      depth,
      parentId: normalizeParentId(cat.parentId),
    });

    const children = childrenByParent.get(cat.id) ?? [];
    for (const child of children) {
      visit(child, depth + 1, pathSegments);
    }
  };

  for (const root of childrenByParent.get(null) ?? []) {
    visit(root, 0, []);
  }

  for (const cat of clientCategories) {
    if (!visited.has(cat.id)) {
      visit(cat, 0, []);
    }
  }

  const knownNames = new Set(clientCategories.map((c) => c.name));
  for (const folderName of fallbackFolders) {
    const clean = folderName.trim();
    if (!clean || knownNames.has(clean)) continue;
    knownNames.add(clean);
    options.push({
      value: clean,
      name: clean,
      fullPath: clean,
      indentedLabel: clean,
      depth: 0,
      parentId: null,
    });
  }

  return options;
}

/**
 * Finds the ancestor folder keys leading to an active article or folder inside a recursive tree.
 */
export function findFolderExpansionKeys(
  groups: TreeCategoryGroup[],
  scopeClientId: ClientId,
  predicate: (group: TreeCategoryGroup) => boolean
): string[] {
  const getKey = (group: TreeCategoryGroup) =>
    group.id ? `id:${group.id}` : `${scopeClientId}:${group.category}`;

  for (const group of groups) {
    const selfKey = getKey(group);
    if (predicate(group)) {
      return [selfKey];
    }
    if (group.children && group.children.length > 0) {
      const childPath = findFolderExpansionKeys(group.children, scopeClientId, predicate);
      if (childPath.length > 0) {
        return [selfKey, ...childPath];
      }
    }
  }

  return [];
}
