import { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  ClipboardList,
  Edit3,
  FileText,
  GraduationCap,
  Play,
  Plus,
  Search,
  UserPlus,
} from 'lucide-react';
import { AppUser, ClientInfo } from '../../types/knowledge';
import {
  Course,
  CourseAssignment,
  CourseType,
  EffectiveAssignmentStatus,
} from '../../types/learning';
import { getClientName } from '../../utils/knowledgeSearch';
import {
  COURSE_TYPE_LABELS,
  COURSE_VISIBILITY_LABELS,
  buildLearningCatalogItems,
  computeSlideProgressPercent,
  filterLearningCatalogItems,
  formatDeadlineDisplay,
} from '../../utils/learning';
import { ConfirmModal } from '../../components/ConfirmModal';
import { AssignCourseModal } from './AssignCourseModal';
import { CourseBuilder } from './CourseBuilder';
import { CoursePlayer } from './CoursePlayer';
import { LearningJournal, StatusBadge } from './LearningJournal';

interface LearningModuleProps {
  currentUser: AppUser;
  canManage: boolean;
  clients: ClientInfo[];
  articles: Array<import('../../types/knowledge').Article>;
  courses: Course[];
  assignments: CourseAssignment[];
  profiles: AppUser[];
  loading: boolean;
  onCreateCourse: (
    courseData: Omit<Course, 'id' | 'createdAt' | 'updatedAt'>
  ) => Promise<Course>;
  onUpdateCourse: (course: Course) => Promise<Course>;
  onDeleteCourse: (courseId: string) => Promise<void>;
  onAssignCourse: (params: {
    courseId: string;
    userIds: string[];
    deadline: string | null;
  }) => Promise<void>;
  onUpdateProgress: (params: {
    courseId: string;
    assignment: CourseAssignment | null;
    nextSlide: number;
    completeCourse?: boolean;
  }) => Promise<void>;
  onSubmitQuiz: (params: {
    courseId: string;
    assignment: CourseAssignment | null;
    result: { scorePercent: number; passed: boolean; totalSlides: number };
  }) => Promise<void>;
  onResetAssignmentProgress: (assignmentId: string) => Promise<void>;
  onDeleteAssignment: (assignmentId: string) => Promise<void>;
  onOpenKnowledgeArticle: (articleId: string) => void;
}

type LearningSubView =
  | { type: 'catalog' }
  | { type: 'journal' }
  | { type: 'player'; courseId: string }
  | { type: 'builder'; mode: 'create' | 'edit'; courseId?: string };

type PendingLearningConfirm =
  | { kind: 'delete-course'; course: Course }
  | {
      kind: 'reset-assignment';
      assignment: CourseAssignment;
      employeeName: string;
      courseTitle: string;
    }
  | {
      kind: 'delete-assignment';
      assignment: CourseAssignment;
      employeeName: string;
      courseTitle: string;
    };

export function LearningModule({
  currentUser,
  canManage,
  clients,
  articles,
  courses,
  assignments,
  profiles,
  loading,
  onCreateCourse,
  onUpdateCourse,
  onDeleteCourse,
  onAssignCourse,
  onUpdateProgress,
  onSubmitQuiz,
  onResetAssignmentProgress,
  onDeleteAssignment,
  onOpenKnowledgeArticle,
}: LearningModuleProps) {
  const [subView, setSubView] = useState<LearningSubView>({ type: 'catalog' });
  const [typeFilter, setTypeFilter] = useState<'all' | CourseType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | EffectiveAssignmentStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [assigningCourse, setAssigningCourse] = useState<Course | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingLearningConfirm | null>(null);

  const catalogItems = useMemo(
    () =>
      buildLearningCatalogItems({
        courses,
        assignments,
        userId: currentUser.id,
        canManage,
      }),
    [courses, assignments, currentUser.id, canManage]
  );

  const filteredItems = useMemo(
    () =>
      filterLearningCatalogItems(catalogItems, {
        typeFilter,
        statusFilter,
        query: searchQuery,
      }),
    [catalogItems, typeFilter, statusFilter, searchQuery]
  );

  const activePlayerCourse = useMemo(() => {
    if (subView.type !== 'player') return null;
    return courses.find((c) => c.id === subView.courseId) ?? null;
  }, [subView, courses]);

  const activePlayerAssignment = useMemo(() => {
    if (!activePlayerCourse) return null;
    return (
      assignments.find(
        (a) => a.courseId === activePlayerCourse.id && a.userId === currentUser.id
      ) ?? null
    );
  }, [activePlayerCourse, assignments, currentUser.id]);

  const editingCourse = useMemo(() => {
    if (subView.type !== 'builder' || subView.mode !== 'edit' || !subView.courseId) {
      return null;
    }
    return courses.find((c) => c.id === subView.courseId) ?? null;
  }, [subView, courses]);

  if (subView.type === 'builder' && canManage) {
    return (
      <>
        <CourseBuilder
          mode={subView.mode}
          initialCourse={editingCourse}
          clients={clients}
          articles={articles}
          onSave={async (data, existingId) => {
            if (existingId && editingCourse) {
              await onUpdateCourse({ ...editingCourse, ...data });
            } else {
              await onCreateCourse(data);
            }
            setSubView({ type: 'catalog' });
          }}
          onCancel={() => setSubView({ type: 'catalog' })}
          onRequestDelete={(course) =>
            setPendingConfirm({ kind: 'delete-course', course })
          }
        />

        <ConfirmModal
          isOpen={pendingConfirm?.kind === 'delete-course'}
          danger
          title={
            pendingConfirm?.kind === 'delete-course'
              ? `Удалить курс «${pendingConfirm.course.title}»?`
              : ''
          }
          description="Курс и все связанные с ним назначения сотрудников будут удалены без возможности восстановления."
          confirmLabel="Удалить"
          onClose={() => setPendingConfirm(null)}
          onConfirm={() => {
            if (pendingConfirm?.kind === 'delete-course') {
              void onDeleteCourse(pendingConfirm.course.id).then(() => {
                setSubView({ type: 'catalog' });
              });
            }
          }}
        />
      </>
    );
  }

  if (subView.type === 'player' && activePlayerCourse) {
    return (
      <CoursePlayer
        course={activePlayerCourse}
        assignment={activePlayerAssignment}
        articles={articles}
        canManage={canManage}
        onBack={() => setSubView({ type: 'catalog' })}
        onProgressChange={(nextSlide) =>
          onUpdateProgress({
            courseId: activePlayerCourse.id,
            assignment: activePlayerAssignment,
            nextSlide,
          })
        }
        onCompleteWithoutQuiz={(totalSlides) =>
          onUpdateProgress({
            courseId: activePlayerCourse.id,
            assignment: activePlayerAssignment,
            nextSlide: totalSlides,
            completeCourse: true,
          })
        }
        onSubmitQuiz={(result) =>
          onSubmitQuiz({
            courseId: activePlayerCourse.id,
            assignment: activePlayerAssignment,
            result,
          })
        }
        onOpenKnowledgeArticle={onOpenKnowledgeArticle}
      />
    );
  }

  const typeTabs: Array<{ value: 'all' | CourseType; label: string }> = [
    { value: 'all', label: 'Все курсы' },
    { value: 'onboarding', label: 'Вводные' },
    { value: 'mandatory', label: 'Обязательные' },
    { value: 'optional', label: 'Необязательные' },
  ];

  const statusTabs: Array<{ value: 'all' | EffectiveAssignmentStatus; label: string }> = [
    { value: 'all', label: 'Любой статус' },
    { value: 'assigned', label: 'Назначен' },
    { value: 'in_progress', label: 'В процессе' },
    { value: 'completed', label: 'Пройден' },
    { value: 'overdue', label: 'Просрочен' },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 pb-24 md:px-6 md:pt-8 md:pb-16 xl:px-10 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
            <GraduationCap className="h-4 w-4" aria-hidden="true" />
            <span>Корпоративное обучение</span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {subView.type === 'journal' ? 'Журнал обучения и назначения' : 'Мои курсы и программы'}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {subView.type === 'journal'
              ? 'Контроль сроков прохождения, попыток и результатов тестирования сотрудников.'
              : canManage
              ? 'Создавайте курсы с PDF-презентациями и тестами, назначайте их команде и отслеживайте прогресс.'
              : 'Изучайте назначенные материалы, переходите к связанным регламентам и проходите итоговые тесты.'}
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setSubView({ type: 'catalog' })}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  subView.type === 'catalog'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Каталог курсов</span>
              </button>
              <button
                type="button"
                onClick={() => setSubView({ type: 'journal' })}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  subView.type === 'journal'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Журнал обучения</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSubView({ type: 'builder', mode: 'create' })}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Создать курс</span>
            </button>
          </div>
        )}
      </div>

      {subView.type === 'journal' && canManage ? (
        <LearningJournal
          courses={courses}
          assignments={assignments}
          profiles={profiles}
          onResetProgress={(assignment, employeeName, courseTitle) =>
            setPendingConfirm({
              kind: 'reset-assignment',
              assignment,
              employeeName,
              courseTitle,
            })
          }
          onDeleteAssignment={(assignment, employeeName, courseTitle) =>
            setPendingConfirm({
              kind: 'delete-assignment',
              assignment,
              employeeName,
              courseTitle,
            })
          }
        />
      ) : (
        <div className="space-y-5">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/50">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                {typeTabs.map((tab) => (
                  <button
                    key={tab.value}
                    type="button"
                    onClick={() => setTypeFilter(tab.value)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      typeFilter === tab.value
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full md:w-72">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Поиск курса по названию..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
              {statusTabs.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setStatusFilter(tab.value)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    statusFilter === tab.value
                      ? 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-blue-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
              Загрузка учебных курсов...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900/30">
              <GraduationCap
                className="mx-auto h-9 w-9 text-slate-400 dark:text-slate-500"
                aria-hidden="true"
              />
              <h2 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-white">
                {catalogItems.length === 0
                  ? canManage
                    ? 'Учебных курсов пока нет'
                    : 'Доступных курсов пока нет'
                  : 'Курсы по фильтрам не найдены'}
              </h2>
              <p className="mx-auto mt-1 max-w-md text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {catalogItems.length === 0
                  ? canManage
                    ? 'Создайте первый курс с PDF-презентацией и итоговым тестом, чтобы назначить его команде.'
                    : 'Когда появятся общедоступные программы или тренер назначит вам курс, они отобразятся в этом разделе.'
                  : 'Попробуйте изменить фильтр типа, статуса или строку поиска.'}
              </p>
              {catalogItems.length === 0 && canManage && (
                <button
                  type="button"
                  onClick={() => setSubView({ type: 'builder', mode: 'create' })}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-blue-500"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Создать первый курс</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredItems.map(({ course, assignment, effectiveStatus }) => {
                const progressPct = assignment
                  ? computeSlideProgressPercent(
                      assignment.status === 'completed'
                        ? course.totalSlides
                        : assignment.currentSlide,
                      course.totalSlides
                    )
                  : 0;
                const clientLabel =
                  course.clientId !== 'all'
                    ? getClientName(course.clientId, clients)
                    : null;

                return (
                  <article
                    key={course.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-700"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {COURSE_TYPE_LABELS[course.courseType]}
                          </span>
                          {clientLabel && (
                            <span
                              title={clientLabel}
                              className="truncate max-w-[130px] rounded-md border border-blue-200 bg-blue-50/70 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:border-blue-900/70 dark:bg-blue-950/40 dark:text-blue-300"
                            >
                              {clientLabel}
                            </span>
                          )}
                          {canManage && course.visibility !== 'public' && (
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                                course.visibility === 'draft'
                                  ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300'
                                  : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {COURSE_VISIBILITY_LABELS[course.visibility]}
                            </span>
                          )}
                        </div>

                        {effectiveStatus && (
                          <div className="shrink-0">
                            <StatusBadge status={effectiveStatus} />
                          </div>
                        )}
                      </div>

                      <div>
                        <h2 className="font-display text-base font-semibold leading-snug text-slate-900 dark:text-white">
                          {course.title}
                        </h2>
                        {course.description && (
                          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 line-clamp-2 dark:text-slate-400">
                            {course.description}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Слайдов: {course.totalSlides}</span>
                        </span>
                        {course.questions.length > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Тест: {course.questions.length} вопр.</span>
                          </span>
                        )}
                        {assignment?.bestScore !== null && assignment?.bestScore !== undefined && (
                          <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-200">
                            <Award className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                            <span>Лучший балл: {assignment.bestScore}%</span>
                          </span>
                        )}
                      </div>

                      {assignment && (
                        <div className="space-y-1.5 pt-1">
                          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            <span>
                              Прогресс:{' '}
                              {assignment.status === 'completed'
                                ? course.totalSlides
                                : Math.min(assignment.currentSlide, course.totalSlides)}{' '}
                              / {course.totalSlides}
                            </span>
                            <span>{progressPct}%</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className={`h-full rounded-full transition-all ${
                                effectiveStatus === 'completed'
                                  ? 'bg-emerald-600 dark:bg-emerald-500'
                                  : effectiveStatus === 'overdue'
                                  ? 'bg-red-600 dark:bg-red-500'
                                  : 'bg-blue-600 dark:bg-blue-500'
                              }`}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            <Calendar className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>Дедлайн: {formatDeadlineDisplay(assignment.deadline)}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setSubView({ type: 'player', courseId: course.id })}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-500 whitespace-nowrap"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {assignment?.status === 'completed'
                            ? 'Повторить'
                            : assignment?.status === 'in_progress'
                            ? 'Продолжить'
                            : canManage && !assignment
                            ? 'Открыть курс'
                            : 'Начать обучение'}
                        </span>
                      </button>

                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() => setAssigningCourse(course)}
                            title="Назначить сотрудникам"
                            aria-label={`Назначить курс «${course.title}»`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
                          >
                            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Назначить</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setSubView({
                                type: 'builder',
                                mode: 'edit',
                                courseId: course.id,
                              })
                            }
                            title="Редактировать курс"
                            aria-label={`Редактировать курс «${course.title}»`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white shrink-0"
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      <AssignCourseModal
        isOpen={assigningCourse !== null}
        course={assigningCourse}
        profiles={profiles}
        existingAssignments={assignments}
        onClose={() => setAssigningCourse(null)}
        onAssign={onAssignCourse}
      />

      <ConfirmModal
        isOpen={pendingConfirm !== null}
        danger={pendingConfirm?.kind !== 'reset-assignment'}
        iconTone={pendingConfirm?.kind === 'reset-assignment' ? 'primary' : 'danger'}
        title={
          pendingConfirm?.kind === 'reset-assignment'
            ? `Сбросить прогресс сотрудника «${pendingConfirm.employeeName}»?`
            : pendingConfirm?.kind === 'delete-assignment'
            ? `Снять назначение с «${pendingConfirm.employeeName}»?`
            : pendingConfirm?.kind === 'delete-course'
            ? `Удалить курс «${pendingConfirm.course.title}»?`
            : ''
        }
        description={
          pendingConfirm?.kind === 'reset-assignment'
            ? `Прогресс слайдов, попытки и баллы по курсу «${pendingConfirm.courseTitle}» будут обнулены, статус вернётся к «Назначен».`
            : pendingConfirm?.kind === 'delete-assignment'
            ? `Назначение курса «${pendingConfirm.courseTitle}» для сотрудника будет удалено.`
            : 'Курс и все назначения будут удалены.'
        }
        confirmLabel={
          pendingConfirm?.kind === 'reset-assignment' ? 'Сбросить' : 'Удалить'
        }
        onClose={() => setPendingConfirm(null)}
        onConfirm={() => {
          if (!pendingConfirm) return;
          if (pendingConfirm.kind === 'reset-assignment') {
            void onResetAssignmentProgress(pendingConfirm.assignment.id);
          } else if (pendingConfirm.kind === 'delete-assignment') {
            void onDeleteAssignment(pendingConfirm.assignment.id);
          } else if (pendingConfirm.kind === 'delete-course') {
            void onDeleteCourse(pendingConfirm.course.id);
          }
        }}
      />
    </div>
  );
}
