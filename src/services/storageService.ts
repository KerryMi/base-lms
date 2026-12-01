import { supabase } from '../lib/supabase';
import { validateUploadFile } from '../utils/sanitize';
import { buildSafePdfFileName, runWithRetry } from '../utils/storageUpload';

const SCREENSHOTS_BUCKET = 'screenshots';
const PRESENTATIONS_BUCKET = 'presentations';
const MAX_IMAGE_WIDTH = 1600;
const MAX_IMAGE_HEIGHT = 1200;

interface PreparedImageUpload {
  blob: Blob;
  contentType: string;
  extension: string;
}

function extensionFromMime(mime: string): string {
  switch (mime.toLowerCase()) {
    case 'image/png':
      return 'png';
    case 'image/jpeg':
    case 'image/jpg':
      return 'jpg';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    default:
      return 'png';
  }
}

function prepareImageBlob(file: File): Promise<PreparedImageUpload> {
  return new Promise((resolve, reject) => {
    const validation = validateUploadFile(file, 'image');
    if (!validation.valid) {
      reject(new Error(validation.error || 'Выберите файл изображения (PNG, JPG, WebP или GIF).'));
      return;
    }

    if (file.type === 'image/gif' || file.size <= 180 * 1024) {
      resolve({
        blob: file,
        contentType: file.type,
        extension: extensionFromMime(file.type),
      });
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({
        blob: file,
        contentType: file.type,
        extension: extensionFromMime(file.type),
      });
    };
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const { width, height } = img;
      if (width <= 0 || height <= 0) {
        resolve({
          blob: file,
          contentType: file.type,
          extension: extensionFromMime(file.type),
        });
        return;
      }

      const scale = Math.min(1, MAX_IMAGE_WIDTH / width, MAX_IMAGE_HEIGHT / height);
      if (scale === 1 && file.size <= 350 * 1024) {
        resolve({
          blob: file,
          contentType: file.type,
          extension: extensionFromMime(file.type),
        });
        return;
      }

      const targetW = Math.round(width * scale);
      const targetH = Math.round(height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({
          blob: file,
          contentType: file.type,
          extension: extensionFromMime(file.type),
        });
        return;
      }

      ctx.drawImage(img, 0, 0, targetW, targetH);
      canvas.toBlob(
        (webpBlob) => {
          if (webpBlob && webpBlob.size < file.size) {
            resolve({
              blob: webpBlob,
              contentType: 'image/webp',
              extension: 'webp',
            });
          } else {
            resolve({
              blob: file,
              contentType: file.type,
              extension: extensionFromMime(file.type),
            });
          }
        },
        'image/webp',
        0.86
      );
    };
    img.src = objectUrl;
  });
}

export async function uploadScreenshotToStorage(file: File): Promise<string> {
  const prepared = await prepareImageBlob(file);
  const randomSuffix = Math.random().toString(36).slice(2, 9);
  const filePath = `articles/${Date.now()}-${randomSuffix}.${prepared.extension}`;

  const { error: uploadError } = await supabase.storage
    .from(SCREENSHOTS_BUCKET)
    .upload(filePath, prepared.blob, {
      contentType: prepared.contentType,
      cacheControl: '3600',
      upsert: false,
    });

  if (uploadError) {
    throw uploadError;
  }

  const { data } = supabase.storage.from(SCREENSHOTS_BUCKET).getPublicUrl(filePath);
  if (!data?.publicUrl) {
    throw new Error('Не удалось получить публичную ссылку на скриншот.');
  }

  return data.publicUrl;
}

export async function uploadPresentationToStorage(file: File): Promise<string> {
  const validation = validateUploadFile(file, 'pdf');
  if (!validation.valid) {
    throw new Error(validation.error || 'Выберите презентацию в формате PDF.');
  }

  const filePath = buildSafePdfFileName();

  await runWithRetry(
    async () => {
      const { error: uploadError } = await supabase.storage
        .from(PRESENTATIONS_BUCKET)
        .upload(filePath, file, {
          contentType: 'application/pdf',
          cacheControl: '3600',
          upsert: true,
        });

      if (uploadError) {
        throw uploadError;
      }
    },
    { maxRetries: 3, delayMs: 1000 }
  );

  const { data } = supabase.storage.from(PRESENTATIONS_BUCKET).getPublicUrl(filePath);
  if (!data?.publicUrl) {
    throw new Error('Не удалось получить публичную ссылку на презентацию.');
  }

  return data.publicUrl;
}
