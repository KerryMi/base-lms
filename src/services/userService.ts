import { createEphemeralAuthClient, supabase } from '../lib/supabase';
import { CreateEmployeeDto, CreateEmployeeResult } from '../types/auth';
import { AppUser, UserRole } from '../types/knowledge';
import { generateTemporaryPassword } from '../utils/password';
import { sendEmployeeInviteEmail } from './notificationService';
import {
  cleanUsernameHandle,
  executeResilientWrite,
  toServiceError,
  toValidUuidOrNull,
} from './supabaseHelpers';
import { mapProfileRow } from './supabaseMappers';

export async function fetchAllProfiles(): Promise<AppUser[]> {
  const { data, error } = await supabase.from('profiles').select('*');
  if (error) {
    throw toServiceError(error);
  }

  const roleWeight: Record<UserRole, number> = { owner: 0, editor: 1, reader: 2 };
  return (data ?? [])
    .map((row) => mapProfileRow(row as Record<string, unknown>))
    .sort((a, b) => {
      const diff = roleWeight[a.role] - roleWeight[b.role];
      if (diff !== 0) return diff;
      return a.username.localeCompare(b.username, 'ru');
    });
}

export async function createEmployeeAccount(
  params: CreateEmployeeDto
): Promise<CreateEmployeeResult> {
  const ephemeral = createEphemeralAuthClient();
  const cleanEmail = params.email.trim();
  const cleanUsername = cleanUsernameHandle(params.username);
  const temporaryPassword =
    params.temporaryPassword?.trim() || generateTemporaryPassword();

  const { data, error } = await ephemeral.auth.signUp({
    email: cleanEmail,
    password: temporaryPassword,
    options: {
      data: {
        username: cleanUsername,
        role: params.role,
        must_change_password: true,
      },
    },
  });

  if (error) {
    throw error;
  }

  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error('Пользователь с таким email уже зарегистрирован');
  }

  // Give DB trigger a moment to insert the profile row, then ensure must_change_password = true
  await new Promise((r) => setTimeout(r, 350));

  const createdUserId = data.user?.id ?? null;
  if (createdUserId) {
    try {
      await executeResilientWrite(
        {
          id: createdUserId,
          email: cleanEmail,
          username: cleanUsername,
          role: params.role,
          must_change_password: true,
        },
        (payload) =>
          supabase
            .from('profiles')
            .upsert(payload, { onConflict: 'id' })
            .select()
            .maybeSingle()
      );
    } catch (profileErr) {
      // Non-fatal if trigger/RLS handles profile insertion; user_metadata retains must_change_password
      console.warn('[userService] Profile flag sync notice:', profileErr);
    }
  }

  const emailNotification = await sendEmployeeInviteEmail({
    to: cleanEmail,
    username: cleanUsername,
    temporaryPassword,
  });

  return {
    userId: createdUserId,
    email: cleanEmail,
    username: `@${cleanUsername}`,
    role: params.role,
    temporaryPassword,
    needsEmailConfirmation: Boolean(data.user && !data.session),
    emailNotification,
  };
}

export async function updateEmployeeRole(
  userId: string,
  role: 'editor' | 'reader'
): Promise<void> {
  const safeUserId = toValidUuidOrNull(userId);
  if (!safeUserId) {
    throw new Error('Некорректный идентификатор сотрудника');
  }
  const { error } = await supabase
    .from('profiles')
    .update({ role })
    .eq('id', safeUserId);

  if (error) {
    throw toServiceError(error);
  }
}

export async function deleteEmployeeAccess(userId: string): Promise<void> {
  const safeUserId = toValidUuidOrNull(userId);
  if (!safeUserId) {
    throw new Error('Некорректный идентификатор сотрудника');
  }
  const { error } = await supabase.from('profiles').delete().eq('id', safeUserId);
  if (error) {
    throw toServiceError(error);
  }
}
