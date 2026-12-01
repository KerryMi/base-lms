import { Check, ExternalLink, Lock, MapPin, X } from 'lucide-react';
import { Article } from '../../types/knowledge';
import { SlideHotspot } from '../../types/learning';

interface SlideHotspotsLayerProps {
  hotspots: SlideHotspot[];
  activeHotspotId: string | null;
  visitedHotspotIds?: ReadonlySet<string>;
  articles?: Article[];
  mode: 'builder' | 'player';
  onSelectHotspot: (hotspot: SlideHotspot) => void;
  onClosePopover?: () => void;
  onOpenArticle?: (articleId: string) => void;
}

export function SlideHotspotsLayer({
  hotspots,
  activeHotspotId,
  visitedHotspotIds,
  articles = [],
  mode,
  onSelectHotspot,
  onClosePopover,
  onOpenArticle,
}: SlideHotspotsLayerProps) {
  if (hotspots.length === 0) return null;

  const activeIndex = hotspots.findIndex((h) => h.id === activeHotspotId);
  const activeHotspot = activeIndex >= 0 ? hotspots[activeIndex] : null;
  const linkedArticle =
    activeHotspot?.articleId && articles.length > 0
      ? articles.find((a) => a.id === activeHotspot.articleId) ?? null
      : null;

  const getPopoverPositionStyle = (hotspot: SlideHotspot) => {
    const horizontalClass =
      hotspot.x > 66
        ? 'right-0'
        : hotspot.x < 34
        ? 'left-0'
        : 'left-1/2 -translate-x-1/2';
    const verticalClass = hotspot.y > 60 ? 'bottom-full mb-3' : 'top-full mt-3';
    return `${horizontalClass} ${verticalClass}`;
  };

  return (
    <>
      {hotspots.map((hotspot, index) => {
        const isActive = hotspot.id === activeHotspotId;
        const isVisited = Boolean(visitedHotspotIds?.has(hotspot.id));
        const showPulse = mode === 'player' && !isVisited;

        const markerColors =
          mode === 'builder'
            ? isActive
              ? 'border-white bg-blue-600 text-white ring-4 ring-blue-500/35'
              : 'border-white bg-slate-900 text-white hover:bg-blue-600 dark:border-slate-900 dark:bg-blue-500'
            : isVisited
            ? 'border-white bg-emerald-600 text-white hover:bg-emerald-500'
            : hotspot.required
            ? 'border-white bg-blue-600 text-white hover:bg-blue-500'
            : 'border-white bg-slate-800 text-white hover:bg-blue-600';

        const markerTitle = hotspot.title.trim() || `Точка ${index + 1}`;

        return (
          <div
            key={hotspot.id}
            data-hotspot-interactive="true"
            style={{ left: `${hotspot.x}%`, top: `${hotspot.y}%` }}
            className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2"
          >
            <div className="relative flex items-center justify-center">
              {showPulse && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inline-flex h-10 w-10 rounded-full bg-blue-500/35 animate-ping motion-reduce:animate-none"
                />
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectHotspot(hotspot);
                }}
                aria-label={
                  mode === 'player'
                    ? `${markerTitle}${isVisited ? ' (изучено)' : hotspot.required ? ' (обязательно)' : ''}`
                    : `Выбрать точку ${index + 1}: ${markerTitle}`
                }
                aria-expanded={mode === 'player' ? isActive : undefined}
                title={markerTitle}
                className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full border-2 text-xs font-bold shadow-md transition-transform duration-150 hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${markerColors}`}
              >
                {mode === 'player' && isVisited ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <span className="tabular-nums">{index + 1}</span>
                )}
              </button>
            </div>

            {mode === 'player' && isActive && activeHotspot && (
              <div
                role="dialog"
                aria-label={activeHotspot.title || `Подсказка ${index + 1}`}
                onClick={(e) => e.stopPropagation()}
                className={`absolute z-30 w-72 sm:w-80 rounded-xl border border-slate-200 bg-white p-4 text-left shadow-xl dark:border-slate-700 dark:bg-slate-900 ${getPopoverPositionStyle(
                  activeHotspot
                )}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400">
                        <MapPin className="h-3 w-3" aria-hidden="true" />
                        <span>Точка {index + 1}</span>
                      </span>
                      {activeHotspot.required && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                            {isVisited ? (
                              <Check className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <Lock className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span>{isVisited ? 'Изучено' : 'Обязательно'}</span>
                          </span>
                        </>
                      )}
                    </div>
                    <h4 className="mt-1 font-display text-sm font-semibold text-slate-900 dark:text-white">
                      {activeHotspot.title.trim() || `Подсказка ${index + 1}`}
                    </h4>
                  </div>

                  {onClosePopover && (
                    <button
                      type="button"
                      onClick={onClosePopover}
                      aria-label="Закрыть подсказку"
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {activeHotspot.description.trim() && (
                  <p className="mt-2 text-xs sm:text-sm leading-relaxed text-slate-600 whitespace-pre-wrap dark:text-slate-300">
                    {activeHotspot.description}
                  </p>
                )}

                {activeHotspot.articleId && onOpenArticle && (
                  <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => onOpenArticle(activeHotspot.articleId!)}
                      className="inline-flex w-full items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2 text-left text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100/70 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70"
                    >
                      <span className="truncate">
                        {linkedArticle?.title ||
                          activeHotspot.articleTitle ||
                          'Открыть связанный регламент'}
                      </span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
