import { getAppPortalUrl } from '../config/supabase';
import { supabase } from '../lib/supabase';
import { AppUser } from '../types/knowledge';
import {
  EmailDispatchResult,
  EmailNotificationPayload,
  EmployeeInviteEmailDto,
} from '../types/notifications';
import { formatShortDateTwoDigitYear } from '../utils/dateFormat';

export const EMPLOYEE_INVITE_SUBJECT = 'Доступ к корпоративной платформе base';

export function buildCourseAssignedEmailContent(
  courseTitle: string,
  deadline: string | null
): { subject: string; bodyText: string } {
  const cleanTitle = courseTitle.trim() || 'Учебный курс';
  const shortDeadline = formatShortDateTwoDigitYear(deadline);
  const subject = `Вам назначен новый курс: ${cleanTitle}`;
  const bodyText = shortDeadline
    ? `Вам назначен новый курс «${cleanTitle}». Пройдите его до ${shortDeadline}`
    : `Вам назначен новый курс «${cleanTitle}». Пройдите его в удобное время в разделе Обучение`;
  return { subject, bodyText };
}

export async function sendEmailNotification(
  payload: EmailNotificationPayload
): Promise<EmailDispatchResult> {
  const portalUrl = payload.portalUrl || getAppPortalUrl();
  const body: EmailNotificationPayload = {
    ...payload,
    portalUrl,
  };

  try {
    const { data, error } = await supabase.functions.invoke('send-email', {
      body,
    });

    if (error) {
      console.warn('[notificationService] Edge Function unavailable or failed:', error);
      return {
        delivered: false,
        mode: 'client-fallback',
        message: 'Функция отправки почты не развёрнута или недоступна в текущей среде.',
      };
    }

    const resultObj =
      data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
    const mode =
      resultObj.mode === 'smtp'
        ? 'smtp'
        : resultObj.mode === 'dev-log'
        ? 'dev-log'
        : 'smtp';
    const message =
      typeof resultObj.message === 'string' && resultObj.message.trim()
        ? resultObj.message
        : 'Уведомление отправлено.';

    return {
      delivered: true,
      mode,
      message,
    };
  } catch (err) {
    console.warn('[notificationService] Unexpected email dispatch error:', err);
    return {
      delivered: false,
      mode: 'client-fallback',
      message: 'Не удалось связаться с сервисом отправки почты.',
    };
  }
}

export async function sendEmployeeInviteEmail(
  params: Omit<EmployeeInviteEmailDto, 'type'>
): Promise<EmailDispatchResult> {
  return sendEmailNotification({
    type: 'employee_invite',
    to: params.to.trim(),
    username: params.username.trim(),
    temporaryPassword: params.temporaryPassword,
    portalUrl: params.portalUrl || getAppPortalUrl(),
  });
}

export async function sendCourseAssignedEmails(params: {
  courseTitle: string;
  deadline: string | null;
  recipients: AppUser[];
}): Promise<EmailDispatchResult[]> {
  const portalUrl = getAppPortalUrl();
  const validRecipients = params.recipients.filter(
    (u) => typeof u.email === 'string' && u.email.includes('@')
  );

  return Promise.all(
    validRecipients.map((recipient) =>
      sendEmailNotification({
        type: 'course_assigned',
        to: recipient.email.trim(),
        recipientName: recipient.username,
        courseTitle: params.courseTitle,
        deadline: params.deadline,
        portalUrl,
      })
    )
  );
}
