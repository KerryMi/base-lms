export type ClientId = string;

export type CategoryName = string;

export type UserRole = 'owner' | 'editor' | 'reader';

export interface AppUser {
  id: string;
  email: string;
  username: string;
  displayName: string;
  role: UserRole;
  mustChangePassword?: boolean;
  createdAt?: string;
}

export interface ClientInfo {
  id: ClientId;
  name: string;
  shortDesc: string;
}

export type WarningTone = 'red' | 'amber' | 'blue';
export type CalloutKind = 'note' | 'escalation';

export interface ChecklistStep {
  id: string;
  text: string;
  imageUrl?: string;
  imageCaption?: string;
}

export type ArticleBlock =
  | {
      id: string;
      type: 'text';
      heading?: string;
      content: string;
    }
  | {
      id: string;
      type: 'warning';
      title?: string;
      tone: WarningTone;
      content: string;
    }
  | {
      id: string;
      type: 'checklist';
      title?: string;
      steps: ChecklistStep[];
    }
  | {
      id: string;
      type: 'reply_template';
      title?: string;
      content: string;
    }
  | {
      id: string;
      type: 'callout';
      kind: CalloutKind;
      title?: string;
      content: string;
    }
  | {
      id: string;
      type: 'image';
      title?: string;
      imageUrl: string;
      caption?: string;
    };

export interface ArticleSnapshot {
  title: string;
  clientId: ClientId;
  category: CategoryName;
  summary: string;
  blocks: ArticleBlock[];
  keywords: string[];
}

export interface ArticleVersion {
  id: string;
  versionNumber: number;
  savedAt: string;
  author: string;
  comment?: string;
  snapshot: ArticleSnapshot;
}

export interface Article {
  id: string;
  title: string;
  clientId: ClientId;
  categoryId?: string;
  category: CategoryName;
  summary: string;
  blocks: ArticleBlock[];
  blocksLoaded?: boolean;
  versionsLoaded?: boolean;
  // Versioning metadata
  versionNumber?: number;
  lastEditedAt?: string;
  lastEditedBy?: string;
  lastEditComment?: string;
  versions?: ArticleVersion[];
  // Optional legacy fields kept for backward-compatible migration
  clientWarning?: string;
  checklistSteps?: string[];
  replyTemplate?: string;
  escalationRules?: string;
  updatedAt: string;
  keywords: string[];
}

export interface CategoryInfo {
  id: string;
  clientId: ClientId;
  name: string;
  parentId?: string | null;
}

export type Category = CategoryInfo;

export interface QuickScenario {
  id: string;
  title: string;
  subtitle: string;
  category: CategoryName;
  targetGeneralId: string;
  clientOverrides?: Record<string, string>;
}

export interface TreeCategoryGroup {
  id?: string;
  parentId?: string | null;
  category: CategoryName;
  articles: Article[];
  children?: TreeCategoryGroup[];
}

export interface NavigationTreeData {
  generalGroups: TreeCategoryGroup[];
  clientGroups: TreeCategoryGroup[];
}

export interface SearchMatch {
  article: Article;
  snippet: string;
  matchedTerms: string[];
  matchSourceLabel: string;
  score: number;
}

export interface SearchResult {
  query: string;
  matches: SearchMatch[];
}

export type FoldersByClient = Record<ClientId, string[]>;

export interface FolderLocation {
  clientId: ClientId;
  category: string;
  categoryId?: string;
}
