import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Lock,
  RotateCcw,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { Article } from '../../types/knowledge';
import { Course, CourseAssignment, SlideHotspot } from '../../types/learning';
import {
  COURSE_TYPE_LABELS,
  QuizEvaluationResult,
  computeSlideProgressPercent,
  evaluateQuizAnswers,
  getUnvisitedRequiredHotspots,
} from '../../utils/learning';
import { PdfSlideCanvas } from './PdfSlideCanvas';
import { SlideHotspotsLayer } from './SlideHotspotsLayer';

interface CoursePlayerProps {
  course: Course;
  assignment: CourseAssignment | null;
  articles: Article[];
  canManage: boolean;
  onBack: () => void;
  onProgressChange: (nextSlide: number) => Promise<void> | void;
  onCompleteWithoutQuiz: (totalSlides: number) => Promise<void> | void;
  onSubmitQuiz: (result: {
    scorePercent: number;
    passed: boolean;
    totalSlides: number;
  }) => Promise<void> | void;
  onOpenKnowledgeArticle: (articleId: string) => void;
}

export function CoursePlayer({
  course,
  assignment,
  articles,
  canManage,
  onBack,
  onProgressChange,
  onCompleteWithoutQuiz,
  onSubmitQuiz,
  onOpenKnowledgeArticle,
}: CoursePlayerProps) {
  const [detectedPages, setDetectedPages] = useState<number | null>(null);
  const effectiveTotalSlides = Math.max(
    1,
    detectedPages ?? course.totalSlides ?? 1
  );

  const initialSlide = Math.max(
    1,
    Math.min(effectiveTotalSlides, assignment?.currentSlide ?? 1)
  );

  const [currentSlide, setCurrentSlide] = useState<number>(initialSlide);
  const [maxReachedSlide, setMaxReachedSlide] = useState<number>(
    assignment?.status === 'completed' ? effectiveTotalSlides : initialSlide
  );
  const [mode, setMode] = useState<'slides' | 'quiz'>('slides');
  const [answersByQuestionId, setAnswersByQuestionId] = useState<
    Record<string, string[]>
  >({});
  const [quizResult, setQuizResult] = useState<QuizEvaluationResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [completedBanner, setCompletedBanner] = useState(false);

  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null);
  const [visitedHotspotsBySlide, setVisitedHotspotsBySlide] = useState<
    Record<number, string[]>
  >({});
  const [trainerBypassedSlides, setTrainerBypassedSlides] = useState<
    Record<number, boolean>
  >({});
  const [isZoomed, setIsZoomed] = useState(false);

  const articleById = useMemo(
    () => new Map(articles.map((a) => [a.id, a])),
    [articles]
  );

  useEffect(() => {
    const startSlide = Math.max(
      1,
      Math.min(effectiveTotalSlides, assignment?.currentSlide ?? 1)
    );
    setCurrentSlide(startSlide);
    setMaxReachedSlide(
      assignment?.status === 'completed' ? effectiveTotalSlides : startSlide
    );
    setMode('slides');
    setAnswersByQuestionId({});
    setQuizResult(null);
    setCompletedBanner(false);
    setActiveHotspotId(null);
    setVisitedHotspotsBySlide({});
    setTrainerBypassedSlides({});
    setIsZoomed(false);
  }, [course.id]);

  const currentSlideNote = useMemo(
    () => course.slideNotes.find((n) => n.slideNumber === currentSlide) ?? null,
    [course.slideNotes, currentSlide]
  );

  const currentHotspots = useMemo(
    () => currentSlideNote?.hotspots ?? [],
    [currentSlideNote]
  );

  const visitedSetForCurrentSlide = useMemo(
    () => new Set(visitedHotspotsBySlide[currentSlide] ?? []),
    [visitedHotspotsBySlide, currentSlide]
  );

  const unvisitedRequiredHotspots = useMemo(
    () => getUnvisitedRequiredHotspots(currentHotspots, visitedSetForCurrentSlide),
    [currentHotspots, visitedSetForCurrentSlide]
  );

  const isCurrentSlideLockedByHotspots =
    assignment?.status !== 'completed' &&
    currentSlide >= maxReachedSlide &&
    !trainerBypassedSlides[currentSlide] &&
    unvisitedRequiredHotspots.length > 0;

  const goToSlide = useCallback(
    (targetSlide: number) => {
      if (targetSlide > currentSlide && isCurrentSlideLockedByHotspots) {
        return;
      }
      const clamped = Math.max(1, Math.min(effectiveTotalSlides, targetSlide));
      setCurrentSlide(clamped);
      setActiveHotspotId(null);
      setMaxReachedSlide((prev) => Math.max(prev, clamped));
      void onProgressChange(clamped);
    },
    [
      currentSlide,
      effectiveTotalSlides,
      isCurrentSlideLockedByHotspots,
      onProgressChange,
    ]
  );

  useEffect(() => {
    if (mode !== 'slides') return;
    const handleKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        if (activeHotspotId) {
          setActiveHotspotId(null);
        } else if (isZoomed) {
          setIsZoomed(false);
        }
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToSlide(currentSlide - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToSlide(currentSlide + 1);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [mode, currentSlide, goToSlide, activeHotspotId, isZoomed]);

  const handleDocumentLoaded = useCallback(
    (numPages: number) => {
      setDetectedPages(numPages);
      if (assignment?.status === 'completed') {
        setMaxReachedSlide(numPages);
      }
    },
    [assignment?.status]
  );

  const handleSelectHotspot = useCallback(
    (hotspot: SlideHotspot) => {
      setVisitedHotspotsBySlide((prev) => {
        const current = prev[currentSlide] ?? [];
        if (current.includes(hotspot.id)) return prev;
        return {
          ...prev,
          [currentSlide]: [...current, hotspot.id],
        };
      });
      setActiveHotspotId((prev) => (prev === hotspot.id ? null : hotspot.id));
    },
    [currentSlide]
  );

  const linkedArticle = currentSlideNote?.articleId
    ? articleById.get(currentSlideNote.articleId) ?? null
    : null;

  const isQuizUnlocked =
    !isCurrentSlideLockedByHotspots &&
    (canManage ||
      assignment?.status === 'completed' ||
      maxReachedSlide >= effectiveTotalSlides);

  const progressPercent = computeSlideProgressPercent(
    Math.max(currentSlide, maxReachedSlide),
    effectiveTotalSlides
  );

  const handleSelectOption = (
    questionId: string,
    optionId: string,
    type: 'single' | 'multiple'
  ) => {
    if (quizResult) return;
    setAnswersByQuestionId((prev) => {
      if (type === 'single') {
        return { ...prev, [questionId]: [optionId] };
      }
      const existing = prev[questionId] ?? [];
      const next = existing.includes(optionId)
        ? existing.filter((id) => id !== optionId)
        : [...existing, optionId];
      return { ...prev, [questionId]: next };
    });
  };

  const allQuestionsAnswered =
    course.questions.length > 0 &&
    course.questions.every((q) => (answersByQuestionId[q.id]?.length ?? 0) > 0);

  const handleFinishQuiz = async () => {
    if (!allQuestionsAnswered || submitting) return;
    const evaluation = evaluateQuizAnswers(
      course.questions,
      answersByQuestionId,
      course.passingScore
    );
    setSubmitting(true);
    try {
      await onSubmitQuiz({
        scorePercent: evaluation.scorePercent,
        passed: evaluation.passed,
        totalSlides: effectiveTotalSlides,
      });
      setQuizResult(evaluation);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetakeQuiz = () => {
    setAnswersByQuestionId({});
    setQuizResult(null);
  };

  const handleFinishCourseWithoutQuiz = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onCompleteWithoutQuiz(effectiveTotalSlides);
      setCompletedBanner(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pb-24 md:pb-16">
      <div className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-950/95">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-6 xl:px-10">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>К курсам</span>
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium uppercase tracking-wide text-blue-600 dark:text-blue-400">
                  {COURSE_TYPE_LABELS[course.courseType]}
                </span>
                {!assignment && canManage && (
                  <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    Предпросмотр тренера
                  </span>
                )}
              </div>
              <h1 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
                {course.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                {mode === 'quiz'
                  ? `Итоговый тест (${course.questions.length})`
                  : `Слайд ${currentSlide} из ${effectiveTotalSlides}`}
              </div>
              <div className="mt-1 h-1.5 w-32 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-blue-600 transition-all duration-200 dark:bg-blue-500"
                  style={{ width: `${mode === 'quiz' ? 100 : progressPercent}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-5xl px-4 pt-6 md:px-6 xl:px-10">
        {mode === 'slides' ? (
          <div className="space-y-5">
            <PdfSlideCanvas
              presentationUrl={course.presentationUrl}
              pageNumber={currentSlide}
              onDocumentLoaded={handleDocumentLoaded}
              onZoomClick={() => {
                setActiveHotspotId(null);
                setIsZoomed(true);
              }}
              onStageClick={() => setActiveHotspotId(null)}
              allowFallbackStage={currentHotspots.length > 0}
              renderOverlay={() => (
                <SlideHotspotsLayer
                  mode="player"
                  hotspots={currentHotspots}
                  activeHotspotId={activeHotspotId}
                  visitedHotspotIds={visitedSetForCurrentSlide}
                  articles={articles}
                  onSelectHotspot={handleSelectHotspot}
                  onClosePopover={() => setActiveHotspotId(null)}
                  onOpenArticle={onOpenKnowledgeArticle}
                />
              )}
            />

            {currentHotspots.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/60">
                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  {isCurrentSlideLockedByHotspots ? (
                    <>
                      <Lock className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                      <span>
                        Изучите все обязательные интерактивные точки на слайде (осталось:{' '}
                        <strong className="tabular-nums">{unvisitedRequiredHotspots.length}</strong>)
                      </span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                      <span>
                        Интерактивных точек на слайде:{' '}
                        <strong className="tabular-nums">{currentHotspots.length}</strong>
                        {unvisitedRequiredHotspots.length === 0 &&
                        currentHotspots.some((h) => h.required)
                          ? ' · все обязательные точки изучены'
                          : ''}
                      </span>
                    </>
                  )}
                </div>

                {canManage && !assignment && isCurrentSlideLockedByHotspots && (
                  <button
                    type="button"
                    onClick={() =>
                      setTrainerBypassedSlides((prev) => ({ ...prev, [currentSlide]: true }))
                    }
                    className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Пропустить (режим тренера)
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => goToSlide(currentSlide - 1)}
                  disabled={currentSlide <= 1}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs sm:text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Предыдущий слайд</span>
                </button>

                <button
                  type="button"
                  onClick={() => goToSlide(currentSlide + 1)}
                  disabled={
                    currentSlide >= effectiveTotalSlides ||
                    isCurrentSlideLockedByHotspots
                  }
                  title={
                    isCurrentSlideLockedByHotspots
                      ? 'Сначала изучите все обязательные интерактивные точки на этом слайде'
                      : undefined
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs sm:text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
                >
                  <span>Следующий слайд</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveHotspotId(null);
                    setIsZoomed(true);
                  }}
                  aria-label="Увеличить слайд в полноэкранном режиме"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs sm:text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
                >
                  <ZoomIn className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Увеличить</span>
                </button>
              </div>

              <div className="flex items-center gap-3">
                {!isQuizUnlocked && !isCurrentSlideLockedByHotspots && (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Долистайте презентацию до последнего слайда
                  </span>
                )}

                {course.questions.length > 0 ? (
                  <button
                    type="button"
                    disabled={!isQuizUnlocked}
                    onClick={() => setMode('quiz')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
                  >
                    <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Перейти к итоговому тесту</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!isQuizUnlocked || submitting}
                    onClick={() => void handleFinishCourseWithoutQuiz()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {assignment?.status === 'completed' || completedBanner
                        ? 'Курс пройден'
                        : 'Завершить курс'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {completedBanner && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300">
                <div className="flex items-center gap-2 font-medium">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Курс успешно завершён! Прогресс сохранён.</span>
                </div>
                <button
                  type="button"
                  onClick={onBack}
                  className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200 dark:hover:bg-emerald-900"
                >
                  Вернуться к списку курсов
                </button>
              </div>
            )}

            {(currentSlideNote?.note || currentSlideNote?.articleId) && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <BookOpen className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <span>Заметка к слайду {currentSlide}</span>
                </div>

                {currentSlideNote.note && (
                  <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-wrap dark:text-slate-200">
                    {currentSlideNote.note}
                  </p>
                )}

                {currentSlideNote.articleId && (
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenKnowledgeArticle(currentSlideNote.articleId!)
                      }
                      className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-blue-700 transition-colors hover:bg-blue-50 dark:border-blue-800 dark:bg-slate-800/90 dark:text-blue-300 dark:hover:bg-blue-950/60"
                    >
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Открыть регламент в базе знаний:{' '}
                        {linkedArticle?.title ||
                          currentSlideNote.articleTitle ||
                          'Связанная статья'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900/60">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Итоговый тест по курсу
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Вопросов: {course.questions.length} · Проходной балл: {course.passingScore}%
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMode('slides')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Вернуться к слайдам</span>
              </button>
            </div>

            {quizResult && (
              <div
                className={`rounded-2xl border p-5 sm:p-6 ${
                  quizResult.passed
                    ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/70 dark:bg-emerald-950/30'
                    : 'border-red-200 bg-red-50/70 dark:border-red-900/70 dark:bg-red-950/30'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    {quizResult.passed ? (
                      <Award
                        className="h-7 w-7 shrink-0 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                    ) : (
                      <XCircle
                        className="h-7 w-7 shrink-0 text-red-600 dark:text-red-400"
                        aria-hidden="true"
                      />
                    )}
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        {quizResult.passed
                          ? 'Тест успешно пройден!'
                          : 'Проходной балл не набран'}
                      </h3>
                      <p className="mt-1 text-sm text-slate-700 dark:text-slate-300 tabular-nums">
                        Ваш результат: <strong>{quizResult.scorePercent}%</strong> (верно{' '}
                        {quizResult.correctCount} из {quizResult.totalQuestions}, порог —{' '}
                        {course.passingScore}%)
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRetakeQuiz}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Пересдать тест</span>
                    </button>
                    <button
                      type="button"
                      onClick={onBack}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0"
                    >
                      К списку курсов
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-4">
              {course.questions.map((question, idx) => {
                const selectedIds = answersByQuestionId[question.id] ?? [];
                const resultItem = quizResult?.items.find(
                  (i) => i.questionId === question.id
                );

                return (
                  <div
                    key={question.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900/50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          Вопрос {idx + 1}{' '}
                          {question.type === 'multiple'
                            ? '· Можно выбрать несколько'
                            : '· Один вариант'}
                        </span>
                        <h3 className="mt-1 text-sm sm:text-base font-medium text-slate-900 dark:text-white">
                          {question.text}
                        </h3>
                      </div>

                      {resultItem && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                            resultItem.isCorrect
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                          }`}
                        >
                          {resultItem.isCorrect ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Верно</span>
                            </>
                          ) : (
                            <>
                              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Ошибка</span>
                            </>
                          )}
                        </span>
                      )}
                    </div>

                    <div className="space-y-2">
                      {question.options.map((opt) => {
                        const isSelected = selectedIds.includes(opt.id);
                        const isCorrectOpt = question.correctOptionIds.includes(opt.id);

                        let rowClass =
                          'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70';

                        if (quizResult) {
                          if (isCorrectOpt) {
                            rowClass =
                              'border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/40';
                          } else if (isSelected && !isCorrectOpt) {
                            rowClass =
                              'border-red-300 bg-red-50/70 dark:border-red-800 dark:bg-red-950/40';
                          }
                        } else if (isSelected) {
                          rowClass =
                            'border-blue-500 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40';
                        }

                        return (
                          <label
                            key={opt.id}
                            className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm transition-colors ${rowClass}`}
                          >
                            <input
                              type={question.type === 'single' ? 'radio' : 'checkbox'}
                              name={`question-${question.id}`}
                              checked={isSelected}
                              disabled={Boolean(quizResult)}
                              onChange={() =>
                                handleSelectOption(question.id, opt.id, question.type)
                              }
                              className="h-4 w-4 border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-800"
                            />
                            <span className="text-slate-800 dark:text-slate-100">
                              {opt.text}
                            </span>
                          </label>
                        );
                      })}
                    </div>

                    {quizResult && question.explanation && (
                      <div className="rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          Пояснение:{' '}
                        </span>
                        {question.explanation}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {!quizResult && (
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={!allQuestionsAnswered || submitting}
                  onClick={() => void handleFinishQuiz()}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                  <span>{submitting ? 'Проверка...' : 'Завершить тест'}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {isZoomed && mode === 'slides' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Полноэкранный просмотр: слайд ${currentSlide}`}
          onClick={() => setIsZoomed(false)}
          className="fixed inset-0 z-50 flex flex-col bg-slate-950/95 p-4 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 pb-3 text-white"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-sm font-semibold tabular-nums whitespace-nowrap">
                Слайд {currentSlide} из {effectiveTotalSlides}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentSlide <= 1}
                  onClick={() => goToSlide(currentSlide - 1)}
                  aria-label="Предыдущий слайд"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-slate-900 text-white transition-colors hover:bg-slate-800 disabled:opacity-40"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={
                    currentSlide >= effectiveTotalSlides ||
                    isCurrentSlideLockedByHotspots
                  }
                  onClick={() => goToSlide(currentSlide + 1)}
                  aria-label="Следующий слайд"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-slate-900 text-white transition-colors hover:bg-slate-800 disabled:opacity-40"
                >
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              {isCurrentSlideLockedByHotspots && (
                <span className="hidden sm:inline text-xs text-blue-300">
                  Изучите обязательные точки (осталось: {unvisitedRequiredHotspots.length})
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsZoomed(false)}
              aria-label="Закрыть полноэкранный просмотр слайда"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-slate-900 text-white transition-colors hover:bg-slate-800"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 items-center justify-center overflow-auto"
          >
            <div className="w-full max-w-5xl">
              <PdfSlideCanvas
                presentationUrl={course.presentationUrl}
                pageNumber={currentSlide}
                onDocumentLoaded={handleDocumentLoaded}
                onStageClick={() => setActiveHotspotId(null)}
                allowFallbackStage={currentHotspots.length > 0}
                renderOverlay={() => (
                  <SlideHotspotsLayer
                    mode="player"
                    hotspots={currentHotspots}
                    activeHotspotId={activeHotspotId}
                    visitedHotspotIds={visitedSetForCurrentSlide}
                    articles={articles}
                    onSelectHotspot={handleSelectHotspot}
                    onClosePopover={() => setActiveHotspotId(null)}
                    onOpenArticle={(articleId) => {
                      setIsZoomed(false);
                      onOpenKnowledgeArticle(articleId);
                    }}
                  />
                )}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
