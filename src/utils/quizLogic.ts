import type { ExamTag, ExamTrackId } from '../data/exams';

export const MAX_ATTEMPTS = 3;
export const POINTS_BY_ATTEMPT: Readonly<Record<number, number>> = {
  1: 100,
  2: 70,
  3: 40,
};

export interface QuestionOutcome {
  questionId: string;
  attemptsUsed: number;
  correct: boolean;
  pointsEarned: number;
  wrongSelections: string[];
  timedOutOrExhausted: boolean;
}

export interface QuizSummary {
  score: number;
  maxScore: number;
  correctCount: number;
  firstTryCount: number;
  totalQuestions: number;
  accuracy: number;
}

/**
 * Calculates points awarded for a question based on which attempt succeeded.
 * Returns 0 if incorrect/exhausted or attemptNumber is outside [1, MAX_ATTEMPTS].
 */
export function calculateQuestionPoints(attemptNumber: number, isCorrect: boolean): number {
  if (!isCorrect) return 0;
  return POINTS_BY_ATTEMPT[attemptNumber] ?? 0;
}

/**
 * Evaluates a single student guess against the target answer with max 3 attempts.
 */
export function evaluateAttempt(
  selectedId: string,
  correctId: string,
  priorWrongSelections: string[],
  maxAttempts: number = MAX_ATTEMPTS,
): {
  isCorrect: boolean;
  isDuplicate: boolean;
  attemptsUsed: number;
  attemptsRemaining: number;
  exhausted: boolean;
  pointsEarned: number;
  wrongSelections: string[];
} {
  if (priorWrongSelections.includes(selectedId)) {
    const used = priorWrongSelections.length;
    return {
      isCorrect: false,
      isDuplicate: true,
      attemptsUsed: used,
      attemptsRemaining: Math.max(0, maxAttempts - used),
      exhausted: used >= maxAttempts,
      pointsEarned: 0,
      wrongSelections: priorWrongSelections,
    };
  }

  const nextAttemptNumber = priorWrongSelections.length + 1;
  if (selectedId === correctId) {
    return {
      isCorrect: true,
      isDuplicate: false,
      attemptsUsed: nextAttemptNumber,
      attemptsRemaining: Math.max(0, maxAttempts - nextAttemptNumber),
      exhausted: false,
      pointsEarned: calculateQuestionPoints(nextAttemptNumber, true),
      wrongSelections: priorWrongSelections,
    };
  }

  const updatedWrong = [...priorWrongSelections, selectedId];
  const exhausted = updatedWrong.length >= maxAttempts;
  return {
    isCorrect: false,
    isDuplicate: false,
    attemptsUsed: updatedWrong.length,
    attemptsRemaining: Math.max(0, maxAttempts - updatedWrong.length),
    exhausted,
    pointsEarned: 0,
    wrongSelections: updatedWrong,
  };
}

/**
 * Computes aggregate quiz summary metrics from per-question outcomes.
 */
export function computeQuizSummary(outcomes: QuestionOutcome[]): QuizSummary {
  const totalQuestions = outcomes.length;
  const maxScore = totalQuestions * POINTS_BY_ATTEMPT[1];
  const score = outcomes.reduce((sum, item) => sum + item.pointsEarned, 0);
  const correctCount = outcomes.filter((item) => item.correct).length;
  const firstTryCount = outcomes.filter((item) => item.correct && item.attemptsUsed === 1).length;
  const accuracy = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  return {
    score,
    maxScore,
    correctCount,
    firstTryCount,
    totalQuestions,
    accuracy,
  };
}

/**
 * Formats seconds as MM:SS for the running quiz timer and profile history.
 */
export function formatElapsedTime(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export type SourceFilter = 'all' | 'ncert' | 'pyq';

export const SECONDS_PER_MAP_QUESTION = 45;

/**
 * Computes the total live countdown budget (in seconds) for a quiz session.
 * Scales at 45 seconds per question, clamped between 1 minute and 90 minutes.
 */
export function computeCountdownSeconds(
  questionCount: number,
  secondsPerQuestion: number = SECONDS_PER_MAP_QUESTION,
): number {
  if (questionCount <= 0) return 60;
  return Math.max(60, Math.min(5400, questionCount * secondsPerQuestion));
}

/**
 * Returns dual-coding tone category for the live countdown display.
 */
export function getCountdownTone(secondsRemaining: number): 'normal' | 'warning' | 'urgent' {
  if (secondsRemaining <= 10) return 'urgent';
  if (secondsRemaining <= 30) return 'warning';
  return 'normal';
}

/**
 * Marks any unanswered questions as timed-out (0 points) when the countdown expires.
 */
export function buildTimedOutOutcomes(
  questions: { id: string }[],
  existingOutcomes: QuestionOutcome[],
  activeQuestionId: string | null,
  activeWrongSelections: string[],
): QuestionOutcome[] {
  const completedIds = new Set(existingOutcomes.map((o) => o.questionId));
  const finalized = [...existingOutcomes];
  for (const q of questions) {
    if (completedIds.has(q.id)) continue;
    const isActive = q.id === activeQuestionId;
    finalized.push({
      questionId: q.id,
      attemptsUsed: isActive ? activeWrongSelections.length : 0,
      correct: false,
      pointsEarned: 0,
      wrongSelections: isActive ? activeWrongSelections : [],
      timedOutOrExhausted: true,
    });
  }
  return finalized;
}

/**
 * Returns whether a question matches a selected class or competitive exam track.
 */
export function matchesExamTrack(
  item: { classLevel: number; examTags?: ExamTag[]; sourceKind?: 'ncert' | 'pyq' | 'practice' },
  trackId: ExamTrackId | undefined,
): boolean {
  if (!trackId || trackId === 'all') return true;
  if (trackId === 'class-7') return item.classLevel === 7;
  if (trackId === 'class-8') return item.classLevel === 8;
  if (trackId === 'class-9') return item.classLevel === 9;
  if (trackId === 'class-10') {
    return item.classLevel === 10 || Boolean(item.examTags?.includes('cbse-10'));
  }
  if (trackId === 'class-11') return item.classLevel === 11;
  if (trackId === 'class-12') {
    return item.classLevel === 12 || Boolean(item.examTags?.includes('cbse-12'));
  }
  if (trackId === 'upsc') {
    return Boolean(item.examTags?.includes('upsc'));
  }
  if (trackId === 'ssc') {
    return Boolean(item.examTags?.includes('ssc'));
  }
  if (trackId === 'nda-cds') {
    return Boolean(item.examTags?.includes('nda-cds'));
  }
  return true;
}

/**
 * Filters a list of quiz items by region, subject, topic, class level, exam track, and source kind.
 */
export function filterQuizItems<
  T extends {
    regionId: string;
    subject: string;
    topic: string;
    classLevel: number;
    examTags?: ExamTag[];
    sourceKind?: 'ncert' | 'pyq' | 'practice';
  },
>(
  items: T[],
  filters: {
    regionId?: string;
    subject?: string;
    topic?: string;
    classLevel?: number | 'all';
    examTrack?: ExamTrackId;
    sourceFilter?: SourceFilter;
  },
): T[] {
  return items.filter((item) => {
    if (filters.regionId && filters.regionId !== 'all' && item.regionId !== filters.regionId) {
      return false;
    }
    if (filters.subject && filters.subject !== 'all' && item.subject !== filters.subject) {
      return false;
    }
    if (filters.topic && filters.topic !== 'all' && item.topic !== filters.topic) {
      return false;
    }
    if (
      filters.classLevel !== undefined &&
      filters.classLevel !== 'all' &&
      item.classLevel !== filters.classLevel
    ) {
      return false;
    }
    if (filters.examTrack && filters.examTrack !== 'all' && !matchesExamTrack(item, filters.examTrack)) {
      return false;
    }
    if (filters.sourceFilter && filters.sourceFilter !== 'all') {
      if (item.sourceKind !== filters.sourceFilter) return false;
    }
    return true;
  });
}

/**
 * Clamps and validates a student display name for safe Firestore persistence.
 */
export function sanitizeDisplayName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  return trimmed.slice(0, 80) || 'Student';
}
