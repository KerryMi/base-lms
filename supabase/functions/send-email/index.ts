import nodemailer from 'npm:nodemailer@6.9.16';

interface EmployeeInvitePayload {
  type: 'employee_invite';
  to: string;
  username: string;
  temporaryPassword: string;
  portalUrl?: string;
}

interface CourseAssignedPayload {
  type: 'course_assigned';
  to: string;
  recipientName?: string;
  courseTitle: string;
  deadline: string | null;
  portalUrl?: string;
}

type EmailRequestPayload = EmployeeInvitePayload | CourseAssignedPayload;

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function escapeHtml(raw: string): string {
  return raw.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return ch;
    }
  });
}

function sanitizeHttpUrl(raw: string | undefined): string {
  const candidate = (raw ?? '').trim();
  if (!candidate) return '';
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString().replace(/\/+$/, '');
    }
    return '';
  } catch {
    return '';
  }
}

function formatShortDateTwoDigitYear(isoDeadline: string | null): string | null {
  if (!isoDeadline || !isoDeadline.trim()) return null;
  const parsed = new Date(isoDeadline);
  if (Number.isNaN(parsed.getTime())) return null;
  const dd = String(parsed.getDate()).padStart(2, '0');
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const yy = String(parsed.getFullYear()).slice(-2);
  return `${dd}.${mm}.${yy}`;
}

function isValidEmail(raw: string): boolean {
  const clean = raw.trim();
  return clean.length >= 5 && clean.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
}

function buildEmailMessage(
  payload: EmailRequestPayload,
  appUrl: string
): { subject: string; text: string; html: string } {
  const safePortalUrl = appUrl || sanitizeHttpUrl(payload.portalUrl) || 'https://base.local';
  const escapedPortalUrl = escapeHtml(safePortalUrl);

  if (payload.type === 'employee_invite') {
    const subject = 'Доступ к корпоративной платформе base';
    const cleanEmail = payload.to.trim();
    const cleanHandle = payload.username.trim().startsWith('@')
      ? payload.username.trim()
      : `@${payload.username.trim()}`;

    const text = [
      `Здравствуйте, ${cleanHandle}!`,
      '',
      'Вам предоставлен доступ к корпоративной платформе знаний и обучения «base».',
      `Портал: ${safePortalUrl}`,
      `Логин (Email): ${cleanEmail}`,
      `Временный пароль: ${payload.temporaryPassword}`,
      '',
      'Обратите внимание: при первом входе система попросит сменить временный пароль на постоянный.',
    ].join('\n');

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px;">
        <h2 style="margin: 0 0 12px; font-size: 20px; color: #0f172a;">Доступ к корпоративной платформе base</h2>
        <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #334155;">
          Здравствуйте, <strong>${escapeHtml(cleanHandle)}</strong>! Для вас создана учётная запись в корпоративной платформе знаний и обучения.
        </p>
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px; margin-bottom: 16px; font-size: 14px; line-height: 1.7;">
          <div><strong>Ссылка на портал:</strong> <a href="${escapedPortalUrl}" style="color: #2563eb;">${escapedPortalUrl}</a></div>
          <div><strong>Логин (Email):</strong> ${escapeHtml(cleanEmail)}</div>
          <div><strong>Временный пароль:</strong> <code style="background: #e2e8f0; padding: 2px 6px; border-radius: 4px; font-family: monospace;">${escapeHtml(payload.temporaryPassword)}</code></div>
        </div>
        <p style="margin: 0 0 16px; font-size: 13px; line-height: 1.5; color: #475569;">
          При первом входе в систему потребуется обязательно заменить временный пароль на постоянный.
        </p>
        <a href="${escapedPortalUrl}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 10px 18px; border-radius: 8px;">
          Войти в base
        </a>
      </div>
    `.trim();

    return { subject, text, html };
  }

  const courseTitle = payload.courseTitle.trim() || 'Учебный курс';
  const shortDeadline = formatShortDateTwoDigitYear(payload.deadline);
  const subject = `Вам назначен новый курс: ${courseTitle}`;
  const instructionText = shortDeadline
    ? `Вам назначен новый курс «${courseTitle}». Пройдите его до ${shortDeadline}`
    : `Вам назначен новый курс «${courseTitle}». Пройдите его в удобное время в разделе Обучение`;

  const text = `${instructionText}\n\nПерейти к обучению: ${safePortalUrl}`;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px;">
      <h2 style="margin: 0 0 12px; font-size: 20px; color: #0f172a;">Назначено новое обучение</h2>
      <p style="margin: 0 0 18px; font-size: 14px; line-height: 1.6; color: #334155;">
        ${escapeHtml(instructionText)}
      </p>
      <a href="${escapedPortalUrl}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 10px 18px; border-radius: 8px;">
        Открыть раздел Обучение
      </a>
    </div>
  `.trim();

  return { subject, text, html };
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse(405, { ok: false, error: 'Method not allowed' });
  }

  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    return jsonResponse(401, { ok: false, error: 'Missing authorization token' });
  }

  let payload: EmailRequestPayload;
  try {
    payload = (await req.json()) as EmailRequestPayload;
  } catch {
    return jsonResponse(400, { ok: false, error: 'Invalid JSON body' });
  }

  if (!payload || typeof payload !== 'object' || !isValidEmail(payload.to ?? '')) {
    return jsonResponse(400, { ok: false, error: 'Invalid recipient email address' });
  }

  if (payload.type === 'employee_invite') {
    if (!payload.username?.trim() || !payload.temporaryPassword?.trim()) {
      return jsonResponse(400, { ok: false, error: 'Missing invite fields' });
    }
  } else if (payload.type === 'course_assigned') {
    if (!payload.courseTitle?.trim()) {
      return jsonResponse(400, { ok: false, error: 'Missing course title' });
    }
  } else {
    return jsonResponse(400, { ok: false, error: 'Unsupported email notification type' });
  }

  const appUrl = sanitizeHttpUrl(Deno.env.get('APP_URL')) || sanitizeHttpUrl(payload.portalUrl);
  const message = buildEmailMessage(payload, appUrl);

  const smtpHost = (Deno.env.get('SMTP_HOST') ?? '').trim();
  const smtpPort = Number((Deno.env.get('SMTP_PORT') ?? '587').trim()) || 587;
  const smtpUser = (Deno.env.get('SMTP_USER') ?? '').trim();
  const smtpPass = (Deno.env.get('SMTP_PASS') ?? '').trim();
  const smtpFrom = (Deno.env.get('SMTP_FROM') ?? smtpUser).trim() || 'no-reply@base.local';

  if (!smtpHost || !smtpUser || !smtpPass) {
    console.info('[send-email][dev-fallback]', {
      type: payload.type,
      to: payload.to,
      subject: message.subject,
      textPreview:
        payload.type === 'employee_invite'
          ? `Invite for ${payload.username} to ${appUrl || 'portal'} (temporary password omitted from logs)`
          : message.text,
    });
    return jsonResponse(200, {
      ok: true,
      mode: 'dev-log',
      message: 'SMTP не настроен: уведомление зафиксировано в логе разработки.',
    });
  }

  try {
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    await transporter.sendMail({
      from: smtpFrom,
      to: payload.to.trim(),
      subject: message.subject,
      text: message.text,
      html: message.html,
    });

    return jsonResponse(200, {
      ok: true,
      mode: 'smtp',
      message: 'Письмо успешно отправлено на корпоративную почту.',
    });
  } catch (err) {
    console.error('[send-email] SMTP send failed:', err);
    return jsonResponse(500, {
      ok: false,
      error: 'Не удалось отправить письмо через корпоративный SMTP.',
    });
  }
});
