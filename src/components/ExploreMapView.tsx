import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Compass,
  Droplets,
  Factory,
  GitCompare,
  Landmark,
  Lightbulb,
  ListChecks,
  Map as MapIcon,
  Mountain,
  Pickaxe,
  Printer,
  Scale,
  Search,
  Sparkles,
  Sprout,
  Trees,
} from 'lucide-react';
import type { RegionMapData } from '../data/maps/types';
import { getUnitFact, type UnitFact } from '../data/regionFacts';
import { REGIONS, type RegionInfo } from '../data/regions';
import {
  STUDY_SUBPAGES,
  STUDY_SUBPAGE_BY_ID,
  getAtlasMatrixForSubpage,
  getParentStateFact,
  getStudyEntriesForSubpage,
  getUnitStudyEntries,
  type StudySubpageId,
} from '../data/studyGuide';
import { getCompassZone } from '../utils/quizGenerator';
import { useLanguage } from '../i18n/LanguageContext';
import { CompareModal } from './CompareModal';
import { InteractiveSvgMap } from './InteractiveSvgMap';
import { StudySubpagePanel } from './StudySubpagePanel';

const STATES_LIST = REGIONS.filter((r) => r.category === 'state');
const UTS_LIST = REGIONS.filter((r) => r.category === 'ut');
const GLOBAL_LIST = REGIONS.filter((r) => r.category === 'global');

function factMatchesQuery(fact: UnitFact | null, query: string): boolean {
  if (!fact) return false;
  const haystacks = [
    fact.capital,
    fact.clue,
    fact.fact,
    fact.physical,
    fact.polity,
    fact.examTip,
    ...(fact.rivers ?? []),
    ...(fact.minerals ?? []),
    ...(fact.crops ?? []),
    ...(fact.industries ?? []),
    ...(fact.parks ?? []),
    ...(fact.history ?? []),
    ...(fact.neighbors ?? []),
  ];
  return haystacks.some((item) => item && item.toLowerCase().includes(query));
}

function getFactSubtitle(fact: UnitFact | null): string | null {
  if (!fact) return null;
  if (fact.capital) return fact.capital;
  if (fact.minerals && fact.minerals.length > 0) {
    return fact.minerals[0].split('(')[0].trim();
  }
  if (fact.parks && fact.parks.length > 0) {
    return fact.parks[0].split('(')[0].trim();
  }
  if (fact.rivers && fact.rivers.length > 0) {
    return fact.rivers[0].split('(')[0].trim();
  }
  return null;
}

interface FactSectionRow {
  label: string;
  items: string[];
  icon: typeof Droplets;
}

function buildFactSections(fact: UnitFact): FactSectionRow[] {
  const rows: FactSectionRow[] = [];
  if (fact.physical)
    rows.push({ label: 'Physical & Relief', items: [fact.physical], icon: Mountain });
  if (fact.rivers?.length)
    rows.push({ label: 'Rivers & Dams', items: fact.rivers, icon: Droplets });
  if (fact.minerals?.length)
    rows.push({ label: 'Mines & Minerals', items: fact.minerals, icon: Pickaxe });
  if (fact.crops?.length)
    rows.push({ label: 'Crops & Soil', items: fact.crops, icon: Sprout });
  if (fact.industries?.length)
    rows.push({ label: 'Industries & Ports', items: fact.industries, icon: Factory });
  if (fact.parks?.length)
    rows.push({ label: 'Parks & Reserves', items: fact.parks, icon: Trees });
  if (fact.history?.length)
    rows.push({ label: 'History & Heritage', items: fact.history, icon: Landmark });
  if (fact.polity)
    rows.push({ label: 'Polity & Governance', items: [fact.polity], icon: Scale });
  return rows;
}

interface ExploreMapViewProps {
  region: RegionInfo;
  mapData: RegionMapData;
  switchingMap: boolean;
  initialUnitId?: string | null;
  onSwitchRegion: (regionId: string) => void;
  onOpenSearch?: () => void;
  onStartMapQuiz: () => void;
  onStartMcqQuiz: () => void;
  onStartTopicQuiz?: (mode: 'map' | 'mcq', subject: string, topic: string) => void;
  onAskCoach?: (prompt: string) => void;
  onExit: () => void;
}

export function ExploreMapView({
  region,
  mapData,
  switchingMap,
  initialUnitId = null,
  onSwitchRegion,
  onOpenSearch,
  onStartMapQuiz,
  onStartMcqQuiz,
  onStartTopicQuiz,
  onAskCoach,
  onExit,
}: ExploreMapViewProps) {
  const { t, lang, formatRegionName } = useLanguage();
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(() => {
    if (initialUnitId && mapData.units.some((u) => u.id === initialUnitId)) {
      return initialUnitId;
    }
    return mapData.units[0]?.id ?? null;
  });
  const [filterText, setFilterText] = useState('');
  const [activeSubpage, setActiveSubpage] = useState<StudySubpageId>('map');
  const [subpagePlaceFilter, setSubpagePlaceFilter] = useState<string>('all');
  const [showCompare, setShowCompare] = useState(false);
  const dossierRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialUnitId && mapData.units.some((u) => u.id === initialUnitId)) {
      setSelectedUnitId(initialUnitId);
      setActiveSubpage('map');
    }
  }, [initialUnitId, mapData.units]);

  const selectedUnit = useMemo(
    () => mapData.units.find((u) => u.id === selectedUnitId) ?? null,
    [mapData.units, selectedUnitId],
  );

  const selectedFact = selectedUnit
    ? getUnitFact(region.id, selectedUnit.id, selectedUnit.name)
    : null;

  const parentState = useMemo(() => getParentStateFact(region.id), [region.id]);
  const displayFact = selectedFact ?? parentState?.fact ?? null;
  const usingParentFallback = !selectedFact && Boolean(parentState);

  const selectedZone = selectedUnit
    ? getCompassZone(selectedUnit, mapData.viewBox)
    : null;

  const factSections = useMemo(
    () => (displayFact ? buildFactSections(displayFact) : []),
    [displayFact],
  );

  const neighborNames = useMemo(() => {
    if (!selectedUnit) return [];
    return mapData.units
      .filter((u) => u.id !== selectedUnit.id)
      .map((u) => ({
        name: u.name,
        dist: Math.hypot(u.cx - selectedUnit.cx, u.cy - selectedUnit.cy),
      }))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 3)
      .map((n) => n.name);
  }, [mapData.units, selectedUnit]);

  const sortedUnits = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = [...mapData.units].sort((a, b) => {
      const aRich = getUnitFact(region.id, a.id, a.name) ? 0 : 1;
      const bRich = getUnitFact(region.id, b.id, b.name) ? 0 : 1;
      if (aRich !== bRich) return aRich - bRich;
      return a.name.localeCompare(b.name);
    });
    if (!q) return list;
    return list.filter((u) => {
      const f = getUnitFact(region.id, u.id, u.name);
      return u.name.toLowerCase().includes(q) || factMatchesQuery(f, q);
    });
  }, [mapData.units, filterText, region.id]);

  const richCount = useMemo(
    () =>
      mapData.units.filter((u) => getUnitFact(region.id, u.id, u.name) !== null).length,
    [mapData.units, region.id],
  );

  const continentUnitIds = useMemo(
    () => new Set(mapData.units.map((u) => u.id)),
    [mapData.units],
  );

  const subpageCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const sub of STUDY_SUBPAGES) {
      if (sub.id === 'map') continue;
      counts[sub.id] = getStudyEntriesForSubpage(
        sub.id,
        region.id,
        continentUnitIds,
      ).length;
    }
    return counts;
  }, [region.id, continentUnitIds]);

  const totalStudyNotes = useMemo(
    () => Object.values(subpageCounts).reduce((sum, n) => sum + n, 0),
    [subpageCounts],
  );

  const activeSubpageEntries = useMemo(
    () =>
      activeSubpage === 'map'
        ? []
        : getStudyEntriesForSubpage(activeSubpage, region.id, continentUnitIds),
    [activeSubpage, region.id, continentUnitIds],
  );

  const activeMatrixRows = useMemo(
    () =>
      activeSubpage === 'map'
        ? []
        : getAtlasMatrixForSubpage(activeSubpage, region.id, mapData.units),
    [activeSubpage, region.id, mapData.units],
  );

  const selectedUnitStudyGroups = useMemo(() => {
    if (!selectedUnit) return [];
    const grouped = getUnitStudyEntries(region.id, selectedUnit.id, selectedUnit.name);
    return STUDY_SUBPAGES.filter(
      (s) => s.id !== 'map' && (grouped[s.id]?.length ?? 0) > 0,
    ).map((s) => ({
      subpage: s,
      items: grouped[s.id]!,
      count: grouped[s.id]!.length,
    }));
  }, [region.id, selectedUnit]);

  const openSubpageForPlace = (subId: StudySubpageId, placeName = 'all') => {
    setSubpagePlaceFilter(placeName);
    setActiveSubpage(subId);
  };

  const handlePracticeFromSubpage = (
    mode: 'map' | 'mcq',
    subject: string,
    topic: string,
  ) => {
    if (onStartTopicQuiz) {
      onStartTopicQuiz(mode, subject, topic);
      return;
    }
    if (mode === 'map') onStartMapQuiz();
    else onStartMcqQuiz();
  };

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-5 animate-view-enter">
      {/* Top toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-700 bg-white atlas-panel rounded-lg hover:bg-slate-50 pressable whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            {t('nav.regions')}
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-semibold text-slate-900 truncate">
              {lang === 'hi'
                ? `${formatRegionName(region.id, region.name)} एटलस`
                : `Explore ${region.name}`}
            </h1>
            <p className="text-xs text-slate-500 truncate">
              {lang === 'hi'
                ? `अध्ययन एटलस · ${region.unitSummary} · ${richCount} डोज़ियर · ${totalStudyNotes} अध्ययन नोट्स`
                : `Study Atlas · ${region.unitSummary} · ${richCount} rich dossiers · ${totalStudyNotes} study notes`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-sm shrink-0">
          <select
            aria-label="Switch explore map region"
            value={region.id}
            disabled={switchingMap}
            onChange={(e) => onSwitchRegion(e.target.value)}
            className="atlas-select h-9 pl-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-700/12 max-w-[180px] cursor-pointer"
          >
            <option value="india">{formatRegionName('india', 'India (National)')}</option>
            <optgroup label={lang === 'hi' ? 'केंद्र शासित प्रदेश' : 'Union Territories'}>
              {UTS_LIST.map((r) => (
                <option key={r.id} value={r.id}>
                  {formatRegionName(r.id, r.name)}
                </option>
              ))}
            </optgroup>
            <optgroup label={lang === 'hi' ? 'भारतीय राज्य (28)' : 'Indian States (28)'}>
              {STATES_LIST.map((r) => (
                <option key={r.id} value={r.id}>
                  {formatRegionName(r.id, r.name)}
                </option>
              ))}
            </optgroup>
            <optgroup label={lang === 'hi' ? 'विश्व और महाद्वीप' : 'Global & Continents'}>
              {GLOBAL_LIST.map((r) => (
                <option key={r.id} value={r.id}>
                  {formatRegionName(r.id, r.name)}
                </option>
              ))}
            </optgroup>
          </select>

          {onOpenSearch && (
            <button
              type="button"
              onClick={onOpenSearch}
              title={t('nav.searchAria')}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white atlas-panel rounded-lg hover:bg-slate-50 pressable whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              {t('nav.search')}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowCompare(true)}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white atlas-panel rounded-lg hover:bg-slate-50 pressable whitespace-nowrap shrink-0 cursor-pointer"
          >
            <GitCompare className="w-3.5 h-3.5" aria-hidden="true" />
            {t('explore.compare')}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white atlas-panel rounded-lg hover:bg-slate-50 pressable whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            {t('study.print')}
          </button>

          <button
            type="button"
            onClick={onStartMapQuiz}
            disabled={switchingMap}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-sky-700 rounded-lg shadow-[0_1px_2px_rgba(3,105,161,0.25),inset_0_1px_0_rgba(255,255,255,0.14)] hover:bg-sky-800 pressable whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
            {t('explore.startMapQuiz')}
          </button>

          <button
            type="button"
            onClick={onStartMcqQuiz}
            disabled={switchingMap}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-slate-800 bg-white atlas-panel rounded-lg hover:bg-slate-50 pressable whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
            {t('explore.startMcqQuiz')}
          </button>
        </div>
      </div>

      {/* Subpage Encyclopedia Navigation Bar */}
      <nav
        aria-label="Study Guide Subpages"
        className="border-b border-slate-200/90 overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 print:hidden"
      >
        <div className="flex items-center gap-1 min-w-max">
          {STUDY_SUBPAGES.map((sub) => {
            const isActive = activeSubpage === sub.id;
            const count = sub.id === 'map' ? null : subpageCounts[sub.id] ?? 0;
            return (
              <button
                key={sub.id}
                type="button"
                onClick={() => openSubpageForPlace(sub.id, 'all')}
                className={`relative px-3.5 py-2.5 text-xs sm:text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? 'text-sky-800'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                aria-current={isActive ? 'page' : undefined}
              >
                <span>{sub.shortLabel}</span>
                {count !== null && count > 0 && (
                  <span
                    className={`ml-1.5 font-mono text-[11px] tabular-nums ${
                      isActive ? 'text-sky-700' : 'text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                )}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-sky-700"
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Active Subpage OR Interactive Map Stage + Full Uncut Dossier */}
      {activeSubpage !== 'map' ? (
        <StudySubpagePanel
          subpage={STUDY_SUBPAGE_BY_ID[activeSubpage]}
          entries={activeSubpageEntries}
          matrixRows={activeMatrixRows}
          regionName={region.name}
          regionId={region.id}
          mapData={mapData}
          initialPlaceFilter={subpagePlaceFilter}
          onShowOnMap={(unitId) => {
            setSelectedUnitId(unitId);
            setActiveSubpage('map');
          }}
          onPracticeQuiz={handlePracticeFromSubpage}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start print:hidden">
            <div className="lg:col-span-7">
              <InteractiveSvgMap
                mapData={mapData}
                wrongUnitIds={[]}
                correctUnitId={null}
                revealedUnitId={null}
                isLocked={false}
                onSelectUnit={(unitId) => setSelectedUnitId(unitId)}
                shakeKey={0}
                mode="explore"
                selectedUnitId={selectedUnitId}
              />
            </div>

            {/* Right quick-glance card + searchable directory */}
            <aside className="lg:col-span-5 space-y-4">
              <div className="bg-white atlas-panel rounded-xl p-5 space-y-3">
                {selectedUnit ? (
                  <div key={selectedUnit.id} className="space-y-3 animate-panel-reveal">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                        <Compass className="w-3.5 h-3.5 text-sky-700 shrink-0" aria-hidden="true" />
                        <span>{mapData.unitLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{selectedZone} area</span>
                        {displayFact?.capital && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              Capital{' '}
                              <strong className="font-semibold text-slate-800">
                                {displayFact.capital}
                              </strong>
                            </span>
                          </>
                        )}
                      </div>
                      <h2 className="text-2xl font-semibold text-slate-900 leading-tight">
                        {selectedUnit.name}
                      </h2>
                    </div>

                    <p className="text-sm text-slate-700 leading-relaxed">
                      {selectedFact
                        ? selectedFact.fact
                        : parentState
                          ? `${selectedUnit.name} is a ${mapData.unitLabel.toLowerCase()} in the ${selectedZone} part of ${parentState.name}. ${parentState.fact.fact}`
                          : `${selectedUnit.name} lies in the ${selectedZone} part of ${region.name}${
                              neighborNames.length > 0
                                ? `, near ${neighborNames.join(', ')}`
                                : ''
                            }.`}
                    </p>

                    {displayFact?.examTip && (
                      <div className="rounded-lg bg-sky-50/75 border border-sky-200/70 px-3 py-2 flex items-start gap-2">
                        <Lightbulb className="w-3.5 h-3.5 text-sky-700 shrink-0 mt-0.5" aria-hidden="true" />
                        <p className="text-xs text-slate-800 leading-relaxed">
                          <span className="font-semibold text-sky-900">Exam note: </span>
                          {displayFact.examTip}
                        </p>
                      </div>
                    )}

                    <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          dossierRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                        }
                        className="inline-flex items-center gap-1 font-medium text-sky-700 hover:text-sky-900 cursor-pointer"
                      >
                        Read full {factSections.length > 0 ? `${factSections.length}-section ` : ''}dossier
                        <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      {onAskCoach && (
                        <button
                          type="button"
                          onClick={() =>
                            onAskCoach(
                              `Teach me high-yield NCERT & exam facts about ${selectedUnit.name} (${region.name}) and launch a quick practice quiz.`,
                            )
                          }
                          className="inline-flex items-center gap-1 font-medium text-sky-900 bg-sky-50 border border-sky-200 px-2.5 py-1 rounded-md hover:bg-sky-100 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3 text-sky-700" aria-hidden="true" />
                          Ask Coach
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-slate-600">
                    Click any {mapData.unitLabel.toLowerCase()} on the map to open its complete study dossier.
                  </p>
                )}
              </div>

              <div className="bg-white atlas-panel rounded-xl overflow-hidden flex flex-col max-h-[340px]">
                <div className="p-3 border-b border-slate-200/80">
                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={filterText}
                      onChange={(e) => setFilterText(e.target.value)}
                      placeholder="Search places, mines, rivers, crops, or history…"
                      aria-label={`Search study notes in ${region.name}`}
                      className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 transition-colors focus:outline-none focus:bg-white focus:border-sky-700 focus:ring-2 focus:ring-sky-700/12"
                    />
                  </div>
                </div>
                <ul className="atlas-scroll overflow-y-auto divide-y divide-slate-100 flex-1">
                  {sortedUnits.map((unit) => {
                    const isSelected = unit.id === selectedUnitId;
                    const fact = getUnitFact(region.id, unit.id, unit.name);
                    const subtitle = getFactSubtitle(fact);
                    return (
                      <li key={unit.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedUnitId(unit.id)}
                          className={`w-full text-left px-3.5 py-2.5 text-xs transition-all duration-150 flex items-center justify-between gap-2 cursor-pointer ${
                            isSelected
                              ? 'bg-sky-50 text-sky-900 font-semibold'
                              : 'text-slate-700 hover:bg-slate-50 hover:pl-4'
                          }`}
                        >
                          <span className="truncate flex items-center gap-1.5">
                            {fact && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-sky-600 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span className="truncate">{unit.name}</span>
                          </span>
                          {subtitle && (
                            <span className="text-[11px] text-slate-400 shrink-0 truncate max-w-[140px]">
                              {subtitle}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                  {sortedUnits.length === 0 && (
                    <li className="px-4 py-6 text-xs text-slate-500 text-center">
                      No matches for &ldquo;{filterText}&rdquo;.
                    </li>
                  )}
                </ul>
              </div>
            </aside>
          </div>

          {/* FULL UNCUT ENCYCLOPEDIC PLACE DOSSIER */}
          {selectedUnit && (
            <section
              ref={dossierRef}
              className="bg-white atlas-panel rounded-xl p-5 sm:p-7 space-y-6 scroll-mt-20"
            >
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-100 pb-4">
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-800">
                    {usingParentFallback && parentState
                      ? `Complete State Dossier · ${parentState.name} (covering ${selectedUnit.name})`
                      : `Complete Study Dossier · ${region.name}`}
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900">
                    {selectedUnit.name}
                  </h2>
                  {displayFact?.neighbors && displayFact.neighbors.length > 0 && (
                    <p className="text-xs text-slate-500">
                      <span className="font-semibold text-slate-700">Borders:</span>{' '}
                      {displayFact.neighbors.join(', ')}
                    </p>
                  )}
                </div>

                {selectedUnitStudyGroups.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {selectedUnitStudyGroups.map(({ subpage, count }) => (
                      <button
                        key={subpage.id}
                        type="button"
                        onClick={() =>
                          openSubpageForPlace(
                            subpage.id,
                            usingParentFallback && parentState
                              ? parentState.name
                              : selectedUnit.name,
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-800 bg-sky-50/80 border border-sky-200/80 rounded-lg hover:bg-sky-100/80 transition-colors cursor-pointer"
                      >
                        {subpage.shortLabel}
                        <span className="font-mono text-[11px] text-sky-700 tabular-nums">
                          {count}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {factSections.length > 0 ? (
                <dl className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {factSections.map((row) => {
                    const Icon = row.icon;
                    return (
                      <div
                        key={row.label}
                        className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-4 space-y-1.5"
                      >
                        <dt className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-sky-900">
                          <Icon className="w-3.5 h-3.5 text-sky-700" aria-hidden="true" />
                          {row.label}
                        </dt>
                        <dd className="text-xs sm:text-[13px] text-slate-800 leading-relaxed">
                          {row.items.join(' · ')}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              ) : (
                <p className="text-sm text-slate-600">
                  Nearby {mapData.unitLabel.toLowerCase()}s: {neighborNames.join(', ')}. Use the
                  topic subpages above to browse the full reference sheet for {region.name}.
                </p>
              )}

              {/* Full Question-Bank Notes Grouped by Subpage */}
              {selectedUnitStudyGroups.length > 0 && (
                <div className="pt-4 border-t border-slate-100 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <BookOpen className="w-4 h-4 text-sky-700" aria-hidden="true" />
                      High-Yield NCERT &amp; Exam Notes for{' '}
                      {usingParentFallback && parentState
                        ? parentState.name
                        : selectedUnit.name}
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {selectedUnitStudyGroups.map(({ subpage, items, count }) => (
                      <div
                        key={subpage.id}
                        className="border border-slate-200/85 rounded-xl overflow-hidden flex flex-col"
                      >
                        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900">
                            {subpage.label}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              openSubpageForPlace(
                                subpage.id,
                                usingParentFallback && parentState
                                  ? parentState.name
                                  : selectedUnit.name,
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 hover:text-sky-900 cursor-pointer"
                          >
                            All {count}
                            <ArrowRight className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>
                        <ul className="divide-y divide-slate-100 text-xs flex-1">
                          {items.slice(0, 4).map((q) => (
                            <li key={q.id} className="px-4 py-2.5 space-y-0.5">
                              <div className="font-medium text-slate-800 leading-snug">
                                {q.prompt
                                  .replace(/^(Click|Locate|Select|Identify|Find)\s+(the\s+)?/i, '')
                                  .replace(/^(.)/, (m) => m.toUpperCase())}
                              </div>
                              <div className="text-[11px] text-slate-600 leading-relaxed">
                                {q.explanation}
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Subpage Directory Grid */}
              <div className="pt-4 border-t border-slate-100 space-y-3 print:hidden">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Browse Full Study Subpages for {region.name}
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                  {STUDY_SUBPAGES.filter((s) => s.id !== 'map').map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => openSubpageForPlace(sub.id, 'all')}
                      className="text-left p-3 rounded-lg border border-slate-200/80 hover:border-sky-300 hover:bg-sky-50/50 transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {sub.shortLabel}
                      </div>
                      <div className="text-[11px] font-mono text-sky-700 mt-0.5 tabular-nums">
                        {subpageCounts[sub.id] ?? 0} notes
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {showCompare && (
        <CompareModal
          initialLeftId={selectedUnitId ?? (region.category === 'state' || region.category === 'ut' ? region.id : 'mh')}
          onClose={() => setShowCompare(false)}
        />
      )}
    </section>
  );
}
