import { supabase } from '../lib/supabase';
import { SignInDto, SignUpOwnerDto } from '../types/auth';
import { AppUser } from '../types/knowledge';
import {
  cleanUsernameHandle,
  executeResilientWrite,
  toServiceError,
  toValidUuidOrNull,
} from './supabaseHelpers';
import {
  formatUsernameHandle,
  getRoleDisplayName,
  mapProfileRow,
  normalizeRole,
} from './supabaseMappers';

export async function checkHasOwner(): Promise<boolean> {
  const { data, error } = await supabase.rpc('has_owner');
  if (error) {
    throw toServiceError(error);
  }
  return Boolean(data);
}

export async function signUpOwner(
  params: SignUpOwnerDto
): Promise<{ needsEmailConfirmation: boolean }> {
  const cleanUsername = cleanUsernameHandle(params.username);
  const { data, error } = await supabase.auth.signUp({
    email: params.email.trim(),
    password: params.password,
    options: {
      data: {
        username: cleanUsername,
      },
    },
  });

  if (error) {
    throw error;
  }

  return {
    needsEmailConfirmation: Boolean(data.user && !data.session),
  };
}

export async function signInWithEmailPassword(params: SignInDto): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({
    email: params.email.trim(),
    password: params.password,
  });

  if (error) {
    throw error;
  }
}

export async function signOutUser(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw error;
  }
}

export async function fetchUserProfile(
  userId: string,
  fallbackEmail?: string,
  fallbackMetadata?: Record<string, unknown>
): Promise<AppUser> {
  const metaMustChange = Boolean(fallbackMetadata?.must_change_password);

  const safeUserId = toValidUuidOrNull(userId);

  if (safeUserId) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', safeUserId)
        .maybeSingle();

      if (!error && data) {
        const mapped = mapProfileRow(data as Record<string, unknown>);
        return {
          ...mapped,
          mustChangePassword: Boolean(mapped.mustChangePassword || metaMustChange),
        };
      }

      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }
  }

  const metaRole = normalizeRole(fallbackMetadata?.role);
  const metaUsername = formatUsernameHandle(fallbackMetadata?.username, fallbackEmail);
  return {
    id: userId,
    email: fallbackEmail ?? '',
    username: metaUsername,
    displayName: getRoleDisplayName(metaRole),
    role: metaRole,
    mustChangePassword: metaMustChange,
  };
}

export async function completeForcedPasswordChange(
  userId: string,
  newPassword: string
): Promise<void> {
  const { error: authError } = await supabase.auth.updateUser({
    password: newPassword,
    data: {
      must_change_password: false,
    },
  });

  if (authError) {
    throw authError;
  }

  const safeUserId = toValidUuidOrNull(userId);
  if (!safeUserId) return;

  await executeResilientWrite(
    {
      must_change_password: false,
      updated_at: new Date().toISOString(),
    },
    (payload) => supabase.from('profiles').update(payload).eq('id', safeUserId)
  );
}
