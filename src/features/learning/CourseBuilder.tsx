import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  MapPin,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { Article, ClientInfo } from '../../types/knowledge';
import {
  Course,
  CourseType,
  CourseVisibility,
  QuizQuestion,
  QuizQuestionType,
  SlideHotspot,
  SlideNote,
} from '../../types/learning';
import { uploadPresentationToStorage } from '../../services/storageService';
import { detectPdfPageCount } from '../../utils/pdfUtils';
import { translateError } from '../../utils/errorTranslator';
import { COURSE_TYPE_LABELS, COURSE_VISIBILITY_OPTIONS } from '../../utils/learning';
import { CustomSelect, CustomSelectOption } from '../../components/CustomSelect';
import { PdfSlideCanvas } from './PdfSlideCanvas';
import { SlideHotspotsLayer } from './SlideHotspotsLayer';

interface CourseBuilderProps {
  mode: 'create' | 'edit';
  initialCourse: Course | null;
  clients: ClientInfo[];
  articles: Article[];
  onSave: (
    courseData: Omit<Course, 'id' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onCancel: () => void;
  onRequestDelete?: (course: Course) => void;
}

function createEmptyQuestion(): QuizQuestion {
  const opt1 = crypto.randomUUID();
  const opt2 = crypto.randomUUID();
  return {
    id: crypto.randomUUID(),
    text: '',
    type: 'single',
    options: [
      { id: opt1, text: '' },
      { id: opt2, text: '' },
    ],
    correctOptionIds: [opt1],
    explanation: '',
  };
}

export function CourseBuilder({
  mode,
  initialCourse,
  clients,
  articles,
  onSave,
  onCancel,
  onRequestDelete,
}: CourseBuilderProps) {
  const [title, setTitle] = useState(initialCourse?.title ?? '');
  const [description, setDescription] = useState(initialCourse?.description ?? '');
  const [courseType, setCourseType] = useState<CourseType>(
    initialCourse?.courseType ?? 'mandatory'
  );
  const [clientId, setClientId] = useState<string>(initialCourse?.clientId ?? 'all');
  const [passingScore, setPassingScore] = useState<number>(
    initialCourse?.passingScore ?? 80
  );
  const [visibility, setVisibility] = useState<CourseVisibility>(
    initialCourse?.visibility ?? 'public'
  );
  const [presentationUrl, setPresentationUrl] = useState<string>(
    initialCourse?.presentationUrl ?? ''
  );
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [totalSlides, setTotalSlides] = useState<number>(
    initialCourse?.totalSlides ?? 1
  );
  const [slideNotes, setSlideNotes] = useState<SlideNote[]>(
    initialCourse?.slideNotes ?? []
  );
  const [questions, setQuestions] = useState<QuizQuestion[]>(
    initialCourse?.questions ?? []
  );

  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [pdfUploadError, setPdfUploadError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [previewSlide, setPreviewSlide] = useState(1);
  const [hotspotPlacementMode, setHotspotPlacementMode] = useState(false);
  const [selectedHotspotId, setSelectedHotspotId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const clientOptions: CustomSelectOption[] = useMemo(
    () => [
      { value: 'all', label: 'Без привязки к клиенту' },
      ...clients
        .filter((c) => c.id !== 'all')
        .map((c) => ({
          value: c.id,
          label: c.name,
          description: c.shortDesc || undefined,
        })),
    ],
    [clients]
  );

  const articleOptions: CustomSelectOption[] = useMemo(
    () => [
      { value: '', label: 'Без привязки к статье' },
      ...articles.map((a) => ({
        value: a.id,
        label: a.title,
        description: a.category,
      })),
    ],
    [articles]
  );

  const articleTitleById = useMemo(
    () => new Map(articles.map((a) => [a.id, a.title])),
    [articles]
  );

  const handlePdfFile = async (file: File) => {
    if (uploadingPdf) return;
    setFormError(null);
    setPdfUploadError(null);
    setUploadingPdf(true);
    try {
      const pageCount = await detectPdfPageCount(file).catch(() => 1);
      setTotalSlides(pageCount);
      const url = await uploadPresentationToStorage(file);
      setPresentationUrl(url);
      setUploadedFileName(file.name);
    } catch (err) {
      const translated = translateError(err);
      setPdfUploadError(
        `${translated}. Попробуйте загрузить файл ещё раз или вставьте прямую ссылку в поле «URL презентации» ниже.`
      );
      setFormError(translated);
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleAddSlideNote = () => {
    const usedSlides = new Set(slideNotes.map((n) => n.slideNumber));
    let nextSlide = 1;
    while (usedSlides.has(nextSlide) && nextSlide < totalSlides) {
      nextSlide += 1;
    }
    setSlideNotes((prev) => [
      ...prev,
      { slideNumber: nextSlide, note: '', articleId: '', articleTitle: '' },
    ]);
  };

  const handleUpdateSlideNote = (index: number, patch: Partial<SlideNote>) => {
    setSlideNotes((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  };

  const handleRemoveSlideNote = (index: number) => {
    setSlideNotes((prev) => prev.filter((_, idx) => idx !== index));
  };

  const previewSlideNote = useMemo(
    () => slideNotes.find((n) => n.slideNumber === previewSlide) ?? null,
    [slideNotes, previewSlide]
  );

  const previewSlideHotspots: SlideHotspot[] = useMemo(
    () => previewSlideNote?.hotspots ?? [],
    [previewSlideNote]
  );

  const selectedHotspot = useMemo(
    () => previewSlideHotspots.find((h) => h.id === selectedHotspotId) ?? null,
    [previewSlideHotspots, selectedHotspotId]
  );

  const setHotspotsForSlide = (
    slideNum: number,
    updater: (current: SlideHotspot[]) => SlideHotspot[]
  ) => {
    setSlideNotes((prev) => {
      const existingIdx = prev.findIndex((n) => n.slideNumber === slideNum);
      if (existingIdx >= 0) {
        const current = prev[existingIdx].hotspots ?? [];
        const nextHotspots = updater(current);
        return prev.map((item, idx) =>
          idx === existingIdx ? { ...item, hotspots: nextHotspots } : item
        );
      }
      const nextHotspots = updater([]);
      if (nextHotspots.length === 0) return prev;
      return [
        ...prev,
        {
          slideNumber: slideNum,
          note: '',
          hotspots: nextHotspots,
        },
      ];
    });
  };

  const handlePlaceHotspot = (coords: { x: number; y: number }) => {
    const newId = crypto.randomUUID();
    const nextNumber = previewSlideHotspots.length + 1;
    const newHotspot: SlideHotspot = {
      id: newId,
      x: coords.x,
      y: coords.y,
      title: `Точка ${nextNumber}`,
      description: '',
      required: false,
    };
    setHotspotsForSlide(previewSlide, (curr) => [...curr, newHotspot]);
    setSelectedHotspotId(newId);
    setHotspotPlacementMode(false);
  };

  const handleUpdateHotspot = (hotspotId: string, patch: Partial<SlideHotspot>) => {
    setHotspotsForSlide(previewSlide, (curr) =>
      curr.map((h) => (h.id === hotspotId ? { ...h, ...patch } : h))
    );
  };

  const handleRemoveHotspot = (hotspotId: string) => {
    setHotspotsForSlide(previewSlide, (curr) =>
      curr.filter((h) => h.id !== hotspotId)
    );
    if (selectedHotspotId === hotspotId) {
      setSelectedHotspotId(null);
    }
  };

  const handleAddQuestion = () => {
    setQuestions((prev) => [...prev, createEmptyQuestion()]);
  };

  const handleRemoveQuestion = (qId: string) => {
    setQuestions((prev) => prev.filter((q) => q.id !== qId));
  };

  const handleUpdateQuestion = (qId: string, patch: Partial<QuizQuestion>) => {
    setQuestions((prev) =>
      prev.map((q) => (q.id === qId ? { ...q, ...patch } : q))
    );
  };

  const handleChangeQuestionType = (qId: string, nextType: QuizQuestionType) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        const nextCorrect =
          nextType === 'single'
            ? q.correctOptionIds.slice(0, 1)
            : q.correctOptionIds;
        return {
          ...q,
          type: nextType,
          correctOptionIds:
            nextCorrect.length > 0
              ? nextCorrect
              : q.options[0]
              ? [q.options[0].id]
              : [],
        };
      })
    );
  };

  const handleAddOption = (qId: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        return {
          ...q,
          options: [...q.options, { id: crypto.randomUUID(), text: '' }],
        };
      })
    );
  };

  const handleUpdateOptionText = (qId: string, optId: string, text: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        return {
          ...q,
          options: q.options.map((o) => (o.id === optId ? { ...o, text } : o)),
        };
      })
    );
  };

  const handleRemoveOption = (qId: string, optId: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId || q.options.length <= 2) return q;
        const nextOptions = q.options.filter((o) => o.id !== optId);
        let nextCorrect = q.correctOptionIds.filter((id) => id !== optId);
        if (nextCorrect.length === 0 && nextOptions[0]) {
          nextCorrect = [nextOptions[0].id];
        }
        return {
          ...q,
          options: nextOptions,
          correctOptionIds: nextCorrect,
        };
      })
    );
  };

  const handleToggleCorrectOption = (qId: string, optId: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        if (q.type === 'single') {
          return { ...q, correctOptionIds: [optId] };
        }
        const exists = q.correctOptionIds.includes(optId);
        const next = exists
          ? q.correctOptionIds.filter((id) => id !== optId)
          : [...q.correctOptionIds, optId];
        return { ...q, correctOptionIds: next };
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError('Укажите название курса.');
      return;
    }

    const cleanUrl = presentationUrl.trim();
    if (!cleanUrl) {
      setFormError('Загрузите PDF-презентацию или укажите ссылку на неё.');
      return;
    }

    if (uploadingPdf) {
      setFormError('Дождитесь завершения загрузки PDF-презентации.');
      return;
    }

    const cleanSlides = Math.max(1, Math.round(totalSlides || 1));
    const cleanPassingScore = Math.max(1, Math.min(100, Math.round(passingScore || 80)));

    const normalizedNotes: SlideNote[] = slideNotes
      .map((n) => {
        const cleanHotspots: SlideHotspot[] = (n.hotspots ?? []).map((h, idx) => ({
          id: h.id || `hs-${n.slideNumber}-${idx + 1}`,
          x: h.x,
          y: h.y,
          title: h.title.trim() || `Точка ${idx + 1}`,
          description: h.description.trim(),
          ...(h.articleId?.trim()
            ? {
                articleId: h.articleId.trim(),
                articleTitle:
                  articleTitleById.get(h.articleId.trim()) ||
                  h.articleTitle ||
                  undefined,
              }
            : {}),
          required: Boolean(h.required),
        }));

        return {
          slideNumber: Math.max(1, Math.min(cleanSlides, Math.round(n.slideNumber || 1))),
          note: n.note?.trim() || undefined,
          articleId: n.articleId?.trim() || undefined,
          articleTitle: n.articleId
            ? articleTitleById.get(n.articleId) || n.articleTitle || undefined
            : undefined,
          ...(cleanHotspots.length > 0 ? { hotspots: cleanHotspots } : {}),
        };
      })
      .filter((n) =>
        Boolean(n.note || n.articleId || (n.hotspots && n.hotspots.length > 0))
      );

    const normalizedQuestions: QuizQuestion[] = [];
    for (let idx = 0; idx < questions.length; idx++) {
      const q = questions[idx];
      const qText = q.text.trim();
      if (!qText) {
        setFormError(`Заполните текст вопроса №${idx + 1}.`);
        return;
      }
      const cleanOpts = q.options
        .map((o) => ({ id: o.id, text: o.text.trim() }))
        .filter((o) => o.text.length > 0);
      if (cleanOpts.length < 2) {
        setFormError(`У вопроса №${idx + 1} должно быть минимум 2 заполненных варианта ответа.`);
        return;
      }
      const validOptIds = new Set(cleanOpts.map((o) => o.id));
      const cleanCorrect = q.correctOptionIds.filter((id) => validOptIds.has(id));
      if (cleanCorrect.length === 0) {
        setFormError(`Выберите правильный вариант ответа для вопроса №${idx + 1}.`);
        return;
      }
      normalizedQuestions.push({
        id: q.id,
        text: qText,
        type: q.type,
        options: cleanOpts,
        correctOptionIds: q.type === 'single' ? [cleanCorrect[0]] : cleanCorrect,
        explanation: q.explanation?.trim() || undefined,
      });
    }

    setSaving(true);
    try {
      await onSave(
        {
          title: cleanTitle,
          description: description.trim(),
          courseType,
          clientId,
          presentationUrl: cleanUrl,
          totalSlides: cleanSlides,
          slideNotes: normalizedNotes,
          questions: normalizedQuestions,
          passingScore: cleanPassingScore,
          visibility,
        },
        mode === 'edit' ? initialCourse?.id : undefined
      );
    } catch (err) {
      setFormError(translateError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="pb-24 md:pb-16">
      <div className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-950/95">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3.5 md:px-6 xl:px-10">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>К курсам</span>
            </button>
            <h1 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-white truncate">
              {mode === 'edit' ? 'Редактирование курса' : 'Новый учебный курс'}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {mode === 'edit' && initialCourse && onRequestDelete && (
              <button
                type="button"
                onClick={() => onRequestDelete(initialCourse)}
                aria-label="Удалить курс"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-red-800 dark:hover:bg-red-950/50 dark:hover:text-red-300 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Удалить</span>
              </button>
            )}

            <button
              type="submit"
              disabled={saving || uploadingPdf}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{saving ? 'Сохранение...' : 'Сохранить курс'}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-4xl space-y-6 px-4 pt-6 md:px-6 xl:px-10">
        {formError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900/50">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Основная информация
          </h2>

          <div>
            <label
              htmlFor="course-title-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Название курса *
            </label>
            <input
              id="course-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например: Онбординг нового сотрудника — регламенты и стандарты работы"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900"
              required
            />
          </div>

          <div>
            <label
              htmlFor="course-desc-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Описание
            </label>
            <textarea
              id="course-desc-input"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Чему научится сотрудник и какие процессы покрывает курс..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Тип курса
              </span>
              <div className="mt-1.5">
                <CustomSelect
                  value={courseType}
                  onChange={(v) => setCourseType(v as CourseType)}
                  searchable={false}
                  ariaLabel="Тип курса"
                  options={(['onboarding', 'mandatory', 'optional'] as CourseType[]).map(
                    (type) => ({
                      value: type,
                      label: COURSE_TYPE_LABELS[type],
                    })
                  )}
                />
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Клиент (опционально)
              </span>
              <div className="mt-1.5">
                <CustomSelect
                  value={clientId}
                  onChange={setClientId}
                  options={clientOptions}
                  ariaLabel="Привязка к клиенту"
                  searchPlaceholder="Поиск клиента..."
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="course-pass-score"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Проходной балл (%)
              </label>
              <input
                id="course-pass-score"
                type="number"
                min={1}
                max={100}
                value={passingScore}
                onChange={(e) => setPassingScore(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-blue-500 dark:focus:bg-slate-900"
              />
            </div>
          </div>

          <fieldset className="pt-1 space-y-2">
            <legend className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Доступность курса
            </legend>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {COURSE_VISIBILITY_OPTIONS.map((opt) => {
                const selected = visibility === opt.value;
                return (
                  <label
                    key={opt.value}
                    className={`flex cursor-pointer flex-col gap-1 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                      selected
                        ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                        : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="course-visibility"
                        value={opt.value}
                        checked={selected}
                        onChange={() => setVisibility(opt.value)}
                        className="h-3.5 w-3.5 border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-600 dark:bg-slate-800"
                      />
                      <span
                        className={`text-xs font-semibold ${
                          selected
                            ? 'text-blue-900 dark:text-blue-100'
                            : 'text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        {opt.label}
                      </span>
                    </div>
                    <span className="pl-5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                      {opt.description}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Презентация (PDF)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Загрузите PDF-файл: количество слайдов определится автоматически.
              </p>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handlePdfFile(file);
              e.target.value = '';
            }}
            className="hidden"
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!uploadingPdf) setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (uploadingPdf) return;
              const file = e.dataTransfer.files?.[0];
              if (file) void handlePdfFile(file);
            }}
            onClick={() => {
              if (!uploadingPdf) fileInputRef.current?.click();
            }}
            role="button"
            tabIndex={0}
            aria-disabled={uploadingPdf}
            onKeyDown={(e) => {
              if (uploadingPdf) return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-7 text-center transition-colors ${
              uploadingPdf
                ? 'cursor-wait border-blue-300 bg-blue-50/40 dark:border-blue-800 dark:bg-blue-950/20'
                : dragActive
                ? 'cursor-pointer border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
                : 'cursor-pointer border-slate-300 bg-slate-50/70 hover:border-blue-400 hover:bg-slate-100/70 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-blue-600 dark:hover:bg-slate-800/70'
            }`}
          >
            {uploadingPdf ? (
              <div className="flex items-center gap-2 text-sm font-medium text-blue-600 dark:text-blue-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>Загрузка презентации в Storage...</span>
              </div>
            ) : (
              <>
                <Upload className="h-6 w-6 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                  Перетащите PDF-файл сюда или нажмите для выбора
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Поддерживается формат .pdf
                </p>
              </>
            )}
          </div>

          {pdfUploadError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{pdfUploadError}</span>
            </div>
          )}

          {presentationUrl && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/30 dark:text-emerald-300">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate font-medium">
                  {uploadedFileName || presentationUrl}
                </span>
              </div>
              <span className="font-semibold tabular-nums">Слайдов: {totalSlides}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="course-pdf-url"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                URL презентации (заполняется автоматически или вручную)
              </label>
              <input
                id="course-pdf-url"
                type="url"
                value={presentationUrl}
                onChange={(e) => {
                  setPresentationUrl(e.target.value);
                  if (uploadedFileName) setUploadedFileName('');
                  if (pdfUploadError) setPdfUploadError(null);
                }}
                placeholder="https://... (прямая ссылка на PDF)"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="course-total-slides"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Количество слайдов
              </label>
              <input
                id="course-total-slides"
                type="number"
                min={1}
                value={totalSlides}
                onChange={(e) => {
                  const next = Math.max(1, Number(e.target.value) || 1);
                  setTotalSlides(next);
                  setPreviewSlide((curr) => Math.min(curr, next));
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-blue-500 dark:focus:bg-slate-900"
              />
            </div>
          </div>

          {presentationUrl.trim() && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Интерактивные точки на слайде (Hotspots)
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Включите режим добавления и кликните прямо по слайду, чтобы расставить всплывающие подсказки.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                    <button
                      type="button"
                      disabled={previewSlide <= 1}
                      onClick={() => {
                        setPreviewSlide((s) => Math.max(1, s - 1));
                        setSelectedHotspotId(null);
                      }}
                      aria-label="Предыдущий слайд предпросмотра"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <span className="px-2 text-xs font-medium text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                      Слайд {previewSlide} из {Math.max(1, totalSlides)}
                    </span>
                    <button
                      type="button"
                      disabled={previewSlide >= Math.max(1, totalSlides)}
                      onClick={() => {
                        setPreviewSlide((s) => Math.min(Math.max(1, totalSlides), s + 1));
                        setSelectedHotspotId(null);
                      }}
                      aria-label="Следующий слайд предпросмотра"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setHotspotPlacementMode((prev) => !prev)}
                    aria-pressed={hotspotPlacementMode}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      hotspotPlacementMode
                        ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-500'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white'
                    }`}
                  >
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {hotspotPlacementMode
                        ? 'Кликните по слайду...'
                        : 'Добавить интерактивную точку (Hotspot)'}
                    </span>
                  </button>
                </div>
              </div>

              {hotspotPlacementMode && (
                <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-xs font-medium text-blue-800 dark:border-blue-900/70 dark:bg-blue-950/40 dark:text-blue-200">
                  Режим расстановки активен: кликните в нужную область слайда ниже, чтобы поставить маркер.
                </div>
              )}

              <PdfSlideCanvas
                presentationUrl={presentationUrl}
                pageNumber={previewSlide}
                onDocumentLoaded={(n) => setTotalSlides(n)}
                onStageClick={hotspotPlacementMode ? handlePlaceHotspot : undefined}
                stagePlacementActive={hotspotPlacementMode}
                allowFallbackStage
                renderOverlay={() => (
                  <SlideHotspotsLayer
                    mode="builder"
                    hotspots={previewSlideHotspots}
                    activeHotspotId={selectedHotspotId}
                    onSelectHotspot={(hotspot) => {
                      setSelectedHotspotId(hotspot.id);
                      setHotspotPlacementMode(false);
                    }}
                  />
                )}
              />

              {previewSlideHotspots.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {previewSlideHotspots.map((hotspot, idx) => {
                      const isSelected = hotspot.id === selectedHotspotId;
                      return (
                        <button
                          key={hotspot.id}
                          type="button"
                          onClick={() => setSelectedHotspotId(hotspot.id)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                            isSelected
                              ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="tabular-nums font-semibold">{idx + 1}.</span>
                          <span className="max-w-[160px] truncate">
                            {hotspot.title.trim() || `Точка ${idx + 1}`}
                          </span>
                          {hotspot.required && (
                            <span className="text-[10px] text-amber-600 dark:text-amber-400">
                              · обязат.
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {selectedHotspot && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900/70">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                          Настройка точки ({selectedHotspot.x}% · {selectedHotspot.y}%)
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveHotspot(selectedHotspot.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-red-800 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Удалить точку</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="hotspot-title-input"
                            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                          >
                            Заголовок подсказки
                          </label>
                          <input
                            id="hotspot-title-input"
                            type="text"
                            value={selectedHotspot.title}
                            onChange={(e) =>
                              handleUpdateHotspot(selectedHotspot.id, {
                                title: e.target.value,
                              })
                            }
                            placeholder="Например: Кнопка подтверждения"
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900"
                          />
                        </div>

                        <div>
                          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                            Статья из Базы знаний (опционально)
                          </span>
                          <div className="mt-1">
                            <CustomSelect
                              value={selectedHotspot.articleId ?? ''}
                              onChange={(artId) =>
                                handleUpdateHotspot(selectedHotspot.id, {
                                  articleId: artId,
                                  articleTitle: artId
                                    ? articleTitleById.get(artId) ?? ''
                                    : '',
                                })
                              }
                              options={articleOptions}
                              ariaLabel="Статья для интерактивной точки"
                              searchPlaceholder="Найти статью..."
                            />
                          </div>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="hotspot-desc-input"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Текст всплывающей подсказки
                        </label>
                        <textarea
                          id="hotspot-desc-input"
                          rows={2}
                          value={selectedHotspot.description}
                          onChange={(e) =>
                            handleUpdateHotspot(selectedHotspot.id, {
                              description: e.target.value,
                            })
                          }
                          placeholder="Поясните сотруднику, на что обратить внимание в этой области экрана..."
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900"
                        />
                      </div>

                      <label className="flex cursor-pointer items-center gap-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedHotspot.required)}
                          onChange={(e) =>
                            handleUpdateHotspot(selectedHotspot.id, {
                              required: e.target.checked,
                            })
                          }
                          className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-800"
                        />
                        <span>Обязательно кликнуть для перехода на следующий слайд</span>
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Заметки и ссылки на статьи базы знаний
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Показываются сотруднику под конкретным слайдом во время обучения.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddSlideNote}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Добавить заметку</span>
            </button>
          </div>

          {slideNotes.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Заметки к слайдам не добавлены.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {slideNotes.map((note, idx) => (
                <div key={idx} className="space-y-3 py-4 first:pt-1 last:pb-1">
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="w-28">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Слайд №
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={Math.max(1, totalSlides)}
                        value={note.slideNumber}
                        onChange={(e) =>
                          handleUpdateSlideNote(idx, {
                            slideNumber: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-blue-500 dark:focus:bg-slate-900"
                      />
                    </div>

                    <div className="flex-1 min-w-[200px]">
                      <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Связанная статья базы знаний
                      </span>
                      <div className="mt-1">
                        <CustomSelect
                          value={note.articleId ?? ''}
                          onChange={(artId) =>
                            handleUpdateSlideNote(idx, {
                              articleId: artId,
                              articleTitle: artId ? articleTitleById.get(artId) ?? '' : '',
                            })
                          }
                          options={articleOptions}
                          ariaLabel={`Статья для слайда ${note.slideNumber}`}
                          searchPlaceholder="Найти статью..."
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveSlideNote(idx)}
                      aria-label="Удалить заметку к слайду"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:border-red-800 dark:hover:bg-red-950/50 dark:hover:text-red-300 shrink-0"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Комментарий к слайду
                    </label>
                    <textarea
                      rows={2}
                      value={note.note ?? ''}
                      onChange={(e) =>
                        handleUpdateSlideNote(idx, { note: e.target.value })
                      }
                      placeholder="Краткое пояснение, чек-поинт или важный нюанс для этого слайда..."
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Итоговый тест ({questions.length})
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Если вопросов нет, сотрудник сможет завершить курс сразу после просмотра всех слайдов.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddQuestion}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Добавить вопрос</span>
            </button>
          </div>

          {questions.length === 0 ? (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              <BookOpen className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <span>Вопросы теста пока не добавлены.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {questions.map((question, qIdx) => (
                <div key={question.id} className="space-y-3 py-5 first:pt-1 last:pb-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Вопрос {qIdx + 1}
                    </span>
                    <div className="flex items-center gap-2">
                      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800/70">
                        <button
                          type="button"
                          onClick={() => handleChangeQuestionType(question.id, 'single')}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                            question.type === 'single'
                              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                          }`}
                        >
                          Один ответ
                        </button>
                        <button
                          type="button"
                          onClick={() => handleChangeQuestionType(question.id, 'multiple')}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                            question.type === 'multiple'
                              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                          }`}
                        >
                          Несколько ответов
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveQuestion(question.id)}
                        aria-label={`Удалить вопрос ${qIdx + 1}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:border-red-800 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={question.text}
                    onChange={(e) =>
                      handleUpdateQuestion(question.id, { text: e.target.value })
                    }
                    placeholder="Введите текст вопроса..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900"
                  />

                  <div className="space-y-2">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Отметьте правильный(е) вариант(ы):
                    </div>
                    {question.options.map((opt, optIdx) => {
                      const isCorrect = question.correctOptionIds.includes(opt.id);
                      return (
                        <div key={opt.id} className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleCorrectOption(question.id, opt.id)}
                            aria-label={`Отметить вариант ${optIdx + 1} как правильный`}
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                              isCorrect
                                ? 'border-emerald-500 bg-emerald-500 text-white'
                                : 'border-slate-300 bg-white text-transparent hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-500'
                            }`}
                          >
                            <Check className="h-4 w-4" aria-hidden="true" />
                          </button>

                          <input
                            type="text"
                            value={opt.text}
                            onChange={(e) =>
                              handleUpdateOptionText(question.id, opt.id, e.target.value)
                            }
                            placeholder={`Вариант ответа ${optIdx + 1}`}
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900"
                          />

                          <button
                            type="button"
                            disabled={question.options.length <= 2}
                            onClick={() => handleRemoveOption(question.id, opt.id)}
                            aria-label="Удалить вариант ответа"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:border-red-800 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => handleAddOption(question.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                      <span>Добавить вариант</span>
                    </button>
                  </div>

                  <div>
                    <input
                      type="text"
                      value={question.explanation ?? ''}
                      onChange={(e) =>
                        handleUpdateQuestion(question.id, { explanation: e.target.value })
                      }
                      placeholder="Пояснение после ответа (необязательно)"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </form>
  );
}
