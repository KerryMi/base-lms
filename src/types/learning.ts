import { ClientId } from './knowledge';

export type AppSection = 'knowledge' | 'learning';

export type CourseType = 'onboarding' | 'mandatory' | 'optional';

export type CourseVisibility = 'public' | 'assigned_only' | 'draft';

export type CourseAssignmentStatus = 'assigned' | 'in_progress' | 'completed';

export type EffectiveAssignmentStatus = CourseAssignmentStatus | 'overdue';

export interface SlideHotspot {
  id: string;
  x: number;
  y: number;
  title: string;
  description: string;
  articleId?: string;
  articleTitle?: string;
  required?: boolean;
}

export interface SlideNote {
  slideNumber: number;
  note?: string;
  articleId?: string;
  articleTitle?: string;
  hotspots?: SlideHotspot[];
}

export type QuizQuestionType = 'single' | 'multiple';

export interface QuizOption {
  id: string;
  text: string;
}

export interface QuizQuestion {
  id: string;
  text: string;
  type: QuizQuestionType;
  options: QuizOption[];
  correctOptionIds: string[];
  explanation?: string;
}

export interface Course {
  id: string;
  title: string;
  description: string;
  courseType: CourseType;
  clientId: ClientId; // 'all' means not bound to a specific client
  presentationUrl: string;
  totalSlides: number;
  slideNotes: SlideNote[];
  questions: QuizQuestion[];
  passingScore: number;
  visibility: CourseVisibility;
  createdAt?: string;
  updatedAt?: string;
}

export interface CourseAssignment {
  id: string;
  courseId: string;
  userId: string;
  deadline: string | null;
  status: CourseAssignmentStatus;
  currentSlide: number;
  bestScore: number | null;
  attemptsCount: number;
  completedAt: string | null;
  createdAt?: string;
}

export interface LearningCatalogItem {
  course: Course;
  assignment: CourseAssignment | null;
  effectiveStatus: EffectiveAssignmentStatus | null;
}
