import { useEffect, useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import {
  DEADLINE_PRESET_DAYS,
  buildCalendarMonthGrid,
  computePresetDeadline,
  formatDeadlineDisplay,
  isSameCalendarDay,
} from '../../utils/learning';

interface DeadlinePickerProps {
  value: string | null;
  onChange: (nextIso: string | null) => void;
}

const RUSSIAN_MONTHS = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

const WEEKDAYS_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

const QUICK_TIMES = [
  { label: '12:00', hour: 12, minute: 0 },
  { label: '18:00', hour: 18, minute: 0 },
  { label: '23:59', hour: 23, minute: 59 },
];

export function DeadlinePicker({ value, onChange }: DeadlinePickerProps) {
  const selectedDate = useMemo(() => {
    if (!value) return null;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }, [value]);

  const initialView = selectedDate ?? new Date();
  const [viewYear, setViewYear] = useState(initialView.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialView.getMonth());
  const [calendarOpen, setCalendarOpen] = useState(false);

  useEffect(() => {
    if (selectedDate) {
      setViewYear(selectedDate.getFullYear());
      setViewMonth(selectedDate.getMonth());
    }
  }, [selectedDate]);

  const today = useMemo(() => new Date(), []);
  const startOfToday = useMemo(
    () => new Date(today.getFullYear(), today.getMonth(), today.getDate()),
    [today]
  );

  const cells = useMemo(
    () => buildCalendarMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const activePresetDays = useMemo(() => {
    if (!selectedDate) return null;
    for (const days of DEADLINE_PRESET_DAYS) {
      const presetDate = computePresetDeadline(days, today);
      if (presetDate && isSameCalendarDay(selectedDate, presetDate)) {
        return days;
      }
    }
    return undefined;
  }, [selectedDate, today]);

  const selectedHour = selectedDate ? selectedDate.getHours() : 18;
  const selectedMinute = selectedDate ? selectedDate.getMinutes() : 0;

  const applyDateAndTime = (dateOnly: Date, hour: number, minute: number) => {
    const next = new Date(
      dateOnly.getFullYear(),
      dateOnly.getMonth(),
      dateOnly.getDate(),
      hour,
      minute,
      0,
      0
    );
    onChange(next.toISOString());
  };

  const handleSelectPreset = (days: number | null) => {
    if (days === null) {
      onChange(null);
      setCalendarOpen(false);
      return;
    }
    const target = computePresetDeadline(days, new Date());
    if (target) {
      setViewYear(target.getFullYear());
      setViewMonth(target.getMonth());
      onChange(target.toISOString());
    }
  };

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const formatDayLabel = (days: number) => `+${days} ${days === 3 ? 'дня' : 'дней'}`;

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3 dark:border-slate-800 dark:bg-slate-900/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
          <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          <span>Срок прохождения (дедлайн)</span>
        </div>

        <button
          type="button"
          onClick={() => setCalendarOpen((prev) => !prev)}
          aria-expanded={calendarOpen}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white tabular-nums whitespace-nowrap"
        >
          <span>{value ? formatDeadlineDisplay(value) : 'Выбрать в календаре'}</span>
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Быстрый выбор дедлайна">
        <button
          type="button"
          onClick={() => handleSelectPreset(null)}
          className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            value === null
              ? 'border-blue-600 bg-blue-600 text-white'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white'
          }`}
        >
          Без дедлайна
        </button>
        {DEADLINE_PRESET_DAYS.map((days) => {
          const isActive = activePresetDays === days;
          return (
            <button
              key={days}
              type="button"
              onClick={() => handleSelectPreset(days)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                isActive
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white'
              }`}
            >
              {formatDayLabel(days)}
            </button>
          );
        })}
      </div>

      {calendarOpen && (
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-950">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Предыдущий месяц"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              {RUSSIAN_MONTHS[viewMonth]} {viewYear}
            </div>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Следующий месяц"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS_RU.map((wd) => (
              <div
                key={wd}
                className="py-1 text-[11px] font-medium text-slate-400 dark:text-slate-500"
              >
                {wd}
              </div>
            ))}
            {cells.map((cell) => {
              const isPast = cell.date.getTime() < startOfToday.getTime();
              const isToday = isSameCalendarDay(cell.date, today);
              const isSelected = selectedDate
                ? isSameCalendarDay(cell.date, selectedDate)
                : false;

              return (
                <button
                  key={cell.key}
                  type="button"
                  disabled={isPast}
                  onClick={() =>
                    applyDateAndTime(cell.date, selectedHour, selectedMinute)
                  }
                  className={`flex h-8 w-full items-center justify-center rounded-lg text-xs tabular-nums transition-colors ${
                    isSelected
                      ? 'bg-blue-600 font-semibold text-white'
                      : isPast
                      ? 'cursor-not-allowed text-slate-300 dark:text-slate-700'
                      : cell.inCurrentMonth
                      ? isToday
                        ? 'border border-blue-400 font-semibold text-blue-700 hover:bg-blue-50 dark:border-blue-600 dark:text-blue-300 dark:hover:bg-blue-950/40'
                        : 'text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                      : 'text-slate-400 hover:bg-slate-100 dark:text-slate-500 dark:hover:bg-slate-800'
                  }`}
                >
                  {cell.date.getDate()}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Время:</span>
              <select
                aria-label="Часы дедлайна"
                value={selectedHour}
                onChange={(e) => {
                  const base = selectedDate ?? today;
                  applyDateAndTime(base, Number(e.target.value), selectedMinute);
                }}
                className="rounded-md border border-slate-200 bg-white px-1.5 py-1 text-xs text-slate-800 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}
                  </option>
                ))}
              </select>
              <span>:</span>
              <select
                aria-label="Минуты дедлайна"
                value={selectedMinute}
                onChange={(e) => {
                  const base = selectedDate ?? today;
                  applyDateAndTime(base, selectedHour, Number(e.target.value));
                }}
                className="rounded-md border border-slate-200 bg-white px-1.5 py-1 text-xs text-slate-800 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {[0, 15, 30, 45, 59].map((m) => (
                  <option key={m} value={m}>
                    {String(m).padStart(2, '0')}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1">
              {QUICK_TIMES.map((t) => {
                const active =
                  selectedDate !== null &&
                  selectedHour === t.hour &&
                  selectedMinute === t.minute;
                return (
                  <button
                    key={t.label}
                    type="button"
                    onClick={() => {
                      const base = selectedDate ?? today;
                      applyDateAndTime(base, t.hour, t.minute);
                    }}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
