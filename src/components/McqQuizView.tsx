import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  HelpCircle,
} from 'lucide-react';
import type { McqQuestion } from '../data/questions';
import type { RegionInfo } from '../data/regions';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalizedQuestions } from '../lib/questionTranslator';
import {
  evaluateAttempt,
  formatElapsedTime,
  MAX_ATTEMPTS,
  type QuestionOutcome,
} from '../utils/quizLogic';

interface McqQuizViewProps {
  region: RegionInfo;
  questions: McqQuestion[];
  filterLabel: string;
  onExit: () => void;
  onComplete: (result: {
    outcomes: QuestionOutcome[];
    timeSeconds: number;
  }) => void;
}

const OPTION_KEYS = ['A', 'B', 'C', 'D'];

export function McqQuizView({
  region,
  questions,
  filterLabel,
  onExit,
  onComplete,
}: McqQuizViewProps) {
  const { lang, formatRegionName, formatSubject } = useLanguage();
  const { localizedQuestions, isTranslating } = useLocalizedQuestions(questions, lang);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [wrongSelections, setWrongSelections] = useState<string[]>([]);
  const [status, setStatus] = useState<'answering' | 'correct' | 'exhausted'>('answering');
  const [showHint, setShowHint] = useState(false);
  const [outcomes, setOutcomes] = useState<QuestionOutcome[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [lastWrongId, setLastWrongId] = useState<string | null>(null);

  const currentQuestion = localizedQuestions[currentIndex] ?? questions[currentIndex];
  const isFinishedQuestion = status !== 'answering';
  const attemptsRemaining = Math.max(0, MAX_ATTEMPTS - wrongSelections.length);
  const runningScore = outcomes.reduce((sum, o) => sum + o.pointsEarned, 0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleSelectOption = useCallback(
    (optionId: string) => {
      if (!currentQuestion || isFinishedQuestion) return;
      const evaluation = evaluateAttempt(
        optionId,
        currentQuestion.correctOptionId,
        wrongSelections,
        MAX_ATTEMPTS,
      );
      if (evaluation.isDuplicate) return;

      if (evaluation.isCorrect) {
        setStatus('correct');
        setOutcomes((prev) => [
          ...prev,
          {
            questionId: currentQuestion.id,
            attemptsUsed: evaluation.attemptsUsed,
            correct: true,
            pointsEarned: evaluation.pointsEarned,
            wrongSelections: evaluation.wrongSelections,
            timedOutOrExhausted: false,
          },
        ]);
      } else {
        setWrongSelections(evaluation.wrongSelections);
        setLastWrongId(optionId);
        if (evaluation.exhausted) {
          setStatus('exhausted');
          setOutcomes((prev) => [
            ...prev,
            {
              questionId: currentQuestion.id,
              attemptsUsed: MAX_ATTEMPTS,
              correct: false,
              pointsEarned: 0,
              wrongSelections: evaluation.wrongSelections,
              timedOutOrExhausted: true,
            },
          ]);
        }
      }
    },
    [currentQuestion, isFinishedQuestion, wrongSelections],
  );

  const handleNext = useCallback(() => {
    if (currentIndex + 1 < questions.length) {
      setCurrentIndex((i) => i + 1);
      setWrongSelections([]);
      setStatus('answering');
      setShowHint(false);
      setLastWrongId(null);
    } else {
      onComplete({ outcomes, timeSeconds: elapsedSeconds });
    }
  }, [currentIndex, questions.length, outcomes, elapsedSeconds, onComplete]);

  // Keyboard shortcuts 1-4 for options, Enter for Next
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!currentQuestion) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!isFinishedQuestion) {
        const idx = ['1', '2', '3', '4'].indexOf(e.key);
        if (idx !== -1 && currentQuestion.options[idx]) {
          handleSelectOption(currentQuestion.options[idx].id);
        }
      } else if (e.key === 'Enter') {
        handleNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentQuestion, isFinishedQuestion, handleSelectOption, handleNext]);

  if (!currentQuestion) return null;

  const currentOutcome = isFinishedQuestion ? outcomes[outcomes.length - 1] : null;
  const progressPct = Math.round(((currentIndex + (isFinishedQuestion ? 1 : 0)) / questions.length) * 100);
  const wrongSet = new Set(wrongSelections);

  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6 animate-view-enter">
      {/* Session bar */}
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
                ? `${formatRegionName(region.id, region.name)} MCQ क्विज़`
                : `${region.name} MCQ Quiz`}
            </h1>
            <p className="text-xs text-slate-500 truncate">{filterLabel}</p>
          </div>
        </div>

        <div className="flex items-center gap-5 text-sm shrink-0">
          <div className="flex items-center gap-1.5 text-slate-700 font-mono tabular-nums">
            <Clock className="w-4 h-4 text-slate-400" aria-hidden="true" />
            <span data-testid="mcq-timer">{formatElapsedTime(elapsedSeconds)}</span>
          </div>
          <div className="text-slate-600">
            {lang === 'hi' ? 'अंक' : 'Score'}{' '}
            <span
              key={runningScore}
              className={`font-mono font-semibold text-slate-900 tabular-nums ${runningScore > 0 ? 'animate-score-bump' : ''}`}
              data-testid="mcq-score"
            >
              {runningScore}
            </span>
          </div>
          <div className="font-mono text-slate-600 tabular-nums">
            {currentIndex + 1}/{questions.length}
          </div>
        </div>
      </div>

      {/* Progress rail */}
      <div className="w-full h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-sky-700 to-sky-500 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] origin-left rounded-full"
          style={{ transform: `scaleX(${Math.max(0.03, progressPct / 100)})` }}
        />
      </div>

      {/* Question Card */}
      <div className="bg-white atlas-panel rounded-xl p-6 sm:p-8 space-y-6">
        <div key={currentQuestion.id} className="space-y-5 animate-question-swap">
        <div className="flex flex-wrap items-center justify-between gap-3">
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

          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span>{lang === 'hi' ? 'शेष प्रयास' : 'Attempts left'}</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums" data-testid="mcq-attempts">
              {status === 'correct' ? (lang === 'hi' ? 'पूर्ण' : 'Done') : `${attemptsRemaining} / ${MAX_ATTEMPTS}`}
            </span>
          </div>
        </div>

        {isTranslating && (
          <p className="text-xs text-sky-700 font-medium animate-pulse">
            {lang === 'hi' ? 'हिंदी में प्रश्न और विकल्प तैयार हो रहे हैं…' : 'Translating…'}
          </p>
        )}

        <h2 className="text-2xl sm:text-[28px] font-semibold text-slate-900 leading-snug">
          {currentQuestion.prompt}
        </h2>

        {/* Options */}
        <div className="space-y-3">
          {currentQuestion.options.map((opt, idx) => {
            const isWrong = wrongSet.has(opt.id);
            const isRightAnswer = opt.id === currentQuestion.correctOptionId;
            const showAsCorrect = isFinishedQuestion && isRightAnswer;

            let classes =
              'w-full text-left px-4 py-3.5 rounded-lg border flex items-center justify-between gap-3 transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer';
            if (showAsCorrect && status === 'correct') {
              classes += ' bg-emerald-50 border-emerald-600 text-emerald-950 font-medium shadow-[0_2px_10px_-3px_rgba(5,150,105,0.28)]';
            } else if (showAsCorrect && status === 'exhausted') {
              classes += ' bg-amber-50 border-amber-600 text-amber-950 font-medium';
            } else if (isWrong) {
              classes += ` bg-red-50/70 border-red-300 text-red-900 line-through cursor-not-allowed ${lastWrongId === opt.id ? 'animate-map-shake' : ''}`;
            } else if (isFinishedQuestion) {
              classes += ' bg-slate-50 border-slate-200 text-slate-500 cursor-default';
            } else {
              classes +=
                ' bg-white border-slate-200 text-slate-900 hover:border-sky-500 hover:bg-sky-50/45 hover:translate-x-0.5 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700';
            }

            return (
              <button
                key={opt.id}
                type="button"
                disabled={isWrong || isFinishedQuestion}
                onClick={() => handleSelectOption(opt.id)}
                style={{ animationDelay: `${idx * 35}ms` }}
                className={`${classes} group`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className={`w-7 h-7 rounded-md border font-mono text-xs font-semibold inline-flex items-center justify-center shrink-0 transition-colors ${
                    showAsCorrect && status === 'correct'
                      ? 'bg-emerald-600 border-emerald-700 text-white'
                      : isWrong
                        ? 'bg-red-100 border-red-300 text-red-700'
                        : 'bg-slate-100 border-slate-200 text-slate-700 group-hover:bg-sky-100 group-hover:border-sky-300 group-hover:text-sky-800'
                  }`}>
                    {OPTION_KEYS[idx]}
                  </span>
                  <span className="text-sm sm:text-base">{opt.text}</span>
                </span>
                {showAsCorrect && (
                  <CheckCircle2
                    className={`w-5 h-5 shrink-0 animate-pop-in ${status === 'correct' ? 'text-emerald-700' : 'text-amber-700'}`}
                    aria-hidden="true"
                  />
                )}
                {isWrong && (
                  <span className="text-xs font-medium text-red-700 no-underline shrink-0">
                    {lang === 'hi' ? 'गलत' : 'Wrong'}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        </div>

        {/* Hint */}
        {!isFinishedQuestion && (
          <div className="pt-1">
            {showHint ? (
              <p className="animate-panel-reveal text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                <strong className="font-semibold text-slate-900">{lang === 'hi' ? 'संकेत:' : 'Hint:'}</strong>{' '}
                {currentQuestion.hint}
              </p>
            ) : (
              <button
                type="button"
                onClick={() => setShowHint(true)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-700 hover:text-sky-800 pressable cursor-pointer"
              >
                <HelpCircle className="w-4 h-4" aria-hidden="true" />
                {lang === 'hi' ? 'संकेत देखें' : 'Show hint'}
              </button>
            )}
          </div>
        )}

        {/* Wrong attempt message */}
        {status === 'answering' && wrongSelections.length > 0 && (
          <div
            key={wrongSelections.length}
            role="status"
            className="animate-panel-reveal flex items-center gap-2 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-4 py-3"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {lang === 'hi'
                ? `गलत विकल्प हटाया गया। आपके पास ${attemptsRemaining} प्रयास शेष हैं।`
                : `Incorrect option removed. You have ${attemptsRemaining} ${attemptsRemaining === 1 ? 'attempt' : 'attempts'} left.`}
            </span>
          </div>
        )}

        {/* Explanation & Next */}
        {isFinishedQuestion && (
          <div className="pt-2 border-t border-slate-200/80 space-y-4 animate-panel-reveal">
            <div
              role="status"
              className={`p-4 rounded-lg border text-sm leading-relaxed ${
                status === 'correct'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-amber-50 border-amber-200 text-amber-950'
              }`}
            >
              <div className="flex items-center justify-between gap-3 mb-1.5 font-semibold">
                <span>
                  {status === 'correct'
                    ? lang === 'hi' ? 'सही उत्तर' : 'Correct Answer'
                    : lang === 'hi' ? 'सही उत्तर दिखाया गया' : 'Answer revealed'}
                </span>
                <span className="font-mono tabular-nums animate-pop-in">
                  {status === 'correct' && currentOutcome
                    ? `+${currentOutcome.pointsEarned} ${lang === 'hi' ? 'अंक' : 'pts'}`
                    : `0 ${lang === 'hi' ? 'अंक' : 'pts'}`}
                </span>
              </div>
              <p>{currentQuestion.explanation}</p>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-sky-700 rounded-lg shadow-[0_1px_2px_rgba(3,105,161,0.28),inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-sky-800 pressable group cursor-pointer"
              >
                {currentIndex + 1 < questions.length
                  ? lang === 'hi' ? 'अगला प्रश्न' : 'Next Question'
                  : lang === 'hi' ? 'परिणाम देखें' : 'View Results'}
                <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>

      <p className="text-xs text-slate-500 text-center">
        {lang === 'hi'
          ? 'सुझाव: विकल्प चुनने के लिए 1–4 दबाएँ और अगले प्रश्न के लिए Enter दबाएँ।'
          : 'Tip: Press keys 1–4 to pick an option and Enter for the next question.'}
      </p>
    </section>
  );
}
