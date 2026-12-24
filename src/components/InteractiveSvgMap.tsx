import { useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import type { RegionMapData } from '../data/maps/types';
import { TINY_WORLD_UNIT_IDS } from '../data/regionFacts';
import { useLanguage } from '../i18n/LanguageContext';

interface InteractiveSvgMapProps {
  mapData: RegionMapData;
  wrongUnitIds: string[];
  correctUnitId: string | null;
  revealedUnitId: string | null;
  isLocked: boolean;
  onSelectUnit: (unitId: string, unitName: string) => void;
  shakeKey: number;
  mode?: 'quiz' | 'explore';
  selectedUnitId?: string | null;
  compact?: boolean;
}

const SMALL_UT_HIT_IDS = new Set(['ch', 'dn', 'dd', 'dl', 'ld', 'py']);
const SMALL_ASIA_HIT_IDS = new Set(['sg', 'bh', 'tl', 'bn']);
const MICRO_ENCLAVE_REGION_IDS = new Set(['lakshadweep', 'puducherry', 'dnh-and-dd']);

export function InteractiveSvgMap({
  mapData,
  wrongUnitIds,
  correctUnitId,
  revealedUnitId,
  isLocked,
  onSelectUnit,
  shakeKey,
  mode = 'quiz',
  selectedUnitId = null,
  compact = false,
}: InteractiveSvgMapProps) {
  const { t, lang, formatUnitLabel } = useLanguage();
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const draggingRef = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);
  const panRafRef = useRef<number | null>(null);
  const pendingPanRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    return () => {
      if (panRafRef.current !== null) cancelAnimationFrame(panRafRef.current);
    };
  }, []);

  const isExplore = mode === 'explore';
  const wrongSet = useMemo(() => new Set(wrongUnitIds), [wrongUnitIds]);
  const unitById = useMemo(() => new Map(mapData.units.map((u) => [u.id, u])), [mapData.units]);

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1) return;
    draggingRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
      moved: false,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const dx = e.clientX - draggingRef.current.startX;
    const dy = e.clientY - draggingRef.current.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      draggingRef.current.moved = true;
    }
    pendingPanRef.current = {
      x: Math.max(-280, Math.min(280, draggingRef.current.origX + dx)),
      y: Math.max(-280, Math.min(280, draggingRef.current.origY + dy)),
    };
    if (panRafRef.current === null) {
      panRafRef.current = requestAnimationFrame(() => {
        panRafRef.current = null;
        if (pendingPanRef.current) setPan(pendingPanRef.current);
      });
    }
  };

  const handlePointerUp = () => {
    draggingRef.current = null;
    setIsDragging(false);
  };

  const activePinId = isExplore ? selectedUnitId : correctUnitId || revealedUnitId;
  const targetMarkerUnit = activePinId ? unitById.get(activePinId) : undefined;

  const hoveredUnit = hoveredId ? unitById.get(hoveredId) : undefined;
  const canShowHoveredName =
    hoveredUnit &&
    (isExplore ||
      wrongSet.has(hoveredUnit.id) ||
      hoveredUnit.id === correctUnitId ||
      hoveredUnit.id === revealedUnitId ||
      isLocked);

  const [vbX = 0, vbY = 0, vbW = mapData.width, vbH = mapData.height] = mapData.viewBox
    .split(/\s+/)
    .map(Number);
  const markerScale = Math.max(0.35, Math.min(1.8, vbW / 560));

  const triggerSelect = (unitId: string, unitName: string) => {
    if (draggingRef.current?.moved || isLocked) return;
    onSelectUnit(unitId, unitName);
  };

  const handleDoubleClick = () => {
    if (zoom > 1.2) {
      resetView();
    } else {
      setZoom(1.7);
    }
  };

  const readableUnit = formatUnitLabel(mapData.unitLabel)
    .replace(/\bUT\b/g, '__UT__')
    .toLowerCase()
    .replace(/__ut__/g, 'UT');

  return (
    <div className="bg-white atlas-panel rounded-xl overflow-hidden flex flex-col">
      {/* Compact toolbar */}
      <div className="px-4 py-2.5 border-b border-slate-200/80 flex items-center justify-between gap-4 bg-white/95">
        <div className="text-xs text-slate-600 truncate">
          {canShowHoveredName ? (
            <span>
              {isExplore ? t('map.exploring') : t('map.selectedRegion')}{' '}
              <strong className="font-semibold text-slate-900">{hoveredUnit.name}</strong>
            </span>
          ) : isExplore ? (
            <span>{t('map.hoverExplore', { unit: readableUnit })}</span>
          ) : isLocked ? (
            <span>{t('map.hoverLocked', { unit: readableUnit })}</span>
          ) : (
            <span>{t('map.clickAnswer', { unit: readableUnit })}</span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.35).toFixed(2))))}
            disabled={zoom <= 1}
            aria-label={t('map.zoomOut')}
            className="w-8 h-8 inline-flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-40 pressable cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="w-12 text-center font-mono text-xs text-slate-600 tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.75, Number((z + 0.35).toFixed(2))))}
            disabled={zoom >= 2.75}
            aria-label={t('map.zoomIn')}
            className="w-8 h-8 inline-flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-40 pressable cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={resetView}
            disabled={zoom === 1 && pan.x === 0 && pan.y === 0}
            aria-label={t('map.resetView')}
            className="w-8 h-8 inline-flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-40 pressable cursor-pointer ml-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Map canvas */}
      <div
        className={`relative flex-1 ${
          compact
            ? 'min-h-[280px] sm:min-h-[320px] lg:min-h-[355px] p-2 sm:p-3'
            : 'min-h-[380px] sm:min-h-[500px] lg:min-h-[560px] p-3 sm:p-6'
        } atlas-map-stage flex items-center justify-center overflow-hidden select-none ${
          zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        data-testid="interactive-map-stage"
      >
        <div
          key={shakeKey}
          className={`w-full h-full flex items-center justify-center ${shakeKey > 0 ? 'animate-map-shake' : ''}`}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transformOrigin: 'center center',
            transition: isDragging ? 'none' : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
            willChange: zoom > 1 || isDragging ? 'transform' : 'auto',
          }}
        >
          <svg
            viewBox={mapData.viewBox}
            className={`w-full h-full ${compact ? 'max-h-[340px]' : 'max-h-[540px]'}`}
            role="img"
            aria-label={`Interactive SVG map of ${mapData.title}`}
          >
            {/* Optional faint neighbor/country outline context for spatial orientation */}
            {mapData.backgroundD && (
              <path
                d={mapData.backgroundD}
                fill="#e9eff5"
                stroke="#cbd5e1"
                strokeWidth={0.75}
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
                aria-hidden="true"
              />
            )}

            <g>
              {mapData.units.map((unit) => {
                const isSelectedExplore = isExplore && unit.id === selectedUnitId;
                const isCorrect = !isExplore && unit.id === correctUnitId;
                const isRevealed = !isExplore && unit.id === revealedUnitId && !correctUnitId;
                const isWrong = !isExplore && wrongSet.has(unit.id);
                const isHovered = hoveredId === unit.id;

                const isMicroEnclave = MICRO_ENCLAVE_REGION_IDS.has(mapData.regionId);
                let fill =
                  mapData.regionId === 'union-territories'
                    ? '#bae6fd'
                    : isMicroEnclave
                      ? '#e0f2fe'
                      : '#ffffff';
                let stroke =
                  mapData.regionId === 'union-territories'
                    ? '#0369a1'
                    : isMicroEnclave
                      ? '#0284c7'
                      : '#64748b';
                let strokeWidth =
                  mapData.regionId === 'india' ? 1.0 : isMicroEnclave ? 1.55 : 1.15;

                if (isSelectedExplore) {
                  fill = '#0369a1';
                  stroke = '#0c4a6e';
                  strokeWidth = 1.9;
                } else if (isCorrect) {
                  fill = '#059669';
                  stroke = '#064e3b';
                  strokeWidth = 1.9;
                } else if (isRevealed) {
                  fill = '#d97706';
                  stroke = '#78350f';
                  strokeWidth = 1.9;
                } else if (isWrong) {
                  fill = '#fee2e2';
                  stroke = '#b91c1c';
                  strokeWidth = 1.6;
                } else if (isHovered && !isLocked) {
                  fill = isExplore ? '#7dd3fc' : '#bae6fd';
                  stroke = '#0369a1';
                  strokeWidth = 1.7;
                } else if (isHovered && isLocked) {
                  fill = '#e2e8f0';
                  stroke = '#475569';
                }

                const ariaLabel =
                  isExplore || isLocked || isWrong || isCorrect || isRevealed
                    ? unit.name
                    : `${mapData.unitLabel} region`;

                return (
                  <path
                    key={unit.id}
                    d={unit.d}
                    data-unit-id={unit.id}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={strokeWidth}
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                    strokeDasharray={isWrong ? '3 2' : undefined}
                    role="button"
                    tabIndex={isLocked ? -1 : 0}
                    aria-label={ariaLabel}
                    className="map-unit"
                    onMouseEnter={() => setHoveredId(unit.id)}
                    onMouseLeave={() => setHoveredId((prev) => (prev === unit.id ? null : prev))}
                    onFocus={() => setHoveredId(unit.id)}
                    onBlur={() => setHoveredId((prev) => (prev === unit.id ? null : prev))}
                    onClick={() => triggerSelect(unit.id, unit.name)}
                    onKeyDown={(e) => {
                      if (isLocked) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        triggerSelect(unit.id, unit.name);
                      }
                    }}
                  />
                );
              })}
            </g>

            {/* Expanded hit targets + subtle locator rings for tiny UTs, enclaves & micro-states so spotting and clicking is effortless */}
            {mapData.units.map((unit) => {
              const isUtMini =
                mapData.regionId === 'union-territories' && SMALL_UT_HIT_IDS.has(unit.id);
              const isMicroEnclave = MICRO_ENCLAVE_REGION_IDS.has(mapData.regionId);
              const isSmallAsia =
                mapData.regionId === 'asia' && SMALL_ASIA_HIT_IDS.has(unit.id);
              const isTinyWorld =
                mapData.regionId === 'world' && TINY_WORLD_UNIT_IDS.has(unit.id);
              const isTinyIndiaUt =
                mapData.regionId === 'india' &&
                (unit.id === 'ch' ||
                  unit.id === 'dd' ||
                  unit.id === 'dn' ||
                  unit.id === 'dl' ||
                  unit.id === 'ld' ||
                  unit.id === 'py');
              if (!isUtMini && !isMicroEnclave && !isSmallAsia && !isTinyWorld && !isTinyIndiaUt) {
                return null;
              }
              const showRing = isUtMini || isMicroEnclave || isSmallAsia;
              const hitRadius =
                (isUtMini ? 11 : isMicroEnclave ? 12 : isSmallAsia ? 9 : 7) * markerScale;
              return (
                <circle
                  key={`hit-${unit.id}`}
                  cx={unit.cx}
                  cy={unit.cy}
                  r={hitRadius}
                  fill="transparent"
                  stroke={showRing ? '#0284c7' : 'none'}
                  strokeOpacity={showRing ? (isMicroEnclave ? 0.55 : 0.7) : 0}
                  strokeWidth={showRing ? 1.2 : 0}
                  vectorEffect="non-scaling-stroke"
                  strokeDasharray={showRing ? '2 2' : undefined}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredId(unit.id)}
                  onMouseLeave={() => setHoveredId((prev) => (prev === unit.id ? null : prev))}
                  onClick={() => triggerSelect(unit.id, unit.name)}
                />
              );
            })}

            {/* Wrong X markers for dual-coded (non-hue-only) feedback */}
            {!isExplore &&
              wrongUnitIds.map((wid) => {
                const u = unitById.get(wid);
                if (!u) return null;
                const r = 6 * markerScale;
                const xOff = 2.6 * markerScale;
                return (
                  <g key={`x-${wid}`} pointerEvents="none" className="animate-pop-in" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
                    <circle cx={u.cx} cy={u.cy} r={r} fill="#b91c1c" />
                    <path
                      d={`M${u.cx - xOff},${u.cy - xOff} L${u.cx + xOff},${u.cy + xOff} M${u.cx + xOff},${u.cy - xOff} L${u.cx - xOff},${u.cy + xOff}`}
                      stroke="#ffffff"
                      strokeWidth={1.6 * markerScale}
                      strokeLinecap="round"
                    />
                  </g>
                );
              })}

            {/* Verified target label & pin with subtle expanding radar ripple */}
            {targetMarkerUnit && (
              <g key={`pin-${targetMarkerUnit.id}-${isExplore ? 'e' : correctUnitId ? 'c' : 'r'}`} pointerEvents="none">
                <circle
                  cx={targetMarkerUnit.cx}
                  cy={targetMarkerUnit.cy}
                  r={10 * markerScale}
                  fill="none"
                  stroke={isExplore ? '#0284c7' : correctUnitId ? '#059669' : '#d97706'}
                  strokeWidth={2 * markerScale}
                  className="animate-pin-ripple"
                />
                <circle
                  cx={targetMarkerUnit.cx}
                  cy={targetMarkerUnit.cy}
                  r={7.5 * markerScale}
                  fill={isExplore ? '#0c4a6e' : correctUnitId ? '#064e3b' : '#78350f'}
                  stroke="#ffffff"
                  strokeWidth={2 * markerScale}
                  className="animate-pop-in"
                  style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                />
                {!isExplore && correctUnitId && (
                  <path
                    d={`M${targetMarkerUnit.cx - 3 * markerScale},${targetMarkerUnit.cy} L${targetMarkerUnit.cx - 0.8 * markerScale},${targetMarkerUnit.cy + 2.4 * markerScale} L${targetMarkerUnit.cx + 3.4 * markerScale},${targetMarkerUnit.cy - 2.4 * markerScale}`}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth={1.6 * markerScale}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                <g
                  transform={(() => {
                    const padX = Math.max(40, targetMarkerUnit.name.length * 3.8 + 12) * markerScale;
                    const lx = Math.min(vbX + vbW - padX, Math.max(vbX + padX, targetMarkerUnit.cx));
                    const ly = Math.max(
                      vbY + 22 * markerScale,
                      Math.min(vbY + vbH - 16 * markerScale, targetMarkerUnit.cy - 18 * markerScale),
                    );
                    return `translate(${lx}, ${ly}) scale(${markerScale})`;
                  })()}
                >
                  <g className="animate-pop-in" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
                    <rect
                      x={-Math.max(36, targetMarkerUnit.name.length * 3.6 + 10)}
                      y={-12}
                      width={Math.max(72, targetMarkerUnit.name.length * 7.2 + 20)}
                      height={20}
                      rx={5}
                      fill="#0f172a"
                      fillOpacity={0.94}
                    />
                    <text
                      x={0}
                      y={2}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="10.5"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                      fontWeight="600"
                    >
                      {targetMarkerUnit.name}
                    </text>
                  </g>
                </g>
              </g>
            )}
          </svg>
        </div>
      </div>

      {/* Compact legend bar */}
      <div className="px-4 py-2 border-t border-slate-200 bg-white flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
        {isExplore ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-sky-300 border border-sky-700 inline-block" aria-hidden="true" />
              Hover to preview
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-sky-700 border border-sky-900 inline-block" aria-hidden="true" />
              Selected
            </span>
            {mapData.backgroundD && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-slate-200 border border-slate-300 inline-block" aria-hidden="true" />
                {lang === 'hi' ? 'आसपास का क्षेत्र' : 'Surrounding context'}
              </span>
            )}
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-sky-200 border border-sky-700 inline-block" aria-hidden="true" />
              {lang === 'hi' ? 'चयनित' : 'Hover'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-emerald-600 border border-emerald-900 inline-block" aria-hidden="true" />
              {lang === 'hi' ? 'सही' : 'Correct'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-red-100 border border-red-700 border-dashed inline-block" aria-hidden="true" />
              {lang === 'hi' ? 'गलत प्रयास' : 'Wrong Attempt'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-amber-600 border border-amber-900 inline-block" aria-hidden="true" />
              {lang === 'hi' ? 'सही उत्तर' : 'Revealed Answer'}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
