import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, Flag, Send, Sparkles, XCircle } from 'lucide-react';
import type { McqQuestion } from '../data/questions';
import type { RegionInfo } from '../data/regions';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalizedQuestions } from '../lib/questionTranslator';
import { buildMissedQuestionsCoachPrompt } from '../utils/coachPlanner';
import {
  computeExamScore,
  MARKING_SCHEMES,
  type NegativeMarkingScheme,
} from '../utils/examTools';
import { formatElapsedTime, type QuestionOutcome } from '../utils/quizLogic';

interface ExamModeQuizViewProps {
  region: RegionInfo;
  questions: McqQuestion[];
  filterLabel: string;
  scheme: Exclude<NegativeMarkingScheme, 'none'>;
  onExit: () => void;
  onAskCoach?: (prompt: string) => void;
  onComplete: (result: { outcomes: QuestionOutcome[]; timeSeconds: number }) => void;
}

const KEYS = ['A', 'B', 'C', 'D'];

export function ExamModeQuizView({
  region,
  questions,
  filterLabel,
  scheme,
  onExit,
  onAskCoach,
  onComplete,
}: ExamModeQuizViewProps) {
  const { lang, formatRegionName } = useLanguage();
  const { localizedQuestions, isTranslating } = useLocalizedQuestions(questions, lang);
  const cfg = MARKING_SCHEMES[scheme];
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string | undefined>>({});
  const [flagged, setFlagged] = useState<Set<string>>(() => new Set());
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (submitted) return;
    const id = window.setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [submitted]);

  const current = localizedQuestions[idx] ?? questions[idx];
  const result = useMemo(
    () => computeExamScore(localizedQuestions, answers, scheme),
    [localizedQuestions, answers, scheme],
  );

  const toggleFlag = () => {
    if (!current) return;
    setFlagged((prev) => {
      const next = new Set(prev);
      if (next.has(current.id)) next.delete(current.id);
      else next.add(current.id);
      return next;
    });
  };

  const handleSubmit = () => {
    setSubmitted(true);
  };

  const handleFinishToProfile = () => {
    const outcomes: QuestionOutcome[] = questions.map((q) => {
      const pick = answers[q.id];
      const isCorrect = pick === q.correctOptionId;
      return {
        questionId: q.id,
        attemptsUsed: pick ? 1 : 0,
        correct: isCorrect,
        pointsEarned: isCorrect ? 100 : 0,
        wrongSelections: pick && !isCorrect ? [pick] : [],
        timedOutOrExhausted: !pick,
      };
    });
    onComplete({ outcomes, timeSeconds: elapsedSeconds });
  };

  if (!current) return null;

  if (submitted) {
    return (
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-view-enter">
        <div className="bg-white atlas-panel rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-mono text-sky-700 uppercase tracking-wide">
                {cfg.label}
              </p>
              <h1 className="text-3xl font-semibold text-slate-900 mt-1">
                {lang === 'hi'
                  ? `${formatRegionName(region.id, region.name)} परीक्षा रिपोर्ट`
                  : `${region.name} Exam Report`}
              </h1>
              <p className="text-sm text-slate-500 mt-0.5">{filterLabel}</p>
            </div>
            <div className="text-right">
              <p className="font-mono text-4xl font-bold text-slate-900 tabular-nums">
                {result.rawMarks}
                <span className="text-lg font-normal text-slate-400"> / {result.maxMarks}</span>
              </p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {result.percentage}% {lang === 'hi' ? 'नेट' : 'net'} · {formatElapsedTime(elapsedSeconds)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-200">
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
              <p className="font-mono text-xl font-semibold text-emerald-900 tabular-nums">{result.correct}</p>
              <p className="text-xs text-emerald-800">{lang === 'hi' ? `सही (+${cfg.correctMarks})` : `Correct (+${cfg.correctMarks})`}</p>
            </div>
            <div className="p-3 rounded-lg bg-red-50 border border-red-200">
              <p className="font-mono text-xl font-semibold text-red-900 tabular-nums">{result.wrong}</p>
              <p className="text-xs text-red-800">{lang === 'hi' ? `गलत (-${cfg.wrongPenalty.toFixed(2)})` : `Wrong (-${cfg.wrongPenalty.toFixed(2)})`}</p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums">{result.skipped}</p>
              <p className="text-xs text-slate-600">{lang === 'hi' ? 'छोड़े (0)' : 'Skipped (0)'}</p>
            </div>
            <div className="p-3 rounded-lg bg-sky-50 border border-sky-200">
              <p className="font-mono text-xl font-semibold text-sky-900 tabular-nums">{result.accuracy}%</p>
              <p className="text-xs text-sky-800">{lang === 'hi' ? 'प्रयास सटीकता' : 'Attempted Accuracy'}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={handleFinishToProfile}
              className="px-5 py-2.5 text-sm font-medium text-white bg-sky-700 rounded-lg hover:bg-sky-800 cursor-pointer"
            >
              {lang === 'hi' ? 'प्रगति में सहेजें' : 'Save to Progress & Summary'}
            </button>
            {onAskCoach && result.wrong + result.skipped > 0 && (
              <button
                type="button"
                onClick={() => {
                  const missedPrompts = localizedQuestions
                    .filter((q) => answers[q.id] !== q.correctOptionId)
                    .map((q) => q.prompt);
                  onAskCoach(buildMissedQuestionsCoachPrompt(region.name, missedPrompts, 'mcq'));
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-sky-900 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-sky-700" aria-hidden="true" />
                {lang === 'hi' ? 'छूटे प्रश्न कोच से दोहराएँ' : 'Revise Missed with Coach'}
              </button>
            )}
            <button
              type="button"
              onClick={onExit}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              {lang === 'hi' ? 'क्षेत्रों पर वापस जाएँ' : 'Back to Regions'}
            </button>
          </div>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900">
            {lang === 'hi' ? 'संपूर्ण उत्तर समीक्षा' : 'Full Answer Review'}
          </h2>
          {localizedQuestions.map((q, i) => {
            const pick = answers[q.id];
            const isCorrect = pick === q.correctOptionId;
            const rightOpt = q.options.find((o) => o.id === q.correctOptionId);
            const pickOpt = q.options.find((o) => o.id === pick);
            return (
              <div
                key={q.id}
                className="bg-white atlas-panel rounded-xl p-5 space-y-2"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium text-slate-900">
                    <span className="font-mono text-slate-400 mr-2">Q{i + 1}.</span>
                    {q.prompt}
                  </p>
                  {isCorrect ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" aria-label="Correct" />
                  ) : pick ? (
                    <XCircle className="w-5 h-5 text-red-600 shrink-0" aria-label="Incorrect" />
                  ) : (
                    <span className="text-xs font-mono text-slate-400 shrink-0">Skipped</span>
                  )}
                </div>
                <p className="text-xs text-slate-600">
                  Your answer:{' '}
                  <span className={isCorrect ? 'text-emerald-700 font-medium' : pick ? 'text-red-700 font-medium' : 'text-slate-400'}>
                    {pickOpt?.text ?? 'Unattempted'}
                  </span>
                  {!isCorrect && (
                    <>
                      {' · '}Correct:{' '}
                      <span className="text-emerald-800 font-medium">{rightOpt?.text}</span>
                    </>
                  )}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 rounded-lg p-3">
                  {q.explanation}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  const answeredCount = Object.values(answers).filter(Boolean).length;

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-5 animate-view-enter">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-700 bg-white atlas-panel rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            {lang === 'hi' ? 'बाहर निकलें' : 'Exit'}
          </button>
          <div>
            <h1 className="text-lg sm:text-xl font-semibold text-slate-900">
              {formatRegionName(region.id, region.name)} · {cfg.shortLabel}
            </h1>
            <p className="text-xs text-slate-500">{filterLabel}</p>
          </div>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <span className="inline-flex items-center gap-1.5 font-mono text-slate-700 tabular-nums">
            <Clock className="w-4 h-4 text-slate-400" />
            {formatElapsedTime(elapsedSeconds)}
          </span>
          <button
            type="button"
            onClick={handleSubmit}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {lang === 'hi' ? `जमा करें (${answeredCount}/${questions.length})` : `Submit (${answeredCount}/${questions.length})`}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Main Question Card */}
        <div className="lg:col-span-8 bg-white atlas-panel rounded-xl p-6 sm:p-7 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {lang === 'hi'
                ? `प्रश्न ${idx + 1} / ${questions.length} · ${current.topic}`
                : `Question ${idx + 1} of ${questions.length} · ${current.topic}`}
            </span>
            <button
              type="button"
              onClick={toggleFlag}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                flagged.has(current.id)
                  ? 'bg-amber-50 text-amber-900 border-amber-400'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Flag className="w-3.5 h-3.5" />
              {flagged.has(current.id)
                ? lang === 'hi' ? 'चिह्नित' : 'Flagged'
                : lang === 'hi' ? 'समीक्षा के लिए चिह्नित करें' : 'Flag for review'}
            </button>
          </div>

          {isTranslating && (
            <p className="text-xs text-sky-700 font-medium animate-pulse">
              {lang === 'hi' ? 'हिंदी में प्रश्न और विकल्प तैयार हो रहे हैं…' : 'Translating…'}
            </p>
          )}

          <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 leading-snug">
            {current.prompt}
          </h2>

          <div className="space-y-2.5">
            {current.options.map((opt, oIdx) => {
              const selected = answers[current.id] === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setAnswers((prev) => ({
                      ...prev,
                      [current.id]: prev[current.id] === opt.id ? undefined : opt.id,
                    }))
                  }
                  className={`w-full text-left px-4 py-3.5 rounded-lg border flex items-center gap-3 cursor-pointer transition-colors ${
                    selected
                      ? 'bg-sky-50 border-sky-700 text-sky-950 font-medium'
                      : 'bg-white border-slate-200 text-slate-900 hover:border-sky-400 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-md font-mono text-xs font-semibold inline-flex items-center justify-center shrink-0 border ${
                      selected
                        ? 'bg-sky-700 border-sky-800 text-white'
                        : 'bg-slate-100 border-slate-200 text-slate-700'
                    }`}
                  >
                    {KEYS[oIdx]}
                  </span>
                  <span className="text-sm">{opt.text}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-slate-200">
            <button
              type="button"
              disabled={idx === 0}
              onClick={() => setIdx((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {lang === 'hi' ? 'पिछला' : 'Previous'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (idx + 1 < questions.length) setIdx((i) => i + 1);
                else handleSubmit();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-700 rounded-lg hover:bg-sky-800 cursor-pointer"
            >
              {idx + 1 < questions.length
                ? lang === 'hi' ? 'अगला प्रश्न' : 'Next Question'
                : lang === 'hi' ? 'समीक्षा और जमा करें' : 'Review & Submit'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Jump-to-Question Palette */}
        <aside className="lg:col-span-4 bg-white atlas-panel rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {lang === 'hi' ? 'प्रश्न पैलेट' : 'Question Palette'}
            </h3>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {answeredCount}/{questions.length} {lang === 'hi' ? 'पूर्ण' : 'done'}
            </span>
          </div>
          <div className="grid grid-cols-6 sm:grid-cols-8 lg:grid-cols-5 gap-2">
            {questions.map((q, i) => {
              const isCurr = i === idx;
              const isDone = Boolean(answers[q.id]);
              const isFlag = flagged.has(q.id);
              let cls = 'bg-slate-100 text-slate-700 border-slate-200';
              if (isFlag) cls = 'bg-amber-100 text-amber-900 border-amber-400';
              else if (isDone) cls = 'bg-sky-700 text-white border-sky-800';
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setIdx(i)}
                  className={`h-9 rounded-lg border font-mono text-xs font-semibold tabular-nums cursor-pointer transition-transform ${cls} ${
                    isCurr ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                  }`}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
          <div className="pt-3 border-t border-slate-200 grid grid-cols-2 gap-y-2 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-sky-700 inline-block" /> {lang === 'hi' ? 'उत्तरित' : 'Answered'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-amber-200 border border-amber-400 inline-block" /> {lang === 'hi' ? 'चिह्नित' : 'Flagged'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-slate-100 border border-slate-300 inline-block" /> {lang === 'hi' ? 'अदृष्ट' : 'Unvisited'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              +{cfg.correctMarks} / -{cfg.wrongPenalty.toFixed(2)} {lang === 'hi' ? 'अंक' : 'marks'}
            </span>
          </div>
        </aside>
      </div>
    </section>
  );
}
