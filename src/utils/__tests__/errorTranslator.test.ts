import { beforeEach, describe, expect, it, vi } from 'vitest';
import { translateError } from '../errorTranslator';

describe('translateError', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('translates Supabase Auth errors into Russian', () => {
    expect(translateError({ message: 'Invalid login credentials' })).toBe(
      'Неверный email или пароль'
    );
    expect(translateError({ message: 'Email not confirmed' })).toContain('Email ещё не подтверждён');
    expect(translateError({ message: 'User already registered' })).toBe(
      'Пользователь с таким email уже зарегистрирован'
    );
    expect(translateError({ message: 'Password should be at least 6 characters' })).toBe(
      'Пароль должен содержать минимум 6 символов'
    );
    expect(translateError({ message: 'Unable to validate email address: invalid format' })).toBe(
      'Укажите корректный email-адрес'
    );
    expect(translateError({ message: 'over_email_send_rate_limit' })).toContain('Слишком много попыток');
    expect(translateError({ message: 'JWT expired' })).toContain('Сессия истекла');
    expect(translateError({ message: 'Signups not allowed for this instance' })).toContain(
      'Самостоятельная регистрация отключена'
    );
  });

  it('translates PostgreSQL and PostgREST error codes and messages', () => {
    expect(translateError({ code: '23502', message: 'violates not-null constraint' })).toContain(
      'Не заполнено обязательное поле'
    );
    expect(translateError({ code: '23503', message: 'violates foreign key constraint' })).toContain(
      'Ошибка связи данных'
    );
    expect(translateError({ code: '23505', message: 'duplicate key value' })).toBe(
      'Запись с такими данными уже существует'
    );
    expect(translateError({ code: '22P02', message: 'invalid input syntax for type uuid' })).toContain(
      'Некорректный идентификатор записи'
    );
    expect(translateError({ code: '42501', message: 'new row violates row-level security' })).toBe(
      'Недостаточно прав для выполнения этого действия'
    );
    expect(translateError({ code: 'PGRST116', message: 'The result contains 0 rows' })).toBe(
      'Запрашиваемая запись не найдена'
    );
    expect(translateError({ message: 'Payload too large' })).toContain('превышает допустимый лимит');
  });

  it('translates HTTP/2, Storage, and generic network errors', () => {
    expect(translateError(new Error('net::ERR_HTTP2_PROTOCOL_ERROR'))).toContain('Storage');
    const storageErr = Object.assign(new Error('Failed to fetch'), {
      name: 'StorageUnknownError',
    });
    expect(translateError(storageErr)).toContain('Storage');
    expect(translateError(new TypeError('Failed to fetch'))).toBe(
      'Ошибка соединения с сервером базы данных'
    );
  });

  it('passes through clean Russian UI messages and blocks leaked English technical text', () => {
    expect(translateError(new Error('Введите корректный email и пароль'))).toBe(
      'Введите корректный email и пароль'
    );
    expect(
      translateError(new Error('Ошибка Storage при загрузке PNG в Supabase для username'))
    ).toBe('Ошибка Storage при загрузке PNG в Supabase для username');

    const leakedMixed = translateError(
      new Error('Ошибка выполнения SQL exception column foo does not exist')
    );
    expect(leakedMixed).not.toContain('SQL exception');
    expect(leakedMixed).toContain('Ошибка при выполнении операции');

    expect(translateError(null)).toContain('Ошибка при выполнении операции');
    expect(translateError('Some unknown raw english failure')).toContain(
      'Ошибка при выполнении операции'
    );
    expect(translateError({ status: 429, message: 'rate limit' })).toContain('Слишком много');
    expect(translateError({ msg: 'session_not_found' })).toContain('Сессия истекла');
    expect(translateError({ error: 'timed out' })).toContain('соединения');
    expect(
      translateError(
        Object.assign(new Error('wrapper'), {
          code: 42501,
          cause: new Error('row-level security'),
        })
      )
    ).toContain('Недостаточно прав');
  });
});
