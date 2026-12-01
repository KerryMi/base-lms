/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User as SupabaseAuthUser } from '@supabase/supabase-js';
import { AlertCircle, Loader2, X } from 'lucide-react';
import { ArticleEditor } from './features/knowledge/ArticleEditor';
import { ArticleView } from './features/knowledge/ArticleView';
import { AuthScreen } from './features/auth/AuthScreen';
import { ForcePasswordChangeScreen } from './features/auth/ForcePasswordChangeScreen';
import { ClientModal } from './features/knowledge/ClientModal';
import { ConfirmModal } from './components/ConfirmModal';
import { FolderView } from './features/knowledge/FolderView';
import { Header } from './components/Header';
import { HomeSearchView } from './features/knowledge/HomeSearchView';
import { Sidebar } from './features/knowledge/Sidebar';
import { UsersPage } from './features/users/UsersPage';
import { VersionHistoryDrawer } from './features/knowledge/VersionHistoryDrawer';
import { LearningModule } from './features/learning/LearningModule';
import { supabase } from './lib/supabase';
import {
  checkHasOwner,
  fetchUserProfile,
  signOutUser,
} from './services/authService';
import {
  assignCourseToUsersInDb,
  createCourseInDb,
  deleteAssignmentInDb,
  deleteCourseInDb,
  fetchLearningBundle,
  resetAssignmentProgressInDb,
  submitAssignmentQuizResultInDb,
  updateAssignmentProgressInDb,
  updateCourseInDb,
} from './services/learningService';
import { sendCourseAssignedEmails } from './services/notificationService';
import { GENERAL_CLIENT_FALLBACK } from './services/supabaseMappers';
import {
  createArticleInDb,
  createCategoryInDb,
  createClientInDb,
  deleteArticleInDb,
  deleteCategoryInDb,
  deleteClientInDb,
  fetchArticleDetailsInDb,
  fetchKnowledgeBaseBundle,
  recordArticleViewInDb,
  renameCategoryInDb,
  restoreArticleVersionInDb,
  saveArticleRevisionInDb,
  updateClientInDb,
} from './services/knowledgeService';
import {
  AppUser,
  Article,
  ArticleVersion,
  CategoryInfo,
  ClientId,
  ClientInfo,
  FolderLocation,
  FoldersByClient,
} from './types/knowledge';
import { AppSection, Course, CourseAssignment } from './types/learning';
import {
  ArticleViewStats,
  getTopFrequentArticles,
  recordArticleView,
} from './utils/articleViews';
import {
  buildCategoryPathLabel,
  getCategoryDescendantIds,
} from './utils/categoryTree';
import {
  buildNavigationTree,
  getClientName,
  searchKnowledgeBase,
} from './utils/knowledgeSearch';
import {
  countIncompleteAssignedCourses,
  mergeCourseAssignmentInList,
} from './utils/learning';
import { translateError } from './utils/errorTranslator';

const CHECKLIST_STORAGE_KEY = 'base_checklist_v1';
const THEME_STORAGE_KEY = 'base_theme_v1';

type ViewState =
  | { type: 'home' }
  | { type: 'users' }
  | { type: 'folder'; location: FolderLocation }
  | { type: 'article'; articleId: string }
  | {
      type: 'editor';
      mode: 'create' | 'edit';
      articleId?: string;
      presetClientId?: ClientId;
      presetCategory?: string;
      presetCategoryId?: string;
      returnTo:
        | { type: 'home' }
        | { type: 'folder'; location: FolderLocation }
        | { type: 'article'; articleId: string };
    };

type PendingConfirm =
  | { kind: 'client'; client: ClientInfo; articleCount: number }
  | {
      kind: 'folder';
      clientId: ClientId;
      folderName: string;
      categoryId?: string;
      articleCount: number;
    }
  | { kind: 'article'; article: Article }
  | { kind: 'restore'; article: Article; version: ArticleVersion };

function loadInitialChecklist(): Record<string, boolean[]> {
  try {
    const raw = localStorage.getItem(CHECKLIST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, boolean[]>;
    if (parsed && typeof parsed === 'object') {
      return parsed;
    }
  } catch {
    // Fallback to empty progress
  }
  return {};
}

function loadInitialTheme(): boolean {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
  } catch {
    // Ignore storage errors
  }
  return false;
}

export default function App() {
  const [authStatus, setAuthStatus] = useState<
    'loading' | 'unauthenticated' | 'authenticated'
  >('loading');
  const [hasOwner, setHasOwner] = useState<boolean>(true);
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [articleLoading, setArticleLoading] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);

  const [clients, setClients] = useState<ClientInfo[]>([GENERAL_CLIENT_FALLBACK]);
  const [foldersByClient, setFoldersByClient] = useState<FoldersByClient>({ all: [] });
  const [categoryById, setCategoryById] = useState<Map<string, CategoryInfo>>(() => new Map());
  const [articles, setArticles] = useState<Article[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<ClientId>('all');
  const [activeSection, setActiveSection] = useState<AppSection>('knowledge');
  const [view, setView] = useState<ViewState>({ type: 'home' });
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseAssignments, setCourseAssignments] = useState<CourseAssignment[]>([]);
  const [learningProfiles, setLearningProfiles] = useState<AppUser[]>([]);
  const [learningLoading, setLearningLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocusTrigger, setSearchFocusTrigger] = useState(0);
  const [checklistProgress, setChecklistProgress] =
    useState<Record<string, boolean[]>>(loadInitialChecklist);
  const [articleViewStats, setArticleViewStats] = useState<ArticleViewStats>({
    userId: '',
    counts: {},
    lastViewedAt: {},
  });
  const [isDark, setIsDark] = useState<boolean>(loadInitialTheme);

  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientInfo | null>(null);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);

  const mainScrollRef = useRef<HTMLElement>(null);
  const activeSessionLoadRef = useRef<string | null>(null);

  const isOwner = currentUser?.role === 'owner';
  const canEdit = currentUser?.role === 'owner' || currentUser?.role === 'editor';

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    try {
      localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(checklistProgress));
    } catch {
      // Ignore storage errors
    }
  }, [checklistProgress]);

  useEffect(() => {
    if (!mobileSidebarOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileSidebarOpen]);

  const loadWorkspaceForUser = useCallback(async (authUser: SupabaseAuthUser) => {
    if (activeSessionLoadRef.current === authUser.id) return;
    activeSessionLoadRef.current = authUser.id;
    setDataLoading(true);
    setDbError(null);

    try {
      const [profile, bundle] = await Promise.all([
        fetchUserProfile(
          authUser.id,
          authUser.email,
          authUser.user_metadata as Record<string, unknown> | undefined
        ),
        fetchKnowledgeBaseBundle(authUser.id),
      ]);

      setCurrentUser(profile);
      setClients(bundle.clients);
      setFoldersByClient(bundle.foldersByClient);
      setCategoryById(bundle.categoryById);
      setArticles(bundle.articles);
      setArticleViewStats(bundle.articleViewStats);
      setAuthStatus('authenticated');

      setLearningLoading(true);
      try {
        const canManageLearning =
          profile.role === 'owner' || profile.role === 'editor';
        const learningBundle = await fetchLearningBundle(
          profile.id,
          canManageLearning
        );
        setCourses(learningBundle.courses);
        setCourseAssignments(learningBundle.assignments);
        setLearningProfiles(learningBundle.profiles);
      } catch (learningErr) {
        console.error('[Learning] Initial load failed:', learningErr);
      } finally {
        setLearningLoading(false);
      }
    } catch (err) {
      setDbError(translateError(err));
      setAuthStatus('authenticated');
    } finally {
      setDataLoading(false);
    }
  }, []);

  const loadUnauthenticatedState = useCallback(async () => {
    activeSessionLoadRef.current = null;
    setCurrentUser(null);
    setClients([GENERAL_CLIENT_FALLBACK]);
    setFoldersByClient({ all: [] });
    setCategoryById(new Map());
    setArticles([]);
    setCourses([]);
    setCourseAssignments([]);
    setLearningProfiles([]);
    setActiveSection('knowledge');
    setArticleViewStats({ userId: '', counts: {}, lastViewedAt: {} });
    setView({ type: 'home' });
    setClientModalOpen(false);
    setHistoryDrawerOpen(false);
    setPendingConfirm(null);

    try {
      const ownerExists = await checkHasOwner();
      setHasOwner(ownerExists);
    } catch {
      setHasOwner(true);
    } finally {
      setAuthStatus('unauthenticated');
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    const bootstrapAuth = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (!mounted) return;
        if (data.session?.user) {
          await loadWorkspaceForUser(data.session.user);
        } else {
          await loadUnauthenticatedState();
        }
      } catch {
        if (mounted) {
          await loadUnauthenticatedState();
        }
      }
    };

    void bootstrapAuth();

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (!mounted) return;
        if (event === 'SIGNED_OUT' || !session?.user) {
          void loadUnauthenticatedState();
        } else if (
          event === 'SIGNED_IN' ||
          event === 'TOKEN_REFRESHED' ||
          event === 'USER_UPDATED'
        ) {
          if (activeSessionLoadRef.current !== session.user.id) {
            void loadWorkspaceForUser(session.user);
          }
        }
      }
    );

    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, [loadWorkspaceForUser, loadUnauthenticatedState]);

  const scrollMainToTop = () => {
    mainScrollRef.current?.scrollTo({ top: 0, behavior: 'instant' });
  };

  const registerCategoriesInMap = useCallback((cats: Array<CategoryInfo | null | undefined>) => {
    const valid = cats.filter((c): c is CategoryInfo => Boolean(c && c.id));
    if (valid.length === 0) return;
    setCategoryById((prev) => {
      const next = new Map(prev);
      for (const cat of valid) {
        next.set(cat.id, cat);
      }
      return next;
    });
  }, []);

  const findCategoryId = useCallback(
    (cid: ClientId, name: string): string | undefined => {
      for (const cat of categoryById.values()) {
        if (cat.clientId === cid && cat.name === name) {
          return cat.id;
        }
      }
      return undefined;
    },
    [categoryById]
  );

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) ?? clients[0] ?? GENERAL_CLIENT_FALLBACK,
    [clients, selectedClientId]
  );

  const categories = useMemo(
    () => Array.from(categoryById.values()),
    [categoryById]
  );

  const navigationTree = useMemo(
    () => buildNavigationTree(articles, selectedClientId, foldersByClient, categories),
    [articles, selectedClientId, foldersByClient, categories]
  );

  const activeArticle = useMemo(() => {
    if (view.type !== 'article') return null;
    return articles.find((a) => a.id === view.articleId) ?? null;
  }, [articles, view]);

  const editorInitialArticle = useMemo(() => {
    if (view.type !== 'editor' || view.mode !== 'edit' || !view.articleId) return null;
    return articles.find((a) => a.id === view.articleId) ?? null;
  }, [articles, view]);

  const searchResult = useMemo(
    () => searchKnowledgeBase(searchQuery, selectedClientId, articles, clients),
    [searchQuery, selectedClientId, articles, clients]
  );

  const topFrequentArticles = useMemo(
    () => getTopFrequentArticles(articles, selectedClientId, articleViewStats, 3),
    [articles, selectedClientId, articleViewStats]
  );

  const loadArticleDetailsIfNeeded = useCallback(
    async (article: Article) => {
      if (article.blocksLoaded !== false && article.versionsLoaded !== false) {
        return;
      }
      setArticleLoading(true);
      setDbError(null);
      try {
        const detailed = await fetchArticleDetailsInDb(article.id, categoryById);
        if (detailed) {
          setArticles((prev) =>
            prev.map((item) => (item.id === article.id ? detailed : item))
          );
        }
      } catch (err) {
        setDbError(translateError(err));
      } finally {
        setArticleLoading(false);
      }
    },
    [categoryById]
  );

  const handleSignOut = async () => {
    try {
      await signOutUser();
    } catch (err) {
      setDbError(translateError(err));
    }
  };

  // Navigation handlers
  const handleSelectClient = (nextClientId: ClientId) => {
    setSelectedClientId(nextClientId);
    setHistoryDrawerOpen(false);
    setMobileSidebarOpen(false);
    if (
      view.type === 'article' &&
      activeArticle &&
      activeArticle.clientId !== 'all' &&
      activeArticle.clientId !== nextClientId
    ) {
      setView({ type: 'home' });
    } else if (
      view.type === 'folder' &&
      view.location.clientId !== 'all' &&
      view.location.clientId !== nextClientId
    ) {
      setView({ type: 'home' });
    }
  };

  const handleSelectArticle = (article: Article) => {
    setHistoryDrawerOpen(false);
    setMobileSidebarOpen(false);
    if (currentUser) {
      const nextCount = (articleViewStats.counts[article.id] ?? 0) + 1;
      setArticleViewStats((prev) => recordArticleView(prev, article.id));
      void recordArticleViewInDb(currentUser.id, article.id, nextCount);
    }
    if (article.clientId !== 'all' && selectedClientId !== article.clientId) {
      setSelectedClientId(article.clientId);
    }
    setView({ type: 'article', articleId: article.id });
    scrollMainToTop();
    void loadArticleDetailsIfNeeded(article);
  };

  const handleNavigateHome = () => {
    setHistoryDrawerOpen(false);
    setMobileSidebarOpen(false);
    setActiveSection('knowledge');
    setView({ type: 'home' });
    scrollMainToTop();
  };

  const handleOpenUsersPage = () => {
    if (!isOwner) return;
    setHistoryDrawerOpen(false);
    setMobileSidebarOpen(false);
    setActiveSection('knowledge');
    setView({ type: 'users' });
    scrollMainToTop();
  };

  const handleSelectSection = (section: AppSection) => {
    setHistoryDrawerOpen(false);
    setMobileSidebarOpen(false);
    setActiveSection(section);
    if (section === 'learning' && view.type === 'users') {
      setView({ type: 'home' });
    }
    scrollMainToTop();
  };

  const handleOpenKnowledgeArticleFromCourse = (articleId: string) => {
    const target = articles.find((a) => a.id === articleId);
    setActiveSection('knowledge');
    if (target) {
      handleSelectArticle(target);
    } else {
      setDbError('Связанная статья не найдена в базе знаний.');
      setView({ type: 'home' });
      scrollMainToTop();
    }
  };

  const handleGlobalSearchChange = (nextQuery: string) => {
    setSearchQuery(nextQuery);
    if (view.type !== 'home') {
      setHistoryDrawerOpen(false);
      setView({ type: 'home' });
      setSearchFocusTrigger((prev) => prev + 1);
      scrollMainToTop();
    }
  };

  const handleNavigateClientOverview = (clientId: ClientId) => {
    setHistoryDrawerOpen(false);
    setMobileSidebarOpen(false);
    setSelectedClientId(clientId);
    setView({ type: 'home' });
    scrollMainToTop();
  };

  const handleNavigateFolder = (location: FolderLocation) => {
    setHistoryDrawerOpen(false);
    setMobileSidebarOpen(false);
    if (location.clientId !== 'all' && selectedClientId !== location.clientId) {
      setSelectedClientId(location.clientId);
    }
    setView({ type: 'folder', location });
    scrollMainToTop();
  };

  // Checklist progress handlers
  const handleToggleChecklistStep = (
    progressKey: string,
    stepIndex: number,
    totalSteps: number
  ) => {
    setChecklistProgress((prev) => {
      const existing = prev[progressKey] ?? [];
      const nextSteps = Array.from({ length: totalSteps }, (_, idx) =>
        idx === stepIndex ? !existing[idx] : Boolean(existing[idx])
      );
      return {
        ...prev,
        [progressKey]: nextSteps,
      };
    });
  };

  const handleResetChecklist = (progressKey: string) => {
    setChecklistProgress((prev) => {
      const next = { ...prev };
      delete next[progressKey];
      return next;
    });
  };

  // Client CRUD
  const handleOpenAddClient = () => {
    if (!canEdit) return;
    setEditingClient(null);
    setClientModalOpen(true);
  };

  const handleOpenEditClient = (client: ClientInfo) => {
    if (!canEdit) return;
    setEditingClient(client);
    setClientModalOpen(true);
  };

  const handleSaveClient = async (data: Omit<ClientInfo, 'id'>, existingId?: string) => {
    if (!canEdit) return;
    setDbError(null);
    try {
      if (existingId) {
        const updated: ClientInfo = { ...data, id: existingId };
        await updateClientInDb(updated);
        setClients((prev) => prev.map((c) => (c.id === existingId ? updated : c)));
        return;
      }

      const { client: created, createdCategories } = await createClientInDb(data);
      registerCategoriesInMap(createdCategories);

      setClients((prev) => [...prev, created]);
      setFoldersByClient((prev) => ({
        ...prev,
        [created.id]: createdCategories.map((c) => c.name),
      }));
      setSelectedClientId(created.id);
      setView({ type: 'home' });
    } catch (err) {
      setDbError(translateError(err));
      scrollMainToTop();
    }
  };

  const handleRequestDeleteClient = (client: ClientInfo) => {
    if (!canEdit || client.id === 'all') return;
    const count = articles.filter((a) => a.clientId === client.id).length;
    setPendingConfirm({ kind: 'client', client, articleCount: count });
  };

  const executeDeleteClient = async (
    client: ClientInfo,
    moveArticlesToGeneral: boolean
  ) => {
    if (!canEdit) return;
    setDbError(null);
    const movedCategories = Array.from(
      new Set(articles.filter((a) => a.clientId === client.id).map((a) => a.category))
    );

    try {
      const { createdGeneralCategories } = await deleteClientInDb(
        client.id,
        moveArticlesToGeneral,
        movedCategories
      );
      registerCategoriesInMap(createdGeneralCategories);

      const generalCatIdByName = new Map(
        createdGeneralCategories.map((cat) => [cat.name, cat.id])
      );

      if (moveArticlesToGeneral) {
        setArticles((prev) =>
          prev.map((a) =>
            a.clientId === client.id
              ? {
                  ...a,
                  clientId: 'all',
                  categoryId: generalCatIdByName.get(a.category) ?? a.categoryId,
                }
              : a
          )
        );
        setFoldersByClient((prev) => {
          const currentAll = prev.all ?? [];
          const merged = Array.from(new Set([...currentAll, ...movedCategories]));
          const next: FoldersByClient = { ...prev, all: merged };
          delete next[client.id];
          return next;
        });
      } else {
        setArticles((prev) => prev.filter((a) => a.clientId !== client.id));
        setFoldersByClient((prev) => {
          const next = { ...prev };
          delete next[client.id];
          return next;
        });
      }

      setClients((prev) => prev.filter((c) => c.id !== client.id));
      if (selectedClientId === client.id) {
        setSelectedClientId('all');
      }
      if (
        (view.type === 'folder' && view.location.clientId === client.id) ||
        (view.type === 'article' && activeArticle?.clientId === client.id) ||
        (view.type === 'editor' && editorInitialArticle?.clientId === client.id)
      ) {
        setView({ type: 'home' });
      }
    } catch (err) {
      setDbError(translateError(err));
      scrollMainToTop();
    }
  };

  // Folder CRUD
  const handleCreateFolder = async (
    clientId: ClientId,
    folderName: string,
    parentId?: string | null
  ): Promise<CategoryInfo | null> => {
    if (!canEdit) return null;
    const clean = folderName.trim();
    if (!clean) return null;
    setDbError(null);
    try {
      const created = await createCategoryInDb(clientId, clean, parentId);
      registerCategoriesInMap([created]);
      setFoldersByClient((prev) => {
        const existing = prev[clientId] ?? [];
        if (existing.includes(clean)) return prev;
        return {
          ...prev,
          [clientId]: [...existing, clean],
        };
      });
      return created;
    } catch (err) {
      setDbError(translateError(err));
      scrollMainToTop();
      return null;
    }
  };

  const handleRenameFolder = async (
    clientId: ClientId,
    oldName: string,
    newName: string,
    categoryId?: string
  ) => {
    if (!canEdit) return;
    const clean = newName.trim();
    if (!clean || clean === oldName) return;
    setDbError(null);

    const catId = categoryId ?? findCategoryId(clientId, oldName);
    const existingCat = catId ? categoryById.get(catId) : undefined;

    try {
      await renameCategoryInDb(clientId, oldName, clean, catId);

      if (catId) {
        registerCategoriesInMap([
          {
            id: catId,
            clientId,
            parentId: existingCat?.parentId ?? null,
            name: clean,
          },
        ]);
      }

      setFoldersByClient((prev) => {
        const updatedNames = Array.from(categoryById.values())
          .filter((c) => c.clientId === clientId)
          .map((c) => (c.id === catId ? clean : c.name));
        if (updatedNames.length > 0) {
          return {
            ...prev,
            [clientId]: Array.from(new Set(updatedNames)),
          };
        }
        const existing = prev[clientId] ?? [];
        const nextList = Array.from(
          new Set(existing.map((f) => (f === oldName ? clean : f)))
        );
        return {
          ...prev,
          [clientId]: nextList,
        };
      });

      setArticles((prev) =>
        prev.map((a) => {
          const matchesTarget =
            catId && a.categoryId
              ? a.categoryId === catId
              : a.clientId === clientId && a.category === oldName;
          return matchesTarget ? { ...a, category: clean } : a;
        })
      );

      if (
        view.type === 'folder' &&
        view.location.clientId === clientId &&
        (catId && view.location.categoryId
          ? view.location.categoryId === catId
          : view.location.category === oldName)
      ) {
        setView({
          type: 'folder',
          location: {
            clientId,
            category: clean,
            ...(catId ? { categoryId: catId } : {}),
          },
        });
      }
    } catch (err) {
      setDbError(translateError(err));
      scrollMainToTop();
    }
  };

  const handleRequestDeleteFolder = (
    clientId: ClientId,
    folderName: string,
    articleCount: number,
    categoryId?: string
  ) => {
    if (!canEdit) return;
    setPendingConfirm({
      kind: 'folder',
      clientId,
      folderName,
      categoryId,
      articleCount,
    });
  };

  const executeDeleteFolder = async (
    clientId: ClientId,
    folderName: string,
    moveArticlesToUncategorized: boolean,
    categoryId?: string
  ) => {
    if (!canEdit) return;
    setDbError(null);
    const fallbackCategory = 'Без категории';
    const catId = categoryId ?? findCategoryId(clientId, folderName);
    const descendantIds = catId ? getCategoryDescendantIds(catId, categories) : [];
    const descendantSet = new Set(descendantIds);

    const matchesDeletedSubtree = (a: Article) =>
      a.clientId === clientId &&
      (a.categoryId && descendantSet.size > 0
        ? descendantSet.has(a.categoryId)
        : a.category === folderName);

    const hasArticlesInFolder = articles.some(matchesDeletedSubtree);

    try {
      const { fallbackCategory: createdFallback } = await deleteCategoryInDb(
        clientId,
        folderName,
        moveArticlesToUncategorized,
        hasArticlesInFolder,
        catId,
        descendantIds
      );

      setCategoryById((prev) => {
        const next = new Map(prev);
        for (const delId of descendantIds) {
          next.delete(delId);
        }
        if (createdFallback?.id) {
          next.set(createdFallback.id, createdFallback);
        }
        return next;
      });

      const remainingCategoryNames = Array.from(
        new Set(
          categories
            .filter((c) => c.clientId === clientId && !descendantSet.has(c.id))
            .map((c) => c.name)
        )
      );

      if (moveArticlesToUncategorized) {
        setArticles((prev) =>
          prev.map((a) =>
            matchesDeletedSubtree(a)
              ? {
                  ...a,
                  category: fallbackCategory,
                  categoryId: createdFallback?.id ?? a.categoryId,
                }
              : a
          )
        );

        setFoldersByClient((prev) => {
          const base =
            remainingCategoryNames.length > 0
              ? remainingCategoryNames
              : (prev[clientId] ?? []).filter((f) => f !== folderName);
          if (hasArticlesInFolder && !base.includes(fallbackCategory)) {
            base.push(fallbackCategory);
          }
          return {
            ...prev,
            [clientId]: base,
          };
        });
      } else {
        setArticles((prev) => prev.filter((a) => !matchesDeletedSubtree(a)));
        setFoldersByClient((prev) => ({
          ...prev,
          [clientId]:
            remainingCategoryNames.length > 0 || descendantSet.size > 0
              ? remainingCategoryNames
              : (prev[clientId] ?? []).filter((f) => f !== folderName),
        }));
      }

      if (
        view.type === 'folder' &&
        view.location.clientId === clientId &&
        (view.location.categoryId && descendantSet.size > 0
          ? descendantSet.has(view.location.categoryId)
          : view.location.category === folderName)
      ) {
        setView({ type: 'home' });
      } else if (
        view.type === 'article' &&
        activeArticle &&
        matchesDeletedSubtree(activeArticle) &&
        !moveArticlesToUncategorized
      ) {
        setView({ type: 'home' });
      }
    } catch (err) {
      setDbError(translateError(err));
      scrollMainToTop();
    }
  };

  // Article Editor & CRUD
  const getCurrentReturnTarget = ():
    | { type: 'home' }
    | { type: 'folder'; location: FolderLocation }
    | { type: 'article'; articleId: string } => {
    if (view.type === 'article') return { type: 'article', articleId: view.articleId };
    if (view.type === 'folder') return { type: 'folder', location: view.location };
    if (view.type === 'editor') return view.returnTo;
    return { type: 'home' };
  };

  const handleOpenNewArticle = (
    presetClientId?: ClientId,
    presetCategory?: string,
    presetCategoryId?: string
  ) => {
    if (!canEdit) return;
    setHistoryDrawerOpen(false);
    setMobileSidebarOpen(false);
    const returnTo = getCurrentReturnTarget();
    setView({
      type: 'editor',
      mode: 'create',
      presetClientId: presetClientId ?? selectedClientId,
      presetCategory,
      presetCategoryId,
      returnTo,
    });
    scrollMainToTop();
  };

  const handleOpenEditArticle = (article: Article) => {
    if (!canEdit) return;
    setHistoryDrawerOpen(false);
    setView({
      type: 'editor',
      mode: 'edit',
      articleId: article.id,
      returnTo: { type: 'article', articleId: article.id },
    });
    scrollMainToTop();
    void loadArticleDetailsIfNeeded(article);
  };

  const handleSaveArticle = async (
    articleData: Omit<Article, 'id' | 'updatedAt'>,
    existingId?: string,
    editComment?: string
  ) => {
    if (!canEdit || !currentUser) return;
    setDbError(null);

    try {
      setFoldersByClient((prev) => {
        const current = prev[articleData.clientId] ?? [];
        if (current.includes(articleData.category)) return prev;
        return {
          ...prev,
          [articleData.clientId]: [...current, articleData.category],
        };
      });

      if (existingId) {
        const existingArticle = articles.find((a) => a.id === existingId);
        if (!existingArticle) return;

        const { article: updatedArticle, resolvedCategory } =
          await saveArticleRevisionInDb(existingArticle, articleData, {
            authorUsername: currentUser.username,
            comment: editComment,
            categoryById,
          });

        registerCategoriesInMap([resolvedCategory]);
        setArticles((prev) =>
          prev.map((a) => (a.id === existingId ? updatedArticle : a))
        );
        if (articleData.clientId !== 'all') {
          setSelectedClientId(articleData.clientId);
        }
        setView({ type: 'article', articleId: existingId });
        scrollMainToTop();
        return;
      }

      const { article: created, resolvedCategory } = await createArticleInDb(
        articleData,
        currentUser.username
      );
      registerCategoriesInMap([resolvedCategory]);
      setArticles((prev) => [created, ...prev]);
      if (created.clientId !== 'all') {
        setSelectedClientId(created.clientId);
      }
      setView({ type: 'article', articleId: created.id });
      scrollMainToTop();
    } catch (err) {
      setDbError(translateError(err));
      scrollMainToTop();
    }
  };

  const handleMoveArticle = async (
    articleId: string,
    nextClientId: ClientId,
    nextCategory: string,
    nextCategoryId?: string
  ) => {
    if (!canEdit || !currentUser) return;
    const existingArticle = articles.find((a) => a.id === articleId);
    if (!existingArticle) return;
    setDbError(null);

    const targetScope =
      nextClientId === 'all' ? 'Общие регламенты' : getClientName(nextClientId, clients);
    const targetFolderPath = buildCategoryPathLabel(
      nextCategoryId,
      categoryById,
      nextCategory
    );

    try {
      const detailedSource =
        existingArticle.blocksLoaded === false || existingArticle.versionsLoaded === false
          ? (await fetchArticleDetailsInDb(existingArticle.id, categoryById)) ?? existingArticle
          : existingArticle;

      const { article: updated, resolvedCategory } = await saveArticleRevisionInDb(
        detailedSource,
        {
          title: detailedSource.title,
          clientId: nextClientId,
          category: nextCategory,
          ...(nextCategoryId ? { categoryId: nextCategoryId } : {}),
          summary: detailedSource.summary,
          blocks: detailedSource.blocks,
          keywords: detailedSource.keywords,
        },
        {
          authorUsername: currentUser.username,
          comment: `Перенесено в: ${targetScope} / ${targetFolderPath}`,
          categoryById,
        }
      );

      registerCategoriesInMap([resolvedCategory]);
      setFoldersByClient((prev) => {
        const current = prev[nextClientId] ?? [];
        if (current.includes(nextCategory)) return prev;
        return {
          ...prev,
          [nextClientId]: [...current, nextCategory],
        };
      });

      setArticles((prev) => prev.map((a) => (a.id === articleId ? updated : a)));

      if (nextClientId !== 'all') {
        setSelectedClientId(nextClientId);
      }
    } catch (err) {
      setDbError(translateError(err));
      scrollMainToTop();
    }
  };

  const handleRequestRestoreVersion = (version: ArticleVersion) => {
    if (!canEdit || !activeArticle) return;
    setPendingConfirm({
      kind: 'restore',
      article: activeArticle,
      version,
    });
  };

  const executeRestoreVersion = async (article: Article, version: ArticleVersion) => {
    if (!canEdit || !currentUser) return;
    setDbError(null);

    try {
      const { article: restored, resolvedCategory } = await restoreArticleVersionInDb(
        article,
        version,
        currentUser.username,
        categoryById
      );

      registerCategoriesInMap([resolvedCategory]);
      setFoldersByClient((prev) => {
        const current = prev[version.snapshot.clientId] ?? [];
        if (current.includes(version.snapshot.category)) return prev;
        return {
          ...prev,
          [version.snapshot.clientId]: [...current, version.snapshot.category],
        };
      });

      setArticles((prev) => prev.map((a) => (a.id === article.id ? restored : a)));

      if (version.snapshot.clientId !== 'all') {
        setSelectedClientId(version.snapshot.clientId);
      }
      setHistoryDrawerOpen(false);
      scrollMainToTop();
    } catch (err) {
      setDbError(translateError(err));
      scrollMainToTop();
    }
  };

  const handleRequestDeleteArticle = (article: Article) => {
    if (!canEdit) return;
    setPendingConfirm({ kind: 'article', article });
  };

  const executeDeleteArticle = async (article: Article) => {
    if (!canEdit) return;
    setDbError(null);
    try {
      await deleteArticleInDb(article.id);
      setArticles((prev) => prev.filter((a) => a.id !== article.id));
      setHistoryDrawerOpen(false);
      setView({ type: 'home' });
      scrollMainToTop();
    } catch (err) {
      setDbError(translateError(err));
      scrollMainToTop();
    }
  };

  // Learning CRUD handlers
  const handleCreateCourse = async (
    courseData: Omit<Course, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<Course> => {
    setDbError(null);
    const created = await createCourseInDb(courseData, currentUser?.id);
    setCourses((prev) => [created, ...prev]);
    return created;
  };

  const handleUpdateCourse = async (course: Course): Promise<Course> => {
    setDbError(null);
    const updated = await updateCourseInDb(course);
    setCourses((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    return updated;
  };

  const handleDeleteCourse = async (courseId: string): Promise<void> => {
    setDbError(null);
    try {
      await deleteCourseInDb(courseId);
      setCourses((prev) => prev.filter((c) => c.id !== courseId));
      setCourseAssignments((prev) => prev.filter((a) => a.courseId !== courseId));
    } catch (err) {
      setDbError(translateError(err));
      scrollMainToTop();
    }
  };

  const handleAssignCourse = async (params: {
    courseId: string;
    userIds: string[];
    deadline: string | null;
  }): Promise<void> => {
    setDbError(null);
    try {
      const savedList = await assignCourseToUsersInDb({
        courseId: params.courseId,
        userIds: params.userIds,
        deadline: params.deadline,
        existingAssignments: courseAssignments,
        assignedByUserId: currentUser?.id,
      });
      setCourseAssignments((prev) => {
        const byId = new Map(prev.map((item) => [item.id, item]));
        for (const item of savedList) {
          byId.set(item.id, item);
        }
        return Array.from(byId.values());
      });

      const targetCourse = courses.find((c) => c.id === params.courseId);
      const userIdSet = new Set(params.userIds);
      const recipients = learningProfiles.filter((profile) =>
        userIdSet.has(profile.id)
      );
      if (targetCourse && recipients.length > 0) {
        await sendCourseAssignedEmails({
          courseTitle: targetCourse.title,
          deadline: params.deadline,
          recipients,
        });
      }
    } catch (err) {
      setDbError(translateError(err));
      scrollMainToTop();
    }
  };

  const handleUpdateAssignmentProgress = async (params: {
    courseId: string;
    assignment: CourseAssignment | null;
    nextSlide: number;
    completeCourse?: boolean;
  }): Promise<void> => {
    if (!currentUser) return;
    try {
      const updated = await updateAssignmentProgressInDb({
        courseId: params.courseId,
        userId: currentUser.id,
        existingAssignment: params.assignment,
        nextSlide: params.nextSlide,
        completeCourse: params.completeCourse,
      });
      setCourseAssignments((prev) => mergeCourseAssignmentInList(prev, updated));
    } catch (err) {
      setDbError(translateError(err));
    }
  };

  const handleSubmitAssignmentQuiz = async (params: {
    courseId: string;
    assignment: CourseAssignment | null;
    result: { scorePercent: number; passed: boolean; totalSlides: number };
  }): Promise<void> => {
    if (!currentUser) return;
    setDbError(null);
    try {
      const updated = await submitAssignmentQuizResultInDb({
        courseId: params.courseId,
        userId: currentUser.id,
        existingAssignment: params.assignment,
        scorePercent: params.result.scorePercent,
        passed: params.result.passed,
        totalSlides: params.result.totalSlides,
      });
      setCourseAssignments((prev) => mergeCourseAssignmentInList(prev, updated));
    } catch (err) {
      setDbError(translateError(err));
      scrollMainToTop();
    }
  };

  const handleResetAssignmentProgress = async (
    assignmentId: string
  ): Promise<void> => {
    setDbError(null);
    try {
      const updated = await resetAssignmentProgressInDb(assignmentId);
      setCourseAssignments((prev) =>
        prev.map((a) => {
          if (a.id !== assignmentId) return a;
          return (
            updated ?? {
              ...a,
              status: 'assigned',
              currentSlide: 1,
              bestScore: null,
              attemptsCount: 0,
              completedAt: null,
            }
          );
        })
      );
    } catch (err) {
      setDbError(translateError(err));
      scrollMainToTop();
    }
  };

  const handleDeleteAssignment = async (assignmentId: string): Promise<void> => {
    setDbError(null);
    try {
      await deleteAssignmentInDb(assignmentId);
      setCourseAssignments((prev) => prev.filter((a) => a.id !== assignmentId));
    } catch (err) {
      setDbError(translateError(err));
      scrollMainToTop();
    }
  };

  if (authStatus === 'loading') {
    return (
      <div className="h-[100dvh] w-screen overflow-hidden flex flex-col items-center justify-center gap-3 bg-white text-slate-600 dark:bg-slate-950 dark:text-slate-300">
        <Loader2 className="h-6 w-6 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
        <p className="text-sm font-medium">Подключение к базе знаний...</p>
      </div>
    );
  }

  if (authStatus === 'unauthenticated' || !currentUser) {
    return (
      <AuthScreen
        hasOwner={hasOwner}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onAuthSuccess={() => {
          void supabase.auth.getSession().then(({ data }) => {
            if (data.session?.user) {
              void loadWorkspaceForUser(data.session.user);
            }
          });
        }}
      />
    );
  }

  if (currentUser.mustChangePassword) {
    return (
      <ForcePasswordChangeScreen
        currentUser={currentUser}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onSignOut={() => void handleSignOut()}
        onPasswordChanged={() => {
          setCurrentUser((prev) =>
            prev ? { ...prev, mustChangePassword: false } : prev
          );
        }}
      />
    );
  }

  const showArticleLoadingSpinner =
    articleLoading &&
    ((view.type === 'article' && activeArticle?.blocksLoaded === false) ||
      (view.type === 'editor' &&
        view.mode === 'edit' &&
        editorInitialArticle?.blocksLoaded === false));

  const incompleteCoursesCount = countIncompleteAssignedCourses(
    courseAssignments,
    courses,
    currentUser.id
  );

  return (
    <div className="h-[100dvh] w-screen overflow-hidden flex flex-col bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Header
        currentUser={currentUser}
        activeSection={activeSection}
        onSelectSection={handleSelectSection}
        incompleteCoursesCount={incompleteCoursesCount}
        isUsersPageActive={activeSection === 'knowledge' && view.type === 'users'}
        onOpenUsersPage={handleOpenUsersPage}
        onSignOut={() => void handleSignOut()}
        onNavigateHome={handleNavigateHome}
        onOpenNewArticle={() => handleOpenNewArticle()}
        showMenuButton={activeSection === 'knowledge'}
        isSidebarOpen={mobileSidebarOpen}
        onToggleSidebar={() => setMobileSidebarOpen((prev) => !prev)}
        showQuickSearch={
          activeSection === 'knowledge' &&
          view.type !== 'home' &&
          view.type !== 'editor' &&
          view.type !== 'users'
        }
        searchQuery={searchQuery}
        onGlobalSearchChange={handleGlobalSearchChange}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
      />

      <div className="flex-1 min-h-0 flex overflow-hidden">
        {activeSection === 'knowledge' && (
          <Sidebar
            tree={navigationTree}
            clients={clients}
            selectedClientId={selectedClientId}
            selectedClientName={getClientName(selectedClientId, clients)}
            canEdit={canEdit}
            activeArticleId={view.type === 'article' ? view.articleId : null}
            activeFolder={view.type === 'folder' ? view.location : null}
            isHomeActive={view.type === 'home'}
            isMobileOpen={mobileSidebarOpen}
            onCloseMobile={() => setMobileSidebarOpen(false)}
            onSelectClient={handleSelectClient}
            onAddClient={handleOpenAddClient}
            onEditClient={handleOpenEditClient}
            onDeleteClient={handleRequestDeleteClient}
            onSelectArticle={handleSelectArticle}
            onSelectFolder={handleNavigateFolder}
            onNavigateHome={handleNavigateHome}
            onCreateFolder={(cid, name, parentId) =>
              void handleCreateFolder(cid, name, parentId)
            }
            onRenameFolder={(cid, oldName, newName, categoryId) =>
              void handleRenameFolder(cid, oldName, newName, categoryId)
            }
            onDeleteFolder={handleRequestDeleteFolder}
            onCreateArticleInFolder={(cid, cat, catId) =>
              handleOpenNewArticle(cid, cat, catId)
            }
          />
        )}

        <main ref={mainScrollRef} className="flex-1 min-w-0 min-h-0 h-full overflow-y-auto overscroll-contain">
          {dbError && (
            <div className="mx-auto mt-4 max-w-5xl px-4 md:px-6 xl:px-10">
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{dbError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setDbError(null)}
                  aria-label="Скрыть ошибку"
                  className="rounded p-1 hover:bg-red-100 dark:hover:bg-red-900/50"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {dataLoading || showArticleLoadingSpinner ? (
            <div className="flex h-64 items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>
                {showArticleLoadingSpinner
                  ? 'Загрузка содержимого статьи...'
                  : 'Загрузка регламентов из Supabase...'}
              </span>
            </div>
          ) : activeSection === 'learning' ? (
            <LearningModule
              currentUser={currentUser}
              canManage={canEdit}
              clients={clients}
              articles={articles}
              courses={courses}
              assignments={courseAssignments}
              profiles={learningProfiles}
              loading={learningLoading}
              onCreateCourse={handleCreateCourse}
              onUpdateCourse={handleUpdateCourse}
              onDeleteCourse={handleDeleteCourse}
              onAssignCourse={handleAssignCourse}
              onUpdateProgress={handleUpdateAssignmentProgress}
              onSubmitQuiz={handleSubmitAssignmentQuiz}
              onResetAssignmentProgress={handleResetAssignmentProgress}
              onDeleteAssignment={handleDeleteAssignment}
              onOpenKnowledgeArticle={handleOpenKnowledgeArticleFromCourse}
            />
          ) : view.type === 'users' && isOwner ? (
            <UsersPage
              currentUserId={currentUser.id}
              onNavigateHome={handleNavigateHome}
              onProfilesUpdated={setLearningProfiles}
            />
          ) : view.type === 'editor' ? (
            <ArticleEditor
              mode={view.mode}
              initialArticle={editorInitialArticle}
              defaultClientId={view.presetClientId ?? selectedClientId}
              defaultCategory={view.presetCategory}
              defaultCategoryId={view.presetCategoryId}
              clients={clients}
              foldersByClient={foldersByClient}
              categories={categories}
              authorUsername={currentUser.username}
              onCreateFolder={(cid, name, parentId) =>
                handleCreateFolder(cid, name, parentId)
              }
              onSave={(data, id, comment) => void handleSaveArticle(data, id, comment)}
              onCancel={() => {
                setView(view.returnTo);
                scrollMainToTop();
              }}
              onRequestDelete={handleRequestDeleteArticle}
            />
          ) : view.type === 'article' && activeArticle ? (
            <ArticleView
              article={activeArticle}
              clients={clients}
              foldersByClient={foldersByClient}
              categories={categories}
              canEdit={canEdit}
              checklistProgress={checklistProgress}
              onToggleStep={handleToggleChecklistStep}
              onResetSteps={handleResetChecklist}
              onNavigateHome={handleNavigateHome}
              onNavigateClient={handleNavigateClientOverview}
              onNavigateFolder={handleNavigateFolder}
              onEditArticle={handleOpenEditArticle}
              onOpenHistory={() => setHistoryDrawerOpen(true)}
              onMoveArticle={(id, cid, cat, catId) =>
                void handleMoveArticle(id, cid, cat, catId)
              }
            />
          ) : view.type === 'folder' ? (
            <FolderView
              clientId={view.location.clientId}
              category={view.location.category}
              categoryId={view.location.categoryId}
              categories={categories}
              clients={clients}
              articles={articles}
              canEdit={canEdit}
              onSelectArticle={handleSelectArticle}
              onSelectFolder={handleNavigateFolder}
              onNavigateHome={handleNavigateHome}
              onNavigateClient={handleNavigateClientOverview}
              onCreateArticleInFolder={(cid, cat, catId) =>
                handleOpenNewArticle(cid, cat, catId)
              }
            />
          ) : (
            <HomeSearchView
              query={searchQuery}
              onQueryChange={setSearchQuery}
              focusTrigger={searchFocusTrigger}
              clients={clients}
              selectedClient={selectedClient}
              selectedClientId={selectedClientId}
              searchResult={searchResult}
              topFrequentArticles={topFrequentArticles}
              scenarios={[]}
              articles={articles}
              canEdit={canEdit}
              onSelectArticle={handleSelectArticle}
              onOpenNewArticle={() => handleOpenNewArticle()}
            />
          )}
        </main>
      </div>

      {canEdit && view.type === 'article' && activeArticle && (
        <VersionHistoryDrawer
          isOpen={historyDrawerOpen}
          article={activeArticle}
          clients={clients}
          onClose={() => setHistoryDrawerOpen(false)}
          onRequestRestore={handleRequestRestoreVersion}
        />
      )}

      <ClientModal
        isOpen={clientModalOpen}
        initialClient={editingClient}
        onClose={() => setClientModalOpen(false)}
        onSave={(data, id) => void handleSaveClient(data, id)}
      />

      <ConfirmModal
        isOpen={pendingConfirm !== null}
        danger={pendingConfirm?.kind !== 'restore'}
        iconTone={pendingConfirm?.kind === 'restore' ? 'primary' : 'danger'}
        title={
          pendingConfirm?.kind === 'client'
            ? `Удалить клиента «${pendingConfirm.client.name}»?`
            : pendingConfirm?.kind === 'folder'
            ? `Удалить директорию «${pendingConfirm.folderName}»?`
            : pendingConfirm?.kind === 'article'
            ? `Удалить статью «${pendingConfirm.article.title}»?`
            : pendingConfirm?.kind === 'restore'
            ? `Восстановить версию v${pendingConfirm.version.versionNumber}?`
            : ''
        }
        description={
          pendingConfirm?.kind === 'client'
            ? pendingConfirm.articleCount > 0
              ? `У клиента найдено статей: ${pendingConfirm.articleCount}. Выберите, перенести ли их в «Общие регламенты» или удалить.`
              : 'Профиль клиента и его пустые папки будут удалены.'
            : pendingConfirm?.kind === 'folder'
            ? pendingConfirm.articleCount > 0
              ? `В папке находится статей: ${pendingConfirm.articleCount}. Вы можете сохранить их в папке «Без категории» или удалить вместе с директорией.`
              : 'Пустая папка будет удалена из дерева навигации.'
            : pendingConfirm?.kind === 'article'
            ? 'Статья будет удалена без возможности восстановления.'
            : pendingConfirm?.kind === 'restore'
            ? `Содержимое статьи «${pendingConfirm.article.title}» будет возвращено к состоянию от ${pendingConfirm.version.savedAt}. Текущая редакция автоматически сохранится в истории версий.`
            : ''
        }
        checkboxLabel={
          pendingConfirm?.kind === 'client' && pendingConfirm.articleCount > 0
            ? 'Перенести статьи клиента в «Общие регламенты»'
            : pendingConfirm?.kind === 'folder' && pendingConfirm.articleCount > 0
            ? 'Перенести статьи в папку «Без категории»'
            : undefined
        }
        defaultCheckboxChecked={true}
        confirmLabel={pendingConfirm?.kind === 'restore' ? 'Восстановить' : 'Удалить'}
        onClose={() => setPendingConfirm(null)}
        onConfirm={(checked) => {
          if (!pendingConfirm) return;
          if (pendingConfirm.kind === 'client') {
            void executeDeleteClient(pendingConfirm.client, checked);
          } else if (pendingConfirm.kind === 'folder') {
            void executeDeleteFolder(
              pendingConfirm.clientId,
              pendingConfirm.folderName,
              checked,
              pendingConfirm.categoryId
            );
          } else if (pendingConfirm.kind === 'article') {
            void executeDeleteArticle(pendingConfirm.article);
          } else if (pendingConfirm.kind === 'restore') {
            void executeRestoreVersion(pendingConfirm.article, pendingConfirm.version);
          }
        }}
      />
    </div>
  );
}
