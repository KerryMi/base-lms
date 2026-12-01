import {
  Course,
  CourseAssignment,
  CourseType,
  CourseVisibility,
  EffectiveAssignmentStatus,
  LearningCatalogItem,
  QuizQuestion,
  SlideHotspot,
} from '../types/learning';

export const COURSE_TYPE_LABELS: Record<CourseType, string> = {
  onboarding: 'Вводный',
  mandatory: 'Обязательный',
  optional: 'Необязательный',
};

export const COURSE_VISIBILITY_LABELS: Record<CourseVisibility, string> = {
  public: 'Общедоступный',
  assigned_only: 'По назначению',
  draft: 'Черновик',
};

export const COURSE_VISIBILITY_OPTIONS: Array<{
  value: CourseVisibility;
  label: string;
  description: string;
}> = [
  {
    value: 'public',
    label: 'Общедоступный (виден всем в каталоге)',
    description:
      'Виден всем сотрудникам в каталоге. Можно открыть и пройти самостоятельно без назначения.',
  },
  {
    value: 'assigned_only',
    label: 'Только по назначению',
    description:
      'Скрыт в общем каталоге сотрудников, пока курс не назначен конкретному человеку.',
  },
  {
    value: 'draft',
    label: 'Черновик (виден только тренерам)',
    description:
      'Скрыт от обычных сотрудников до публикации в доступный режим.',
  },
];

export const ASSIGNMENT_STATUS_LABELS: Record<EffectiveAssignmentStatus, string> = {
  assigned: 'Назначен',
  in_progress: 'В процессе',
  completed: 'Пройден',
  overdue: 'Просрочен',
};

export function getEffectiveAssignmentStatus(
  assignment: Pick<CourseAssignment, 'status' | 'deadline'>,
  nowMs: number = Date.now()
): EffectiveAssignmentStatus {
  if (assignment.status === 'completed') {
    return 'completed';
  }
  if (assignment.deadline) {
    const deadlineMs = Date.parse(assignment.deadline);
    if (Number.isFinite(deadlineMs) && deadlineMs < nowMs) {
      return 'overdue';
    }
  }
  return assignment.status;
}

export function countIncompleteAssignedCourses(
  assignments: CourseAssignment[],
  courses: Course[],
  userId: string
): number {
  const courseById = new Map(courses.map((c) => [c.id, c]));
  let count = 0;
  for (const a of assignments) {
    if (a.userId !== userId) continue;
    if (a.status === 'completed') continue;
    const course = courseById.get(a.courseId);
    if (!course) continue;
    count += 1;
  }
  return count;
}

export function computeSlideProgressPercent(currentSlide: number, totalSlides: number): number {
  if (totalSlides <= 0) return 0;
  const clamped = Math.max(0, Math.min(totalSlides, currentSlide));
  return Math.round((clamped / totalSlides) * 100);
}

export interface QuizEvaluationItem {
  questionId: string;
  isCorrect: boolean;
  selectedOptionIds: string[];
  correctOptionIds: string[];
}

export interface QuizEvaluationResult {
  correctCount: number;
  totalQuestions: number;
  scorePercent: number;
  passed: boolean;
  items: QuizEvaluationItem[];
}

export function evaluateQuizAnswers(
  questions: QuizQuestion[],
  selectedByQuestionId: Record<string, string[]>,
  passingScore: number = 80
): QuizEvaluationResult {
  if (questions.length === 0) {
    return {
      correctCount: 0,
      totalQuestions: 0,
      scorePercent: 100,
      passed: true,
      items: [],
    };
  }

  let correctCount = 0;
  const items: QuizEvaluationItem[] = questions.map((question) => {
    const selectedUnique = Array.from(
      new Set((selectedByQuestionId[question.id] ?? []).filter(Boolean))
    );
    const correctUnique = Array.from(new Set(question.correctOptionIds.filter(Boolean)));

    const isCorrect =
      correctUnique.length > 0 &&
      selectedUnique.length === correctUnique.length &&
      correctUnique.every((id) => selectedUnique.includes(id));

    if (isCorrect) {
      correctCount += 1;
    }

    return {
      questionId: question.id,
      isCorrect,
      selectedOptionIds: selectedUnique,
      correctOptionIds: correctUnique,
    };
  });

  const scorePercent = Math.round((correctCount / questions.length) * 100);
  const passed = scorePercent >= passingScore;

  return {
    correctCount,
    totalQuestions: questions.length,
    scorePercent,
    passed,
    items,
  };
}

export function buildLearningCatalogItems(params: {
  courses: Course[];
  assignments: CourseAssignment[];
  userId: string;
  canManage: boolean;
  nowMs?: number;
}): LearningCatalogItem[] {
  const { courses, assignments, userId, canManage, nowMs = Date.now() } = params;

  const userAssignmentByCourseId = new Map<string, CourseAssignment>();
  for (const assignment of assignments) {
    if (assignment.userId === userId) {
      userAssignmentByCourseId.set(assignment.courseId, assignment);
    }
  }

  const items: LearningCatalogItem[] = [];
  for (const course of courses) {
    const assignment = userAssignmentByCourseId.get(course.id) ?? null;
    if (!canManage) {
      if (course.visibility === 'draft') {
        continue;
      }
      if (course.visibility === 'assigned_only' && !assignment) {
        continue;
      }
    }
    const effectiveStatus = assignment
      ? getEffectiveAssignmentStatus(assignment, nowMs)
      : null;

    items.push({
      course,
      assignment,
      effectiveStatus,
    });
  }

  const priorityOrder: Record<EffectiveAssignmentStatus | 'unassigned', number> = {
    overdue: 0,
    in_progress: 1,
    assigned: 2,
    completed: 3,
    unassigned: 4,
  };

  return items.sort((a, b) => {
    const pa = priorityOrder[a.effectiveStatus ?? 'unassigned'];
    const pb = priorityOrder[b.effectiveStatus ?? 'unassigned'];
    if (pa !== pb) return pa - pb;
    return a.course.title.localeCompare(b.course.title, 'ru');
  });
}

export function filterLearningCatalogItems(
  items: LearningCatalogItem[],
  filters: {
    typeFilter: 'all' | CourseType;
    statusFilter: 'all' | EffectiveAssignmentStatus;
    query: string;
  }
): LearningCatalogItem[] {
  const q = filters.query.trim().toLowerCase();
  return items.filter((item) => {
    if (filters.typeFilter !== 'all' && item.course.courseType !== filters.typeFilter) {
      return false;
    }
    if (filters.statusFilter !== 'all' && item.effectiveStatus !== filters.statusFilter) {
      return false;
    }
    if (q) {
      const matchesTitle = item.course.title.toLowerCase().includes(q);
      const matchesDesc = item.course.description.toLowerCase().includes(q);
      if (!matchesTitle && !matchesDesc) return false;
    }
    return true;
  });
}

export function formatDeadlineDisplay(isoDeadline: string | null): string {
  if (!isoDeadline) return 'Без дедлайна';
  const parsed = new Date(isoDeadline);
  if (Number.isNaN(parsed.getTime())) return isoDeadline;
  const dd = String(parsed.getDate()).padStart(2, '0');
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const yyyy = parsed.getFullYear();
  const hh = String(parsed.getHours()).padStart(2, '0');
  const min = String(parsed.getMinutes()).padStart(2, '0');
  return `${dd}.${mm}.${yyyy}, ${hh}:${min}`;
}

export function toDatetimeLocalValue(isoDeadline: string | null): string {
  if (!isoDeadline) return '';
  const parsed = new Date(isoDeadline);
  if (Number.isNaN(parsed.getTime())) return '';
  const yyyy = parsed.getFullYear();
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const dd = String(parsed.getDate()).padStart(2, '0');
  const hh = String(parsed.getHours()).padStart(2, '0');
  const min = String(parsed.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

export const DEADLINE_PRESET_DAYS = [3, 7, 14, 30] as const;

export function computePresetDeadline(
  daysFromNow: number | null,
  baseDate: Date = new Date()
): Date | null {
  if (daysFromNow === null) return null;
  const next = new Date(baseDate.getTime());
  next.setDate(next.getDate() + daysFromNow);
  next.setHours(18, 0, 0, 0);
  return next;
}

export function isSameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export interface CalendarGridCell {
  date: Date;
  inCurrentMonth: boolean;
  key: string;
}

export function buildCalendarMonthGrid(
  year: number,
  monthIndex: number
): CalendarGridCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  // Monday = 0, ..., Sunday = 6
  const mondayBasedDay = (firstOfMonth.getDay() + 6) % 7;
  const startDate = new Date(year, monthIndex, 1 - mondayBasedDay);

  const cells: CalendarGridCell[] = [];
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate() + i
    );
    const yyyy = cellDate.getFullYear();
    const mm = String(cellDate.getMonth() + 1).padStart(2, '0');
    const dd = String(cellDate.getDate()).padStart(2, '0');
    cells.push({
      date: cellDate,
      inCurrentMonth: cellDate.getMonth() === monthIndex,
      key: `${yyyy}-${mm}-${dd}`,
    });
  }
  return cells;
}

export function clampHotspotCoordinate(value: number): number {
  if (!Number.isFinite(value)) return 50;
  const clamped = Math.max(2, Math.min(98, value));
  return Math.round(clamped * 10) / 10;
}

export function getUnvisitedRequiredHotspots(
  hotspots: SlideHotspot[],
  visitedIds: ReadonlySet<string>
): SlideHotspot[] {
  return hotspots.filter((h) => Boolean(h.required) && !visitedIds.has(h.id));
}

export function mergeCourseAssignmentInList(
  assignments: CourseAssignment[],
  incoming: CourseAssignment
): CourseAssignment[] {
  const matchIndex = assignments.findIndex(
    (a) =>
      a.id === incoming.id ||
      (a.courseId === incoming.courseId && a.userId === incoming.userId)
  );
  if (matchIndex === -1) {
    return [incoming, ...assignments];
  }

  const prev = assignments[matchIndex];
  const mergedStatus =
    prev.status === 'completed' || incoming.status === 'completed'
      ? 'completed'
      : incoming.status;
  const mergedBestScore =
    prev.bestScore !== null && incoming.bestScore !== null
      ? Math.max(prev.bestScore, incoming.bestScore)
      : incoming.bestScore ?? prev.bestScore;

  const merged: CourseAssignment = {
    ...prev,
    ...incoming,
    status: mergedStatus,
    currentSlide: Math.max(prev.currentSlide, incoming.currentSlide),
    bestScore: mergedBestScore,
    attemptsCount: Math.max(prev.attemptsCount, incoming.attemptsCount),
    completedAt: incoming.completedAt ?? prev.completedAt,
  };

  return assignments.map((a, idx) => (idx === matchIndex ? merged : a));
}
