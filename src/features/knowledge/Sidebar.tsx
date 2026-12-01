import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  Home,
  LayoutList,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  Article,
  ClientId,
  ClientInfo,
  FolderLocation,
  NavigationTreeData,
  TreeCategoryGroup,
} from '../../types/knowledge';
import { countTreeGroupArticles, findFolderExpansionKeys } from '../../utils/categoryTree';
import { ClientSelector } from './ClientSelector';

interface SidebarProps {
  tree: NavigationTreeData;
  clients: ClientInfo[];
  selectedClientId: ClientId;
  selectedClientName: string;
  canEdit: boolean;
  activeArticleId: string | null;
  activeFolder: FolderLocation | null;
  isHomeActive: boolean;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
  onSelectClient: (clientId: ClientId) => void;
  onAddClient: () => void;
  onEditClient: (client: ClientInfo) => void;
  onDeleteClient: (client: ClientInfo) => void;
  onSelectArticle: (article: Article) => void;
  onSelectFolder: (location: FolderLocation) => void;
  onNavigateHome: () => void;
  onCreateFolder: (clientId: ClientId, folderName: string, parentId?: string | null) => void;
  onRenameFolder: (
    clientId: ClientId,
    oldName: string,
    newName: string,
    categoryId?: string
  ) => void;
  onDeleteFolder: (
    clientId: ClientId,
    folderName: string,
    articleCount: number,
    categoryId?: string
  ) => void;
  onCreateArticleInFolder: (
    clientId: ClientId,
    category: string,
    categoryId?: string
  ) => void;
}

interface CreatingFolderTarget {
  clientId: ClientId;
  parentId?: string | null;
  parentKey?: string;
}

function getFolderNodeKey(scopeClientId: ClientId, group: TreeCategoryGroup): string {
  return group.id ? `id:${group.id}` : `${scopeClientId}:${group.category}`;
}

export function Sidebar({
  tree,
  clients,
  selectedClientId,
  selectedClientName,
  canEdit,
  activeArticleId,
  activeFolder,
  isHomeActive,
  isMobileOpen = false,
  onCloseMobile,
  onSelectClient,
  onAddClient,
  onEditClient,
  onDeleteClient,
  onSelectArticle,
  onSelectFolder,
  onNavigateHome,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onCreateArticleInFolder,
}: SidebarProps) {
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(() => new Set());
  const [creatingTarget, setCreatingTarget] = useState<CreatingFolderTarget | null>(null);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const createInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  // Auto-expand the entire ancestor chain containing the active article or active folder view
  useEffect(() => {
    const keysToOpen: string[] = [];

    if (activeArticleId) {
      keysToOpen.push(
        ...findFolderExpansionKeys(tree.clientGroups, selectedClientId, (g) =>
          g.articles.some((a) => a.id === activeArticleId)
        )
      );
      keysToOpen.push(
        ...findFolderExpansionKeys(tree.generalGroups, 'all', (g) =>
          g.articles.some((a) => a.id === activeArticleId)
        )
      );
    }

    if (activeFolder) {
      const targetGroups =
        activeFolder.clientId === 'all' ? tree.generalGroups : tree.clientGroups;
      const scopeId = activeFolder.clientId;
      const folderPath = findFolderExpansionKeys(targetGroups, scopeId, (g) =>
        activeFolder.categoryId && g.id
          ? g.id === activeFolder.categoryId
          : g.category === activeFolder.category
      );
      if (folderPath.length > 0) {
        keysToOpen.push(...folderPath);
      } else {
        keysToOpen.push(
          activeFolder.categoryId
            ? `id:${activeFolder.categoryId}`
            : `${activeFolder.clientId}:${activeFolder.category}`
        );
      }
    }

    if (keysToOpen.length > 0) {
      setExpandedFolders((prev) => {
        if (keysToOpen.every((k) => prev.has(k))) return prev;
        const next = new Set(prev);
        for (const k of keysToOpen) next.add(k);
        return next;
      });
    }
  }, [activeArticleId, activeFolder, selectedClientId, tree]);

  useEffect(() => {
    if (creatingTarget !== null) {
      requestAnimationFrame(() => createInputRef.current?.focus());
    }
  }, [creatingTarget]);

  useEffect(() => {
    if (renamingKey !== null) {
      requestAnimationFrame(() => renameInputRef.current?.focus());
    }
  }, [renamingKey]);

  const toggleFolder = (key: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const handleStartCreateFolder = (scopeClientId: ClientId) => {
    setRenamingKey(null);
    setCreatingTarget({ clientId: scopeClientId });
    setNewFolderName('');
  };

  const handleStartCreateSubfolder = (
    scopeClientId: ClientId,
    parentKey: string,
    parentId?: string | null
  ) => {
    setRenamingKey(null);
    setCreatingTarget({ clientId: scopeClientId, parentId: parentId ?? null, parentKey });
    setNewFolderName('');
    setExpandedFolders((prev) => {
      if (prev.has(parentKey)) return prev;
      const next = new Set(prev);
      next.add(parentKey);
      return next;
    });
  };

  const handleSubmitCreateFolder = (e: FormEvent, target: CreatingFolderTarget) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (trimmed) {
      if (target.parentId) {
        onCreateFolder(target.clientId, trimmed, target.parentId);
      } else {
        onCreateFolder(target.clientId, trimmed);
      }
    }
    setCreatingTarget(null);
    setNewFolderName('');
  };

  const handleStartRename = (folderKey: string, category: string) => {
    setCreatingTarget(null);
    setRenamingKey(folderKey);
    setRenameValue(category);
  };

  const handleSubmitRename = (
    e: FormEvent,
    scopeClientId: ClientId,
    oldName: string,
    categoryId?: string
  ) => {
    e.preventDefault();
    const trimmed = renameValue.trim();
    if (trimmed && trimmed !== oldName) {
      if (categoryId) {
        onRenameFolder(scopeClientId, oldName, trimmed, categoryId);
      } else {
        onRenameFolder(scopeClientId, oldName, trimmed);
      }
    }
    setRenamingKey(null);
    setRenameValue('');
  };

  const renderInlineCreateForm = (target: CreatingFolderTarget, placeholder: string, ariaLabel: string) => (
    <form
      onSubmit={(e) => handleSubmitCreateFolder(e, target)}
      className="mb-1.5 flex items-center gap-1 rounded-lg border border-blue-500/70 bg-white px-2 py-1 shadow-xs dark:bg-slate-900"
    >
      <input
        ref={createInputRef}
        type="text"
        value={newFolderName}
        onChange={(e) => setNewFolderName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setCreatingTarget(null);
            setNewFolderName('');
          }
        }}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
      />
      <button
        type="submit"
        aria-label="Сохранить папку"
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/60"
      >
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => {
          setCreatingTarget(null);
          setNewFolderName('');
        }}
        aria-label="Отменить создание папки"
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </form>
  );

  const renderInlineRootCreateInput = (scopeClientId: ClientId) => {
    if (
      !creatingTarget ||
      creatingTarget.clientId !== scopeClientId ||
      creatingTarget.parentKey
    ) {
      return null;
    }
    return renderInlineCreateForm(
      creatingTarget,
      'Название папки...',
      'Название новой папки'
    );
  };

  const renderGroup = (scopeClientId: ClientId, group: TreeCategoryGroup, depth = 0) => {
    const folderKey = getFolderNodeKey(scopeClientId, group);
    const isCollapsed = !expandedFolders.has(folderKey);
    const isRenaming = renamingKey === folderKey;
    const isCreatingSubfolder =
      creatingTarget !== null && creatingTarget.parentKey === folderKey;
    const isFolderActive =
      activeFolder?.clientId === scopeClientId &&
      (activeFolder.categoryId && group.id
        ? activeFolder.categoryId === group.id
        : activeFolder.category === group.category);

    const childGroups = group.children ?? [];
    const totalArticleCount = countTreeGroupArticles(group);

    return (
      <div key={folderKey} className="space-y-0.5">
        {isRenaming ? (
          <form
            onSubmit={(e) =>
              handleSubmitRename(e, scopeClientId, group.category, group.id)
            }
            className="flex items-center gap-1 rounded-lg border border-blue-500/70 bg-white px-2 py-1 dark:bg-slate-900"
          >
            <input
              ref={renameInputRef}
              type="text"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setRenamingKey(null);
                  setRenameValue('');
                }
              }}
              aria-label={`Новое название папки ${group.category}`}
              className="min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-900 focus:outline-none dark:text-slate-100"
            />
            <button
              type="submit"
              aria-label="Подтвердить переименование"
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/60"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                setRenamingKey(null);
                setRenameValue('');
              }}
              aria-label="Отменить переименование"
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </form>
        ) : (
          <div
            className={`group/folder flex items-center justify-between gap-1 rounded-lg pr-1 transition-colors ${
              isFolderActive
                ? 'bg-blue-50/90 text-blue-800 dark:bg-blue-950/50 dark:text-blue-200'
                : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-200 dark:hover:bg-slate-800/70'
            }`}
          >
            <button
              type="button"
              onClick={() => toggleFolder(folderKey)}
              aria-expanded={!isCollapsed}
              className={`flex flex-1 min-w-0 items-center gap-2 px-2 py-1.5 text-left text-xs ${
                depth > 0 ? 'font-medium' : 'font-semibold'
              }`}
            >
              {isCollapsed ? (
                <Folder
                  className={`h-3.5 w-3.5 shrink-0 ${
                    depth > 0 ? 'text-slate-400/90' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
              ) : (
                <FolderOpen
                  className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0"
                  aria-hidden="true"
                />
              )}
              <span className="truncate">{group.category}</span>
            </button>

            <div className="flex items-center gap-0.5 shrink-0">
              <div className="hidden group-hover/folder:flex group-focus-within/folder:flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() =>
                    onSelectFolder({
                      clientId: scopeClientId,
                      category: group.category,
                      ...(group.id ? { categoryId: group.id } : {}),
                    })
                  }
                  aria-label={`Открыть список статей папки ${group.category}`}
                  title="Открыть список статей"
                  className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-white hover:text-blue-600 dark:hover:bg-slate-700 dark:hover:text-blue-400"
                >
                  <LayoutList className="h-3 w-3" aria-hidden="true" />
                </button>
                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        handleStartCreateSubfolder(scopeClientId, folderKey, group.id)
                      }
                      aria-label={`Создать подпапку в ${group.category}`}
                      title="Создать подпапку"
                      className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-white hover:text-blue-600 dark:hover:bg-slate-700 dark:hover:text-blue-400"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStartRename(folderKey, group.category)}
                      aria-label={`Переименовать папку ${group.category}`}
                      title="Переименовать"
                      className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-white hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-white"
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        group.id
                          ? onDeleteFolder(
                              scopeClientId,
                              group.category,
                              totalArticleCount,
                              group.id
                            )
                          : onDeleteFolder(scopeClientId, group.category, totalArticleCount)
                      }
                      aria-label={`Удалить папку ${group.category}`}
                      title="Удалить"
                      className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-white hover:text-red-600 dark:hover:bg-slate-700 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>

              <span className="group-hover/folder:hidden group-focus-within/folder:hidden text-[11px] font-normal text-slate-400 tabular-nums px-1">
                {totalArticleCount}
              </span>

              <button
                type="button"
                onClick={() => toggleFolder(folderKey)}
                aria-label={
                  isCollapsed
                    ? `Развернуть папку ${group.category}`
                    : `Свернуть папку ${group.category}`
                }
                className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-400"
              >
                {isCollapsed ? (
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        )}

        {!isCollapsed && (
          <div className="ml-3 border-l border-slate-200 pl-2.5 space-y-1 dark:border-slate-800">
            {canEdit &&
              isCreatingSubfolder &&
              creatingTarget &&
              renderInlineCreateForm(
                creatingTarget,
                'Название подпапки...',
                `Название подпапки в ${group.category}`
              )}

            {childGroups.length > 0 && (
              <div className="space-y-0.5">
                {childGroups.map((child) => renderGroup(scopeClientId, child, depth + 1))}
              </div>
            )}

            {(group.articles.length > 0 || childGroups.length === 0) && (
              <ul className="space-y-0.5">
                {group.articles.length === 0 ? (
                  <li>
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() =>
                          group.id
                            ? onCreateArticleInFolder(
                                scopeClientId,
                                group.category,
                                group.id
                              )
                            : onCreateArticleInFolder(scopeClientId, group.category)
                        }
                        className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-400 transition-colors hover:bg-slate-200/50 hover:text-blue-600 dark:text-slate-500 dark:hover:bg-slate-800/60 dark:hover:text-blue-400"
                      >
                        <Plus className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>Добавить статью</span>
                      </button>
                    ) : (
                      <span className="block px-2.5 py-1.5 text-xs text-slate-400 dark:text-slate-500">
                        Статей нет
                      </span>
                    )}
                  </li>
                ) : (
                  group.articles.map((article) => {
                    const isActive = article.id === activeArticleId;
                    return (
                      <li key={article.id}>
                        <button
                          type="button"
                          onClick={() => onSelectArticle(article)}
                          aria-current={isActive ? 'page' : undefined}
                          className={`flex w-full items-start gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] leading-snug transition-colors ${
                            isActive
                              ? 'bg-blue-50 font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                              : 'text-slate-600 hover:bg-slate-200/50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
                          }`}
                        >
                          <FileText
                            className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                              isActive
                                ? 'text-blue-600 dark:text-blue-400'
                                : 'text-slate-400'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="line-clamp-2">{article.title}</span>
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {isMobileOpen && (
        <div
          onClick={onCloseMobile}
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-slate-950/45 backdrop-blur-[1px] min-[860px]:hidden"
        />
      )}

      <aside
        aria-label="Навигация по базе знаний"
        className={`fixed inset-y-0 left-0 z-50 h-full min-h-0 w-72 max-w-[85vw] shrink-0 border-r border-slate-200 bg-slate-50 transition-transform duration-200 ease-out dark:border-slate-800 dark:bg-slate-950 min-[860px]:static min-[860px]:inset-auto min-[860px]:z-auto min-[860px]:w-60 min-[1201px]:w-72 min-[860px]:translate-x-0 min-[860px]:pointer-events-auto min-[860px]:shadow-none min-[860px]:bg-slate-50/70 min-[860px]:dark:bg-slate-900/40 ${
          isMobileOpen
            ? 'translate-x-0 shadow-2xl pointer-events-auto'
            : '-translate-x-full pointer-events-none'
        }`}
      >
        <nav
          aria-label="Навигация по базе знаний"
          className="flex h-full min-h-0 flex-col overflow-y-auto overscroll-contain px-3 pt-3 pb-24 md:pt-4 md:pb-16"
        >
          <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2.5 dark:border-slate-800 min-[860px]:hidden">
            <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Разделы и статьи
            </span>
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Закрыть меню навигации"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={onNavigateHome}
            className={`mb-2.5 flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium transition-colors ${
              isHomeActive
                ? 'bg-slate-200/80 text-slate-900 dark:bg-slate-800 dark:text-white'
                : 'text-slate-600 hover:bg-slate-200/50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
            }`}
          >
            <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Поиск и сценарии</span>
          </button>

          <div className="mb-4">
            <ClientSelector
              clients={clients}
              selectedClientId={selectedClientId}
              canEdit={canEdit}
              onSelectClient={onSelectClient}
              onAddClient={onAddClient}
              onEditClient={onEditClient}
              onDeleteClient={onDeleteClient}
            />
          </div>

          {selectedClientId !== 'all' && (
            <section className="mb-6" aria-labelledby="sidebar-client-heading">
              <div className="mb-2 flex items-start justify-between gap-2 px-2">
                <div className="min-w-0">
                  <h2
                    id="sidebar-client-heading"
                    className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400"
                  >
                    РЕГЛАМЕНТЫ КЛИЕНТА
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                    {selectedClientName}
                  </p>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => handleStartCreateFolder(selectedClientId)}
                    aria-label="Создать директорию клиента"
                    title="Создать папку"
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-blue-600 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              {canEdit && renderInlineRootCreateInput(selectedClientId)}

              <div className="space-y-1.5">
                {tree.clientGroups.length > 0 ? (
                  tree.clientGroups.map((group) => renderGroup(selectedClientId, group))
                ) : (
                  <p className="px-2 py-1 text-xs text-slate-400">
                    {canEdit
                      ? 'Директорий пока нет. Нажмите +, чтобы создать первую папку'
                      : 'Директорий пока нет'}
                  </p>
                )}
              </div>
            </section>
          )}

          <section aria-labelledby="sidebar-general-heading">
            <div className="mb-2 flex items-center justify-between gap-2 px-2">
              <h2
                id="sidebar-general-heading"
                className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
              >
                ОБЩИЕ РЕГЛАМЕНТЫ
              </h2>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => handleStartCreateFolder('all')}
                  aria-label="Создать общую директорию"
                  title="Создать папку"
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {canEdit && renderInlineRootCreateInput('all')}

            <div className="space-y-1.5">
              {tree.generalGroups.length > 0 ? (
                tree.generalGroups.map((group) => renderGroup('all', group))
              ) : (
                <p className="px-2 py-1 text-xs text-slate-400">
                  {canEdit
                    ? 'Директорий пока нет. Нажмите +, чтобы создать первую папку'
                    : 'Директорий пока нет'}
                </p>
              )}
            </div>
          </section>
        </nav>
      </aside>
    </>
  );
}
