import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Compass,
  ListChecks,
  Map as MapIcon,
  Sparkles,
} from 'lucide-react';
import { EXAM_TRACKS, getExamTrackLabel, type ExamTrackId } from '../data/exams';
import { ALL_QUESTIONS, NCERT_PYQ_QUESTIONS, type QuizQuestion } from '../data/questions';
import { REGION_BY_ID, SUBJECTS, type RegionInfo } from '../data/regions';
import { buildPyqCoachPrompt } from '../utils/coachPlanner';
import { MARKING_SCHEMES, type NegativeMarkingScheme } from '../utils/examTools';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalizedQuestions } from '../lib/questionTranslator';
import { filterQuizItems, type SourceFilter } from '../utils/quizLogic';

interface PyqModeViewProps {
  initialExamTrack: ExamTrackId;
  initialSubject: string;
  onStartQuiz: (params: {
    region: RegionInfo;
    mode: 'map' | 'mcq';
    subject: string;
    topic: string;
    classLevel: number | 'all';
    examTrack: ExamTrackId;
    sourceFilter: SourceFilter;
    curatedOnly: boolean;
    desiredCount: number | 'all';
    markingScheme?: NegativeMarkingScheme;
  }) => void;
  onExploreIndia: () => void;
  onAskCoach?: (prompt: string) => void;
  onBack: () => void;
}

const LENGTH_CHOICES: Array<{ value: number | 'all'; label: string }> = [
  { value: 5, label: '5' },
  { value: 8, label: '8' },
  { value: 12, label: '12' },
  { value: 'all', label: 'No limit' },
];

export function PyqModeView({
  initialExamTrack,
  initialSubject,
  onStartQuiz,
  onExploreIndia,
  onAskCoach,
  onBack,
}: PyqModeViewProps) {
  const { t, lang, formatSubject } = useLanguage();
  const [examTrack, setExamTrack] = useState<ExamTrackId>(initialExamTrack);
  const [scopeRegion, setScopeRegion] = useState<'india' | 'world'>('india');
  const [subject, setSubject] = useState<string>(initialSubject);
  const [topic, setTopic] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [desiredCount, setDesiredCount] = useState<number | 'all'>('all');
  const [markingScheme, setMarkingScheme] = useState<NegativeMarkingScheme>('none');
  const [previewTab, setPreviewTab] = useState<'all' | 'map' | 'mcq'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(20);

  useEffect(() => {
    setExamTrack(initialExamTrack);
  }, [initialExamTrack]);

  // Reset pagination when any filter changes
  useEffect(() => {
    setVisibleCount(20);
  }, [examTrack, scopeRegion, subject, topic, sourceFilter, previewTab]);

  // Prefer the dedicated NCERT & PYQ bank, while allowing base curated items when browsing classes
  const basePool = useMemo(() => {
    if (sourceFilter !== 'all') {
      return NCERT_PYQ_QUESTIONS.filter((q) => q.regionId === scopeRegion);
    }
    return ALL_QUESTIONS.filter(
      (q) =>
        q.regionId === scopeRegion &&
        (q.sourceKind === 'ncert' || q.sourceKind === 'pyq' || q.classLevel >= 7),
    );
  }, [sourceFilter, scopeRegion]);

  const classTracks = useMemo(() => EXAM_TRACKS.filter((t) => t.group === 'class'), []);
  const examTracks = useMemo(() => EXAM_TRACKS.filter((t) => t.group === 'exam'), []);

  const availableTopics = useMemo(() => {
    const scoped = filterQuizItems(basePool, {
      subject,
      examTrack,
      sourceFilter,
    });
    return Array.from(new Set(scoped.map((q) => q.topic))).sort();
  }, [basePool, subject, examTrack, sourceFilter]);

  useEffect(() => {
    if (topic !== 'all' && !availableTopics.includes(topic)) {
      setTopic('all');
    }
  }, [availableTopics, topic]);

  const matchingAll = useMemo(
    () =>
      filterQuizItems(basePool, {
        subject,
        topic,
        examTrack,
        sourceFilter,
      }),
    [basePool, subject, topic, examTrack, sourceFilter],
  );

  const matchingMap = useMemo(
    () => matchingAll.filter((q) => q.mode === 'map'),
    [matchingAll],
  );
  const matchingMcq = useMemo(
    () => matchingAll.filter((q) => q.mode === 'mcq'),
    [matchingAll],
  );
  // In the "All" browse tab show each unique fact once (map questions already have an MCQ twin!)
  const uniqueAll = useMemo(
    () => matchingAll.filter((q) => !q.id.startsWith('mcq-map-')),
    [matchingAll],
  );

  // Put explicitly labeled NCERT/PYQ questions at the top of the preview list
  const previewList = useMemo(() => {
    const list =
      previewTab === 'map'
        ? matchingMap
        : previewTab === 'mcq'
          ? matchingMcq
          : uniqueAll;
    return [...list].sort((a, b) => {
      const aPyq = a.sourceKind === 'pyq' ? 0 : a.sourceKind === 'ncert' ? 1 : 2;
      const bPyq = b.sourceKind === 'pyq' ? 0 : b.sourceKind === 'ncert' ? 1 : 2;
      if (aPyq !== bPyq) return aPyq - bPyq;
      return a.classLevel - b.classLevel;
    });
  }, [previewTab, matchingMap, matchingMcq, uniqueAll]);

  const visiblePreviewSlice = useMemo(
    () => previewList.slice(0, visibleCount),
    [previewList, visibleCount],
  );
  const { localizedQuestions: localizedPreviewList, isTranslating: isTranslatingPyq } =
    useLocalizedQuestions(visiblePreviewSlice, lang);

  const activeTrackMeta = EXAM_TRACKS.find((t) => t.id === examTrack);
  const indiaRegion = REGION_BY_ID.india;

  const launchMode = (mode: 'map' | 'mcq') => {
    const poolCount = mode === 'map' ? matchingMap.length : matchingMcq.length;
    const launchRegion =
      scopeRegion === 'world' ? REGION_BY_ID.world : indiaRegion;
    if (poolCount === 0 || !launchRegion) return;
    onStartQuiz({
      region: launchRegion,
      mode,
      subject,
      topic,
      classLevel: activeTrackMeta?.classLevel ?? 'all',
      examTrack,
      sourceFilter,
      curatedOnly: true,
      desiredCount,
      markingScheme: mode === 'mcq' ? markingScheme : 'none',
    });
  };

  const formatAnswerText = (q: QuizQuestion) => {
    if (q.mode === 'map') return q.targetName;
    return q.options.find((o) => o.id === q.correctOptionId)?.text ?? '';
  };

  return (
    <div className="animate-view-enter max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 pressable cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            {lang === 'hi' ? 'सभी क्षेत्र' : 'All Regions'}
          </button>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900">
            {lang === 'hi' ? 'NCERT और PYQ प्रश्न बैंक' : 'NCERT & PYQ Bank'}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 max-w-2xl">
            {lang === 'hi'
              ? 'भारत और विश्व के मानचित्रों पर NCERT मानचित्र कार्य, कक्षा 10–12 बोर्ड प्रश्न और प्रतियोगी परीक्षा अभ्यास।'
              : activeTrackMeta
                ? activeTrackMeta.description
                : 'Dedicated NCERT map work, Class 10 & 12 board questions, and competitive exam practice across India and World maps.'}
          </p>
        </div>

        <div className="text-sm text-slate-600 shrink-0 tabular-nums">
          <span className="font-mono font-semibold text-slate-900">{matchingMap.length}</span> Map
          <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
          <span className="font-mono font-semibold text-slate-900">{matchingMcq.length}</span> MCQ
          <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
          <span>{getExamTrackLabel(examTrack)}</span>
        </div>
      </div>

      {/* Controls Panel */}
      <section className="bg-white atlas-panel rounded-xl p-5 sm:p-6 space-y-5">
        {/* Step 1: Class or Competitive Exam */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-slate-500 w-16 shrink-0">
              {lang === 'hi' ? 'कक्षा' : 'Class'}
            </span>
            <button
              type="button"
              onClick={() => setExamTrack('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border pressable whitespace-nowrap cursor-pointer ${
                examTrack === 'all'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.18)]'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              {lang === 'hi' ? 'सभी' : 'All'}
            </button>
            {classTracks.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setExamTrack(t.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border pressable whitespace-nowrap cursor-pointer ${
                  examTrack === t.id
                    ? 'bg-slate-900 text-white border-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.18)]'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                {t.shortLabel}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-slate-500 w-16 shrink-0">
                {lang === 'hi' ? 'परीक्षा' : 'Exam'}
              </span>
              {examTracks.map((tItem) => (
                <button
                  key={tItem.id}
                  type="button"
                  onClick={() => setExamTrack(tItem.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border pressable whitespace-nowrap cursor-pointer ${
                    examTrack === tItem.id
                      ? 'bg-sky-700 text-white border-sky-700 shadow-[0_1px_2px_rgba(3,105,161,0.28)]'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {tItem.shortLabel}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200/80" role="group" aria-label="Atlas scope">
              {(
                [
                  { id: 'india', label: lang === 'hi' ? 'भारत' : 'India' },
                  { id: 'world', label: lang === 'hi' ? 'विश्व' : 'World' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScopeRegion(opt.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                    scopeRegion === opt.id
                      ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Step 2: Subject, Topic, Source, Question Length */}
        <div className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-3 space-y-1.5">
            <label htmlFor="pyq-subject" className="block text-xs font-medium text-slate-600">
              {t('home.subjectLabel')}
            </label>
            <select
              id="pyq-subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="atlas-select w-full h-10 pl-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-700/15 cursor-pointer"
            >
              <option value="all">{t('home.allSubjects')}</option>
              {SUBJECTS.map((s) => (
                <option key={s} value={s}>
                  {formatSubject(s)}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 space-y-1.5">
            <label htmlFor="pyq-topic" className="block text-xs font-medium text-slate-600">
              {t('home.topicLabel')}
            </label>
            <select
              id="pyq-topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="atlas-select w-full h-10 pl-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-700/15 cursor-pointer"
            >
              <option value="all">{t('home.allTopics')}</option>
              {availableTopics.map((topicItem) => (
                <option key={topicItem} value={topicItem}>
                  {topicItem}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 space-y-1.5">
            <label htmlFor="pyq-source" className="block text-xs font-medium text-slate-600">
              {t('quiz.source')}
            </label>
            <select
              id="pyq-source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as SourceFilter)}
              className="atlas-select w-full h-10 pl-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-700/15 cursor-pointer"
            >
              <option value="all">{lang === 'hi' ? 'सभी NCERT और PYQs' : 'All NCERT & PYQs'}</option>
              <option value="pyq">{lang === 'hi' ? 'बोर्ड और परीक्षा PYQs' : 'Board & Exam PYQs'}</option>
              <option value="ncert">{lang === 'hi' ? 'NCERT पाठ्यपुस्तक' : 'NCERT Textbook'}</option>
            </select>
          </div>

          <div className="md:col-span-3 space-y-1.5">
            <span className="block text-xs font-medium text-slate-600">
              {lang === 'hi' ? 'प्रश्नों की संख्या' : 'Questions'}
            </span>
            <div className="flex items-center gap-1 h-10">
              {LENGTH_CHOICES.map((opt) => (
                <button
                  key={String(opt.value)}
                  type="button"
                  onClick={() => setDesiredCount(opt.value)}
                  className={`h-10 ${
                    opt.value === 'all' ? 'px-3.5 shrink-0' : 'flex-1 min-w-[36px]'
                  } text-xs font-medium rounded-lg border pressable whitespace-nowrap cursor-pointer ${
                    desiredCount === opt.value
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {opt.value === 'all' && lang === 'hi' ? 'सभी' : opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Step 3: Exam Marking Mode & Clean Action Bar */}
        <div className="pt-4 border-t border-slate-100 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-600 mr-1">MCQ Marking</span>
            {(['none', 'upsc', 'ssc'] as const).map((schemeId) => {
              const cfg = MARKING_SCHEMES[schemeId];
              const active = markingScheme === schemeId;
              return (
                <button
                  key={schemeId}
                  type="button"
                  onClick={() => setMarkingScheme(schemeId)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border pressable whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-amber-50 text-amber-950 border-amber-400 shadow-[0_1px_2px_rgba(180,83,9,0.12)]'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {cfg.shortLabel}
                  {schemeId === 'upsc' && <span className="text-slate-500 font-normal"> · +2 / -0.67</span>}
                  {schemeId === 'ssc' && <span className="text-slate-500 font-normal"> · +2 / -0.50</span>}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={matchingMap.length === 0}
                onClick={() => launchMode('map')}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-sky-700 rounded-lg shadow-[0_1px_2px_rgba(3,105,161,0.28),inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-sky-800 disabled:opacity-45 disabled:cursor-not-allowed pressable group whitespace-nowrap cursor-pointer"
              >
                <MapIcon className="w-4 h-4" aria-hidden="true" />
                {t('home.mapQuizBtn')} (
                {desiredCount === 'all' ? matchingMap.length : Math.min(desiredCount, matchingMap.length)}
                )
                <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                disabled={matchingMcq.length === 0}
                onClick={() => launchMode('mcq')}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-900 bg-slate-100/90 border border-slate-200/90 rounded-lg hover:bg-slate-200/75 disabled:opacity-45 disabled:cursor-not-allowed pressable whitespace-nowrap cursor-pointer"
              >
                <ListChecks className="w-4 h-4" aria-hidden="true" />
                {markingScheme === 'none' ? t('home.mcqQuizBtn') : `${MARKING_SCHEMES[markingScheme].shortLabel}`} (
                {desiredCount === 'all' ? matchingMcq.length : Math.min(desiredCount, matchingMcq.length)}
                )
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onAskCoach && (
                <button
                  type="button"
                  onClick={() =>
                    onAskCoach(
                      buildPyqCoachPrompt({
                        examTrackLabel: getExamTrackLabel(examTrack),
                        regionName: scopeRegion === 'world' ? 'World' : 'India',
                        subject,
                        topic,
                        markingScheme,
                      }),
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-sky-900 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 pressable whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-sky-700" aria-hidden="true" />
                  {lang === 'hi' ? 'कोच के साथ अभ्यास' : 'Practice with Coach'}
                </button>
              )}
              <button
                type="button"
                onClick={onExploreIndia}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 pressable whitespace-nowrap cursor-pointer"
              >
                <Compass className="w-4 h-4 text-sky-700" aria-hidden="true" />
                {lang === 'hi' ? 'पहले अध्ययन करें' : 'Study First'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Preview & Revision List */}
      <section className="bg-white atlas-panel rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200/80 bg-[#f9fbfd] flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">
            {lang === 'hi'
              ? `प्रश्न देखें (${previewList.length})`
              : `Browse Questions (${previewList.length})`}
            {isTranslatingPyq && (
              <span className="ml-2 text-xs font-normal text-sky-700 animate-pulse">
                {lang === 'hi' ? 'हिंदी में अनुवाद हो रहा है…' : 'Translating…'}
              </span>
            )}
          </h2>
          <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg" role="tablist">
            {(
              [
                { id: 'all', label: `Unique (${uniqueAll.length})` },
                { id: 'map', label: `Map (${matchingMap.length})` },
                { id: 'mcq', label: `MCQ (${matchingMcq.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={previewTab === tab.id}
                onClick={() => setPreviewTab(tab.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  previewTab === tab.id
                    ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {previewList.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm text-slate-600">
              No questions matched those filters. Try switching Source to All NCERT &amp; PYQs or Subject to All Subjects.
            </p>
            <button
              type="button"
              onClick={() => {
                setSubject('all');
                setTopic('all');
                setSourceFilter('all');
              }}
              className="text-sm font-medium text-sky-700 hover:text-sky-900 underline cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <>
            <ul className="divide-y divide-slate-100 max-h-[560px] overflow-y-auto atlas-scroll">
              {localizedPreviewList.map((q, idx) => {
                const isOpen = expandedId === q.id;
                return (
                  <li key={q.id}>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : q.id)}
                      className="w-full text-left px-5 py-4 hover:bg-slate-50/75 transition-colors flex items-start justify-between gap-4 cursor-pointer"
                      aria-expanded={isOpen}
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <span className="font-mono text-xs text-slate-400 tabular-nums pt-0.5 shrink-0 w-8">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="space-y-1 min-w-0">
                          <p className="text-sm font-medium text-slate-900 leading-snug">
                            {q.prompt}
                          </p>
                          <p className="text-xs text-slate-500">
                            {q.sourceLabel && (
                              <>
                                <span className="font-medium text-sky-800">{q.sourceLabel}</span>
                                <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                              </>
                            )}
                            <span>
                              {q.mode === 'map'
                                ? lang === 'hi' ? 'मैप और MCQ' : 'Map & MCQ'
                                : q.id.startsWith('mcq-map-')
                                  ? lang === 'hi' ? 'MCQ (मैप से)' : 'MCQ (from Map)'
                                  : 'MCQ'}
                            </span>
                            <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                            <span>{formatSubject(q.subject)}</span>
                            <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {lang === 'hi' ? `कक्षा ${q.classLevel}` : `Class ${q.classLevel}`}
                            </span>
                          </p>
                        </div>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 shrink-0 mt-0.5 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-4 pl-16 space-y-2 text-xs text-slate-600 bg-slate-50/50 animate-panel-reveal">
                        <p>
                          <strong className="font-semibold text-slate-800">
                            {lang === 'hi' ? 'संकेत:' : 'Hint:'}
                          </strong>{' '}
                          {q.hint}
                        </p>
                        <p>
                          <strong className="font-semibold text-emerald-800">
                            {lang === 'hi' ? 'उत्तर:' : 'Answer:'}
                          </strong>{' '}
                          <span className="font-medium text-slate-900">{formatAnswerText(q)}</span>
                          {' — '}
                          {q.explanation}
                        </p>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {visibleCount < previewList.length && (
              <div className="px-5 py-3.5 border-t border-slate-100 bg-[#f9fbfd] flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500 tabular-nums">
                  {lang === 'hi'
                    ? `${previewList.length} में से ${visibleCount} प्रश्न दिख रहे हैं`
                    : `Showing ${visibleCount} of ${previewList.length} questions`}
                </span>
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + 20)}
                  className="px-4 py-1.5 text-xs font-medium text-sky-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 pressable cursor-pointer"
                >
                  {lang === 'hi'
                    ? `और 20 प्रश्न देखें (${previewList.length - visibleCount} शेष)`
                    : `Show 20 more (${previewList.length - visibleCount} remaining)`}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
