import {
  Course,
  CourseAssignment,
  CourseAssignmentStatus,
  CourseType,
  CourseVisibility,
  QuizOption,
  QuizQuestion,
  SlideHotspot,
  SlideNote,
} from '../types/learning';
import { toValidUuidOrNull } from './supabaseHelpers';
import { fromDbClientId, toDbClientId } from './supabaseMappers';

export function normalizeCourseType(raw: unknown): CourseType {
  if (raw === 'onboarding' || raw === 'mandatory' || raw === 'optional') {
    return raw;
  }
  return 'mandatory';
}

export function normalizeCourseVisibility(
  rawVisibility: unknown,
  rawIsPublished?: unknown
): CourseVisibility {
  if (
    rawVisibility === 'public' ||
    rawVisibility === 'assigned_only' ||
    rawVisibility === 'draft'
  ) {
    return rawVisibility;
  }
  if (rawIsPublished === true) {
    return 'assigned_only';
  }
  if (rawIsPublished === false) {
    return 'draft';
  }
  return 'public';
}

export function normalizeAssignmentStatus(raw: unknown): CourseAssignmentStatus {
  if (raw === 'assigned' || raw === 'in_progress' || raw === 'completed') {
    return raw;
  }
  return 'assigned';
}

function clampPercentCoord(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 50;
  const clamped = Math.max(0, Math.min(100, num));
  return Math.round(clamped * 10) / 10;
}

export function normalizeSlideHotspots(raw: unknown, slideNumber: number): SlideHotspot[] {
  if (!Array.isArray(raw)) return [];
  const out: SlideHotspot[] = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : `hs-${slideNumber}-${idx + 1}`;
    const title = typeof obj.title === 'string' ? obj.title : '';
    const description =
      typeof obj.description === 'string'
        ? obj.description
        : typeof obj.text === 'string'
        ? obj.text
        : '';
    const articleId =
      typeof obj.articleId === 'string' && obj.articleId.trim()
        ? obj.articleId.trim()
        : typeof obj.article_id === 'string' && obj.article_id.trim()
        ? obj.article_id.trim()
        : undefined;
    const articleTitle =
      typeof obj.articleTitle === 'string' && obj.articleTitle.trim()
        ? obj.articleTitle.trim()
        : typeof obj.article_title === 'string' && obj.article_title.trim()
        ? obj.article_title.trim()
        : undefined;
    out.push({
      id,
      x: clampPercentCoord(obj.x),
      y: clampPercentCoord(obj.y),
      title,
      description,
      articleId,
      articleTitle,
      required: Boolean(obj.required),
    });
  });
  return out;
}

export function normalizeSlideNotes(raw: unknown): SlideNote[] {
  if (Array.isArray(raw)) {
    const out: SlideNote[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const slideNumber = Number(obj.slideNumber ?? obj.slide_number ?? obj.slide ?? 0);
      if (!Number.isFinite(slideNumber) || slideNumber < 1) continue;
      const note = typeof obj.note === 'string' ? obj.note : undefined;
      const articleId =
        typeof obj.articleId === 'string' && obj.articleId.trim()
          ? obj.articleId.trim()
          : typeof obj.article_id === 'string' && obj.article_id.trim()
          ? obj.article_id.trim()
          : undefined;
      const articleTitle =
        typeof obj.articleTitle === 'string' && obj.articleTitle.trim()
          ? obj.articleTitle.trim()
          : typeof obj.article_title === 'string' && obj.article_title.trim()
          ? obj.article_title.trim()
          : undefined;
      const hotspots = normalizeSlideHotspots(obj.hotspots, slideNumber);
      out.push({
        slideNumber,
        note,
        articleId,
        articleTitle,
        ...(hotspots.length > 0 ? { hotspots } : {}),
      });
    }
    return out.sort((a, b) => a.slideNumber - b.slideNumber);
  }

  if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>;
    const out: SlideNote[] = [];
    for (const [key, value] of Object.entries(record)) {
      const slideNumber = Number(key);
      if (!Number.isFinite(slideNumber) || slideNumber < 1) continue;
      if (typeof value === 'string') {
        out.push({ slideNumber, note: value });
      } else if (value && typeof value === 'object') {
        const obj = value as Record<string, unknown>;
        const hotspots = normalizeSlideHotspots(obj.hotspots, slideNumber);
        out.push({
          slideNumber,
          note: typeof obj.note === 'string' ? obj.note : undefined,
          articleId: typeof obj.articleId === 'string' ? obj.articleId : undefined,
          articleTitle: typeof obj.articleTitle === 'string' ? obj.articleTitle : undefined,
          ...(hotspots.length > 0 ? { hotspots } : {}),
        });
      }
    }
    return out.sort((a, b) => a.slideNumber - b.slideNumber);
  }

  return [];
}

export function normalizeQuizQuestions(raw: unknown): QuizQuestion[] {
  if (!Array.isArray(raw)) return [];
  const out: QuizQuestion[] = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const id =
      typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `q-${idx + 1}`;
    const text = typeof obj.text === 'string' ? obj.text : '';
    const type = obj.type === 'multiple' ? 'multiple' : 'single';
    const rawOptions = Array.isArray(obj.options) ? obj.options : [];
    const options: QuizOption[] = rawOptions
      .map((opt, optIdx) => {
        if (typeof opt === 'string') {
          return { id: `${id}-opt-${optIdx + 1}`, text: opt };
        }
        if (opt && typeof opt === 'object') {
          const o = opt as Record<string, unknown>;
          return {
            id:
              typeof o.id === 'string' && o.id.trim()
                ? o.id.trim()
                : `${id}-opt-${optIdx + 1}`,
            text: typeof o.text === 'string' ? o.text : '',
          };
        }
        return null;
      })
      .filter((o): o is QuizOption => o !== null);

    const rawCorrect = Array.isArray(obj.correctOptionIds)
      ? obj.correctOptionIds
      : Array.isArray(obj.correct_option_ids)
      ? obj.correct_option_ids
      : [];
    const correctOptionIds = rawCorrect.filter((idVal): idVal is string => typeof idVal === 'string');

    out.push({
      id,
      text,
      type,
      options,
      correctOptionIds,
      explanation: typeof obj.explanation === 'string' ? obj.explanation : undefined,
    });
  });
  return out;
}

export function mapCourseRow(row: Record<string, unknown>): Course {
  return {
    id: String(row.id ?? ''),
    title: typeof row.title === 'string' ? row.title : 'Без названия',
    description: typeof row.description === 'string' ? row.description : '',
    courseType: normalizeCourseType(row.course_type ?? row.courseType ?? row.type),
    clientId: fromDbClientId(row.client_id ?? row.clientId),
    presentationUrl:
      typeof row.presentation_url === 'string'
        ? row.presentation_url
        : typeof row.presentationUrl === 'string'
        ? row.presentationUrl
        : '',
    totalSlides: Math.max(1, Number(row.total_slides ?? row.totalSlides ?? 1) || 1),
    slideNotes: normalizeSlideNotes(row.slide_notes ?? row.slideNotes),
    questions: normalizeQuizQuestions(row.questions),
    passingScore: Math.min(
      100,
      Math.max(1, Number(row.passing_score ?? row.passingScore ?? 80) || 80)
    ),
    visibility: normalizeCourseVisibility(
      row.visibility,
      row.is_published ?? row.isPublished
    ),
    createdAt: typeof row.created_at === 'string' ? row.created_at : undefined,
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : undefined,
  };
}

export { isValidUuid, toValidUuidOrNull } from './supabaseHelpers';

export function buildCoursePayload(
  course: Omit<Course, 'id' | 'createdAt' | 'updatedAt'>,
  options?: { id?: string; createdByUserId?: string }
): Record<string, unknown> {
  const nowIso = new Date().toISOString();
  const safeId = toValidUuidOrNull(options?.id);
  const safeClientId = toValidUuidOrNull(toDbClientId(course.clientId));
  const safeCreatedBy = toValidUuidOrNull(options?.createdByUserId);

  const payload: Record<string, unknown> = {
    title: course.title.trim() || 'Новый курс',
    description: course.description.trim(),
    course_type: course.courseType,
    client_id: safeClientId,
    presentation_url: course.presentationUrl.trim(),
    total_slides: Math.max(1, Math.round(course.totalSlides || 1)),
    slide_notes: course.slideNotes,
    questions: course.questions,
    passing_score: Math.min(100, Math.max(1, Math.round(course.passingScore || 80))),
    visibility: course.visibility,
    is_published: course.visibility !== 'draft',
    updated_at: nowIso,
  };
  if (safeId) {
    payload.id = safeId;
  }
  if (safeCreatedBy) {
    payload.created_by = safeCreatedBy;
  }
  return payload;
}

export function buildCourseAssignmentInsertPayload(params: {
  id: string;
  courseId: string;
  userId: string;
  deadline: string | null;
  assignedByUserId?: string | null;
  nowIso?: string;
}): Record<string, unknown> {
  const safeId = toValidUuidOrNull(params.id);
  const safeCourseId = toValidUuidOrNull(params.courseId);
  const safeUserId = toValidUuidOrNull(params.userId);
  const safeAssignedBy = toValidUuidOrNull(params.assignedByUserId);

  if (!safeId || !safeCourseId || !safeUserId) {
    throw new Error('Некорректный идентификатор курса или сотрудника');
  }

  const timestamp = params.nowIso ?? new Date().toISOString();
  const payload: Record<string, unknown> = {
    id: safeId,
    course_id: safeCourseId,
    user_id: safeUserId,
    deadline: params.deadline,
    status: 'assigned',
    current_slide: 1,
    best_score: null,
    attempts_count: 0,
    completed_at: null,
    created_at: timestamp,
    updated_at: timestamp,
  };

  if (safeAssignedBy) {
    payload.assigned_by = safeAssignedBy;
  }

  return payload;
}

export function buildAssignmentProgressUpsertPayload(params: {
  id: string;
  courseId: string;
  userId: string;
  existingAssignment: CourseAssignment | null;
  nextSlide: number;
  completeCourse?: boolean;
  nowIso?: string;
}): Record<string, unknown> {
  const safeId = toValidUuidOrNull(params.existingAssignment?.id) ?? toValidUuidOrNull(params.id);
  const safeCourseId = toValidUuidOrNull(params.courseId);
  const safeUserId = toValidUuidOrNull(params.userId);

  if (!safeId || !safeCourseId || !safeUserId) {
    throw new Error('Некорректный идентификатор курса или сотрудника');
  }

  const timestamp = params.nowIso ?? new Date().toISOString();
  const prev = params.existingAssignment;
  const nextStatus: CourseAssignmentStatus = params.completeCourse
    ? 'completed'
    : prev?.status === 'completed'
    ? 'completed'
    : 'in_progress';
  const nextCompletedAt =
    nextStatus === 'completed' ? prev?.completedAt ?? timestamp : prev?.completedAt ?? null;
  const nextBestScore =
    params.completeCourse && (prev?.bestScore ?? null) === null
      ? 100
      : prev?.bestScore ?? null;
  const nextSlide = Math.max(1, prev?.currentSlide ?? 1, Math.round(params.nextSlide || 1));

  const payload: Record<string, unknown> = {
    id: safeId,
    course_id: safeCourseId,
    user_id: safeUserId,
    deadline: prev?.deadline ?? null,
    status: nextStatus,
    current_slide: nextSlide,
    best_score: nextBestScore,
    attempts_count: prev?.attemptsCount ?? 0,
    completed_at: nextCompletedAt,
    updated_at: timestamp,
  };

  if (!prev) {
    payload.created_at = timestamp;
    payload.assigned_by = safeUserId;
  }

  return payload;
}

export function buildAssignmentQuizUpsertPayload(params: {
  id: string;
  courseId: string;
  userId: string;
  existingAssignment: CourseAssignment | null;
  scorePercent: number;
  passed: boolean;
  totalSlides: number;
  nowIso?: string;
}): Record<string, unknown> {
  const safeId = toValidUuidOrNull(params.existingAssignment?.id) ?? toValidUuidOrNull(params.id);
  const safeCourseId = toValidUuidOrNull(params.courseId);
  const safeUserId = toValidUuidOrNull(params.userId);

  if (!safeId || !safeCourseId || !safeUserId) {
    throw new Error('Некорректный идентификатор курса или сотрудника');
  }

  const timestamp = params.nowIso ?? new Date().toISOString();
  const prev = params.existingAssignment;
  const nextAttempts = (prev?.attemptsCount ?? 0) + 1;
  const clampedScore = Math.min(100, Math.max(0, Math.round(params.scorePercent)));
  const nextBestScore =
    prev?.bestScore !== null && prev?.bestScore !== undefined
      ? Math.max(prev.bestScore, clampedScore)
      : clampedScore;
  const nextStatus: CourseAssignmentStatus =
    params.passed || prev?.status === 'completed' ? 'completed' : 'in_progress';
  const nextCompletedAt =
    nextStatus === 'completed' ? prev?.completedAt ?? timestamp : null;
  const nextSlide = Math.max(1, prev?.currentSlide ?? 1, Math.round(params.totalSlides || 1));

  const payload: Record<string, unknown> = {
    id: safeId,
    course_id: safeCourseId,
    user_id: safeUserId,
    deadline: prev?.deadline ?? null,
    status: nextStatus,
    current_slide: nextSlide,
    best_score: nextBestScore,
    attempts_count: nextAttempts,
    completed_at: nextCompletedAt,
    updated_at: timestamp,
  };

  if (!prev) {
    payload.created_at = timestamp;
    payload.assigned_by = safeUserId;
  }

  return payload;
}

export function mapAssignmentRow(row: Record<string, unknown>): CourseAssignment {
  return {
    id: String(row.id ?? ''),
    courseId: String(row.course_id ?? row.courseId ?? ''),
    userId: String(row.user_id ?? row.userId ?? ''),
    deadline: typeof row.deadline === 'string' && row.deadline.trim() ? row.deadline : null,
    status: normalizeAssignmentStatus(row.status),
    currentSlide: Math.max(1, Number(row.current_slide ?? row.currentSlide ?? 1) || 1),
    bestScore:
      typeof row.best_score === 'number'
        ? row.best_score
        : typeof row.bestScore === 'number'
        ? row.bestScore
        : null,
    attemptsCount: Math.max(0, Number(row.attempts_count ?? row.attemptsCount ?? 0) || 0),
    completedAt:
      typeof row.completed_at === 'string' && row.completed_at.trim()
        ? row.completed_at
        : null,
    createdAt: typeof row.created_at === 'string' ? row.created_at : undefined,
  };
}
