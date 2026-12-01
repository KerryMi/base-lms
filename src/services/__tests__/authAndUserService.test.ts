import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecordedQueryCall, createChainableQuery } from './supabaseMock';

const recordedCalls: RecordedQueryCall[] = [];
const mockRpc = vi.fn();
const mockSignUp = vi.fn();
const mockSignInWithPassword = vi.fn();
const mockSignOut = vi.fn();
const mockUpdateUser = vi.fn();
const mockEphemeralSignUp = vi.fn();
const mockInvoke = vi.fn();
let tableHandler: (call: RecordedQueryCall) => { data: unknown; error: any } = () => ({
  data: null,
  error: null,
});

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (table: string) =>
      createChainableQuery(table, (c) => tableHandler(c), recordedCalls),
    auth: {
      signUp: (...args: unknown[]) => mockSignUp(...args),
      signInWithPassword: (...args: unknown[]) => mockSignInWithPassword(...args),
      signOut: (...args: unknown[]) => mockSignOut(...args),
      updateUser: (...args: unknown[]) => mockUpdateUser(...args),
    },
    functions: {
      invoke: (...args: unknown[]) => mockInvoke(...args),
    },
  },
  createEphemeralAuthClient: () => ({
    auth: {
      signUp: (...args: unknown[]) => mockEphemeralSignUp(...args),
    },
  }),
}));

import {
  checkHasOwner,
  completeForcedPasswordChange,
  fetchUserProfile,
  signInWithEmailPassword,
  signOutUser,
  signUpOwner,
} from '../authService';
import {
  createEmployeeAccount,
  deleteEmployeeAccess,
  fetchAllProfiles,
  updateEmployeeRole,
} from '../userService';

const VALID_USER_UUID = '11111111-1111-4111-8111-111111111111';
const VALID_OWNER_UUID = '22222222-2222-4222-8222-222222222222';
const VALID_READER_UUID = '33333333-3333-4333-8333-333333333333';

describe('authService & userService', () => {
  beforeEach(() => {
    recordedCalls.length = 0;
    mockRpc.mockReset();
    mockSignUp.mockReset();
    mockSignInWithPassword.mockReset();
    mockSignOut.mockReset();
    mockUpdateUser.mockReset();
    mockEphemeralSignUp.mockReset();
    mockInvoke.mockReset();
    tableHandler = () => ({ data: null, error: null });
  });

  it('checks owner presence and handles owner signup without creating default folders or articles', async () => {
    mockRpc.mockResolvedValue({ data: false, error: null });
    expect(await checkHasOwner()).toBe(false);

    mockSignUp.mockResolvedValue({
      data: { user: { id: 'owner-1' }, session: null },
      error: null,
    });
    const res = await signUpOwner({
      email: ' owner@corp.ru ',
      password: 'Password1!',
      username: '@chief',
    });
    expect(res.needsEmailConfirmation).toBe(true);
    expect(mockSignUp).toHaveBeenCalledWith({
      email: 'owner@corp.ru',
      password: 'Password1!',
      options: { data: { username: 'chief' } },
    });
    expect(recordedCalls.filter((c) => c.table !== 'profiles')).toEqual([]);
  });

  it('signs in, signs out, fetches profile, and completes forced password change', async () => {
    mockSignInWithPassword.mockResolvedValue({ error: null });
    await signInWithEmailPassword({ email: 'u@corp.ru', password: 'Secret1!' });
    expect(mockSignInWithPassword).toHaveBeenCalledTimes(1);

    mockSignOut.mockResolvedValue({ error: null });
    await signOutUser();
    expect(mockSignOut).toHaveBeenCalledTimes(1);

    tableHandler = () => ({
      data: {
        id: VALID_USER_UUID,
        email: 'u@corp.ru',
        username: 'ivan',
        role: 'editor',
        must_change_password: true,
      },
      error: null,
    });
    const profile = await fetchUserProfile(VALID_USER_UUID);
    expect(profile.username).toBe('@ivan');
    expect(profile.role).toBe('editor');
    expect(profile.mustChangePassword).toBe(true);

    mockUpdateUser.mockResolvedValue({ error: null });
    tableHandler = () => ({ data: null, error: null });
    await completeForcedPasswordChange(VALID_USER_UUID, 'NewStrong1!');
    expect(mockUpdateUser).toHaveBeenCalledWith({
      password: 'NewStrong1!',
      data: { must_change_password: false },
    });
    const profileUpdate = recordedCalls.find(
      (c) => c.table === 'profiles' && c.op === 'update'
    );
    expect((profileUpdate?.payload as Record<string, unknown>).must_change_password).toBe(false);
  });

  it('creates an employee with auto-generated 12-char password, must_change_password=true, and sends invite email', async () => {
    mockEphemeralSignUp.mockResolvedValue({
      data: { user: { id: 'emp-1', identities: [{ id: 'i1' }] }, session: null },
      error: null,
    });
    mockInvoke.mockResolvedValue({
      data: { mode: 'smtp', message: 'Письмо отправлено' },
      error: null,
    });

    const created = await createEmployeeAccount({
      email: 'new@corp.ru',
      username: '@newbie',
      role: 'reader',
    });

    expect(created.userId).toBe('emp-1');
    expect(created.temporaryPassword).toHaveLength(12);
    expect(created.emailNotification.delivered).toBe(true);
    expect(mockEphemeralSignUp).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'new@corp.ru',
        options: {
          data: {
            username: 'newbie',
            role: 'reader',
            must_change_password: true,
          },
        },
      })
    );
    expect(mockInvoke).toHaveBeenCalledWith(
      'send-email',
      expect.objectContaining({
        body: expect.objectContaining({
          type: 'employee_invite',
          to: 'new@corp.ru',
          temporaryPassword: created.temporaryPassword,
        }),
      })
    );
  });

  it('lists sorted profiles, updates role, and deletes employee access', async () => {
    tableHandler = (call) => {
      if (call.op === 'select') {
        return {
          data: [
            { id: VALID_READER_UUID, email: 'r@c.ru', username: 'reader', role: 'reader' },
            { id: VALID_OWNER_UUID, email: 'o@c.ru', username: 'owner', role: 'owner' },
          ],
          error: null,
        };
      }
      return { data: null, error: null };
    };

    const list = await fetchAllProfiles();
    expect(list.map((u) => u.role)).toEqual(['owner', 'reader']);

    await updateEmployeeRole(VALID_READER_UUID, 'editor');
    await deleteEmployeeAccess(VALID_READER_UUID);
    expect(recordedCalls.some((c) => c.op === 'update' && c.table === 'profiles')).toBe(true);
    expect(recordedCalls.some((c) => c.op === 'delete' && c.table === 'profiles')).toBe(true);
  });

  it('handles auth/user errors, metadata profile fallback, and email fallback gracefully', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'rpc fail' } });
    await expect(checkHasOwner()).rejects.toThrow('rpc fail');

    mockSignUp.mockResolvedValue({ data: {}, error: new Error('signup err') });
    await expect(
      signUpOwner({ email: 'a@b.ru', password: 'Password1!', username: 'a' })
    ).rejects.toThrow('signup err');

    mockSignInWithPassword.mockResolvedValue({ error: new Error('bad creds') });
    await expect(signInWithEmailPassword({ email: 'a@b.ru', password: '123' })).rejects.toThrow(
      'bad creds'
    );

    mockSignOut.mockResolvedValue({ error: new Error('signout err') });
    await expect(signOutUser()).rejects.toThrow('signout err');

    tableHandler = () => ({ data: null, error: null });
    const fallback = await fetchUserProfile('1', 'meta@corp.ru', {
      role: 'editor',
      username: 'meta_ed',
      must_change_password: true,
    });
    expect(fallback.role).toBe('editor');
    expect(fallback.username).toBe('@meta_ed');
    expect(fallback.mustChangePassword).toBe(true);
    expect(recordedCalls.some((c) => c.table === 'profiles')).toBe(false);

    mockEphemeralSignUp.mockResolvedValue({
      data: { user: { id: 'dup-1', identities: [] }, session: null },
      error: null,
    });
    await expect(
      createEmployeeAccount({ email: 'dup@corp.ru', username: 'dup', role: 'reader' })
    ).rejects.toThrow('уже зарегистрирован');

    mockEphemeralSignUp.mockResolvedValue({
      data: { user: { id: 'emp-2', identities: [{ id: 'i2' }] }, session: null },
      error: null,
    });
    mockInvoke.mockResolvedValue({ data: null, error: new Error('edge down') });
    const withFallbackEmail = await createEmployeeAccount({
      email: 'ok@corp.ru',
      username: 'ok',
      role: 'editor',
    });
    expect(withFallbackEmail.emailNotification.delivered).toBe(false);
    expect(withFallbackEmail.emailNotification.mode).toBe('client-fallback');

    await expect(updateEmployeeRole('1', 'editor')).rejects.toThrow('Некорректный идентификатор');
    await expect(deleteEmployeeAccess('1')).rejects.toThrow('Некорректный идентификатор');

    tableHandler = () => ({ data: null, error: { code: '42501', message: 'denied' } });
    await expect(fetchAllProfiles()).rejects.toThrow('denied');
    await expect(updateEmployeeRole(VALID_READER_UUID, 'editor')).rejects.toThrow('denied');
    await expect(deleteEmployeeAccess(VALID_READER_UUID)).rejects.toThrow('denied');
  });
});
