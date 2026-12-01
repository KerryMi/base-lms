import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  extractImageFileFromClipboard,
  extractImageFileFromDataTransfer,
  readAndOptimizeImageFile,
} from '../imageUpload';

const mockGetDocument = vi.fn();

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: (...args: unknown[]) => mockGetDocument(...args),
}));

vi.mock('pdfjs-dist/build/pdf.worker.min.mjs', () => ({
  WorkerMessageHandler: {},
}));

describe('imageUpload utilities', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects invalid image files and reads compact GIF directly', async () => {
    const badFile = new File(['abc'], 'bad.txt', { type: 'text/plain' });
    await expect(readAndOptimizeImageFile(badFile)).rejects.toThrow('Неподдерживаемый формат');

    const gifBytes = new Uint8Array([71, 73, 70, 56]);
    const gifFile = new File([gifBytes], 'anim.gif', { type: 'image/gif' });
    const result = await readAndOptimizeImageFile(gifFile);
    expect(result.startsWith('data:image/gif;base64,')).toBe(true);

    // Large PNG triggers resize/webp optimization path
    const bigPngBytes = new Uint8Array(200 * 1024);
    const bigPng = new File([bigPngBytes], 'big.png', { type: 'image/png' });

    let imgW = 3200;
    let imgH = 2400;
    let canvasMode: 'webp' | 'jpeg' | 'no-ctx' = 'webp';

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'canvas') {
        if (canvasMode === 'no-ctx') {
          return { width: 0, height: 0, getContext: () => null } as unknown as HTMLCanvasElement;
        }
        return {
          width: 0,
          height: 0,
          getContext: () => ({ drawImage: vi.fn() }),
          toDataURL: (fmt: string) => {
            if (canvasMode === 'webp') return 'data:image/webp;base64,SMALL';
            return fmt === 'image/jpeg' ? 'data:image/jpeg;base64,J' : 'data:image/png;base64,P';
          },
        } as unknown as HTMLCanvasElement;
      }
      return origCreateElement(tag);
    });

    class MockImage {
      width = imgW;
      height = imgH;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    }
    vi.stubGlobal('Image', MockImage);

    const optimized = await readAndOptimizeImageFile(bigPng);
    expect(optimized).toBe('data:image/webp;base64,SMALL');

    // Small PNG within bounds (800x600, <180KB) keeps original dataUrl
    imgW = 800;
    imgH = 600;
    const smallPng = new File([new Uint8Array(100)], 'small.png', { type: 'image/png' });
    expect((await readAndOptimizeImageFile(smallPng)).startsWith('data:image/png;base64,')).toBe(true);

    // Canvas returning non-webp falls back to jpeg
    imgW = 3200;
    imgH = 2400;
    canvasMode = 'jpeg';
    expect(await readAndOptimizeImageFile(bigPng)).toBe('data:image/jpeg;base64,J');

    // Null context falls back cleanly
    canvasMode = 'no-ctx';
    expect((await readAndOptimizeImageFile(bigPng)).startsWith('data:image/png;base64,')).toBe(true);

    vi.unstubAllGlobals();
  });

  it('extracts image files from clipboard and DataTransfer safely', () => {
    expect(extractImageFileFromClipboard(null)).toBeNull();
    expect(extractImageFileFromDataTransfer(null)).toBeNull();
    expect(
      extractImageFileFromClipboard({ items: [{ kind: 'string', type: 'text/plain', getAsFile: () => null }] } as unknown as DataTransfer)
    ).toBeNull();
    expect(
      extractImageFileFromDataTransfer({ files: [new File(['a'], 'a.txt', { type: 'text/plain' })] } as unknown as DataTransfer)
    ).toBeNull();

    const imgFile = new File(['png'], 'shot.png', { type: 'image/png' });
    const clipboardMock = {
      items: [
        { kind: 'string', type: 'text/plain', getAsFile: () => null },
        { kind: 'file', type: 'image/png', getAsFile: () => imgFile },
      ],
    } as unknown as DataTransfer;
    expect(extractImageFileFromClipboard(clipboardMock)).toBe(imgFile);

    const dtMock = {
      files: [new File(['txt'], 'a.txt', { type: 'text/plain' }), imgFile],
    } as unknown as DataTransfer;
    expect(extractImageFileFromDataTransfer(dtMock)).toBe(imgFile);
  });
});

describe('pdfUtils', () => {
  beforeEach(() => {
    mockGetDocument.mockReset();
  });

  it('loads PDF document and counts pages, falling back on fake worker errors', async () => {
    const destroyFirst = vi.fn(async () => {});
    const destroySecond = vi.fn(async () => {});

    mockGetDocument
      .mockImplementationOnce(() => ({
        promise: Promise.reject(new Error('Setting up fake worker failed')),
        destroy: destroyFirst,
      }))
      .mockImplementationOnce(() => ({
        promise: Promise.resolve({ numPages: 7 }),
        destroy: destroySecond,
      }));

    const { detectPdfPageCount } = await import('../pdfUtils');
    const file = {
      arrayBuffer: async () => new ArrayBuffer(8),
    } as unknown as File;

    const count = await detectPdfPageCount(file);
    expect(count).toBe(7);
    expect(destroyFirst).toHaveBeenCalledTimes(1);
    expect(destroySecond).toHaveBeenCalledTimes(1);
  });
});
