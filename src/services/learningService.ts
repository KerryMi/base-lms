import { supabase } from '../lib/supabase';
import { AppUser } from '../types/knowledge';
import {
  Course,
  CourseAssignment,
} from '../types/learning';
import {
  buildAssignmentProgressUpsertPayload,
  buildAssignmentQuizUpsertPayload,
  buildCourseAssignmentInsertPayload,
  buildCoursePayload,
  mapAssignmentRow,
  mapCourseRow,
  toValidUuidOrNull,
} from './learningMappers';
import { extractMissingColumnFromPgrstError, mapProfileRow } from './supabaseMappers';

function toLearningServiceError(error: {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}): Error {
  const err = new Error(error.message || 'Database error');
  return Object.assign(err, {
    code: error.code,
    details: error.details,
    hint: error.hint,
  });
}

const unsupportedColumnsByTable = new Map<string, Set<string>>();
let courseAssignmentOnConflictSupported = true;

export function resetLearningServiceSchemaCache(): void {
  unsupportedColumnsByTable.clear();
  courseAssignmentOnConflictSupported = true;
}

function isOnConflictConstraintMissingError(error: unknown): boolean {
  const err = error as { code?: string; message?: string } | null | undefined;
  if (err?.code === '42P10') return true;
  const msg = (err?.message ?? '').toLowerCase();
  return (
    msg.includes('no unique or exclusion constraint') ||
    msg.includes('on conflict specification')
  );
}

function stripUnsupportedColumns(
  tableName: string,
  payload: Record<string, unknown>
): Record<string, unknown> {
  const clean = { ...payload };
  const unsupported = unsupportedColumnsByTable.get(tableName);
  if (unsupported) {
    for (const col of unsupported) {
      delete clean[col];
    }
  }
  return clean;
}

function rememberUnsupportedColumn(tableName: string, column: string): void {
  let set = unsupportedColumnsByTable.get(tableName);
  if (!set) {
    set = new Set<string>();
    unsupportedColumnsByTable.set(tableName, set);
  }
  set.add(column);
}

async function executeResilientLearningWrite<T>(
  tableName: string,
  initialPayload: Record<string, unknown>,
  runQuery: (
    payload: Record<string, unknown>
  ) => PromiseLike<{
    data: T | null;
    error: { code?: string; message?: string; details?: string; hint?: string } | null;
  }>
): Promise<T | null> {
  const payload = stripUnsupportedColumns(tableName, initialPayload);
  for (let attempt = 0; attempt < 12; attempt++) {
    const { data, error } = await runQuery(payload);
    if (!error) return data;
    const missingCol = extractMissingColumnFromPgrstError(error);
    if (missingCol && missingCol in payload) {
      rememberUnsupportedColumn(tableName, missingCol);
      delete payload[missingCol];
      continue;
    }
    throw toLearningServiceError(error);
  }
  throw new Error('Не удалось сохранить запись: несовместимая структура таблицы.');
}

async function resolveCurrentAuthUserId(explicitUserId?: string): Promise<string | null> {
  const validExplicit = toValidUuidOrNull(explicitUserId);
  if (validExplicit) return validExplicit;
  try {
    if (typeof supabase.auth.getSession === 'function') {
      const { data: sessionData } = await supabase.auth.getSession();
      const sessionUserId = toValidUuidOrNull(sessionData?.session?.user?.id);
      if (sessionUserId) return sessionUserId;
    }
    const { data } = await supabase.auth.getUser();
    return toValidUuidOrNull(data.user?.id);
  } catch {
    return null;
  }
}

export interface LearningBundle {
  courses: Course[];
  assignments: CourseAssignment[];
  profiles: AppUser[];
}

export async function fetchLearningBundle(
  userId: string,
  canManage: boolean
): Promise<LearningBundle> {
  const safeUserId = await resolveCurrentAuthUserId(userId);

  const coursesPromise = canManage
    ? supabase.from('courses').select('*').order('created_at', { ascending: false })
    : (async () => {
        const res = await supabase
          .from('courses')
          .select('*')
          .neq('visibility', 'draft')
          .order('created_at', { ascending: false });
        if (
          res.error &&
          extractMissingColumnFromPgrstError(res.error) === 'visibility'
        ) {
          return supabase
            .from('courses')
            .select('*')
            .eq('is_published', true)
            .order('created_at', { ascending: false });
        }
        return res;
      })();

  const assignmentsPromise = canManage
    ? supabase.from('course_assignments').select('*').order('created_at', { ascending: false })
    : safeUserId
    ? supabase
        .from('course_assignments')
        .select('*')
        .eq('user_id', safeUserId)
        .order('created_at', { ascending: false })
    : Promise.resolve({ data: [] as Array<Record<string, unknown>>, error: null });

  const profilesPromise = canManage
    ? supabase.from('profiles').select('*')
    : Promise.resolve({ data: [] as Array<Record<string, unknown>>, error: null });

  const [coursesRes, assignmentsRes, profilesRes] = await Promise.all([
    coursesPromise,
    assignmentsPromise,
    profilesPromise,
  ]);

  if (coursesRes.error) {
    throw toLearningServiceError(coursesRes.error);
  }
  if (assignmentsRes.error) {
    throw toLearningServiceError(assignmentsRes.error);
  }
  if (profilesRes.error) {
    throw toLearningServiceError(profilesRes.error);
  }

  const courses = (coursesRes.data ?? []).map((row) =>
    mapCourseRow(row as Record<string, unknown>)
  );
  const assignments = (assignmentsRes.data ?? []).map((row) =>
    mapAssignmentRow(row as Record<string, unknown>)
  );
  const profiles = (profilesRes.data ?? []).map((row) =>
    mapProfileRow(row as Record<string, unknown>)
  );

  return { courses, assignments, profiles };
}

export async function createCourseInDb(
  courseData: Omit<Course, 'id' | 'createdAt' | 'updatedAt'>,
  createdByUserId?: string
): Promise<Course> {
  const id = crypto.randomUUID();
  const safeCreatedBy = await resolveCurrentAuthUserId(createdByUserId);
  const payload = buildCoursePayload(courseData, {
    id,
    createdByUserId: safeCreatedBy ?? undefined,
  });

  const data = await executeResilientLearningWrite('courses', payload, (cleanPayload) =>
    supabase.from('courses').insert(cleanPayload).select().maybeSingle()
  );

  if (data && typeof data === 'object') {
    return mapCourseRow(data as Record<string, unknown>);
  }

  return {
    ...courseData,
    id,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function updateCourseInDb(course: Course): Promise<Course> {
  const payload = buildCoursePayload(course);

  const data = await executeResilientLearningWrite('courses', payload, (cleanPayload) =>
    supabase.from('courses').update(cleanPayload).eq('id', course.id).select().maybeSingle()
  );

  if (data && typeof data === 'object') {
    return mapCourseRow(data as Record<string, unknown>);
  }

  return {
    ...course,
    updatedAt: new Date().toISOString(),
  };
}

export async function deleteCourseInDb(courseId: string): Promise<void> {
  const safeCourseId = toValidUuidOrNull(courseId);
  if (!safeCourseId) return;
  await supabase.from('course_assignments').delete().eq('course_id', safeCourseId);
  const { error } = await supabase.from('courses').delete().eq('id', safeCourseId);
  if (error) {
    throw toLearningServiceError(error);
  }
}

export async function assignCourseToUsersInDb(params: {
  courseId: string;
  userIds: string[];
  deadline: string | null;
  existingAssignments: CourseAssignment[];
  assignedByUserId?: string;
}): Promise<CourseAssignment[]> {
  const { courseId, userIds, deadline, existingAssignments, assignedByUserId } = params;
  const safeCourseId = toValidUuidOrNull(courseId);
  if (!safeCourseId) {
    throw new Error('Некорректный идентификатор курса');
  }
  const safeAssignedBy = await resolveCurrentAuthUserId(assignedByUserId);
  const results: CourseAssignment[] = [];
  const nowIso = new Date().toISOString();

  for (const rawUserId of userIds) {
    const safeUserId = toValidUuidOrNull(rawUserId);
    if (!safeUserId) continue;

    const existing = existingAssignments.find(
      (a) => a.courseId === safeCourseId && a.userId === safeUserId
    );

    if (existing) {
      const updated = await executeResilientLearningWrite(
        'course_assignments',
        {
          deadline,
          updated_at: nowIso,
        },
        (cleanPayload) =>
          supabase
            .from('course_assignments')
            .update(cleanPayload)
            .eq('id', existing.id)
            .select()
            .maybeSingle()
      );
      if (updated && typeof updated === 'object') {
        results.push(mapAssignmentRow(updated as Record<string, unknown>));
      } else {
        results.push({ ...existing, deadline });
      }
      continue;
    }

    const newId = crypto.randomUUID();
    const insertPayload = buildCourseAssignmentInsertPayload({
      id: newId,
      courseId: safeCourseId,
      userId: safeUserId,
      deadline,
      assignedByUserId: safeAssignedBy,
      nowIso,
    });
    const inserted = await executeResilientLearningWrite(
      'course_assignments',
      insertPayload,
      (cleanPayload) =>
        supabase.from('course_assignments').insert(cleanPayload).select().maybeSingle()
    );

    if (inserted && typeof inserted === 'object') {
      results.push(mapAssignmentRow(inserted as Record<string, unknown>));
    } else {
      results.push({
        id: newId,
        courseId: safeCourseId,
        userId: safeUserId,
        deadline,
        status: 'assigned',
        currentSlide: 1,
        bestScore: null,
        attemptsCount: 0,
        completedAt: null,
        createdAt: nowIso,
      });
    }
  }

  return results;
}

async function findExistingAssignmentInDb(
  courseId: string,
  userId: string
): Promise<CourseAssignment | null> {
  const safeCourseId = toValidUuidOrNull(courseId);
  const safeUserId = toValidUuidOrNull(userId);
  if (!safeCourseId || !safeUserId) {
    return null;
  }
  const { data, error } = await supabase
    .from('course_assignments')
    .select('*')
    .eq('course_id', safeCourseId)
    .eq('user_id', safeUserId)
    .maybeSingle();
  if (error || !data || typeof data !== 'object') {
    return null;
  }
  return mapAssignmentRow(data as Record<string, unknown>);
}

async function updateExistingAssignmentRow(
  assignmentId: string,
  payload: Record<string, unknown>
): Promise<Record<string, unknown> | null> {
  const updatePayload = { ...payload };
  delete updatePayload.id;
  delete updatePayload.created_at;
  delete updatePayload.course_id;
  delete updatePayload.user_id;
  delete updatePayload.assigned_by;

  const data = await executeResilientLearningWrite(
    'course_assignments',
    updatePayload,
    (cleanPayload) =>
      supabase
        .from('course_assignments')
        .update(cleanPayload)
        .eq('id', assignmentId)
        .select()
        .maybeSingle()
  );
  return data as Record<string, unknown> | null;
}

async function upsertCourseAssignmentInDb(
  payload: Record<string, unknown>,
  resolvedExisting: CourseAssignment | null,
  courseId?: string,
  userId?: string
): Promise<Record<string, unknown> | null> {
  if (resolvedExisting) {
    return updateExistingAssignmentRow(resolvedExisting.id, payload);
  }

  if (courseAssignmentOnConflictSupported) {
    try {
      const data = await executeResilientLearningWrite(
        'course_assignments',
        payload,
        (cleanPayload) =>
          supabase
            .from('course_assignments')
            .upsert(cleanPayload, { onConflict: 'course_id,user_id' })
            .select()
            .maybeSingle()
      );
      return data as Record<string, unknown> | null;
    } catch (err) {
      if (!isOnConflictConstraintMissingError(err)) {
        throw err;
      }
      courseAssignmentOnConflictSupported = false;
    }
  }

  try {
    const data = await executeResilientLearningWrite(
      'course_assignments',
      payload,
      (cleanPayload) =>
        supabase.from('course_assignments').insert(cleanPayload).select().maybeSingle()
    );
    return data as Record<string, unknown> | null;
  } catch (insertErr) {
    const insertCode = (insertErr as { code?: string })?.code;
    if (insertCode === '23505' && courseId && userId) {
      const concurrentExisting = await findExistingAssignmentInDb(courseId, userId);
      if (concurrentExisting) {
        return updateExistingAssignmentRow(concurrentExisting.id, payload);
      }
    }
    throw insertErr;
  }
}

export async function updateAssignmentProgressInDb(params: {
  courseId: string;
  userId: string;
  existingAssignment: CourseAssignment | null;
  nextSlide: number;
  completeCourse?: boolean;
}): Promise<CourseAssignment> {
  const safeCourseId = toValidUuidOrNull(params.courseId);
  const safeUserId = await resolveCurrentAuthUserId(params.userId);
  if (!safeCourseId || !safeUserId) {
    throw new Error('Некорректный идентификатор курса или сотрудника');
  }

  const resolvedExisting =
    params.existingAssignment ??
    (await findExistingAssignmentInDb(safeCourseId, safeUserId));

  const nowIso = new Date().toISOString();
  const payload = buildAssignmentProgressUpsertPayload({
    id: resolvedExisting?.id ?? crypto.randomUUID(),
    courseId: safeCourseId,
    userId: safeUserId,
    existingAssignment: resolvedExisting,
    nextSlide: params.nextSlide,
    completeCourse: params.completeCourse,
    nowIso,
  });

  const data = await upsertCourseAssignmentInDb(
    payload,
    resolvedExisting,
    safeCourseId,
    safeUserId
  );

  if (data && typeof data === 'object') {
    return mapAssignmentRow(data);
  }

  return mapAssignmentRow(payload);
}

export async function submitAssignmentQuizResultInDb(params: {
  courseId: string;
  userId: string;
  existingAssignment: CourseAssignment | null;
  scorePercent: number;
  passed: boolean;
  totalSlides: number;
}): Promise<CourseAssignment> {
  const safeCourseId = toValidUuidOrNull(params.courseId);
  const safeUserId = await resolveCurrentAuthUserId(params.userId);
  if (!safeCourseId || !safeUserId) {
    throw new Error('Некорректный идентификатор курса или сотрудника');
  }

  const resolvedExisting =
    params.existingAssignment ??
    (await findExistingAssignmentInDb(safeCourseId, safeUserId));

  const nowIso = new Date().toISOString();
  const payload = buildAssignmentQuizUpsertPayload({
    id: resolvedExisting?.id ?? crypto.randomUUID(),
    courseId: safeCourseId,
    userId: safeUserId,
    existingAssignment: resolvedExisting,
    scorePercent: params.scorePercent,
    passed: params.passed,
    totalSlides: params.totalSlides,
    nowIso,
  });

  const data = await upsertCourseAssignmentInDb(
    payload,
    resolvedExisting,
    safeCourseId,
    safeUserId
  );

  if (data && typeof data === 'object') {
    return mapAssignmentRow(data);
  }

  return mapAssignmentRow(payload);
}

export async function resetAssignmentProgressInDb(
  assignmentId: string
): Promise<CourseAssignment | null> {
  const safeAssignmentId = toValidUuidOrNull(assignmentId);
  if (!safeAssignmentId) return null;
  const nowIso = new Date().toISOString();
  const data = await executeResilientLearningWrite(
    'course_assignments',
    {
      status: 'assigned',
      current_slide: 1,
      best_score: null,
      attempts_count: 0,
      completed_at: null,
      updated_at: nowIso,
    },
    (cleanPayload) =>
      supabase
        .from('course_assignments')
        .update(cleanPayload)
        .eq('id', safeAssignmentId)
        .select()
        .maybeSingle()
  );

  if (data && typeof data === 'object') {
    return mapAssignmentRow(data as Record<string, unknown>);
  }
  return null;
}

export async function deleteAssignmentInDb(assignmentId: string): Promise<void> {
  const safeAssignmentId = toValidUuidOrNull(assignmentId);
  if (!safeAssignmentId) return;
  const { error } = await supabase
    .from('course_assignments')
    .delete()
    .eq('id', safeAssignmentId);
  if (error) {
    throw toLearningServiceError(error);
  }
}
