export type UploadFileKind = 'image' | 'pdf';

export const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_PDF_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

export const ALLOWED_PDF_MIME_TYPES = new Set([
  'application/pdf',
  'application/x-pdf',
]);

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(raw: string): string {
  return raw.replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

/**
 * Strips invisible ASCII control characters and normalizes line breaks/whitespace
 * from user-supplied text fields before storage or display.
 */
export function sanitizePlainText(raw: string): string {
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

export function sanitizeExternalUrl(rawUrl: string): string | null {
  try {
    const trimmed = rawUrl.trim();
    if (!trimmed) return null;
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

const SAFE_RASTER_DATA_URI_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

/**
 * Validates URLs used in <img src> attributes: allows https/http/blob and safe
 * raster base64 data URIs while blocking javascript:, data:text/html, and SVG scripts.
 */
export function sanitizeMediaUrl(rawUrl: string | undefined | null): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('data:')) {
    return SAFE_RASTER_DATA_URI_RE.test(trimmed) ? trimmed : null;
  }

  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'blob:'
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export interface FileValidationResult {
  valid: boolean;
  error: string | null;
}

export function validateUploadFile(
  file: Pick<File, 'name' | 'size' | 'type'>,
  kind: UploadFileKind
): FileValidationResult {
  if (!file || typeof file.size !== 'number' || file.size <= 0) {
    return {
      valid: false,
      error: 'Файл пуст или повреждён.',
    };
  }

  const mime = (file.type || '').trim().toLowerCase();
  const lowerName = (file.name || '').trim().toLowerCase();

  if (kind === 'image') {
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
      return {
        valid: false,
        error: 'Неподдерживаемый формат изображения. Разрешены: PNG, JPG, WebP и GIF.',
      };
    }
    if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
      return {
        valid: false,
        error: 'Размер изображения превышает допустимый лимит 10 МБ.',
      };
    }
    return { valid: true, error: null };
  }

  const isPdfMime = ALLOWED_PDF_MIME_TYPES.has(mime);
  const isPdfByExtWhenMimeMissing = mime === '' && lowerName.endsWith('.pdf');
  if (!isPdfMime && !isPdfByExtWhenMimeMissing) {
    return {
      valid: false,
      error: 'Неподдерживаемый формат файла. Загрузите презентацию в формате PDF.',
    };
  }
  if (file.size > MAX_PDF_UPLOAD_BYTES) {
    return {
      valid: false,
      error: 'Размер PDF-презентации превышает допустимый лимит 50 МБ.',
    };
  }

  return { valid: true, error: null };
}
