import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ListChecks,
  Map as MapIcon,
  MapPin,
  Search,
  Table2,
} from 'lucide-react';
import type { QuizQuestion } from '../data/questions';
import type { AtlasMatrixRow, StudySubpageDef } from '../data/studyGuide';
import { getCompassZone } from '../utils/quizGenerator';
import type { RegionMapData } from '../data/maps/types';

interface StudySubpagePanelProps {
  subpage: StudySubpageDef;
  entries: QuizQuestion[];
  matrixRows: AtlasMatrixRow[];
  regionName: string;
  regionId: string;
  mapData: RegionMapData;
  initialPlaceFilter: string;
  onShowOnMap: (unitId: string) => void;
  onPracticeQuiz: (mode: 'map' | 'mcq', subject: string, topic: string) => void;
}

function getEntryLocation(q: QuizQuestion): string | null {
  if (q.mode === 'map') return q.targetName;
  return null;
}

function getEntryHeadline(q: QuizQuestion): string {
  if (q.mode === 'mcq') return q.prompt;
  return q.prompt
    .replace(/^Click the\s+/i, '')
    .replace(/^Locate the\s+/i, '')
    .replace(/^Select the\s+/i, '')
    .replace(/^Identify the\s+/i, '')
    .replace(/^Find the\s+/i, '')
    .replace(/^Click\s+/i, '')
    .replace(/^Locate\s+/i, '')
    .replace(/^Select\s+/i, '')
    .replace(/^Find\s+/i, '')
    .replace(/^(.)/, (m) => m.toUpperCase());
}

export function StudySubpagePanel({
  subpage,
  entries,
  matrixRows,
  regionName,
  regionId,
  mapData,
  initialPlaceFilter,
  onShowOnMap,
  onPracticeQuiz,
}: StudySubpagePanelProps) {
  const [search, setSearch] = useState('');
  const [placeFilter, setPlaceFilter] = useState(initialPlaceFilter);
  const [sourceFilter, setSourceFilter] = useState<'all' | 'ncert' | 'pyq'>('all');
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'both' | 'table' | 'notes'>('both');
  const [visibleCount, setVisibleCount] = useState(36);

  useEffect(() => {
    setPlaceFilter(initialPlaceFilter);
    setVisibleCount(36);
  }, [initialPlaceFilter, subpage.id]);

  useEffect(() => {
    setTopicFilter('all');
    setSearch('');
    setSourceFilter('all');
    setViewMode('both');
    setVisibleCount(36);
  }, [subpage.id, regionId]);

  const placeOptions = useMemo(() => {
    const names = new Set<string>();
    for (const r of matrixRows) names.add(r.name);
    for (const q of entries) {
      if (q.mode === 'map' && q.targetName) names.add(q.targetName);
    }
    return Array.from(names).sort();
  }, [entries, matrixRows]);

  const subtopics = useMemo(() => {
    const set = new Set<string>();
    for (const q of entries) set.add(q.topic);
    return Array.from(set).sort();
  }, [entries]);

  const filteredMatrix = useMemo(() => {
    const qLower = search.trim().toLowerCase();
    return matrixRows.filter((row) => {
      if (placeFilter !== 'all' && row.name.toLowerCase() !== placeFilter.toLowerCase()) {
        return false;
      }
      if (!qLower) return true;
      const hay = [
        row.name,
        row.capital ?? '',
        row.primary,
        row.secondary ?? '',
        row.examTip ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(qLower);
    });
  }, [matrixRows, search, placeFilter]);

  const filtered = useMemo(() => {
    const qLower = search.trim().toLowerCase();
    return entries.filter((item) => {
      if (sourceFilter !== 'all' && item.sourceKind !== sourceFilter) return false;
      if (topicFilter !== 'all' && item.topic !== topicFilter) return false;
      if (placeFilter !== 'all') {
        if (item.mode === 'map') {
          if (item.targetName !== placeFilter) return false;
        } else {
          const text = `${item.prompt} ${item.explanation}`.toLowerCase();
          if (!text.includes(placeFilter.toLowerCase())) return false;
        }
      }
      if (!qLower) return true;
      const hay = [
        item.prompt,
        item.explanation,
        item.hint,
        item.topic,
        item.sourceLabel ?? '',
        item.mode === 'map' ? item.targetName : '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(qLower);
    });
  }, [entries, search, sourceFilter, topicFilter, placeFilter]);

  const activePracticeTopic =
    topicFilter !== 'all' ? topicFilter : subpage.defaultTopic;

  const matchingPracticeEntries = useMemo(
    () =>
      entries.filter((q) => {
        if (subpage.defaultSubject !== 'all' && q.subject !== subpage.defaultSubject) {
          return false;
        }
        if (activePracticeTopic !== 'all' && q.topic !== activePracticeTopic) {
          return false;
        }
        return true;
      }),
    [entries, subpage.defaultSubject, activePracticeTopic],
  );

  const mapEligibleCount = useMemo(
    () =>
      matchingPracticeEntries.filter(
        (q) => q.mode === 'map' && q.regionId === regionId,
      ).length,
    [matchingPracticeEntries, regionId],
  );

  const mcqLaunchCount = matchingPracticeEntries.length;

  const unitById = useMemo(
    () => new Map(mapData.units.map((u) => [u.id, u])),
    [mapData.units],
  );

  const showTable = (viewMode === 'both' || viewMode === 'table') && filteredMatrix.length > 0;
  const showNotes = viewMode === 'both' || viewMode === 'notes';

  return (
    <div className="space-y-5 animate-panel-reveal">
      {/* Subpage Header Card */}
      <div className="bg-white atlas-panel rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-medium text-sky-800 uppercase tracking-wide">
              Study Guide · {regionName} · {matrixRows.length} dossiers · {entries.length} exam notes
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
              {subpage.label}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {subpage.description}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {mapEligibleCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  onPracticeQuiz('map', subpage.defaultSubject, activePracticeTopic)
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-700 rounded-lg shadow-[0_1px_2px_rgba(3,105,161,0.25),inset_0_1px_0_rgba(255,255,255,0.14)] hover:bg-sky-800 pressable whitespace-nowrap cursor-pointer"
              >
                <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
                Practice on Map ({mapEligibleCount})
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            {mcqLaunchCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  onPracticeQuiz('mcq', subpage.defaultSubject, activePracticeTopic)
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-900 bg-slate-100/90 border border-slate-200/90 rounded-lg hover:bg-slate-200/75 pressable whitespace-nowrap cursor-pointer"
              >
                <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
                Practice in MCQ ({mcqLaunchCount})
              </button>
            )}
          </div>
        </div>

        {/* Filter & Layout Toggle Strip */}
        <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-4 relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleCount(36);
              }}
              placeholder={`Search ${subpage.shortLabel.toLowerCase()}, places, or facts…`}
              aria-label={`Search ${subpage.label}`}
              className="w-full h-9 pl-8 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-sky-700 focus:ring-2 focus:ring-sky-700/12"
            />
          </div>

          <div className="lg:col-span-3">
            <select
              aria-label="Filter by state or country"
              value={placeFilter}
              onChange={(e) => {
                setPlaceFilter(e.target.value);
                setVisibleCount(36);
              }}
              className="atlas-select w-full h-9 pl-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-700/12 cursor-pointer"
            >
              <option value="all">All Locations ({placeOptions.length})</option>
              {placeOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          {subtopics.length > 1 ? (
            <div className="lg:col-span-2">
              <select
                aria-label="Filter by subtopic"
                value={topicFilter}
                onChange={(e) => {
                  setTopicFilter(e.target.value);
                  setVisibleCount(36);
                }}
                className="atlas-select w-full h-9 pl-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-700/12 cursor-pointer"
              >
                <option value="all">All Subtopics</option>
                {subtopics.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="lg:col-span-2">
              <select
                aria-label="Filter by source"
                value={sourceFilter}
                onChange={(e) => {
                  setSourceFilter(e.target.value as 'all' | 'ncert' | 'pyq');
                  setVisibleCount(36);
                }}
                className="atlas-select w-full h-9 pl-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-700/12 cursor-pointer"
              >
                <option value="all">All Sources</option>
                <option value="ncert">NCERT Textbook</option>
                <option value="pyq">Exam PYQs</option>
              </select>
            </div>
          )}

          <div
            className="lg:col-span-3 flex items-center justify-end gap-1"
            role="group"
            aria-label="Subpage view mode"
          >
            <div className="inline-flex p-0.5 rounded-lg bg-slate-100 border border-slate-200/80 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setViewMode('both')}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'both'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Table2 className="w-3 h-3" aria-hidden="true" />
                Table
              </button>
              <button
                type="button"
                onClick={() => setViewMode('notes')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'notes'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BookOpen className="w-3 h-3" aria-hidden="true" />
                Q&amp;A
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* State-by-State / Country-by-Country Reference Matrix Table */}
      {showTable && (
        <section className="bg-white atlas-panel rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
            <div className="flex items-center gap-2">
              <Table2 className="w-4 h-4 text-sky-700" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-slate-900">
                Quick-Revision Reference Sheet ({filteredMatrix.length}{' '}
                {filteredMatrix.length === 1 ? 'region' : 'regions'})
              </h3>
            </div>
            {(search || placeFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setPlaceFilter('all');
                }}
                className="text-xs font-medium text-sky-700 hover:text-sky-900 underline cursor-pointer"
              >
                Show all
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-white text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 px-4 w-44">Location</th>
                  <th className="py-2.5 px-4">{subpage.tablePrimaryLabel}</th>
                  <th className="py-2.5 px-4 hidden md:table-cell">
                    {subpage.tableSecondaryLabel}
                  </th>
                  <th className="py-2.5 px-4 w-20 text-right">Map</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMatrix.map((row) => {
                  const hasPolygon = unitById.has(row.id);
                  return (
                    <tr
                      key={row.id}
                      className={`align-top transition-colors ${
                        row.isCurrentFocus
                          ? 'bg-sky-50/60'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{row.name}</div>
                        {row.capital && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {row.capital}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-800 leading-relaxed">
                        <div>{row.primary}</div>
                        {row.examTip && (
                          <div className="text-[11px] text-sky-800 mt-1">
                            Tip: {row.examTip}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600 leading-relaxed hidden md:table-cell">
                        {row.secondary || '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {hasPolygon ? (
                          <button
                            type="button"
                            onClick={() => onShowOnMap(row.id)}
                            className="inline-flex items-center gap-1 text-sky-700 hover:text-sky-900 font-medium cursor-pointer"
                          >
                            <MapPin className="w-3 h-3" aria-hidden="true" />
                            Show
                          </button>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Results Summary for Q&A Cards */}
      {showNotes && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1 pt-1">
            <span className="tabular-nums">
              Showing{' '}
              <strong className="font-semibold text-slate-800">
                {Math.min(visibleCount, filtered.length)}
              </strong>{' '}
              of <strong className="font-semibold text-slate-800">{filtered.length}</strong>{' '}
              detailed exam notes &amp; Q&amp;As
              {placeFilter !== 'all' ? ` for ${placeFilter}` : ''}
            </span>
            <div className="flex items-center gap-3">
              {subtopics.length > 1 && (
                <select
                  aria-label="Filter Q&A notes by source"
                  value={sourceFilter}
                  onChange={(e) => {
                    setSourceFilter(e.target.value as 'all' | 'ncert' | 'pyq');
                    setVisibleCount(36);
                  }}
                  className="atlas-select h-7 pl-2 text-[11px] bg-white border border-slate-200 rounded-md text-slate-700 cursor-pointer"
                >
                  <option value="all">All Sources</option>
                  <option value="ncert">NCERT Textbook</option>
                  <option value="pyq">Exam PYQs</option>
                </select>
              )}
              {(search || placeFilter !== 'all' || topicFilter !== 'all' || sourceFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setPlaceFilter('all');
                    setTopicFilter('all');
                    setSourceFilter('all');
                    setVisibleCount(36);
                  }}
                  className="text-sky-700 hover:text-sky-900 font-medium underline cursor-pointer"
                >
                  Reset filters
                </button>
              )}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="bg-white atlas-panel rounded-xl p-10 text-center space-y-2">
              <p className="text-sm text-slate-600">
                No study notes match your current filter.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filtered.slice(0, visibleCount).map((item, idx) => {
                  const loc = getEntryLocation(item);
                  const unitObj =
                    item.mode === 'map' ? unitById.get(item.targetUnitId) : undefined;
                  const zone =
                    unitObj && item.mode === 'map'
                      ? getCompassZone(unitObj, mapData.viewBox)
                      : null;
                  const answerLabel =
                    item.mode === 'map'
                      ? item.targetName
                      : item.options.find((o) => o.id === item.correctOptionId)?.text ?? '';

                  return (
                    <article
                      key={item.id}
                      className="bg-white atlas-panel rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3 hover:border-slate-300/90 transition-colors"
                    >
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span className="truncate">
                            <span className="font-mono text-slate-400 mr-1.5 tabular-nums">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <span className="font-medium text-sky-800">{item.topic}</span>
                            {item.sourceLabel && (
                              <>
                                <span className="mx-1.5 text-slate-300" aria-hidden="true">
                                  ·
                                </span>
                                <span>{item.sourceLabel}</span>
                              </>
                            )}
                          </span>
                          <span className="font-mono text-slate-400 shrink-0 tabular-nums">
                            Class {item.classLevel}
                          </span>
                        </div>

                        <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                          {getEntryHeadline(item)}
                        </h3>

                        <p className="text-xs text-slate-700 leading-relaxed">
                          <strong className="font-semibold text-emerald-800">
                            {answerLabel}
                          </strong>
                          {' — '}
                          {item.explanation}
                        </p>
                      </div>

                      <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span
                          className="text-slate-500 line-clamp-1 max-w-[70%]"
                          title={item.hint}
                        >
                          <span className="font-medium text-slate-700">Clue:</span>{' '}
                          {item.hint}
                        </span>
                        {loc && item.mode === 'map' && unitObj && (
                          <button
                            type="button"
                            onClick={() => onShowOnMap(item.targetUnitId)}
                            className="inline-flex items-center gap-1 text-sky-700 hover:text-sky-900 font-medium shrink-0 cursor-pointer"
                            title={zone ? `Show in ${zone} area on map` : 'Show on map'}
                          >
                            <MapPin className="w-3 h-3" aria-hidden="true" />
                            Map
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {visibleCount < filtered.length && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + 36)}
                    className="px-5 py-2.5 text-xs font-medium text-sky-800 bg-white atlas-panel rounded-lg hover:bg-slate-50 pressable cursor-pointer"
                  >
                    Show 36 more entries ({filtered.length - visibleCount} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
