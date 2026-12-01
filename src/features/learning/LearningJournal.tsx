import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  PlayCircle,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { AppUser } from '../../types/knowledge';
import {
  Course,
  CourseAssignment,
  EffectiveAssignmentStatus,
} from '../../types/learning';
import {
  ASSIGNMENT_STATUS_LABELS,
  COURSE_TYPE_LABELS,
  formatDeadlineDisplay,
  getEffectiveAssignmentStatus,
} from '../../utils/learning';
import { CustomSelect, CustomSelectOption } from '../../components/CustomSelect';

interface LearningJournalProps {
  courses: Course[];
  assignments: CourseAssignment[];
  profiles: AppUser[];
  onResetProgress: (assignment: CourseAssignment, employeeName: string, courseTitle: string) => void;
  onDeleteAssignment: (assignment: CourseAssignment, employeeName: string, courseTitle: string) => void;
}

export function StatusBadge({ status }: { status: EffectiveAssignmentStatus }) {
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300 whitespace-nowrap shrink-0">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{ASSIGNMENT_STATUS_LABELS[status]}</span>
      </span>
    );
  }
  if (status === 'overdue') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300 whitespace-nowrap shrink-0">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{ASSIGNMENT_STATUS_LABELS[status]}</span>
      </span>
    );
  }
  if (status === 'in_progress') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:border-blue-900/70 dark:bg-blue-950/50 dark:text-blue-300 whitespace-nowrap shrink-0">
        <PlayCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{ASSIGNMENT_STATUS_LABELS[status]}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 whitespace-nowrap shrink-0">
      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{ASSIGNMENT_STATUS_LABELS[status]}</span>
    </span>
  );
}

export function LearningJournal({
  courses,
  assignments,
  profiles,
  onResetProgress,
  onDeleteAssignment,
}: LearningJournalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<'all' | EffectiveAssignmentStatus>('all');

  const courseById = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);
  const profileById = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);

  const enrichedRows = useMemo(() => {
    const nowMs = Date.now();
    return assignments.map((assignment) => {
      const course = courseById.get(assignment.courseId) ?? null;
      const profile = profileById.get(assignment.userId) ?? null;
      const effectiveStatus = getEffectiveAssignmentStatus(assignment, nowMs);
      const employeeName = profile?.username || profile?.email || assignment.userId;
      const employeeHandle = profile
        ? [profile.displayName, profile.email].filter(Boolean).join(' · ')
        : '';
      const courseTitle = course?.title || 'Удалённый курс';
      const totalSlides = course?.totalSlides || 1;
      return {
        assignment,
        course,
        profile,
        effectiveStatus,
        employeeName,
        employeeHandle,
        courseTitle,
        totalSlides,
      };
    });
  }, [assignments, courseById, profileById]);

  const stats = useMemo(() => {
    let completed = 0;
    let overdue = 0;
    let active = 0;
    for (const row of enrichedRows) {
      if (row.effectiveStatus === 'completed') completed += 1;
      else if (row.effectiveStatus === 'overdue') overdue += 1;
      else active += 1;
    }
    return { total: enrichedRows.length, completed, overdue, active };
  }, [enrichedRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedRows.filter((row) => {
      if (selectedCourseId !== 'all' && row.assignment.courseId !== selectedCourseId) {
        return false;
      }
      if (selectedStatus !== 'all' && row.effectiveStatus !== selectedStatus) {
        return false;
      }
      if (q) {
        const matchesUser =
          row.employeeName.toLowerCase().includes(q) ||
          row.employeeHandle.toLowerCase().includes(q);
        const matchesCourse = row.courseTitle.toLowerCase().includes(q);
        if (!matchesUser && !matchesCourse) return false;
      }
      return true;
    });
  }, [enrichedRows, searchQuery, selectedCourseId, selectedStatus]);

  const courseOptions: CustomSelectOption[] = useMemo(
    () => [
      { value: 'all', label: 'Все курсы' },
      ...courses.map((c) => ({
        value: c.id,
        label: c.title,
        description: COURSE_TYPE_LABELS[c.courseType],
      })),
    ],
    [courses]
  );

  const statusOptions: CustomSelectOption[] = [
    { value: 'all', label: 'Все статусы' },
    { value: 'assigned', label: 'Назначен' },
    { value: 'in_progress', label: 'В процессе' },
    { value: 'completed', label: 'Пройден' },
    { value: 'overdue', label: 'Просрочен' },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="text-xs text-slate-500 dark:text-slate-400">Всего назначений</div>
          <div className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {stats.total}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="text-xs text-slate-500 dark:text-slate-400">Пройдено</div>
          <div className="mt-1 font-display text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {stats.completed}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="text-xs text-slate-500 dark:text-slate-400">В работе</div>
          <div className="mt-1 font-display text-2xl font-bold text-blue-600 dark:text-blue-400 tabular-nums">
            {stats.active}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="text-xs text-slate-500 dark:text-slate-400">Просрочено</div>
          <div className="mt-1 font-display text-2xl font-bold text-red-600 dark:text-red-400 tabular-nums">
            {stats.overdue}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск по сотруднику или названию курса..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:flex md:items-center">
          <div className="w-full md:w-48 min-[1150px]:w-56">
            <CustomSelect
              value={selectedCourseId}
              onChange={setSelectedCourseId}
              options={courseOptions}
              ariaLabel="Фильтр по курсу"
              searchPlaceholder="Найти курс..."
            />
          </div>

          <div className="w-full md:w-40 min-[1150px]:w-44">
            <CustomSelect
              value={selectedStatus}
              onChange={(v) => setSelectedStatus(v as 'all' | EffectiveAssignmentStatus)}
              options={statusOptions}
              searchable={false}
              ariaLabel="Фильтр по статусу"
            />
          </div>
        </div>
      </div>

      {filteredRows.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
          {assignments.length === 0
            ? 'Назначений пока нет. Назначьте курс сотрудникам из каталога курсов.'
            : 'По выбранным фильтрам записи не найдены.'}
        </div>
      ) : (
        <>
          {/* Vertical cards for Split-Screen (<1150px) and Mobile */}
          <div className="space-y-3 min-[1150px]:hidden">
            {filteredRows.map((row) => (
              <article
                key={row.assignment.id}
                className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900/60"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-sm text-slate-900 dark:text-slate-100 break-words">
                      {row.employeeName}
                    </div>
                    {row.employeeHandle && (
                      <div className="font-mono text-xs text-slate-500 dark:text-slate-400 break-all mt-0.5">
                        {row.employeeHandle}
                      </div>
                    )}
                  </div>
                  <StatusBadge status={row.effectiveStatus} />
                </div>

                <div className="border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
                  <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    {row.courseTitle}
                  </div>
                  {row.course && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {COURSE_TYPE_LABELS[row.course.courseType]}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg bg-slate-50/90 px-3 py-2.5 text-xs dark:bg-slate-900/90">
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Дедлайн</div>
                    <div className="mt-0.5 font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                      {formatDeadlineDisplay(row.assignment.deadline)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Слайды</div>
                    <div className="mt-0.5 font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                      {Math.min(row.assignment.currentSlide, row.totalSlides)} / {row.totalSlides}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Результат</div>
                    <div className="mt-0.5 font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                      {row.assignment.bestScore !== null ? `${row.assignment.bestScore}%` : '—'}
                      <span className="ml-1 font-normal text-slate-500 dark:text-slate-400">
                        ({row.assignment.attemptsCount} поп.)
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Завершён</div>
                    <div className="mt-0.5 font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                      {row.assignment.completedAt
                        ? formatDeadlineDisplay(row.assignment.completedAt)
                        : '—'}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      onResetProgress(row.assignment, row.employeeName, row.courseTitle)
                    }
                    aria-label={`Сбросить прогресс: ${row.employeeName}`}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Сбросить</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onDeleteAssignment(row.assignment, row.employeeName, row.courseTitle)
                    }
                    aria-label={`Снять назначение: ${row.employeeName}`}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-red-800 dark:hover:bg-red-950/50 dark:hover:text-red-300 whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Снять</span>
                  </button>
                </div>
              </article>
            ))}
          </div>

          {/* Wide desktop table (>=1150px) */}
          <div className="hidden min-[1150px]:block overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/60">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <th className="px-4 py-3">Сотрудник</th>
                    <th className="px-4 py-3">Курс</th>
                    <th className="px-4 py-3">Дедлайн</th>
                    <th className="px-4 py-3">Статус</th>
                    <th className="px-4 py-3">Слайды</th>
                    <th className="px-4 py-3">Балл</th>
                    <th className="px-4 py-3">Попытки</th>
                    <th className="px-4 py-3">Завершён</th>
                    <th className="px-4 py-3 text-right">Действия</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredRows.map((row) => (
                    <tr
                      key={row.assignment.id}
                      className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {row.employeeName}
                        </div>
                        {row.employeeHandle && (
                          <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                            {row.employeeHandle}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800 dark:text-slate-200 max-w-[220px] truncate">
                          {row.courseTitle}
                        </div>
                        {row.course && (
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {COURSE_TYPE_LABELS[row.course.courseType]}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {formatDeadlineDisplay(row.assignment.deadline)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={row.effectiveStatus} />
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {Math.min(row.assignment.currentSlide, row.totalSlides)} / {row.totalSlides}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap">
                        {row.assignment.bestScore !== null ? `${row.assignment.bestScore}%` : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                        {row.assignment.attemptsCount}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {row.assignment.completedAt
                          ? formatDeadlineDisplay(row.assignment.completedAt)
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onResetProgress(row.assignment, row.employeeName, row.courseTitle)
                            }
                            title="Сбросить прогресс"
                            aria-label={`Сбросить прогресс: ${row.employeeName}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onDeleteAssignment(row.assignment, row.employeeName, row.courseTitle)
                            }
                            title="Снять назначение"
                            aria-label={`Снять назначение: ${row.employeeName}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-red-800 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
