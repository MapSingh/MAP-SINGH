import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Compass,
  Globe2,
  Map as MapIcon,
  Sparkles,
} from 'lucide-react';
import {
  UNIVERSE_STOP_ORDER,
  UNIVERSE_STOPS,
  type UniverseStopId,
} from '../data/universeStops';
import { useLanguage } from '../i18n/LanguageContext';
import type {
  GalaxyAnchorPosition,
  PlanetAnchorId,
  PlanetAnchorPosition,
} from './UniverseScene';
import { LanguageToggle } from './LanguageToggle';
import { PWAInstallButton } from './PWAInstallButton';
import { usePWAInstall } from '../hooks/usePWAInstall';

const UniverseScene = lazy(() =>
  import('./UniverseScene').then((mod) => ({ default: mod.UniverseScene })),
);

interface LandingPageProps {
  user: User | null;
  displayName: string;
  authLoading: boolean;
  attemptTimestamps?: number[];
  onSignIn: () => void;
  onEnterCatalog: () => void;
  onOpenPyq: () => void;
  onOpenCoach?: () => void;
  onOpenProfile: () => void;
  onLandRegion: (regionId: string) => void;
  onOpenQuizPicker: (regionId: string, mode: 'map' | 'mcq') => void;
}

const GALAXY_META: Record<
  'earth' | 'continents' | 'mastery',
  { labelEn: string; labelHi: string; subEn: string; subHi: string }
> = {
  earth: {
    labelEn: 'India & Earth',
    labelHi: 'भारत और पृथ्वी',
    subEn: '36 states · Rivers & passes',
    subHi: '36 राज्य · नदियाँ और दर्रे',
  },
  continents: {
    labelEn: 'World & AI Coach',
    labelHi: 'विश्व और AI कोच',
    subEn: '6 continents · Live tutor',
    subHi: '6 महाद्वीप · लाइव ट्यूटर',
  },
  mastery: {
    labelEn: 'Exam Orbit',
    labelHi: 'परीक्षा कक्षा',
    subEn: 'NCERT · PYQ streak',
    subHi: 'NCERT · PYQ स्ट्रीक',
  },
};

const PLANET_LABELS: Record<
  PlanetAnchorId,
  { en: string; hi: string; stop: UniverseStopId }
> = {
  'india-map': { en: 'India Map', hi: 'भारत मानचित्र', stop: 'earth' },
  'states-map': { en: 'All 36 States', hi: 'सभी 36 राज्य', stop: 'earth' },
  'rivers-passes': { en: 'Map Quiz', hi: 'मैप क्विज़', stop: 'earth' },
  'moon-relief': { en: 'Physical Drill', hi: 'भौतिक अभ्यास', stop: 'earth' },
  'world-map': { en: 'World Map', hi: 'विश्व मानचित्र', stop: 'continents' },
  'ncert-bank': { en: 'NCERT Bank', hi: 'NCERT बैंक', stop: 'continents' },
  'ai-coach': { en: 'AI Coach', hi: 'AI कोच', stop: 'continents' },
  'pyq-tracker': { en: 'PYQ Practice', hi: 'PYQ अभ्यास', stop: 'mastery' },
};

export function LandingPage({
  user,
  displayName,
  authLoading,
  attemptTimestamps,
  onSignIn,
  onEnterCatalog,
  onOpenPyq,
  onOpenCoach,
  onOpenProfile,
  onLandRegion,
  onOpenQuizPicker,
}: LandingPageProps) {
  const { t, lang } = useLanguage();
  const { isInstallable, isInstalled, isIOS } = usePWAInstall();
  const compactMobileHeader = !isInstalled && (isInstallable || isIOS);

  const [activeStop, setActiveStop] = useState<UniverseStopId>('overview');
  const [sceneReady, setSceneReady] = useState(false);
  const [galaxyAnchors, setGalaxyAnchors] = useState<GalaxyAnchorPosition[]>([]);
  const [planetAnchors, setPlanetAnchors] = useState<PlanetAnchorPosition[]>([]);

  const stopIndex = UNIVERSE_STOP_ORDER.indexOf(activeStop);
  const currentMeta = useMemo(
    () => UNIVERSE_STOPS.find((s) => s.id === activeStop) ?? UNIVERSE_STOPS[0],
    [activeStop],
  );

  const handleSelectStop = useCallback((stopId: UniverseStopId) => {
    setActiveStop(stopId);
  }, []);

  const handlePrevStop = () => {
    const prevIdx = (stopIndex - 1 + UNIVERSE_STOP_ORDER.length) % UNIVERSE_STOP_ORDER.length;
    setActiveStop(UNIVERSE_STOP_ORDER[prevIdx]);
  };

  const handleNextStop = () => {
    const nextIdx = (stopIndex + 1) % UNIVERSE_STOP_ORDER.length;
    setActiveStop(UNIVERSE_STOP_ORDER[nextIdx]);
  };

  const handlePrimaryCta = () => {
    if (activeStop === 'overview') {
      setActiveStop('earth');
    } else if (activeStop === 'earth') {
      onLandRegion('india');
    } else if (activeStop === 'continents') {
      onLandRegion('world');
    } else {
      onOpenPyq();
    }
  };

  const handlePlanetClick = (id: PlanetAnchorId) => {
    switch (id) {
      case 'india-map':
        onLandRegion('india');
        break;
      case 'states-map':
        onEnterCatalog();
        break;
      case 'rivers-passes':
      case 'moon-relief':
        onOpenQuizPicker('india', 'map');
        break;
      case 'world-map':
        onLandRegion('world');
        break;
      case 'ncert-bank':
      case 'pyq-tracker':
        onOpenPyq();
        break;
      case 'ai-coach':
        if (onOpenCoach) onOpenCoach();
        else onEnterCatalog();
        break;
    }
  };

  return (
    <div className="relative h-[100svh] min-h-[640px] w-full overflow-hidden bg-[#010308] text-slate-100 select-none">
      {/* Full-viewport 3D MapSingh Space Universe WebGL Canvas */}
      <div className="absolute inset-0 z-0">
        <Suspense fallback={<div className="h-full w-full bg-[#010308]" aria-hidden="true" />}>
          <UniverseScene
            activeStop={activeStop}
            attemptTimestamps={attemptTimestamps}
            onSelectStop={handleSelectStop}
            onAnchorsUpdate={setGalaxyAnchors}
            onPlanetAnchorsUpdate={setPlanetAnchors}
            onReady={() => setSceneReady(true)}
          />
        </Suspense>
      </div>

      {/* Floating 3D galaxy anchors (visible in overview mode on larger screens) */}
      {activeStop === 'overview' &&
        sceneReady &&
        galaxyAnchors
          .filter((a) => a.visible && !(a.x < 480 && a.y < 520))
          .map((anchor) => {
            const meta = GALAXY_META[anchor.id];
            return (
              <button
                key={anchor.id}
                type="button"
                onClick={() => setActiveStop(anchor.id)}
                style={{
                  left: `${anchor.x}px`,
                  top: `${anchor.y}px`,
                  transform: 'translate(-50%, -100%)',
                  backgroundColor: 'rgba(3, 8, 22, 0.82)',
                }}
                className="hidden md:flex fixed z-10 flex-col items-start px-3 py-1.5 rounded-lg border border-sky-300/35 text-left hover:border-sky-300/80 hover:bg-sky-950/80 transition-colors cursor-pointer shadow-[0_8px_24px_-8px_rgba(0,0,0,0.8)]"
              >
                <span className="font-display text-xs font-semibold text-white whitespace-nowrap flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-300 shrink-0" />
                  {lang === 'hi' ? meta.labelHi : meta.labelEn}
                </span>
                <span className="text-[10px] text-sky-200/85 whitespace-nowrap">
                  {lang === 'hi' ? meta.subHi : meta.subEn}
                </span>
              </button>
            );
          })}

      {/* Floating 3D planet markers (visible when zoomed into a galaxy) */}
      {activeStop !== 'overview' &&
        sceneReady &&
        planetAnchors
          .filter((p) => p.visible && PLANET_LABELS[p.id].stop === activeStop)
          .map((planet) => {
            const info = PLANET_LABELS[planet.id];
            return (
              <button
                key={planet.id}
                type="button"
                onClick={() => handlePlanetClick(planet.id)}
                style={{
                  left: `${planet.x}px`,
                  top: `${planet.y}px`,
                  transform: planet.below ? 'translate(-50%, 8px)' : 'translate(-50%, -115%)',
                  backgroundColor: 'rgba(4, 10, 26, 0.84)',
                }}
                className="hidden sm:inline-flex fixed z-10 items-center gap-1.5 px-2.5 py-1 rounded-md border border-sky-300/45 text-[11px] font-medium text-sky-50 hover:border-white hover:bg-sky-600/80 transition-colors cursor-pointer whitespace-nowrap shadow-md"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shrink-0" />
                {lang === 'hi' ? info.hi : info.en}
              </button>
            );
          })}

      {/* Soft edge scrims so typography stays crisp without hiding galaxies */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 w-full lg:w-[48%] z-[1]"
        style={{
          background:
            'linear-gradient(90deg, rgba(1,3,10,0.82) 0%, rgba(1,3,10,0.44) 55%, rgba(1,3,10,0) 100%)',
        }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-24 z-[1]"
        style={{
          background: 'linear-gradient(180deg, rgba(1,3,10,0.78) 0%, rgba(1,3,10,0) 100%)',
        }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 z-[1]"
        style={{
          background: 'linear-gradient(0deg, rgba(1,3,10,0.82) 0%, rgba(1,3,10,0) 100%)',
        }}
        aria-hidden="true"
      />

      {/* Minimal 3-Zone Top Navigation Bar */}
      <header className="relative z-20 h-16 max-w-7xl mx-auto px-4 sm:px-8 flex items-center justify-between gap-3 sm:gap-8">
        <button
          type="button"
          onClick={() => setActiveStop('overview')}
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

      {/* Left-Anchored Universe Hero Overlay */}
      <div className="pointer-events-none relative z-10 max-w-7xl mx-auto px-5 sm:px-8 pt-6 sm:pt-12 lg:pt-16">
        <div className="max-w-lg space-y-4">
          <p className="inline-flex items-center gap-1.5 text-xs font-mono tracking-wide text-sky-300/95 tabular-nums">
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{lang === 'hi' ? currentMeta.kickerHi : currentMeta.kickerEn}</span>
          </p>

          <h1
            className="text-4xl sm:text-5xl lg:text-[52px] font-semibold tracking-tight text-slate-50 leading-[1.08]"
            style={{ textWrap: 'balance' }}
          >
            {lang === 'hi' ? currentMeta.titleHi : currentMeta.titleEn}
          </h1>

          <p className="text-sm sm:text-base text-slate-300/95 leading-relaxed max-w-md">
            {lang === 'hi' ? currentMeta.subtitleHi : currentMeta.subtitleEn}
          </p>

          <div className="pointer-events-auto flex flex-wrap items-center gap-3 pt-1.5">
            <button
              type="button"
              onClick={handlePrimaryCta}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors cursor-pointer whitespace-nowrap shadow-[0_8px_24px_-8px_rgba(2,132,199,0.65)]"
            >
              {activeStop === 'overview' ? (
                <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : activeStop === 'continents' ? (
                <Globe2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <MapIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              {lang === 'hi' ? currentMeta.ctaLabelHi : currentMeta.ctaLabelEn}
            </button>
            <button
              type="button"
              onClick={onEnterCatalog}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-slate-100 rounded-lg border border-slate-500/45 hover:bg-slate-800/75 transition-colors cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'rgba(4, 9, 20, 0.78)' }}
            >
              {lang === 'hi' ? 'सभी 45 मानचित्र' : 'Explore All 45 Maps'}
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>
          </div>

          <div className="pt-4 mt-2 border-t border-slate-700/60 max-w-lg grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3">
            <div>
              <p className="font-mono text-lg font-semibold text-sky-300 tabular-nums whitespace-nowrap">
                {lang === 'hi' ? '1 लाख+' : '1 Lakh+'}
              </p>
              <p className="text-[11px] text-slate-300/90">
                {lang === 'hi' ? 'छात्र उपयोग में' : 'Students using'}
              </p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold text-white whitespace-nowrap">
                NCERT
              </p>
              <p className="text-[11px] text-slate-300/90">
                {lang === 'hi' ? 'और PYQ अभ्यास' : 'And PYQ bank'}
              </p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold text-white tabular-nums">45</p>
              <p className="text-[11px] text-slate-300/90">
                {lang === 'hi' ? 'इंटरैक्टिव मानचित्र' : 'Interactive Maps'}
              </p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold text-white tabular-nums">36</p>
              <p className="text-[11px] text-slate-300/90">
                {lang === 'hi' ? 'राज्य डोज़ियर' : 'State Dossiers'}
              </p>
            </div>
          </div>

          <p className="flex text-xs text-slate-400 items-center gap-2 pt-0.5">
            <Compass className="w-3.5 h-3.5 text-sky-300/80 shrink-0" aria-hidden="true" />
            <span>
              {sceneReady
                ? lang === 'hi'
                  ? 'घुमाने के लिए ड्रैग करें · ज़ूम के लिए स्क्रॉल करें · किसी भी आकाशगंगा या ग्रह पर क्लिक करें'
                  : 'Drag to orbit · Scroll to zoom · Click any galaxy or planet to explore'
                : lang === 'hi'
                  ? '3D MapSingh यूनिवर्स लोड हो रहा है…'
                  : 'Loading 3D MapSingh Universe…'}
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

      {/* Bottom Galaxy Tour Navigation Dock */}
      <nav
        aria-label="Universe tour stops"
        className="fixed bottom-4 sm:bottom-5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border border-slate-500/35 shadow-[0_18px_42px_-12px_rgba(0,0,0,0.8)] max-w-[94vw] overflow-x-auto"
        style={{ backgroundColor: 'rgba(5, 11, 24, 0.88)' }}
      >
        <button
          type="button"
          onClick={handlePrevStop}
          aria-label="Previous galaxy"
          className="inline-flex items-center justify-center h-8 w-8 text-slate-300 hover:text-white hover:bg-slate-800/80 rounded-lg cursor-pointer shrink-0 transition-colors"
        >
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
        </button>

        {UNIVERSE_STOPS.map((stop) => {
          const isActive = stop.id === activeStop;
          return (
            <button
              key={stop.id}
              type="button"
              onClick={() => setActiveStop(stop.id)}
              aria-current={isActive ? 'step' : undefined}
              className={`h-8 px-2.5 sm:px-3 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isActive
                  ? 'bg-sky-600/35 text-sky-100 border border-sky-400/50'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/80 border border-transparent'
              }`}
            >
              {lang === 'hi' ? stop.labelHi : stop.labelEn}
            </button>
          );
        })}

        <button
          type="button"
          onClick={handleNextStop}
          aria-label="Next galaxy"
          className="inline-flex items-center justify-center h-8 w-8 text-slate-300 hover:text-white hover:bg-slate-800/80 rounded-lg cursor-pointer shrink-0 transition-colors"
        >
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </button>

        <span className="hidden md:block w-px h-5 bg-slate-700/70 mx-0.5 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={() => onLandRegion('india')}
          className="hidden md:inline-flex items-center gap-1 h-8 px-3 text-xs font-medium text-sky-300 hover:text-white hover:bg-sky-600/30 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          {lang === 'hi' ? 'भारत मानचित्र' : 'India Map'}
          <ArrowRight className="w-3 h-3" aria-hidden="true" />
        </button>
      </nav>
    </div>
  );
}
