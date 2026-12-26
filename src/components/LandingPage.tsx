import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Compass,
  Globe2,
  ListChecks,
  Pause,
  Play,
  Sun,
  X,
} from 'lucide-react';
import {
  formatCoordinates,
  GLIDE_TARGETS,
  type GlideTarget,
  type GlobeDestination,
} from '../data/globeDestinations';
import { ALL_QUESTIONS, NCERT_PYQ_QUESTIONS } from '../data/questions';
import { REGION_BY_ID } from '../data/regions';
import { useLanguage } from '../i18n/LanguageContext';
import type { GlobeHoverInfo } from './EarthGlobe';

const EarthGlobe = lazy(() => import('./EarthGlobe').then((mod) => ({ default: mod.EarthGlobe })));
import { LanguageToggle } from './LanguageToggle';
import { PWAInstallButton } from './PWAInstallButton';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface LandingPageProps {
  user: User | null;
  displayName: string;
  authLoading: boolean;
  onSignIn: () => void;
  onEnterCatalog: () => void;
  onOpenPyq: () => void;
  onOpenCoach?: () => void;
  onOpenProfile: () => void;
  onLandRegion: (regionId: string) => void;
  onOpenQuizPicker: (regionId: string, mode: 'map' | 'mcq') => void;
}

interface RegionExamBrief {
  mapCount: number;
  mcqCount: number;
  pyqCount: number;
  topics: string[];
  hasStateMaps: boolean;
  isAtlasGenerated: boolean;
}

function getRegionExamBrief(regionId: string): RegionExamBrief {
  const effectiveId = REGION_BY_ID[regionId] ? regionId : 'world';
  const regionMeta = REGION_BY_ID[effectiveId];
  const matchSet =
    effectiveId === 'india'
      ? new Set(['india', 'union-territories'])
      : effectiveId === 'world'
        ? null
        : new Set([effectiveId]);

  let mapCount = 0;
  let mcqCount = 0;
  const topicCounts = new Map<string, number>();

  for (const q of ALL_QUESTIONS) {
    const matches = matchSet ? matchSet.has(q.regionId) : true;
    if (!matches) continue;
    if (q.mode === 'map') mapCount++;
    else mcqCount++;
    topicCounts.set(q.topic, (topicCounts.get(q.topic) ?? 0) + 1);
  }

  let pyqCount = 0;
  for (const q of NCERT_PYQ_QUESTIONS) {
    const matches = matchSet ? matchSet.has(q.regionId) : true;
    if (matches) pyqCount++;
  }

  const topics = [...topicCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([t]) => t);

  const isAtlasGenerated = mapCount === 0 && mcqCount === 0;
  if (isAtlasGenerated) {
    const unitEstimate = regionMeta?.unitCount ?? 40;
    mapCount = unitEstimate;
    mcqCount = unitEstimate;
    pyqCount = NCERT_PYQ_QUESTIONS.filter((q) => q.regionId === 'world').length;
  }

  return {
    mapCount,
    mcqCount,
    pyqCount,
    topics:
      topics.length > 0
        ? topics
        : ['Countries & Capitals', 'Physical Relief', 'Rivers & Straits', 'World GK'],
    hasStateMaps: effectiveId === 'india',
    isAtlasGenerated,
  };
}

export function LandingPage({
  user,
  displayName,
  authLoading,
  onSignIn,
  onEnterCatalog,
  onOpenPyq,
  onOpenCoach,
  onOpenProfile,
  onLandRegion,
  onOpenQuizPicker,
}: LandingPageProps) {
  const { t, lang, formatRegionName } = useLanguage();
  const { isInstallable, isInstalled, isIOS } = usePWAInstall();
  const compactMobileHeader = !isInstalled && (isInstallable || isIOS);
  const [autoRotate, setAutoRotate] = useState(true);
  const [showOverlays, setShowOverlays] = useState(false);
  const [liveSun, setLiveSun] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [hoverInfo, setHoverInfo] = useState<GlobeHoverInfo | null>(null);
  const [flyingTo, setFlyingTo] = useState<GlobeDestination | null>(null);
  const [selectedDest, setSelectedDest] = useState<GlobeDestination | null>(null);
  const [activeGlide, setActiveGlide] = useState<{ target: GlideTarget; seq: number } | null>(null);
  const [globeReady, setGlobeReady] = useState(false);

  const selectedBrief = useMemo(() => {
    if (!selectedDest) return null;
    return getRegionExamBrief(selectedDest.regionId);
  }, [selectedDest]);

  const handleSelectDestination = useCallback((dest: GlobeDestination) => {
    setSelectedDest(dest);
  }, []);

  const handleGlideClick = (target: GlideTarget) => {
    setActiveGlide((prev) => ({ target, seq: (prev?.seq ?? 0) + 1 }));
    setSelectedDest({
      id: target.id === 'india' ? 'india' : target.id,
      name: target.label,
      regionId: target.regionId,
      regionLabel: target.id === 'india' ? 'National Atlas' : target.label,
      subtitle: target.subtitle,
      isIndia: target.id === 'india',
      lat: target.lat,
      lon: target.lon,
    });
  };

  return (
    <div className="relative h-[100svh] min-h-[640px] w-full overflow-hidden bg-[#010309] text-slate-100 select-none">
      {/* Full-viewport 3D Earth WebGL Canvas */}
      <div className="absolute inset-0 z-0">
        <Suspense fallback={<div className="h-full w-full bg-[#010309]" aria-hidden="true" />}>
          <EarthGlobe
            autoRotate={autoRotate}
            showOverlays={showOverlays}
            liveSun={liveSun}
            glideRequest={activeGlide}
            selectedDestination={selectedDest}
            onHoverChange={setHoverInfo}
            onSelectDestination={handleSelectDestination}
            onFlightChange={setFlyingTo}
            onReady={() => setGlobeReady(true)}
          />
        </Suspense>
      </div>

      {/* Desktop left-edge scrim so study copy stays razor-clear without hiding Earth */}
      <div
        className="pointer-events-none hidden lg:block absolute inset-y-0 left-0 w-[50%] z-[1]"
        style={{
          background:
            'linear-gradient(90deg, rgba(1,3,9,0.78) 0%, rgba(1,3,9,0.42) 56%, rgba(1,3,9,0) 100%)',
        }}
        aria-hidden="true"
      />
      {/* Mobile vertical scrim so headline, stats, and hint stay crisp over bright sunlit continents */}
      <div
        className="pointer-events-none lg:hidden absolute inset-0 z-[1]"
        style={{
          background:
            'linear-gradient(180deg, rgba(1,3,9,0.90) 0%, rgba(1,3,9,0.78) 54%, rgba(1,3,9,0.62) 66%, rgba(1,3,9,0.16) 85%, rgba(1,3,9,0.58) 100%)',
        }}
        aria-hidden="true"
      />
      {/* Subtle top-edge scrim so nav labels stay crisp when bright polar ice zooms behind the header */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-24 z-[1]"
        style={{
          background: 'linear-gradient(180deg, rgba(1,3,9,0.76) 0%, rgba(1,3,9,0) 100%)',
        }}
        aria-hidden="true"
      />

      {/* Minimal 3-Zone Top Bar Contract (Dark Space Variant) */}
      <header className="relative z-20 h-16 max-w-7xl mx-auto px-4 sm:px-8 flex items-center justify-between gap-3 sm:gap-8">
        <button
          type="button"
          onClick={() => {
            setSelectedDest(null);
            setActiveGlide((prev) => ({
              target: { ...GLIDE_TARGETS[0], distance: 4.72 },
              seq: (prev?.seq ?? 0) + 1,
            }));
          }}
          className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0 cursor-pointer hover:text-sky-300 transition-colors"
        >
          MapSingh
        </button>

        <nav
          className="flex items-center gap-3 sm:gap-7 text-xs sm:text-sm font-medium text-slate-300"
          aria-label="Primary"
        >
          <button
            type="button"
            onClick={onEnterCatalog}
            className="hidden sm:inline-block whitespace-nowrap shrink-0 py-1 hover:text-white transition-colors cursor-pointer"
          >
            {t('nav.regions')}
          </button>
          <button
            type="button"
            onClick={onOpenPyq}
            className={`${compactMobileHeader ? 'hidden sm:inline-block' : 'inline-block'} whitespace-nowrap shrink-0 py-1 hover:text-white transition-colors cursor-pointer`}
          >
            <span className="sm:hidden">{t('nav.pyqShort')}</span>
            <span className="hidden sm:inline">{t('nav.pyqFull')}</span>
          </button>
          {onOpenCoach && (
            <button
              type="button"
              onClick={onOpenCoach}
              className={`${compactMobileHeader ? 'hidden sm:inline-block' : 'inline-block'} whitespace-nowrap shrink-0 py-1 text-sky-300 hover:text-white transition-colors cursor-pointer`}
            >
              {t('nav.coach')}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenProfile}
            className="hidden sm:inline-block whitespace-nowrap shrink-0 py-1 hover:text-white transition-colors cursor-pointer"
          >
            {t('nav.progress')}
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton variant="button" />
          <LanguageToggle variant="dark" compact />
          {user ? (
            <button
              type="button"
              onClick={onOpenProfile}
              className="px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-medium text-slate-100 rounded-lg border border-slate-600/70 bg-slate-900/75 hover:bg-slate-800/85 whitespace-nowrap shrink-0 max-w-[96px] sm:max-w-[140px] truncate cursor-pointer transition-colors"
            >
              {displayName}
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={authLoading}
              className="px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-medium text-slate-950 bg-slate-100 rounded-lg hover:bg-white disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              {authLoading ? t('nav.loggingIn') : t('nav.logIn')}
            </button>
          )}
        </div>
      </header>

      {/* Left-Anchored Study Hero Overlay (pointer-events-none so Earth stays fully draggable) */}
      <div className="pointer-events-none relative z-10 max-w-7xl mx-auto px-5 sm:px-8 pt-6 sm:pt-12 lg:pt-16 flex flex-col justify-start">
        <div className="max-w-lg space-y-4">
          <p className="text-xs font-mono tracking-wide text-sky-300/95 tabular-nums">
            <span className="sm:hidden">{t('landing.eyebrow')}</span>
            <span className="hidden sm:inline">{t('landing.eyebrow')}</span>
          </p>

          <h1
            className="text-4xl sm:text-5xl lg:text-[54px] font-semibold tracking-tight text-slate-50 leading-[1.08]"
            style={{ textWrap: 'balance' }}
          >
            {lang === 'hi' ? (
              <>
                {t('landing.headlinePrefix')}
                <span className="text-sky-300">{t('landing.headlineHighlight')}</span>
              </>
            ) : (
              'Master Geography. Ace Every Map Exam.'
            )}
          </h1>

          <p className="text-sm sm:text-base text-slate-300/95 leading-relaxed max-w-md">
            {t('landing.description')}
          </p>

          <div className="pointer-events-auto flex flex-wrap items-center gap-3 pt-1.5">
            <button
              type="button"
              onClick={() => onLandRegion('india')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors cursor-pointer whitespace-nowrap shadow-[0_8px_24px_-8px_rgba(2,132,199,0.65)]"
            >
              <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
              {lang === 'hi' ? 'भारत अध्ययन शुरू करें' : 'Start Studying India'}
            </button>
            <button
              type="button"
              onClick={onOpenPyq}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-slate-100 rounded-lg border border-slate-500/45 hover:bg-slate-800/75 transition-colors cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'rgba(4, 9, 20, 0.78)' }}
            >
              {t('landing.ctaPyq')}
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>
          </div>

          {/* Unboxed Study Coverage Strip — hidden behind open mobile briefing card for clean layout */}
          <div
            className={`${selectedDest ? 'hidden sm:grid' : 'grid'} pt-4 mt-2 border-t border-slate-700/60 max-w-lg grid-cols-2 sm:grid-cols-[1.35fr_1.1fr_0.95fr_0.85fr] gap-x-4 gap-y-3`}
          >
            <div>
              <p className="font-mono text-lg font-semibold text-sky-300 tabular-nums whitespace-nowrap">
                {lang === 'hi' ? 'कक्षा 7–12' : 'Class 7–12'}
              </p>
              <p className="text-[11px] text-slate-200/95 sm:text-slate-300/85 sm:whitespace-nowrap">
                {lang === 'hi' ? 'और प्रतियोगी परीक्षा अभ्यास' : 'And competitive exam practice'}
              </p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold text-white whitespace-nowrap">
                NCERT
              </p>
              <p className="text-[11px] text-slate-200/95 sm:text-slate-300/85">
                {lang === 'hi' ? 'और PYQ अभ्यास' : 'And PYQ practice'}
              </p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold text-white tabular-nums">45</p>
              <p className="text-[11px] text-slate-200/95 sm:text-slate-300/85">
                {lang === 'hi' ? 'इंटरैक्टिव मानचित्र' : 'Interactive Maps'}
              </p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold text-white tabular-nums">36</p>
              <p className="text-[11px] text-slate-200/95 sm:text-slate-300/85">
                {lang === 'hi' ? 'राज्य अध्ययन डोज़ियर' : 'State Dossiers'}
              </p>
            </div>
          </div>

          <p
            className={`${selectedDest ? 'hidden sm:flex' : 'flex'} text-xs text-slate-200/90 sm:text-slate-400 items-center gap-2 pt-0.5`}
          >
            <Compass className="w-3.5 h-3.5 text-sky-300/80 shrink-0" aria-hidden="true" />
            <span>
              {globeReady ? t('landing.globeHint') : t('landing.globeLoading')}
            </span>
          </p>
          <p className="pointer-events-auto flex flex-wrap items-center gap-3 text-xs text-slate-300/90 pt-1">
            <a href="/privacy" className="hover:text-white underline underline-offset-2">
              {lang === 'hi' ? 'गोपनीयता' : 'Privacy'}
            </a>
            <a href="/terms" className="hover:text-white underline underline-offset-2">
              {lang === 'hi' ? 'शर्तें' : 'Terms'}
            </a>
            <a href="/refund" className="hover:text-white underline underline-offset-2">
              {lang === 'hi' ? 'रिफंड' : 'Refunds'}
            </a>
            <a href="/delete-account" className="hover:text-white underline underline-offset-2">
              {lang === 'hi' ? 'खाता हटाएँ' : 'Delete account'}
            </a>
          </p>
        </div>
      </div>

      {/* Live Hover Country / Ocean Tooltip (follows cursor, zero backdrop-blur over WebGL) */}
      {hoverInfo && !flyingTo && !selectedDest && (
        <div
          className="pointer-events-none fixed z-30 rounded-lg border border-sky-300/35 px-3 py-2 text-slate-100 shadow-[0_14px_30px_-8px_rgba(0,0,0,0.65)]"
          style={{
            left: Math.min(window.innerWidth - 245, Math.max(12, hoverInfo.screenX + 18)),
            top: Math.max(72, hoverInfo.screenY - 22),
            backgroundColor: 'rgba(4, 9, 22, 0.90)',
          }}
        >
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-display text-sm font-semibold text-white whitespace-nowrap">
              {hoverInfo.destination.name}
            </span>
            <span className="font-mono text-[10px] text-sky-300 tabular-nums whitespace-nowrap">
              {formatCoordinates(hoverInfo.destination.lat, hoverInfo.destination.lon)}
            </span>
          </div>
          <p className="text-[11px] text-slate-300 mt-0.5 whitespace-nowrap">
            {hoverInfo.destination.regionLabel} · Click for exam brief
          </p>
        </div>
      )}

      {/* Smooth Focus Banner while flying without an open briefing card */}
      {flyingTo && !selectedDest && (
        <div className="pointer-events-none fixed inset-x-0 top-24 z-30 flex justify-center px-4">
          <div
            className="rounded-lg border border-sky-400/45 px-5 py-3 text-center shadow-[0_18px_40px_-10px_rgba(0,0,0,0.75)]"
            style={{ backgroundColor: 'rgba(4, 9, 22, 0.90)' }}
          >
            <p className="text-xs font-mono text-sky-300 tabular-nums">
              {formatCoordinates(flyingTo.lat, flyingTo.lon)}
            </p>
            <p className="font-display text-lg font-semibold text-white mt-0.5">
              Focusing on {flyingTo.name}…
            </p>
          </div>
        </div>
      )}

      {/* Compact overlay key when Tropics/IST/Currents layer is enabled */}
      {showOverlays && (
        <div
          className="pointer-events-none fixed left-5 sm:left-8 bottom-24 z-20 hidden md:flex items-center gap-4 px-3.5 py-2 rounded-lg border border-slate-600/50 text-[11px] text-slate-200"
          style={{ backgroundColor: 'rgba(4, 9, 22, 0.84)' }}
        >
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-sky-400 inline-block" /> Equator
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-amber-400 inline-block" /> Tropics (23.4°N/S)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-emerald-400 inline-block" /> IST 82.5°E
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-sky-300 inline-block" /> Monsoon &amp; Currents
          </span>
        </div>
      )}

      {/* Compact Exam Briefing Card when a user clicks any place on the globe */}
      {selectedDest && selectedBrief && (
        <aside
          aria-label={`${selectedDest.name} exam preparation brief`}
          className="fixed right-4 sm:right-8 bottom-20 sm:bottom-24 z-30 w-[calc(100vw-2rem)] sm:w-[348px] max-h-[58vh] overflow-y-auto rounded-xl border border-sky-300/35 p-4 sm:p-5 text-slate-100 shadow-[0_24px_60px_-16px_rgba(0,0,0,0.85)]"
          style={{ backgroundColor: 'rgba(4, 9, 22, 0.92)' }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-mono text-sky-300/95 tabular-nums tracking-wide">
                {formatCoordinates(selectedDest.lat, selectedDest.lon)} · {selectedDest.regionLabel}
              </p>
              <h2 className="font-display text-2xl font-semibold text-white leading-tight mt-1 truncate">
                {selectedDest.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDest(null)}
              aria-label="Close exam brief and resume spinning"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed mt-2">
            Exam Prep Ready — <span className="text-slate-100 font-medium">CBSE 7–12 · UPSC Prelims · SSC · NDA/CDS</span>
          </p>

          <div className="grid grid-cols-3 gap-2 mt-3.5 pt-3.5 border-t border-slate-700/70">
            <div>
              <p className="font-mono text-sm font-semibold text-white whitespace-nowrap">
                {selectedBrief.isAtlasGenerated ? 'Live Map' : 'Map Quiz'}
              </p>
              <p className="text-[11px] text-slate-400">Interactive</p>
            </div>
            <div>
              <p className="font-mono text-sm font-semibold text-white whitespace-nowrap">All</p>
              <p className="text-[11px] text-slate-400">MCQs Covered</p>
            </div>
            <div>
              <p className="font-mono text-sm font-semibold text-sky-300 whitespace-nowrap">Full</p>
              <p className="text-[11px] text-slate-400">NCERT &amp; PYQ</p>
            </div>
          </div>

          {selectedBrief.topics.length > 0 && (
            <p className="text-[11px] text-slate-300/90 mt-3 leading-relaxed">
              <span className="text-slate-400">Topics: </span>
              {selectedBrief.topics.join(' · ')}
            </p>
          )}

          <div className="flex flex-col gap-2 mt-4">
              <button
                type="button"
                onClick={() => onLandRegion(selectedDest.regionId)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors cursor-pointer"
              >
                <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                {selectedBrief.hasStateMaps
                  ? lang === 'hi'
                    ? 'भारत एटलस अध्ययन (36 डोज़ियर)'
                    : 'Study India Atlas (36 Dossiers)'
                  : `${t('landing.briefOpenAtlas')} · ${formatRegionName(selectedDest.regionId, selectedDest.regionLabel)}`}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onOpenQuizPicker(selectedDest.regionId, 'map')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-100 rounded-lg border border-slate-600/80 hover:bg-slate-800/80 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ListChecks className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {t('landing.briefMapQuiz')} &amp; MCQ
                </button>
                <button
                  type="button"
                  onClick={onOpenPyq}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-sky-300 rounded-lg border border-sky-400/35 hover:bg-sky-500/15 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {t('nav.pyqFull')}
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>
          </aside>
      )}

      {/* Collapsible Bottom Control Dock (Zero viewport occlusion on left/right flanks) */}
      <div className="fixed bottom-4 sm:bottom-5 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center max-w-[94vw]">
        <button
          type="button"
          onClick={() => setDockOpen((open) => !open)}
          aria-expanded={dockOpen}
          className="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-medium text-slate-300 hover:text-white border border-b-0 border-slate-500/35 rounded-t-lg cursor-pointer transition-colors"
          style={{ backgroundColor: 'rgba(5, 11, 24, 0.84)' }}
        >
          {dockOpen ? (
            <>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              {t('landing.hideDock')}
            </>
          ) : (
            <>
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              {t('landing.showDock')}
            </>
          )}
        </button>

        {dockOpen && (
          <div className="relative max-w-[94vw] rounded-xl border border-slate-500/35 shadow-[0_18px_42px_-12px_rgba(0,0,0,0.78)] overflow-hidden">
          <div
            className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-2 overflow-x-auto max-w-[94vw]"
            style={{ backgroundColor: 'rgba(5, 11, 24, 0.88)' }}
          >
            <button
              type="button"
              onClick={() => setAutoRotate((prev) => !prev)}
              aria-label={autoRotate ? t('landing.pause') : t('landing.play')}
              className="inline-flex items-center justify-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-200 hover:text-white hover:bg-slate-800/80 rounded-lg cursor-pointer shrink-0 transition-colors"
            >
              {autoRotate ? (
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{autoRotate ? (lang === 'hi' ? 'रोकें' : 'Pause') : (lang === 'hi' ? 'घुमाएँ' : 'Spin')}</span>
            </button>

            <span className="w-px h-5 bg-slate-700/70 mx-0.5 shrink-0" aria-hidden="true" />

            {GLIDE_TARGETS.map((target) => (
              <button
                key={target.id}
                type="button"
                onClick={() => handleGlideClick(target)}
                onDoubleClick={() => onLandRegion(target.regionId)}
                className="h-8 px-2.5 sm:px-3 text-xs font-medium text-slate-200 hover:text-white hover:bg-sky-600/30 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                title={`Rotate globe to ${target.label} · Double-click to study`}
              >
                {formatRegionName(target.regionId, target.label)}
              </button>
            ))}

            <span className="w-px h-5 bg-slate-700/70 mx-0.5 shrink-0" aria-hidden="true" />

            <button
              type="button"
              onClick={() => setShowOverlays((prev) => !prev)}
              aria-pressed={showOverlays}
              title="Toggle Equator, Tropics, IST 82.5°E & ocean currents"
              className={`inline-flex items-center justify-center gap-1 h-8 px-2.5 text-xs font-medium rounded-lg cursor-pointer shrink-0 transition-colors whitespace-nowrap ${
                showOverlays
                  ? 'bg-sky-500/25 text-sky-200 border border-sky-400/45'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
              }`}
            >
              <Globe2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{lang === 'hi' ? 'रेखाएँ' : 'Lines'}</span>
            </button>

            <button
              type="button"
              onClick={() => setLiveSun((prev) => !prev)}
              aria-pressed={liveSun}
              title="Switch between studio sunlight and live UTC day/night terminator"
              className={`inline-flex items-center justify-center gap-1 h-8 px-2.5 text-xs font-medium rounded-lg cursor-pointer shrink-0 transition-colors whitespace-nowrap ${
                liveSun
                  ? 'bg-amber-500/25 text-amber-200 border border-amber-400/45'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
              }`}
            >
              <Sun className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{liveSun ? t('landing.sunLive') : t('landing.sunStudio')}</span>
            </button>

            <span className="hidden md:block w-px h-5 bg-slate-700/70 mx-0.5 shrink-0" aria-hidden="true" />

            <button
              type="button"
              onClick={() => onLandRegion('world')}
              className="hidden md:inline-flex items-center gap-1 h-8 px-3 text-xs font-medium text-sky-300 hover:text-white hover:bg-sky-600/30 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              {lang === 'hi' ? 'विश्व मानचित्र' : 'World Map'}
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
          <div
            className="pointer-events-none sm:hidden absolute inset-y-0 right-0 w-8"
            style={{ background: 'linear-gradient(90deg, rgba(5,11,24,0) 0%, rgba(5,11,24,0.94) 100%)' }}
            aria-hidden="true"
          />
          </div>
        )}
      </div>
    </div>
  );
}

