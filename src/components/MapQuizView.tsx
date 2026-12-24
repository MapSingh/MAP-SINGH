import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Compass,
  HelpCircle,
  RefreshCw,
} from 'lucide-react';
import type { RegionMapData } from '../data/maps/types';
import type { MapQuestion } from '../data/questions';
import { REGIONS, type RegionInfo } from '../data/regions';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalizedQuestions } from '../lib/questionTranslator';
import {
  buildTimedOutOutcomes,
  computeCountdownSeconds,
  evaluateAttempt,
  formatElapsedTime,
  getCountdownTone,
  MAX_ATTEMPTS,
  type QuestionOutcome,
} from '../utils/quizLogic';
import { InteractiveSvgMap } from './InteractiveSvgMap';

const STATES_LIST = REGIONS.filter((r) => r.category === 'state');
const UTS_LIST = REGIONS.filter((r) => r.category === 'ut');
const GLOBAL_LIST = REGIONS.filter((r) => r.category === 'global');

interface MapQuizViewProps {
  region: RegionInfo;
  mapData: RegionMapData;
  questions: MapQuestion[];
  filterLabel: string;
  switchingMap?: boolean;
  onSwitchRegion: (regionId: string) => void;
  onRegenerate: () => void;
  onExplore: () => void;
  onExit: () => void;
  onComplete: (result: {
    outcomes: QuestionOutcome[];
    timeSeconds: number;
  }) => void;
}

export function MapQuizView({
  region,
  mapData,
  questions,
  filterLabel,
  switchingMap = false,
  onSwitchRegion,
  onRegenerate,
  onExplore,
  onExit,
  onComplete,
}: MapQuizViewProps) {
  const { lang, formatRegionName, formatSubject } = useLanguage();
  const { localizedQuestions, isTranslating } = useLocalizedQuestions(questions, lang);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [wrongSelections, setWrongSelections] = useState<string[]>([]);
  const [status, setStatus] = useState<'answering' | 'correct' | 'exhausted'>('answering');
  const [lastClickedName, setLastClickedName] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [outcomes, setOutcomes] = useState<QuestionOutcome[]>([]);
  const totalBudgetSeconds = useMemo(
    () => computeCountdownSeconds(questions.length),
    [questions.length],
  );
  const [remainingSeconds, setRemainingSeconds] = useState(totalBudgetSeconds);
  const [shakeKey, setShakeKey] = useState(0);
  const hasCompletedRef = useRef(false);

  const currentQuestion = localizedQuestions[currentIndex] ?? questions[currentIndex];
  const isFinishedQuestion = status !== 'answering';
  const attemptsRemaining = Math.max(0, MAX_ATTEMPTS - wrongSelections.length);
  const runningScore = outcomes.reduce((sum, o) => sum + o.pointsEarned, 0);
  const countdownTone = getCountdownTone(remainingSeconds);

  // Store latest state in refs so the timeout completion always records current progress cleanly
  const latestStateRef = useRef({
    outcomes,
    wrongSelections,
    currentQuestionId: currentQuestion?.id ?? null,
    onComplete,
    questions,
    totalBudgetSeconds,
  });
  useEffect(() => {
    latestStateRef.current = {
      outcomes,
      wrongSelections,
      currentQuestionId: currentQuestion?.id ?? null,
      onComplete,
      questions,
      totalBudgetSeconds,
    };
  }, [outcomes, wrongSelections, currentQuestion?.id, onComplete, questions, totalBudgetSeconds]);

  useEffect(() => {
    hasCompletedRef.current = false;
    setRemainingSeconds(totalBudgetSeconds);
  }, [totalBudgetSeconds]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (remainingSeconds === 0 && !hasCompletedRef.current) {
      hasCompletedRef.current = true;
      const latest = latestStateRef.current;
      const finalized = buildTimedOutOutcomes(
        latest.questions,
        latest.outcomes,
        latest.currentQuestionId,
        latest.wrongSelections,
      );
      latest.onComplete({
        outcomes: finalized,
        timeSeconds: latest.totalBudgetSeconds,
      });
    }
  }, [remainingSeconds]);

  if (!currentQuestion) return null;

  const handleSelectUnit = (unitId: string, unitName: string) => {
    if (isFinishedQuestion) return;
    const evaluation = evaluateAttempt(unitId, currentQuestion.targetUnitId, wrongSelections, MAX_ATTEMPTS);
    if (evaluation.isDuplicate) {
      setLastClickedName(lang === 'hi' ? `${unitName} (पहले ही प्रयास किया)` : `${unitName} (already tried)`);
      return;
    }

    setLastClickedName(unitName);

    if (evaluation.isCorrect) {
      setStatus('correct');
      const outcome: QuestionOutcome = {
        questionId: currentQuestion.id,
        attemptsUsed: evaluation.attemptsUsed,
        correct: true,
        pointsEarned: evaluation.pointsEarned,
        wrongSelections: evaluation.wrongSelections,
        timedOutOrExhausted: false,
      };
      setOutcomes((prev) => [...prev, outcome]);
    } else {
      setWrongSelections(evaluation.wrongSelections);
      setShakeKey((k) => k + 1);
      if (evaluation.exhausted) {
        setStatus('exhausted');
        const outcome: QuestionOutcome = {
          questionId: currentQuestion.id,
          attemptsUsed: MAX_ATTEMPTS,
          correct: false,
          pointsEarned: 0,
          wrongSelections: evaluation.wrongSelections,
          timedOutOrExhausted: true,
        };
        setOutcomes((prev) => [...prev, outcome]);
      }
    }
  };

  const handleNext = () => {
    if (currentIndex + 1 < questions.length) {
      setCurrentIndex((i) => i + 1);
      setWrongSelections([]);
      setStatus('answering');
      setLastClickedName(null);
      setShowHint(false);
    } else if (!hasCompletedRef.current) {
      hasCompletedRef.current = true;
      onComplete({
        outcomes,
        timeSeconds: Math.max(0, totalBudgetSeconds - remainingSeconds),
      });
    }
  };

  const currentOutcome = isFinishedQuestion ? outcomes[outcomes.length - 1] : null;
  const progressPct = Math.round(((currentIndex + (isFinishedQuestion ? 1 : 0)) / questions.length) * 100);

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-5 animate-view-enter">
      {/* Top session bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-700 bg-white atlas-panel rounded-lg hover:bg-slate-50 pressable whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            {lang === 'hi' ? 'क्षेत्र' : 'Regions'}
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-semibold text-slate-900 truncate">
              {lang === 'hi'
                ? `${formatRegionName(region.id, region.name)} मैप क्विज़`
                : `${region.name} Map Quiz`}
            </h1>
            <p className="text-xs text-slate-500 truncate">{filterLabel}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-sm shrink-0">
          <select
            aria-label={lang === 'hi' ? 'मानचित्र क्षेत्र बदलें' : 'Switch map region'}
            value={region.id}
            disabled={switchingMap}
            onChange={(e) => onSwitchRegion(e.target.value)}
            className="atlas-select h-9 pl-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-700/12 max-w-[175px] cursor-pointer"
          >
            <optgroup label={lang === 'hi' ? 'राष्ट्रीय और संयुक्त' : 'National & Combined'}>
              <option value="india">{formatRegionName('india', 'India (National)')}</option>
              <option value="union-territories">{formatRegionName('union-territories', 'All Union Territories (8)')}</option>
            </optgroup>
            <optgroup label={lang === 'hi' ? 'भारतीय राज्य (28)' : 'Indian States (28)'}>
              {STATES_LIST.map((r) => (
                <option key={r.id} value={r.id}>
                  {formatRegionName(r.id, r.name)}
                </option>
              ))}
            </optgroup>
            <optgroup label={lang === 'hi' ? 'केंद्र शासित प्रदेश (व्यक्तिगत)' : 'Union Territories (Individual)'}>
              {UTS_LIST.filter((r) => r.id !== 'union-territories').map((r) => (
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

          <button
            type="button"
            onClick={onExplore}
            disabled={switchingMap}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white atlas-panel rounded-lg hover:bg-slate-50 pressable whitespace-nowrap shrink-0 cursor-pointer"
            title={lang === 'hi' ? 'बिना टाइमर इस मानचित्र का अध्ययन करें' : 'Study this map without a timer'}
          >
            <Compass className="w-3.5 h-3.5" aria-hidden="true" />
            {lang === 'hi' ? 'एक्सप्लोर' : 'Explore'}
          </button>

          <button
            type="button"
            onClick={onRegenerate}
            disabled={switchingMap}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white atlas-panel rounded-lg hover:bg-slate-50 pressable whitespace-nowrap shrink-0 cursor-pointer group"
            title={lang === 'hi' ? 'नए प्रश्नों का सेट बनाएँ' : 'Generate a fresh set of questions for this map'}
          >
            <RefreshCw className="w-3.5 h-3.5 transition-transform duration-300 group-hover:rotate-90" aria-hidden="true" />
            {lang === 'hi' ? 'नई क्विज़' : 'New Quiz'}
          </button>

          <div
            className={`flex items-center gap-1.5 font-mono tabular-nums px-2.5 py-1 rounded-md border transition-colors duration-200 ${
              countdownTone === 'urgent'
                ? 'text-red-800 bg-red-50 border-red-200 font-semibold'
                : countdownTone === 'warning'
                  ? 'text-amber-900 bg-amber-50 border-amber-200 font-semibold'
                  : 'text-slate-800 bg-white border-slate-200'
            }`}
            aria-label={`Time remaining: ${formatElapsedTime(remainingSeconds)}`}
            aria-live="off"
          >
            {countdownTone === 'urgent' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <Clock className="w-4 h-4 shrink-0 opacity-70" aria-hidden="true" />
            )}
            <span className="font-sans text-xs font-medium">{lang === 'hi' ? 'शेष समय' : 'Time left'}</span>
            <span data-testid="quiz-timer">{formatElapsedTime(remainingSeconds)}</span>
          </div>
          <div className="text-slate-600 whitespace-nowrap">
            {lang === 'hi' ? 'अंक' : 'Score'}{' '}
            <span
              key={runningScore}
              className={`font-mono font-semibold text-slate-900 tabular-nums ${runningScore > 0 ? 'animate-score-bump' : ''}`}
              data-testid="quiz-score"
            >
              {runningScore}
            </span>
          </div>
          <div className="text-slate-600 font-mono tabular-nums whitespace-nowrap">
            {currentIndex + 1}/{questions.length}
          </div>
        </div>
      </div>

      {/* Hairline progress rail */}
      <div className="w-full h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-sky-700 to-sky-500 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] origin-left rounded-full"
          style={{ transform: `scaleX(${Math.max(0.03, progressPct / 100)})` }}
        />
      </div>

      {/* Two-zone educational split stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left interactive SVG map (65% width) */}
        <div className="lg:col-span-8">
          <InteractiveSvgMap
            mapData={mapData}
            wrongUnitIds={wrongSelections}
            correctUnitId={status === 'correct' ? currentQuestion.targetUnitId : null}
            revealedUnitId={status === 'exhausted' ? currentQuestion.targetUnitId : null}
            isLocked={isFinishedQuestion}
            onSelectUnit={handleSelectUnit}
            shakeKey={shakeKey}
          />
        </div>

        {/* Right question & attempts deck (35% width) */}
        <aside className="lg:col-span-4 bg-white atlas-panel rounded-xl p-6 space-y-5">
          <div key={currentQuestion.id} className="space-y-3 animate-question-swap">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span>{formatSubject(currentQuestion.subject)}</span>
              <span aria-hidden="true">·</span>
              <span>{currentQuestion.topic}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {lang === 'hi' ? `कक्षा ${currentQuestion.classLevel}` : `Class ${currentQuestion.classLevel}`}
              </span>
              {currentQuestion.sourceLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-sky-800">{currentQuestion.sourceLabel}</span>
                </>
              )}
            </div>

            {isTranslating && (
              <p className="text-xs text-sky-700 font-medium animate-pulse">
                {lang === 'hi' ? 'हिंदी में प्रश्न तैयार हो रहे हैं…' : 'Translating…'}
              </p>
            )}

            <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 leading-snug">
              {currentQuestion.prompt}
            </h2>
          </div>

          {/* Attempts indicator */}
          <div className="py-3.5 border-y border-slate-200/80 flex items-center justify-between gap-4">
            <span className="text-sm text-slate-600">{lang === 'hi' ? 'शेष प्रयास' : 'Attempts left'}</span>
            <div className="flex items-center gap-2.5">
              <div className="flex items-center gap-1" aria-hidden="true">
                {Array.from({ length: MAX_ATTEMPTS }).map((_, idx) => {
                  const usedWrong = idx < wrongSelections.length;
                  return (
                    <span
                      key={idx}
                      className={`w-5 h-2 rounded-sm transition-all duration-200 ${
                        usedWrong
                          ? 'bg-red-200 border border-red-400 scale-90'
                          : 'bg-sky-700 scale-100'
                      }`}
                    />
                  );
                })}
              </div>
              <span
                className="font-mono text-sm font-semibold text-slate-900 tabular-nums"
                data-testid="attempts-remaining"
              >
                {status === 'correct' ? (lang === 'hi' ? 'पूर्ण' : 'Done') : `${attemptsRemaining} / ${MAX_ATTEMPTS}`}
              </span>
            </div>
          </div>

          {/* Hint toggle */}
          {!isFinishedQuestion && (
            <div>
              {showHint ? (
                <div className="animate-panel-reveal bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-sm text-slate-700 leading-relaxed">
                  <strong className="font-semibold text-slate-900">{lang === 'hi' ? 'संकेत:' : 'Hint:'}</strong>{' '}
                  {currentQuestion.hint}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowHint(true)}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-700 hover:text-sky-800 pressable cursor-pointer"
                >
                  <HelpCircle className="w-4 h-4" aria-hidden="true" />
                  {lang === 'hi' ? 'संकेत चाहिए?' : 'Need a hint?'}
                </button>
              )}
            </div>
          )}

          {/* Feedback states (always icon + text, never hue alone) */}
          {status === 'answering' && lastClickedName && (
            <div
              key={`${lastClickedName}-${wrongSelections.length}`}
              role="status"
              className="animate-panel-reveal flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-900"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 text-red-700 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  {lang === 'hi'
                    ? `सही नहीं — आपने ${lastClickedName} चुना।`
                    : `Not quite — you clicked ${lastClickedName}.`}
                </p>
                <p className="text-red-800 mt-0.5">
                  {lang === 'hi'
                    ? attemptsRemaining === 1
                      ? '1 प्रयास शेष है। मदद के लिए संकेत देखें।'
                      : `${attemptsRemaining} प्रयास शेष हैं। मानचित्र पर फिर से प्रयास करें।`
                    : attemptsRemaining === 1
                      ? '1 attempt remaining. Check the hint if you need help.'
                      : `${attemptsRemaining} attempts remaining. Try again on the map.`}
                </p>
              </div>
            </div>
          )}

          {status === 'correct' && currentOutcome && (
            <div
              role="status"
              className="animate-panel-reveal space-y-3 p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-950"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 shrink-0 animate-pop-in" aria-hidden="true" />
                  {lang === 'hi' ? `सही उत्तर — ${currentQuestion.targetName}` : `Correct — ${currentQuestion.targetName}`}
                </span>
                <span className="font-mono font-semibold text-emerald-800 tabular-nums animate-pop-in">
                  +{currentOutcome.pointsEarned} {lang === 'hi' ? 'अंक' : 'pts'}
                </span>
              </div>
              <p className="text-emerald-900 leading-relaxed">{currentQuestion.explanation}</p>
            </div>
          )}

          {status === 'exhausted' && (
            <div
              role="status"
              className="animate-panel-reveal space-y-3 p-4 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-950"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-900">
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {lang === 'hi' ? `सही उत्तर: ${currentQuestion.targetName}` : `Answer revealed: ${currentQuestion.targetName}`}
                </span>
                <span className="font-mono font-semibold text-amber-900 tabular-nums">
                  0 {lang === 'hi' ? 'अंक' : 'pts'}
                </span>
              </div>
              <p className="text-amber-900 leading-relaxed">{currentQuestion.explanation}</p>
            </div>
          )}

          {isFinishedQuestion && (
            <button
              type="button"
              onClick={handleNext}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium text-white bg-sky-700 rounded-lg shadow-[0_1px_2px_rgba(3,105,161,0.28),inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-sky-800 hover:shadow-[0_6px_16px_-4px_rgba(3,105,161,0.4)] pressable cursor-pointer group animate-fade-in-up"
            >
              {currentIndex + 1 < questions.length
                ? lang === 'hi' ? 'अगला प्रश्न' : 'Next Question'
                : lang === 'hi' ? 'परिणाम देखें' : 'View Results'}
              <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
            </button>
          )}

          <p className="text-xs text-slate-500 pt-1 whitespace-nowrap">
            {lang === 'hi' ? 'प्रथम प्रयास: 100 अंक · दूसरा: 70 · तीसरा: 40' : '1st try: 100 pts · 2nd: 70 · 3rd: 40'}
          </p>
        </aside>
      </div>
    </section>
  );
}
