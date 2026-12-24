import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Cloud, HardDrive, RotateCcw, Sparkles, User, XCircle } from 'lucide-react';
import type { QuizQuestion } from '../data/questions';
import type { RegionInfo } from '../data/regions';
import { buildMissedQuestionsCoachPrompt } from '../utils/coachPlanner';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalizedQuestions } from '../lib/questionTranslator';
import { formatElapsedTime, type QuestionOutcome, type QuizSummary } from '../utils/quizLogic';

interface QuizResultsViewProps {
  region: RegionInfo;
  mode: 'map' | 'mcq';
  filterLabel: string;
  questions: QuizQuestion[];
  outcomes: QuestionOutcome[];
  summary: QuizSummary;
  timeSeconds: number;
  saveState: 'saving' | 'cloud' | 'local' | 'error';
  onRetake: () => void;
  onRetryMissed: () => void;
  onAskCoach?: (prompt: string) => void;
  onViewProfile: () => void;
  onBackHome: () => void;
  onSignIn: () => void;
}

const RING_RADIUS = 38;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function QuizResultsView({
  region,
  mode,
  filterLabel,
  questions,
  outcomes,
  summary,
  timeSeconds,
  saveState,
  onRetake,
  onRetryMissed,
  onAskCoach,
  onViewProfile,
  onBackHome,
  onSignIn,
}: QuizResultsViewProps) {
  const { t, lang, formatRegionName, formatSubject } = useLanguage();
  const { localizedQuestions } = useLocalizedQuestions(questions, lang);
  const [ringReady, setRingReady] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setRingReady(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const missedCount = questions.filter((q) => {
    const o = outcomes.find((item) => item.questionId === q.id);
    return !o || !o.correct;
  }).length;

  const targetOffset =
    RING_CIRCUMFERENCE - (Math.max(0, Math.min(100, summary.accuracy)) / 100) * RING_CIRCUMFERENCE;
  const ringColor =
    summary.accuracy >= 80 ? '#059669' : summary.accuracy >= 50 ? '#0369a1' : '#d97706';

  return (
    <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8 animate-view-enter">
      {/* Summary Header with Animated Accuracy Ring */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>{mode === 'map' ? t('home.mapQuizBtn') : t('home.mcqQuizBtn')}</span>
            <span aria-hidden="true">·</span>
            <span>{formatRegionName(region.id, region.name)}</span>
            <span aria-hidden="true">·</span>
            <span>{filterLabel}</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-semibold text-slate-900">
            {summary.accuracy >= 80
              ? lang === 'hi'
                ? 'शानदार एटलस प्रदर्शन!'
                : 'Strong atlas work.'
              : summary.accuracy >= 50
                ? lang === 'hi'
                  ? 'अच्छी प्रगति — अभ्यास जारी रखें।'
                  : 'Solid progress — keep practicing.'
                : lang === 'hi'
                  ? 'अच्छा प्रयास — नीचे व्याख्या देखें।'
                  : 'Good warm-up — review the highlights below.'}
          </h1>
          <div className="flex items-center gap-2 text-sm pt-1">
            {saveState === 'cloud' && (
              <span className="inline-flex items-center gap-1.5 text-emerald-800">
                <Cloud className="w-4 h-4" aria-hidden="true" />
                {t('home.footerSignedIn')}
              </span>
            )}
            {saveState === 'saving' && (
              <span className="text-slate-600">{lang === 'hi' ? 'परिणाम सहेजा जा रहा है…' : 'Recording result to your profile…'}</span>
            )}
            {saveState === 'local' && (
              <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-600">
                <HardDrive className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t('home.footerGuest')}</span>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="font-medium text-sky-700 hover:underline cursor-pointer"
                >
                  {t('profile.signInBtn')}
                </button>
              </span>
            )}
            {saveState === 'error' && (
              <span className="text-red-700">
                {lang === 'hi'
                  ? 'क्लाउड सिंक नहीं हुआ — परिणाम इस डिवाइस पर सुरक्षित है।'
                  : 'Could not sync to cloud. Your result is kept in local session history.'}
              </span>
            )}
          </div>
        </div>

        {/* Radial accuracy gauge */}
        <div
          className="relative w-24 h-24 shrink-0 animate-pop-in"
          aria-label={`Accuracy ${summary.accuracy} percent`}
        >
          <svg viewBox="0 0 92 92" className="w-full h-full -rotate-90">
            <circle
              cx="46"
              cy="46"
              r={RING_RADIUS}
              fill="#ffffff"
              stroke="#e2e8f0"
              strokeWidth="7"
            />
            <circle
              cx="46"
              cy="46"
              r={RING_RADIUS}
              fill="none"
              stroke={ringColor}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={ringReady ? targetOffset : RING_CIRCUMFERENCE}
              style={{
                transition: 'stroke-dashoffset 700ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-lg font-semibold text-slate-900 tabular-nums leading-none">
              {summary.accuracy}%
            </span>
            <span className="text-[10px] text-slate-500 mt-1">
              {lang === 'hi' ? 'सटीकता' : 'accuracy'}
            </span>
          </div>
        </div>
      </div>

      {/* 4-column metric strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 atlas-panel rounded-xl bg-white divide-y lg:divide-y-0 divide-x divide-slate-200/80 overflow-hidden">
        <div className="p-5 animate-fade-in-up" style={{ animationDelay: '30ms' }}>
          <p className="text-xs text-slate-500">{t('results.score')}</p>
          <p className="mt-1 font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
            {summary.score}
            <span className="text-base font-normal text-slate-400">/{summary.maxScore}</span>
          </p>
        </div>
        <div className="p-5 animate-fade-in-up" style={{ animationDelay: '70ms' }}>
          <p className="text-xs text-slate-500">{t('results.accuracy')}</p>
          <p className="mt-1 font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
            {summary.accuracy}%
          </p>
        </div>
        <div className="p-5 animate-fade-in-up" style={{ animationDelay: '110ms' }}>
          <p className="text-xs text-slate-500">{t('results.timeTaken')}</p>
          <p className="mt-1 font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
            {formatElapsedTime(timeSeconds)}
          </p>
        </div>
        <div className="p-5 animate-fade-in-up" style={{ animationDelay: '150ms' }}>
          <p className="text-xs text-slate-500">{lang === 'hi' ? 'प्रथम प्रयास सही' : 'First-Try Hits'}</p>
          <p className="mt-1 font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
            {summary.firstTryCount}
            <span className="text-base font-normal text-slate-400">/{summary.totalQuestions}</span>
          </p>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-3">
        {missedCount > 0 && (
          <button
            type="button"
            onClick={onRetryMissed}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-amber-700 rounded-lg shadow-[0_1px_2px_rgba(180,83,9,0.28),inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-amber-800 pressable cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            {t('results.retryMissed', { count: missedCount })}
          </button>
        )}
        {missedCount > 0 && onAskCoach && (
          <button
            type="button"
            onClick={() => {
              const missedPrompts = localizedQuestions
                .filter((q) => {
                  const o = outcomes.find((item) => item.questionId === q.id);
                  return !o || !o.correct;
                })
                .map((q) => q.prompt);
              onAskCoach(buildMissedQuestionsCoachPrompt(region.name, missedPrompts, mode));
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-sky-900 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 pressable cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-sky-700" aria-hidden="true" />
            {lang === 'hi' ? 'छूटे प्रश्नों पर कोच से पूछें' : 'Ask Coach about Missed'}
          </button>
        )}
        <button
          type="button"
          onClick={onRetake}
          className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg pressable cursor-pointer ${
            missedCount > 0
              ? 'text-slate-900 bg-white atlas-panel hover:bg-slate-50'
              : 'text-white bg-sky-700 shadow-[0_1px_2px_rgba(3,105,161,0.28),inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-sky-800'
          }`}
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
          {lang === 'hi' ? 'क्विज़ फिर से दें' : 'Retake Quiz'}
        </button>
        <button
          type="button"
          onClick={onViewProfile}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-900 bg-white atlas-panel rounded-lg hover:bg-slate-50 pressable cursor-pointer"
        >
          <User className="w-4 h-4" aria-hidden="true" />
          {lang === 'hi' ? 'छात्र प्रोफ़ाइल देखें' : 'View Student Profile'}
        </button>
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-900 pressable cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          {lang === 'hi' ? 'क्षेत्रों पर वापस जाएँ' : 'Back to Regions'}
        </button>
      </div>

      {/* Question Breakdown Table */}
      <div className="bg-white atlas-panel rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/80">
          <h2 className="text-lg font-semibold text-slate-900">
            {lang === 'hi' ? 'प्रश्नों की समीक्षा' : 'Question Review'}
          </h2>
        </div>
        <div className="overflow-x-auto atlas-scroll">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/80 text-xs text-slate-500">
                <th className="py-3 px-4 font-medium">#</th>
                <th className="py-3 px-4 font-medium">
                  {lang === 'hi' ? 'प्रश्न और उत्तर' : 'Question & Answer'}
                </th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">
                  {lang === 'hi' ? 'परिणाम' : 'Result'}
                </th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">
                  {lang === 'hi' ? 'प्रयास' : 'Attempts'}
                </th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">
                  {lang === 'hi' ? 'अंक' : 'Points'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {localizedQuestions.map((q, idx) => {
                const outcome = outcomes.find((o) => o.questionId === q.id);
                const answerLabel =
                  q.mode === 'map'
                    ? q.targetName
                    : q.options.find((o) => o.id === q.correctOptionId)?.text || '';
                return (
                  <tr
                    key={q.id}
                    className="align-top hover:bg-slate-50/70 transition-colors animate-fade-in-up"
                    style={idx < 12 ? { animationDelay: `${Math.min(idx, 10) * 30}ms` } : undefined}
                  >
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-500 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-medium text-slate-900">{q.prompt}</p>
                      <p className="text-xs text-slate-500 mt-1">
                        {lang === 'hi' ? 'उत्तर:' : 'Answer:'}{' '}
                        <span className="text-slate-800 font-medium">{answerLabel}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{formatSubject(q.subject)}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {lang === 'hi' ? `कक्षा ${q.classLevel}` : `Class ${q.classLevel}`}
                        </span>
                      </p>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {outcome?.correct ? (
                        <span className="inline-flex items-center gap-1 text-emerald-800 font-medium text-xs">
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          {lang === 'hi' ? 'सही' : 'Correct'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-800 font-medium text-xs">
                          <XCircle className="w-4 h-4" aria-hidden="true" />
                          {lang === 'hi' ? 'छूटा' : 'Missed'}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {outcome ? `${outcome.attemptsUsed}/3` : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {outcome ? outcome.pointsEarned : 0}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
