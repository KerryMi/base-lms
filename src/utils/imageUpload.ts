import { validateUploadFile } from './sanitize';

const MAX_IMAGE_WIDTH = 1600;
const MAX_IMAGE_HEIGHT = 1200;

/**
 * Reads an image File and optimizes its dimensions/encoding into a compact Data URL
 * so multiple screenshots persist reliably without exceeding quota.
 */
export function readAndOptimizeImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const validation = validateUploadFile(file, 'image');
    if (!validation.valid) {
      reject(new Error(validation.error || 'Выберите файл изображения (PNG, JPG, WebP или GIF).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не удалось прочитать файл изображения.'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('Пустой файл изображения.'));
        return;
      }

      // Preserve GIF directly if already small
      if (file.type === 'image/gif' && file.size <= 512 * 1024) {
        resolve(dataUrl);
        return;
      }

      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const { width, height } = img;
        if (width <= 0 || height <= 0) {
          resolve(dataUrl);
          return;
        }

        const scale = Math.min(1, MAX_IMAGE_WIDTH / width, MAX_IMAGE_HEIGHT / height);
        const targetW = Math.round(width * scale);
        const targetH = Math.round(height * scale);

        // If already compact PNG/JPEG/WebP under 180KB and within bounds, keep original
        if (scale === 1 && file.size <= 180 * 1024) {
          resolve(dataUrl);
          return;
        }

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);

        try {
          const webpUrl = canvas.toDataURL('image/webp', 0.85);
          if (webpUrl.startsWith('data:image/webp')) {
            resolve(webpUrl.length < dataUrl.length ? webpUrl : dataUrl);
            return;
          }
          const jpegUrl = canvas.toDataURL('image/jpeg', 0.85);
          resolve(jpegUrl.length < dataUrl.length ? jpegUrl : dataUrl);
        } catch {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function extractImageFileFromClipboard(
  clipboardData: DataTransfer | null
): File | null {
  if (!clipboardData) return null;
  for (let i = 0; i < clipboardData.items.length; i++) {
    const item = clipboardData.items[i];
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  return null;
}

export function extractImageFileFromDataTransfer(
  dataTransfer: DataTransfer | null
): File | null {
  if (!dataTransfer || !dataTransfer.files) return null;
  for (let i = 0; i < dataTransfer.files.length; i++) {
    const file = dataTransfer.files[i];
    if (file.type.startsWith('image/')) {
      return file;
    }
  }
  return null;
}
