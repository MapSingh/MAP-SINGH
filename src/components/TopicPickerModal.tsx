import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Compass, ListChecks, Map, X } from 'lucide-react';
import { EXAM_TRACKS, EXAM_TRACK_BY_ID, type ExamTrackId } from '../data/exams';
import { ALL_QUESTIONS } from '../data/questions';
import { SUBJECTS, type RegionInfo } from '../data/regions';
import { filterQuizItems } from '../utils/quizLogic';
import { useLanguage } from '../i18n/LanguageContext';
import { MARKING_SCHEMES, type NegativeMarkingScheme } from '../utils/examTools';

interface TopicPickerModalProps {
  region: RegionInfo;
  mode: 'map' | 'mcq';
  initialSubject: string;
  initialTopic: string;
  initialClass: number | 'all';
  initialExamTrack?: ExamTrackId;
  isStarting: boolean;
  onClose: () => void;
  onExplore: (region: RegionInfo) => void;
  onSwitchToAllUTs?: () => void;
  onStartQuiz: (params: {
    region: RegionInfo;
    mode: 'map' | 'mcq';
    subject: string;
    topic: string;
    classLevel: number | 'all';
    examTrack?: ExamTrackId;
    desiredCount: number | 'all';
    skipTinyUnits?: boolean;
    markingScheme?: NegativeMarkingScheme;
  }) => void;
}

const LENGTH_OPTIONS: Array<{ value: number | 'all'; label: string }> = [
  { value: 5, label: '5' },
  { value: 8, label: '8' },
  { value: 12, label: '12' },
  { value: 'all', label: 'All' },
];

export function TopicPickerModal({
  region,
  mode,
  initialSubject,
  initialTopic,
  initialClass,
  initialExamTrack = 'all',
  isStarting,
  onClose,
  onExplore,
  onSwitchToAllUTs,
  onStartQuiz,
}: TopicPickerModalProps) {
  const { t, lang, formatRegionName, formatSubject } = useLanguage();
  const [subject, setSubject] = useState<string>(initialSubject);
  const [topic, setTopic] = useState<string>(initialTopic);
  const [examTrack, setExamTrack] = useState<ExamTrackId>(() => {
    if (initialExamTrack !== 'all') return initialExamTrack;
    if (initialClass !== 'all') return `class-${initialClass}` as ExamTrackId;
    return 'all';
  });
  const [desiredCount, setDesiredCount] = useState<number | 'all'>(() =>
    region.unitCount <= 5 ? Math.max(1, region.unitCount) : 8,
  );
  const [skipTinyUnits, setSkipTinyUnits] = useState<boolean>(region.id === 'world');
  const [markingScheme, setMarkingScheme] = useState<NegativeMarkingScheme>('none');
  const [isClosing, setIsClosing] = useState(false);

  const requestClose = () => {
    if (isClosing) return;
    setIsClosing(true);
    window.setTimeout(() => {
      onClose();
    }, 150);
  };

  const regionModePool = useMemo(
    () => ALL_QUESTIONS.filter((q) => q.regionId === region.id && q.mode === mode),
    [region.id, mode],
  );

  const availableTopics = useMemo(() => {
    const pool =
      subject === 'all' ? regionModePool : regionModePool.filter((q) => q.subject === subject);
    const curatedTopics = Array.from(new Set(pool.map((q) => q.topic))).sort();
    const defaultGeneratedTopic =
      region.category === 'global'
        ? mode === 'map'
          ? 'Countries & Locations'
          : 'World Regions & Capitals'
        : region.id === 'india'
          ? 'States & Capitals'
          : mode === 'map'
            ? 'District Locations'
            : 'States & Districts';
    return Array.from(new Set([...curatedTopics, defaultGeneratedTopic])).sort();
  }, [regionModePool, subject, region.category, region.id, mode]);

  useEffect(() => {
    if (topic !== 'all' && !availableTopics.includes(topic)) {
      setTopic('all');
    }
  }, [availableTopics, topic]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isClosing]);

  const curatedMatches = useMemo(
    () => filterQuizItems(regionModePool, { subject, topic, examTrack }),
    [regionModePool, subject, topic, examTrack],
  );

  const classTracks = useMemo(() => EXAM_TRACKS.filter((t) => t.group === 'class'), []);
  const competitiveTracks = useMemo(() => EXAM_TRACKS.filter((t) => t.group === 'exam'), []);

  const derivedClassLevel: number | 'all' =
    examTrack === 'all' ? 'all' : (EXAM_TRACK_BY_ID[examTrack]?.classLevel ?? 'all');

  const estimatedTotal = useMemo(() => {
    if (desiredCount === 'all') {
      const cap = mode === 'mcq' ? Math.min(40, region.unitCount) : region.unitCount;
      return Math.max(curatedMatches.length, cap, 1);
    }
    return Math.min(desiredCount, Math.max(curatedMatches.length, region.unitCount, 1));
  }, [desiredCount, mode, region.unitCount, curatedMatches.length]);

  const handleLaunch = () => {
    onStartQuiz({
      region,
      mode,
      subject,
      topic,
      classLevel: derivedClassLevel,
      examTrack,
      desiredCount,
      skipTinyUnits,
      markingScheme: mode === 'mcq' ? markingScheme : 'none',
    });
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[3px] p-4 ${
        isClosing ? 'animate-backdrop-out' : 'animate-backdrop-in'
      }`}
      onClick={requestClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="topic-picker-title"
    >
      <div
        className={`w-full max-w-2xl bg-white rounded-2xl overflow-hidden shadow-[0_24px_60px_-15px_rgba(15,23,42,0.28),0_0_0_1px_rgba(15,23,42,0.08)] ${
          isClosing ? 'animate-modal-out' : 'animate-modal-in'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5 border-b border-slate-200/80 bg-[#f9fbfd] flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              {mode === 'map' ? (
                <Map className="w-3.5 h-3.5 text-sky-700" aria-hidden="true" />
              ) : (
                <ListChecks className="w-3.5 h-3.5 text-sky-700" aria-hidden="true" />
              )}
              <span>{mode === 'map' ? t('home.mapQuizBtn') : t('home.mcqQuizBtn')}</span>
              <span aria-hidden="true">·</span>
              <span>{region.unitSummary}</span>
              {region.category !== 'global' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{t('explore.capital')}: {region.capital}</span>
                </>
              )}
            </div>
            <h2 id="topic-picker-title" className="text-2xl font-semibold text-slate-900">
              {formatRegionName(region.id, region.name)}
            </h2>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label={t('picker.close')}
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg pressable cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Subject */}
          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-800">{t('picker.subject')}</label>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSubject('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border pressable whitespace-nowrap cursor-pointer ${
                  subject === 'all'
                    ? 'bg-sky-700 text-white border-sky-700 shadow-[0_1px_2px_rgba(3,105,161,0.28)]'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                {t('home.allSubjects')}
              </button>
              {SUBJECTS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSubject(s)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border pressable whitespace-nowrap cursor-pointer ${
                    subject === s
                      ? 'bg-sky-700 text-white border-sky-700 shadow-[0_1px_2px_rgba(3,105,161,0.28)]'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {formatSubject(s)}
                </button>
              ))}
            </div>
          </div>

          {/* Class / Exam + Topic */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label htmlFor="modal-exam-select" className="block text-sm font-medium text-slate-800">
                {t('picker.examTrack')}
              </label>
              <select
                id="modal-exam-select"
                value={examTrack}
                onChange={(e) => setExamTrack(e.target.value as ExamTrackId)}
                className="atlas-select w-full h-10 pl-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-700/15 cursor-pointer"
              >
                <option value="all">All Classes &amp; Exams</option>
                <optgroup label="Classes (NCERT)">
                  {classTracks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Competitive Exams">
                  {competitiveTracks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <div className="space-y-2">
              <label htmlFor="modal-topic-select" className="block text-sm font-medium text-slate-800">
                {lang === 'hi' ? 'विषय (Topic)' : 'Topic'}
              </label>
              <select
                id="modal-topic-select"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="atlas-select w-full h-10 pl-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-700/15 cursor-pointer"
              >
                <option value="all">{lang === 'hi' ? 'सभी विषय' : 'All Topics (Curated + Live)'}</option>
                {availableTopics.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Quiz Length (including No limit / All) */}
          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-800">
              {lang === 'hi' ? 'प्रश्नों की संख्या' : 'Questions'}
            </label>
            <div className="grid grid-cols-4 gap-2">
              {LENGTH_OPTIONS.map((opt) => {
                const disabled =
                  typeof opt.value === 'number' &&
                  opt.value > Math.max(5, region.unitCount, curatedMatches.length);
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    disabled={disabled}
                    onClick={() => setDesiredCount(opt.value)}
                    className={`h-10 text-xs font-medium rounded-lg border pressable tabular-nums cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      desiredCount === opt.value
                        ? 'bg-slate-900 text-white border-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.2)]'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {opt.value === 'all' ? (lang === 'hi' ? 'सभी प्रश्न' : 'No limit (All)') : opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Exam Marking Mode selector for MCQ quizzes */}
          {mode === 'mcq' && (
            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-800">Quiz Mode &amp; Marking</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(['none', 'upsc', 'ssc'] as const).map((schemeId) => {
                  const cfg = MARKING_SCHEMES[schemeId];
                  const active = markingScheme === schemeId;
                  return (
                    <button
                      key={schemeId}
                      type="button"
                      onClick={() => setMarkingScheme(schemeId)}
                      className={`text-left px-3 py-2.5 rounded-lg border pressable cursor-pointer ${
                        active
                          ? 'bg-sky-50 border-sky-700 text-sky-950 shadow-[0_1px_2px_rgba(3,105,161,0.16)]'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-xs font-semibold">{cfg.shortLabel}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        {schemeId === 'none'
                          ? '3 tries + instant hints'
                          : schemeId === 'upsc'
                            ? '+2 / -0.67 · Palette'
                            : '+2 / -0.50 · Palette'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Extra smart options for World & 1-unit UTs */}
          {region.id === 'world' && (
            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={skipTinyUnits}
                onChange={(e) => setSkipTinyUnits(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-sky-700 focus:ring-sky-700"
              />
              <span>Focus on major countries (skip tiny islands &amp; micro-states)</span>
            </label>
          )}

          {region.unitCount === 1 && onSwitchToAllUTs && (
            <div className="px-3.5 py-2.5 rounded-lg bg-sky-50 border border-sky-200 flex flex-wrap items-center justify-between gap-2 text-xs text-sky-900">
              <span>This union territory has 1 outline on its own. Want an 8-territory challenge?</span>
              <button
                type="button"
                onClick={onSwitchToAllUTs}
                className="font-semibold text-sky-800 underline hover:text-sky-950 whitespace-nowrap cursor-pointer"
              >
                Open All Union Territories
              </button>
            </div>
          )}

          {/* Live match summary */}
          <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-sm text-slate-600">
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {estimatedTotal}
              </span>{' '}
              {estimatedTotal === 1 ? 'question' : 'questions'}
              {desiredCount === 'all' && <span className="text-slate-500"> (no limit)</span>}
              {curatedMatches.length > 0 && (
                <span className="text-slate-500">
                  {' '}
                  · {curatedMatches.length} curated
                </span>
              )}
              <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
              <span>
                {mode === 'mcq' && markingScheme !== 'none'
                  ? MARKING_SCHEMES[markingScheme].shortLabel
                  : '3 attempts each'}
              </span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onExplore(region)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 pressable whitespace-nowrap cursor-pointer"
              >
                <Compass className="w-4 h-4 text-sky-700" aria-hidden="true" />
                {lang === 'hi' ? 'पहले अध्ययन करें' : 'Study First'}
              </button>
              <button
                type="button"
                onClick={handleLaunch}
                disabled={isStarting}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-sky-700 rounded-lg shadow-[0_1px_2px_rgba(3,105,161,0.28),inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-sky-800 hover:shadow-[0_6px_14px_-4px_rgba(3,105,161,0.4)] disabled:opacity-60 pressable group whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isStarting
                  ? lang === 'hi' ? 'मानचित्र लोड हो रहा है…' : 'Loading Map…'
                  : lang === 'hi' ? 'क्विज़ शुरू करें' : 'Start Quiz'}
                <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
