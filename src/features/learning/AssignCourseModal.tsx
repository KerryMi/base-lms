import { useEffect, useMemo, useState } from 'react';
import { Check, Search, Users, X } from 'lucide-react';
import { AppUser } from '../../types/knowledge';
import { Course, CourseAssignment } from '../../types/learning';
import { DeadlinePicker } from './DeadlinePicker';

interface AssignCourseModalProps {
  isOpen: boolean;
  course: Course | null;
  profiles: AppUser[];
  existingAssignments: CourseAssignment[];
  onClose: () => void;
  onAssign: (params: {
    courseId: string;
    userIds: string[];
    deadline: string | null;
  }) => Promise<void> | void;
}

export function AssignCourseModal({
  isOpen,
  course,
  profiles,
  existingAssignments,
  onClose,
  onAssign,
}: AssignCourseModalProps) {
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deadlineIso, setDeadlineIso] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const assignedUserIdsForCourse = useMemo(() => {
    if (!course) return new Set<string>();
    return new Set(
      existingAssignments
        .filter((a) => a.courseId === course.id)
        .map((a) => a.userId)
    );
  }, [course, existingAssignments]);

  const sortedProfiles = useMemo(
    () =>
      [...profiles].sort((a, b) =>
        (a.displayName || a.username).localeCompare(b.displayName || b.username, 'ru')
      ),
    [profiles]
  );

  const filteredProfiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sortedProfiles;
    return sortedProfiles.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
  }, [query, sortedProfiles]);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setSelectedIds([]);
    setDeadlineIso(null);
    setSubmitting(false);
  }, [isOpen, course?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen || !course) return null;

  const allFilteredSelected =
    filteredProfiles.length > 0 &&
    filteredProfiles.every((u) => selectedIds.includes(u.id));

  const toggleUser = (userId: string) => {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleToggleAllFiltered = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredProfiles.map((u) => u.id));
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      setSelectedIds((prev) =>
        Array.from(new Set([...prev, ...filteredProfiles.map((u) => u.id)]))
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0 || submitting) return;

    setSubmitting(true);
    try {
      await onAssign({
        courseId: course.id,
        userIds: selectedIds,
        deadline: deadlineIso,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="assign-course-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-950"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-600 dark:border-blue-900/70 dark:bg-blue-950/50 dark:text-blue-400">
              <Users className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="assign-course-modal-title"
                className="font-display text-base font-semibold text-slate-900 dark:text-white"
              >
                Назначить курс
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                {course.title}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно назначения курса"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Поиск сотрудника по имени или логину..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900"
              />
            </div>

            <button
              type="button"
              onClick={handleToggleAllFiltered}
              disabled={filteredProfiles.length === 0}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
            >
              {allFilteredSelected ? 'Снять всех' : 'Выбрать всех'}
            </button>
          </div>

          <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 dark:border-slate-800 dark:divide-slate-800/80">
            {filteredProfiles.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Сотрудники не найдены
              </div>
            ) : (
              filteredProfiles.map((user) => {
                const isSelected = selectedIds.includes(user.id);
                const alreadyAssigned = assignedUserIdsForCourse.has(user.id);
                return (
                  <label
                    key={user.id}
                    className={`flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-sm transition-colors ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-900/70'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleUser(user.id)}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-800"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-mono font-medium text-slate-900 dark:text-slate-100">
                            {user.username}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {user.displayName}
                          </span>
                        </div>
                        {user.email && (
                          <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {user.email}
                          </div>
                        )}
                      </div>
                    </div>

                    {alreadyAssigned && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 whitespace-nowrap shrink-0">
                        <Check className="h-3 w-3 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                        Назначен
                      </span>
                    )}
                  </label>
                );
              })
            )}
          </div>

          <DeadlinePicker value={deadlineIso} onChange={setDeadlineIso} />
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 pt-1">
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Выбрано сотрудников: {selectedIds.length}
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={selectedIds.length === 0 || submitting}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {submitting
                ? 'Назначение...'
                : `Назначить (${selectedIds.length})`}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
