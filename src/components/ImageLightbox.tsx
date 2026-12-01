import { useEffect } from 'react';
import { X } from 'lucide-react';
import { sanitizeMediaUrl } from '../utils/sanitize';

export interface LightboxImageData {
  url: string;
  caption?: string;
  alt?: string;
}

interface ImageLightboxProps {
  image: LightboxImageData | null;
  onClose: () => void;
}

export function ImageLightbox({ image, onClose }: ImageLightboxProps) {
  useEffect(() => {
    if (!image) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [image, onClose]);

  const safeImageUrl = image ? sanitizeMediaUrl(image.url) : null;
  if (!image || !safeImageUrl) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={image.caption || image.alt || 'Просмотр изображения'}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 sm:p-8 backdrop-blur-xs transition-opacity duration-150"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Закрыть просмотр изображения"
        className="fixed right-4 top-4 sm:right-6 sm:top-6 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-slate-900/80 text-white transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </button>

      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[90vh] max-w-[92vw] flex-col items-center"
      >
        <img
          src={safeImageUrl}
          alt={image.caption || image.alt || 'Скриншот инструкции'}
          className="max-h-[82vh] max-w-full rounded-xl border border-white/10 bg-white object-contain shadow-2xl dark:bg-slate-900"
        />
        {image.caption && (
          <div className="mt-3 max-w-2xl rounded-lg bg-slate-900/80 px-4 py-2 text-center text-sm text-slate-100">
            {image.caption}
          </div>
        )}
      </div>
    </div>
  );
}
