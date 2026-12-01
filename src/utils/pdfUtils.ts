import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api';

const baseUrl =
  typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
    ? import.meta.env.BASE_URL
    : '/';
const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;

pdfjsLib.GlobalWorkerOptions.workerSrc = `${normalizedBase}pdf.worker.min.mjs`;

export { pdfjsLib };

let fallbackWorkerPromise: Promise<void> | null = null;

function isWorkerSetupFailure(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
      ? error
      : '';
  const lower = message.toLowerCase();
  return (
    lower.includes('fake worker') ||
    lower.includes('workersrc') ||
    lower.includes('dynamically imported module') ||
    lower.includes('pdf.worker')
  );
}

async function ensureMainThreadWorkerFallback(): Promise<void> {
  if ((globalThis as { pdfjsWorker?: unknown }).pdfjsWorker) {
    return;
  }
  if (!fallbackWorkerPromise) {
    fallbackWorkerPromise = import('pdfjs-dist/build/pdf.worker.min.mjs').then(
      (mod) => {
        if (!(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker) {
          (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = mod;
        }
      }
    );
  }
  await fallbackWorkerPromise;
}

export interface ResilientPdfLoadHandle {
  promise: Promise<PDFDocumentProxy>;
  destroy: () => Promise<void>;
}

export function loadPdfDocumentWithFallback(
  source: Parameters<typeof pdfjsLib.getDocument>[0]
): ResilientPdfLoadHandle {
  let activeTask: PDFDocumentLoadingTask = pdfjsLib.getDocument(source);
  let destroyed = false;

  const promise = activeTask.promise.catch(async (err) => {
    if (destroyed || !isWorkerSetupFailure(err)) {
      throw err;
    }
    await ensureMainThreadWorkerFallback();
    if (destroyed) {
      throw err;
    }
    try {
      await activeTask.destroy();
    } catch {
      // Ignore cleanup errors on failed task
    }
    activeTask = pdfjsLib.getDocument(source);
    return activeTask.promise;
  });

  return {
    promise,
    destroy: async () => {
      destroyed = true;
      await activeTask.destroy();
    },
  };
}

export async function detectPdfPageCount(file: File): Promise<number> {
  const buffer = await file.arrayBuffer();
  const loadingTask = loadPdfDocumentWithFallback({ data: buffer });
  try {
    const pdf = await loadingTask.promise;
    return Math.max(1, pdf.numPages || 1);
  } finally {
    await loadingTask.destroy();
  }
}
