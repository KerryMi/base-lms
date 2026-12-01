import { describe, expect, it, vi } from 'vitest';
import {
  MAX_IMAGE_UPLOAD_BYTES,
  MAX_PDF_UPLOAD_BYTES,
  escapeHtml,
  sanitizeExternalUrl,
  sanitizeMediaUrl,
  sanitizePlainText,
  validateUploadFile,
} from '../sanitize';
import {
  buildSafePdfFileName,
  isRetryableNetworkError,
  runWithRetry,
} from '../storageUpload';

describe('sanitize utilities', () => {
  it('escapes HTML entities and strips control characters', () => {
    expect(escapeHtml(`<script>alert("x" & 'y')</script>`)).toBe(
      '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;'
    );
    expect(sanitizePlainText('  Привет\u0000\u0007 мир\nстрока  ')).toBe('Привет мир\nстрока');
  });

  it('validates external and media URLs safely', () => {
    expect(sanitizeExternalUrl('https://base.example.com/docs?a=1')).toBe(
      'https://base.example.com/docs?a=1'
    );
    expect(sanitizeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeExternalUrl('not-a-url')).toBeNull();

    expect(sanitizeMediaUrl('https://cdn.example.com/img.png')).toBe(
      'https://cdn.example.com/img.png'
    );
    expect(sanitizeMediaUrl('blob:https://app.local/123')).toBe('blob:https://app.local/123');
    expect(sanitizeMediaUrl('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
    expect(sanitizeMediaUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBeNull();
    expect(sanitizeMediaUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeMediaUrl(null)).toBeNull();
  });

  it('validates image and PDF uploads by MIME type, extension, and size limits', () => {
    expect(validateUploadFile({ name: 'empty.png', size: 0, type: 'image/png' }, 'image')).toEqual({
      valid: false,
      error: 'Файл пуст или повреждён.',
    });

    expect(validateUploadFile({ name: 'a.png', size: 1024, type: 'image/png' }, 'image').valid).toBe(
      true
    );
    expect(
      validateUploadFile({ name: 'bad.svg', size: 1024, type: 'image/svg+xml' }, 'image').valid
    ).toBe(false);
    expect(
      validateUploadFile(
        { name: 'huge.jpg', size: MAX_IMAGE_UPLOAD_BYTES + 1, type: 'image/jpeg' },
        'image'
      ).valid
    ).toBe(false);

    expect(
      validateUploadFile({ name: 'deck.pdf', size: 2048, type: 'application/pdf' }, 'pdf').valid
    ).toBe(true);
    expect(validateUploadFile({ name: 'deck.PDF', size: 2048, type: '' }, 'pdf').valid).toBe(true);
    expect(
      validateUploadFile({ name: 'script.exe', size: 2048, type: 'application/octet-stream' }, 'pdf')
        .valid
    ).toBe(false);
    expect(
      validateUploadFile(
        { name: 'huge.pdf', size: MAX_PDF_UPLOAD_BYTES + 1, type: 'application/pdf' },
        'pdf'
      ).valid
    ).toBe(false);
  });
});

describe('storageUpload utilities', () => {
  it('generates strictly ASCII-safe filenames without spaces or Cyrillic', () => {
    const name = buildSafePdfFileName(1700000000123, 'АБВ! xyz 12');
    expect(name).toBe('1700000000123_xyz12.pdf');
    expect(/^[0-9]+_[a-z0-9]+\.pdf$/.test(name)).toBe(true);

    const autoName = buildSafePdfFileName();
    expect(/^[0-9]+_[a-z0-9]+\.pdf$/.test(autoName)).toBe(true);
  });

  it('detects retryable network/HTTP2 errors and retries accordingly', async () => {
    expect(isRetryableNetworkError({ message: 'ERR_HTTP2_PROTOCOL_ERROR' })).toBe(true);
    expect(isRetryableNetworkError({ originalError: { message: 'Failed to fetch' } })).toBe(true);
    expect(isRetryableNetworkError({ message: 'Permission denied' })).toBe(false);
    expect(isRetryableNetworkError(null)).toBe(false);

    const op = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('Failed to fetch'))
      .mockRejectedValueOnce(new Error('ERR_HTTP2_PROTOCOL_ERROR'))
      .mockResolvedValue('ok');
    const sleepFn = vi.fn(async () => {});

    const res = await runWithRetry(op, { maxRetries: 3, delayMs: 10, sleepFn });
    expect(res).toBe('ok');
    expect(op).toHaveBeenCalledTimes(3);
    expect(sleepFn).toHaveBeenCalledTimes(2);

    const fatalOp = vi.fn<() => Promise<string>>().mockRejectedValue(new Error('403 Forbidden'));
    await expect(runWithRetry(fatalOp, { maxRetries: 3, sleepFn })).rejects.toThrow('403 Forbidden');
    expect(fatalOp).toHaveBeenCalledTimes(1);
  });
});
