import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecordedQueryCall, createChainableQuery } from './supabaseMock';

const recordedCalls: RecordedQueryCall[] = [];
const mockGetSession = vi.fn();
const mockGetUser = vi.fn();
const mockInvoke = vi.fn();
const mockStorageUpload = vi.fn();
const mockGetPublicUrl = vi.fn();

let tableHandler: (call: RecordedQueryCall) => { data: unknown; error: any } = () => ({
  data: null,
  error: null,
});

vi.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: (...args: unknown[]) => mockGetSession(...args),
      getUser: (...args: unknown[]) => mockGetUser(...args),
    },
    from: (table: string) =>
      createChainableQuery(table, (c) => tableHandler(c), recordedCalls),
    functions: {
      invoke: (...args: unknown[]) => mockInvoke(...args),
    },
    storage: {
      from: () => ({
        upload: (...args: unknown[]) => mockStorageUpload(...args),
        getPublicUrl: (...args: unknown[]) => mockGetPublicUrl(...args),
      }),
    },
  },
}));

import {
  assignCourseToUsersInDb,
  createCourseInDb,
  deleteAssignmentInDb,
  deleteCourseInDb,
  fetchLearningBundle,
  resetAssignmentProgressInDb,
  resetLearningServiceSchemaCache,
  submitAssignmentQuizResultInDb,
  updateAssignmentProgressInDb,
  updateCourseInDb,
} from '../learningService';
import {
  buildCourseAssignedEmailContent,
  sendCourseAssignedEmails,
} from '../notificationService';
import { uploadPresentationToStorage, uploadScreenshotToStorage } from '../storageService';

const VALID_USER_UUID = '11111111-1111-4111-8111-111111111111';
const VALID_COURSE_UUID = '22222222-2222-4222-8222-222222222222';
const VALID_ASSIGNER_UUID = '33333333-3333-4333-8333-333333333333';

describe('learningService, notificationService & storageService', () => {
  beforeEach(() => {
    recordedCalls.length = 0;
    mockGetSession.mockReset();
    mockGetUser.mockReset();
    mockInvoke.mockReset();
    mockStorageUpload.mockReset();
    mockGetPublicUrl.mockReset();
    resetLearningServiceSchemaCache();
    tableHandler = () => ({ data: null, error: null });
  });

  it('loads learning bundle for manager and reader using strict UUIDs', async () => {
    tableHandler = (call) => {
      if (call.table === 'courses') {
        return {
          data: [
            {
              id: VALID_COURSE_UUID,
              title: 'Безопасность',
              description: 'Курс',
              course_type: 'mandatory',
              client_id: null,
              presentation_url: 'https://cdn.test/deck.pdf',
              total_slides: 4,
              slide_notes: [{ slideNumber: 1, hotspots: [{ id: 'h1', x: 50, y: 50, title: 'T', description: 'D', required: true }] }],
              questions: [],
              passing_score: 80,
              visibility: 'public',
              is_published: true,
            },
          ],
          error: null,
        };
      }
      if (call.table === 'course_assignments') {
        return { data: [], error: null };
      }
      if (call.table === 'profiles') {
        return { data: [{ id: VALID_USER_UUID, email: 'a@b.ru', username: 'user', role: 'reader' }], error: null };
      }
      return { data: null, error: null };
    };

    const managerBundle = await fetchLearningBundle(VALID_ASSIGNER_UUID, true);
    expect(managerBundle.courses).toHaveLength(1);
    expect(managerBundle.courses[0].visibility).toBe('public');
    expect(managerBundle.courses[0].slideNotes[0].hotspots).toHaveLength(1);
    expect(managerBundle.profiles).toHaveLength(1);

    const readerBundle = await fetchLearningBundle(VALID_USER_UUID, false);
    expect(readerBundle.profiles).toEqual([]);
    const asgCall = recordedCalls.find(
      (c) => c.table === 'course_assignments' && c.filters.some((f) => f.method === 'eq')
    );
    expect(asgCall).toBeDefined();

    // Fallback to is_published when visibility column is missing in DB
    tableHandler = (call) => {
      if (call.table === 'courses') {
        const usedVisibilityFilter = call.filters.some(
          (f) => f.method === 'neq' && f.args[0] === 'visibility'
        );
        if (usedVisibilityFilter) {
          return {
            data: null,
            error: {
              code: 'PGRST204',
              message: "Could not find the 'visibility' column of 'courses' in the schema cache",
            },
          };
        }
        return {
          data: [{ id: VALID_COURSE_UUID, title: 'Legacy', is_published: true }],
          error: null,
        };
      }
      return { data: [], error: null };
    };
    const legacyBundle = await fetchLearningBundle(VALID_USER_UUID, false);
    expect(legacyBundle.courses[0].visibility).toBe('assigned_only');
  });

  it('creates, updates, assigns, upserts catalog progress, submits quiz, resets, and deletes courses', async () => {
    tableHandler = (call) => {
      if ((call.op === 'insert' || call.op === 'update' || call.op === 'upsert') && call.payload) {
        return { data: call.payload, error: null };
      }
      return { data: null, error: null };
    };

    const created = await createCourseInDb(
      {
        title: 'Новый курс',
        description: 'Описание',
        courseType: 'onboarding',
        clientId: 'all',
        presentationUrl: 'https://cdn.test/deck.pdf',
        totalSlides: 3,
        slideNotes: [],
        questions: [],
        passingScore: 80,
        visibility: 'public',
      },
      VALID_ASSIGNER_UUID
    );
    expect(created.title).toBe('Новый курс');

    const updated = await updateCourseInDb({ ...created, title: 'Обновлённый курс' });
    expect(updated.title).toBe('Обновлённый курс');

    const assignments = await assignCourseToUsersInDb({
      courseId: VALID_COURSE_UUID,
      userIds: [VALID_USER_UUID, '@not-a-uuid'],
      deadline: '2026-12-31T18:00:00Z',
      existingAssignments: [],
      assignedByUserId: VALID_ASSIGNER_UUID,
    });
    expect(assignments).toHaveLength(1);
    expect(assignments[0].userId).toBe(VALID_USER_UUID);

    // Self-enrollment upsert when existingAssignment is null
    const selfProgress = await updateAssignmentProgressInDb({
      courseId: VALID_COURSE_UUID,
      userId: VALID_USER_UUID,
      existingAssignment: null,
      nextSlide: 2,
    });
    expect(selfProgress.status).toBe('in_progress');
    expect(selfProgress.currentSlide).toBe(2);

    const progressUpsertCall = recordedCalls.find(
      (c) => c.table === 'course_assignments' && c.op === 'upsert'
    );
    expect(
      progressUpsertCall?.filters.find((f) => f.method === 'upsertOpts')?.args[0]
    ).toEqual({ onConflict: 'course_id,user_id' });
    const allowedAssignmentColumns = new Set([
      'id',
      'course_id',
      'user_id',
      'assigned_by',
      'deadline',
      'status',
      'current_slide',
      'best_score',
      'attempts_count',
      'completed_at',
      'created_at',
      'updated_at',
    ]);
    for (const key of Object.keys((progressUpsertCall?.payload as Record<string, unknown>) ?? {})) {
      expect(allowedAssignmentColumns.has(key)).toBe(true);
    }

    const quizPassed = await submitAssignmentQuizResultInDb({
      courseId: VALID_COURSE_UUID,
      userId: VALID_USER_UUID,
      existingAssignment: selfProgress,
      scorePercent: 90,
      passed: true,
      totalSlides: 3,
    });
    expect(quizPassed.status).toBe('completed');
    expect(quizPassed.bestScore).toBe(90);

    await resetAssignmentProgressInDb(quizPassed.id);
    await deleteAssignmentInDb(quizPassed.id);
    await deleteCourseInDb(VALID_COURSE_UUID);
    expect(recordedCalls.some((c) => c.table === 'courses' && c.op === 'delete')).toBe(true);
  });

  it('builds corporate course assignment emails and uploads PDFs/images to Supabase Storage', async () => {
    const emailCopy = buildCourseAssignedEmailContent('Регламент 1', '2026-11-27T18:00:00Z');
    expect(emailCopy.subject).toBe('Вам назначен новый курс: Регламент 1');
    expect(emailCopy.bodyText).toContain('Пройдите его до');

    const emptyCopy = buildCourseAssignedEmailContent('  ', null);
    expect(emptyCopy.subject).toBe('Вам назначен новый курс: Учебный курс');
    expect(emptyCopy.bodyText).toContain('удобное время');

    mockInvoke.mockResolvedValueOnce({ data: { mode: 'smtp', message: '' }, error: null });
    const emailResults = await sendCourseAssignedEmails({
      courseTitle: 'Регламент 1',
      deadline: null,
      recipients: [
        { id: VALID_USER_UUID, email: 'emp@corp.ru', username: '@emp', displayName: 'Читатель', role: 'reader' },
        { id: VALID_ASSIGNER_UUID, email: 'invalid-email', username: '@bad', displayName: 'Читатель', role: 'reader' },
      ],
    });
    expect(emailResults).toHaveLength(1);
    expect(emailResults[0].delivered).toBe(true);
    expect(emailResults[0].mode).toBe('smtp');

    mockStorageUpload
      .mockResolvedValueOnce({ error: { message: 'Failed to fetch' } })
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: null });
    mockGetPublicUrl.mockReturnValue({ data: { publicUrl: 'https://cdn.test/file.pdf' } });

    const pdfFile = new File(['%PDF'], 'Презентация тест.pdf', { type: 'application/pdf' });
    const pdfUrl = await uploadPresentationToStorage(pdfFile);
    expect(pdfUrl).toBe('https://cdn.test/file.pdf');
    expect(mockStorageUpload.mock.calls[0][0]).toMatch(/^[0-9]+_[a-z0-9]+\.pdf$/);

    const imgFile = new File(['pngdata'], 'shot.png', { type: 'image/png' });
    const imgUrl = await uploadScreenshotToStorage(imgFile);
    expect(imgUrl).toBe('https://cdn.test/file.pdf');
  });

  it('handles 42P10 upsert fallback, existing assignment update, and storage/email edge cases', async () => {
    // 42P10 fallback when unique index is absent
    tableHandler = (call) => {
      if (call.table === 'course_assignments' && call.op === 'upsert') {
        return { data: null, error: { code: '42P10', message: 'no unique constraint' } };
      }
      if (call.table === 'course_assignments' && call.op === 'select') {
        return { data: null, error: null };
      }
      if ((call.op === 'insert' || call.op === 'update') && call.payload) {
        return { data: call.payload, error: null };
      }
      return { data: null, error: null };
    };

    const insertedFallback = await updateAssignmentProgressInDb({
      courseId: VALID_COURSE_UUID,
      userId: VALID_USER_UUID,
      existingAssignment: null,
      nextSlide: 3,
      completeCourse: true,
    });
    expect(insertedFallback.status).toBe('completed');

    const updatedAssigns = await assignCourseToUsersInDb({
      courseId: VALID_COURSE_UUID,
      userIds: [VALID_USER_UUID],
      deadline: '2027-01-01T18:00:00Z',
      existingAssignments: [insertedFallback],
      assignedByUserId: VALID_ASSIGNER_UUID,
    });
    expect(updatedAssigns[0].deadline).toBe('2027-01-01T18:00:00Z');

    // Invalid PDF file throws localized validation error
    await expect(
      uploadPresentationToStorage(new File(['txt'], 'bad.txt', { type: 'text/plain' }))
    ).rejects.toThrow('Неподдерживаемый формат');

    // Missing public URL throws error
    mockStorageUpload.mockResolvedValue({ error: null });
    mockGetPublicUrl.mockReturnValue({ data: { publicUrl: '' } });
    await expect(
      uploadPresentationToStorage(new File(['%PDF'], 'deck.pdf', { type: 'application/pdf' }))
    ).rejects.toThrow('публичную ссылку');

    // Email catch fallback
    mockInvoke.mockRejectedValue(new Error('network down'));
    const failedEmails = await sendCourseAssignedEmails({
      courseTitle: '',
      deadline: null,
      recipients: [
        { id: VALID_USER_UUID, email: 'emp@corp.ru', username: '@emp', displayName: 'Читатель', role: 'reader' },
      ],
    });
    expect(failedEmails[0].delivered).toBe(false);
    expect(failedEmails[0].mode).toBe('client-fallback');
  });

  it('optimizes large images via canvas, falls back safely on errors, and validates screenshot uploads', async () => {
    const origImage = globalThis.Image;
    let shouldErrorImage = false;
    class MockImage {
      width = 2400;
      height = 1800;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_val: string) {
        queueMicrotask(() => {
          if (shouldErrorImage) {
            this.onerror?.();
          } else {
            this.onload?.();
          }
        });
      }
    }
    vi.stubGlobal('Image', MockImage);

    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);

    let returnSmallerBlob = true;
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      const size = returnSmallerBlob ? 1024 : 400 * 1024;
      cb(new Blob([new Uint8Array(size)], { type: 'image/webp' }));
    });

    mockStorageUpload.mockResolvedValue({ error: null });
    mockGetPublicUrl.mockReturnValue({ data: { publicUrl: 'https://cdn.test/img.webp' } });

    const bigPng = new File([new Uint8Array(250 * 1024)], 'big.png', { type: 'image/png' });
    const webpUrl = await uploadScreenshotToStorage(bigPng);
    expect(webpUrl).toBe('https://cdn.test/img.webp');
    expect(drawImage).toHaveBeenCalled();

    // When webp blob is larger than original, keeps original JPEG file
    returnSmallerBlob = false;
    const bigJpg = new File([new Uint8Array(250 * 1024)], 'big.jpg', { type: 'image/jpeg' });
    await uploadScreenshotToStorage(bigJpg);

    // Image decode failure falls back to original file
    shouldErrorImage = true;
    const bigWebp = new File([new Uint8Array(250 * 1024)], 'big.webp', { type: 'image/webp' });
    await uploadScreenshotToStorage(bigWebp);

    // GIF skips canvas optimization
    const gifFile = new File([new Uint8Array(250 * 1024)], 'anim.gif', { type: 'image/gif' });
    await uploadScreenshotToStorage(gifFile);

    // Invalid image type rejects
    await expect(
      uploadScreenshotToStorage(new File(['bad'], 'bad.exe', { type: 'application/octet-stream' }))
    ).rejects.toThrow();

    // Missing publicUrl for screenshot throws
    mockGetPublicUrl.mockReturnValue({ data: { publicUrl: '' } });
    await expect(uploadScreenshotToStorage(gifFile)).rejects.toThrow('публичную ссылку');

    // Storage upload error throws
    mockStorageUpload.mockResolvedValue({ error: new Error('bucket full') });
    await expect(uploadScreenshotToStorage(gifFile)).rejects.toThrow('bucket full');

    vi.stubGlobal('Image', origImage);
  });

  it('handles learningService validation, DB errors, and 42P10 existing assignment update', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    mockGetUser.mockResolvedValue({ data: { user: null } });
    const skippedBundle = await fetchLearningBundle('1', false);
    expect(skippedBundle).toEqual({ courses: [], assignments: [], profiles: [] });
    expect(recordedCalls.some((c) => c.table === 'course_assignments')).toBe(false);

    // When a real auth session exists, invalid explicit '1' falls back to session.user.id UUID
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: VALID_USER_UUID } } } });
    tableHandler = () => ({ data: [], error: null });
    await fetchLearningBundle('1', false);
    expect(
      recordedCalls.some(
        (c) =>
          c.table === 'course_assignments' &&
          c.filters.some((f) => f.method === 'eq' && f.args[0] === 'user_id' && f.args[1] === VALID_USER_UUID)
      )
    ).toBe(true);

    tableHandler = (call) =>
      call.table === 'courses'
        ? { data: null, error: { message: 'courses err' } }
        : { data: [], error: null };
    await expect(fetchLearningBundle(VALID_USER_UUID, false)).rejects.toThrow('courses err');

    tableHandler = (call) =>
      call.table === 'course_assignments'
        ? { data: null, error: { message: 'assign err' } }
        : { data: [], error: null };
    await expect(fetchLearningBundle(VALID_USER_UUID, false)).rejects.toThrow('assign err');

    tableHandler = (call) =>
      call.table === 'profiles'
        ? { data: null, error: { message: 'profiles err' } }
        : { data: [], error: null };
    await expect(fetchLearningBundle(VALID_USER_UUID, true)).rejects.toThrow('profiles err');

    await expect(
      assignCourseToUsersInDb({
        courseId: 'bad-course',
        userIds: [VALID_USER_UUID],
        deadline: null,
        existingAssignments: [],
      })
    ).rejects.toThrow('Некорректный идентификатор курса');

    await expect(
      updateAssignmentProgressInDb({
        courseId: 'bad-course',
        userId: VALID_USER_UUID,
        existingAssignment: null,
        nextSlide: 1,
      })
    ).rejects.toThrow('Некорректный идентификатор курса');

    await expect(
      submitAssignmentQuizResultInDb({
        courseId: 'bad-course',
        userId: VALID_USER_UUID,
        existingAssignment: null,
        scorePercent: 50,
        passed: false,
        totalSlides: 2,
      })
    ).rejects.toThrow('Некорректный идентификатор курса');

    // Existing assignment uses direct UPDATE by id without firing upsert ?on_conflict=
    recordedCalls.length = 0;
    tableHandler = (call) => {
      if (call.table === 'course_assignments' && call.op === 'update' && call.payload) {
        return {
          data: {
            ...(call.payload as object),
            id: VALID_ASSIGNER_UUID,
            course_id: VALID_COURSE_UUID,
            user_id: VALID_USER_UUID,
          },
          error: null,
        };
      }
      return { data: null, error: null };
    };
    const existingRes = await submitAssignmentQuizResultInDb({
      courseId: VALID_COURSE_UUID,
      userId: VALID_USER_UUID,
      existingAssignment: {
        id: VALID_ASSIGNER_UUID,
        courseId: VALID_COURSE_UUID,
        userId: VALID_USER_UUID,
        deadline: null,
        status: 'in_progress',
        currentSlide: 2,
        bestScore: 50,
        attemptsCount: 1,
        completedAt: null,
      },
      scorePercent: 85,
      passed: true,
      totalSlides: 3,
    });
    expect(existingRes.status).toBe('completed');
    expect(existingRes.bestScore).toBe(85);
    expect(recordedCalls.some((c) => c.op === 'upsert')).toBe(false);
    expect(recordedCalls.some((c) => c.op === 'update')).toBe(true);

    // Caches missing column (PGRST204) and 42P10 across slide updates so 400 is never repeated
    resetLearningServiceSchemaCache();
    recordedCalls.length = 0;
    tableHandler = (call) => {
      if (call.table === 'course_assignments' && call.op === 'select') {
        return { data: null, error: null };
      }
      if (call.table === 'course_assignments' && call.op === 'upsert') {
        return {
          data: null,
          error: { code: '42P10', message: 'there is no unique or exclusion constraint' },
        };
      }
      if (
        call.table === 'course_assignments' &&
        (call.op === 'insert' || call.op === 'update') &&
        call.payload
      ) {
        if ('updated_at' in (call.payload as Record<string, unknown>)) {
          return {
            data: null,
            error: {
              code: 'PGRST204',
              message: "Could not find the 'updated_at' column of 'course_assignments' in the schema cache",
            },
          };
        }
        return {
          data: {
            ...(call.payload as object),
            id: VALID_ASSIGNER_UUID,
            course_id: VALID_COURSE_UUID,
            user_id: VALID_USER_UUID,
          },
          error: null,
        };
      }
      return { data: null, error: null };
    };

    const slide2 = await updateAssignmentProgressInDb({
      courseId: VALID_COURSE_UUID,
      userId: VALID_USER_UUID,
      existingAssignment: null,
      nextSlide: 2,
    });
    expect(slide2.currentSlide).toBe(2);

    recordedCalls.length = 0;
    // Slide 3 updates directly without upsert and without re-sending missing 'updated_at'
    const slide3 = await updateAssignmentProgressInDb({
      courseId: VALID_COURSE_UUID,
      userId: VALID_USER_UUID,
      existingAssignment: slide2,
      nextSlide: 3,
    });
    expect(slide3.currentSlide).toBe(3);
    expect(recordedCalls).toHaveLength(1);
    expect(recordedCalls[0].op).toBe('update');
    expect((recordedCalls[0].payload as Record<string, unknown>).updated_at).toBeUndefined();

    // Even a new null-assignment call skips upsert after 42P10 was cached and recovers from 23505 race
    recordedCalls.length = 0;
    tableHandler = (call) => {
      if (call.table === 'course_assignments' && call.op === 'select') {
        return {
          data:
            recordedCalls.filter((c) => c.op === 'select').length > 1
              ? {
                  id: VALID_ASSIGNER_UUID,
                  course_id: VALID_COURSE_UUID,
                  user_id: VALID_USER_UUID,
                  status: 'in_progress',
                  current_slide: 2,
                }
              : null,
          error: null,
        };
      }
      if (call.table === 'course_assignments' && call.op === 'insert') {
        return { data: null, error: { code: '23505', message: 'duplicate key value' } };
      }
      if (call.table === 'course_assignments' && call.op === 'update' && call.payload) {
        return {
          data: {
            ...(call.payload as object),
            id: VALID_ASSIGNER_UUID,
            course_id: VALID_COURSE_UUID,
            user_id: VALID_USER_UUID,
          },
          error: null,
        };
      }
      return { data: null, error: null };
    };
    const slide4 = await updateAssignmentProgressInDb({
      courseId: VALID_COURSE_UUID,
      userId: VALID_USER_UUID,
      existingAssignment: null,
      nextSlide: 4,
    });
    expect(slide4.currentSlide).toBe(4);
    expect(recordedCalls.some((c) => c.op === 'upsert')).toBe(false);

    tableHandler = () => ({ data: null, error: { message: 'del fail' } });
    await expect(deleteCourseInDb(VALID_COURSE_UUID)).rejects.toThrow('del fail');
    await expect(deleteAssignmentInDb(VALID_ASSIGNER_UUID)).rejects.toThrow('del fail');
  });
});
