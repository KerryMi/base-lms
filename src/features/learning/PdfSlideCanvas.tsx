import { ReactNode, useEffect, useRef, useState } from 'react';
import { AlertCircle, ExternalLink, Loader2, ZoomIn } from 'lucide-react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { loadPdfDocumentWithFallback } from '../../utils/pdfUtils';
import { sanitizeExternalUrl } from '../../utils/sanitize';
import { clampHotspotCoordinate } from '../../utils/learning';

interface PdfSlideCanvasProps {
  presentationUrl: string;
  pageNumber: number;
  onDocumentLoaded?: (numPages: number) => void;
  renderOverlay?: () => ReactNode;
  onStageClick?: (coords: { x: number; y: number }) => void;
  stagePlacementActive?: boolean;
  onZoomClick?: () => void;
  allowFallbackStage?: boolean;
}

export function PdfSlideCanvas({
  presentationUrl,
  pageNumber,
  onDocumentLoaded,
  renderOverlay,
  onStageClick,
  stagePlacementActive = false,
  onZoomClick,
  allowFallbackStage = false,
}: PdfSlideCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pdfDocRef = useRef<PDFDocumentProxy | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const onDocumentLoadedRef = useRef(onDocumentLoaded);
  onDocumentLoadedRef.current = onDocumentLoaded;

  const [docReadyVersion, setDocReadyVersion] = useState(0);
  const [containerWidth, setContainerWidth] = useState(800);
  const [loadingDoc, setLoadingDoc] = useState(true);
  const [renderingPage, setRenderingPage] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.max(280, Math.floor(el.clientWidth));
      setContainerWidth((prev) => (Math.abs(prev - next) >= 4 ? next : prev));
    };

    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => updateWidth());
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadingDoc(true);
    setError(null);

    if (pdfDocRef.current) {
      void pdfDocRef.current.cleanup();
      pdfDocRef.current = null;
    }

    if (!presentationUrl.trim()) {
      setLoadingDoc(false);
      setError('Ссылка на PDF-презентацию не указана.');
      return;
    }

    const loadingTask = loadPdfDocumentWithFallback({
      url: presentationUrl,
      withCredentials: false,
    });

    loadingTask.promise
      .then((doc) => {
        if (cancelled) {
          void loadingTask.destroy();
          return;
        }
        pdfDocRef.current = doc;
        setLoadingDoc(false);
        setDocReadyVersion((v) => v + 1);
        onDocumentLoadedRef.current?.(doc.numPages);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('[PdfSlideCanvas] Failed to load PDF:', err);
        setLoadingDoc(false);
        setError('Не удалось загрузить PDF-презентацию. Проверьте доступ к файлу.');
      });

    return () => {
      cancelled = true;
      pdfDocRef.current = null;
      void loadingTask.destroy();
    };
  }, [presentationUrl]);

  useEffect(() => {
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || loadingDoc) return;

    let cancelled = false;
    setRenderingPage(true);
    setError(null);

    const safePageNumber = Math.max(1, Math.min(doc.numPages || 1, pageNumber));

    doc
      .getPage(safePageNumber)
      .then((page) => {
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const targetCssWidth = Math.max(280, containerWidth);
        const cssScale = targetCssWidth / baseViewport.width;
        const cssViewport = page.getViewport({ scale: cssScale });

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const renderViewport = page.getViewport({ scale: cssScale * dpr });

        canvas.width = Math.floor(renderViewport.width);
        canvas.height = Math.floor(renderViewport.height);
        canvas.style.width = `${Math.floor(cssViewport.width)}px`;
        canvas.style.height = `${Math.floor(cssViewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setRenderingPage(false);
          setError('Не удалось инициализировать область отрисовки слайда.');
          return;
        }

        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
          renderTaskRef.current = null;
        }

        const renderTask = page.render({
          canvasContext: ctx,
          viewport: renderViewport,
          canvas,
        });
        renderTaskRef.current = renderTask;

        return renderTask.promise.then(() => {
          if (!cancelled) {
            setRenderingPage(false);
          }
        });
      })
      .catch((err) => {
        if (cancelled) return;
        const name = (err as { name?: string })?.name;
        if (name === 'RenderingCancelledException') return;
        console.error('[PdfSlideCanvas] Failed to render slide:', err);
        setRenderingPage(false);
        setError('Не удалось отобразить выбранный слайд.');
      });

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [docReadyVersion, pageNumber, containerWidth, loadingDoc]);

  const safePdfHref = sanitizeExternalUrl(presentationUrl);

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onStageClick || !stageRef.current) return;
    if (e.target !== e.currentTarget && (e.target as HTMLElement).closest('[data-hotspot-interactive="true"]')) {
      return;
    }
    const rect = stageRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = clampHotspotCoordinate(((e.clientX - rect.left) / rect.width) * 100);
    const y = clampHotspotCoordinate(((e.clientY - rect.top) / rect.height) * 100);
    onStageClick({ x, y });
  };

  return (
    <div
      ref={containerRef}
      className="relative flex min-h-[340px] w-full items-center justify-center overflow-visible rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900"
    >
      {onZoomClick && !error && (
        <button
          type="button"
          onClick={onZoomClick}
          title="Увеличить слайд"
          aria-label="Увеличить слайд"
          className="absolute right-3 top-3 z-20 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white/95 text-slate-700 shadow-sm transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <ZoomIn className="h-4 w-4" aria-hidden="true" />
        </button>
      )}

      {error && !allowFallbackStage ? (
        <div className="flex max-w-md flex-col items-center gap-3 px-6 py-12 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-400">
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{error}</p>
          {safePdfHref && (
            <a
              href={safePdfHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Открыть PDF в новой вкладке</span>
            </a>
          )}
        </div>
      ) : (
        <div
          ref={stageRef}
          data-testid="pdf-slide-stage"
          onClick={handleStageClick}
          className={`relative inline-block max-w-full select-none ${
            error && allowFallbackStage ? 'min-h-[360px] w-full bg-white dark:bg-slate-950 rounded-xl' : ''
          } ${stagePlacementActive ? 'cursor-crosshair' : ''}`}
        >
          {!error ? (
            <canvas
              ref={canvasRef}
              aria-label={`Слайд ${pageNumber}`}
              className="block max-w-full rounded-xl bg-white shadow-sm"
            />
          ) : (
            <div className="flex min-h-[360px] w-full flex-col items-center justify-center gap-2 px-6 py-12 text-center pointer-events-none">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Слайд {pageNumber} (предпросмотр недоступен)
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {error}
              </p>
            </div>
          )}

          {renderOverlay && ((!loadingDoc && !renderingPage) || (error && allowFallbackStage)) && (
            <div className="pointer-events-none absolute inset-0 z-10">
              {renderOverlay()}
            </div>
          )}

          {(loadingDoc || renderingPage) && !error && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-xl bg-slate-100/75 backdrop-blur-[1px] dark:bg-slate-900/75">
              <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <span>{loadingDoc ? 'Загрузка презентации...' : 'Отрисовка слайда...'}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
