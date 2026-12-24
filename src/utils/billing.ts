import type { QuizAttemptRecord } from '../lib/profileService';

export const DEFAULT_PREMIUM_PRICE_INR = 49;
export const DEFAULT_PLAN_DURATION_DAYS = 30;
export const DEFAULT_FREE_MAP_LIMIT = 5;
export const DEFAULT_FREE_AI_DAILY_LIMIT = 2;
export const DEFAULT_PREMIUM_AI_DAILY_LIMIT = 12;
export const DEFAULT_PLAN_NAME = 'AtlasQuiz Pro (Monthly)';

export type UpgradeReason = 'map-limit' | 'ai-limit' | 'analytics' | 'general';

export interface BillingPublicConfig {
  razorpayEnabled: boolean;
  razorpayKeyId: string | null;
  priceInr: number;
  planName: string;
  durationDays: number;
  freeMapLimit: number;
  freeAiDailyLimit: number;
  premiumAiDailyLimit: number;
}

export interface AiUsageStatus {
  dateKey: string;
  aiUsedToday: number;
  aiDailyLimit: number;
  aiRemainingToday: number;
  isPremium: boolean;
}

export interface BillingStatusResponse extends BillingPublicConfig {
  isPremium: boolean;
  planExpiresAt: string | null;
  planSource: 'razorpay' | 'admin' | null;
  authenticated: boolean;
  aiUsedToday: number;
  aiDailyLimit: number;
  aiRemainingToday: number;
  dateKey: string;
  entitlementToken?: string | null;
}

export const DEFAULT_BILLING_PUBLIC_CONFIG: BillingPublicConfig = {
  razorpayEnabled: false,
  razorpayKeyId: null,
  priceInr: DEFAULT_PREMIUM_PRICE_INR,
  planName: DEFAULT_PLAN_NAME,
  durationDays: DEFAULT_PLAN_DURATION_DAYS,
  freeMapLimit: DEFAULT_FREE_MAP_LIMIT,
  freeAiDailyLimit: DEFAULT_FREE_AI_DAILY_LIMIT,
  premiumAiDailyLimit: DEFAULT_PREMIUM_AI_DAILY_LIMIT,
};

const VALID_REGION_SLUG_RE = /^[a-z0-9-]+$/;

/**
 * Returns YYYY-MM-DD in IST (+05:30) so daily AI quotas reset cleanly at midnight IST.
 */
export function getIstDateKey(now: Date = new Date()): string {
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

export function normalizePracticedMapIds(raw: unknown, maxCount = 45): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const slug = item.trim().toLowerCase();
    if (!slug || slug.length > 40 || !VALID_REGION_SLUG_RE.test(slug)) continue;
    if (seen.has(slug)) continue;
    seen.add(slug);
    clean.push(slug);
    if (clean.length >= maxCount) break;
  }
  return clean;
}

export function mergePracticedMapIds(
  primary: string[],
  attempts: ReadonlyArray<{ regionId: string }>,
  maxCount = 45,
): string[] {
  return normalizePracticedMapIds(
    [...primary, ...attempts.map((a) => a.regionId)],
    maxCount,
  );
}

export function canAccessRegion(
  regionId: string,
  practicedMapIds: readonly string[],
  isPremium: boolean,
  freeMapLimit: number = DEFAULT_FREE_MAP_LIMIT,
): boolean {
  if (isPremium) return true;
  const cleanLimit = Math.max(0, Math.floor(freeMapLimit));
  const cleanIds = normalizePracticedMapIds(practicedMapIds);
  const slug = regionId.trim().toLowerCase();
  if (!slug) return false;
  if (cleanIds.includes(slug)) return true;
  return cleanIds.length < cleanLimit;
}

export function registerFreeMapUnlock(
  regionId: string,
  practicedMapIds: readonly string[],
  isPremium: boolean,
  freeMapLimit: number = DEFAULT_FREE_MAP_LIMIT,
): { ids: string[]; added: boolean; blocked: boolean } {
  const cleanIds = normalizePracticedMapIds(practicedMapIds);
  const slug = regionId.trim().toLowerCase();
  if (!slug || slug.length > 40 || !VALID_REGION_SLUG_RE.test(slug)) {
    return { ids: cleanIds, added: false, blocked: true };
  }
  if (cleanIds.includes(slug)) {
    return { ids: cleanIds, added: false, blocked: false };
  }
  if (!isPremium && cleanIds.length >= Math.max(0, Math.floor(freeMapLimit))) {
    return { ids: cleanIds, added: false, blocked: true };
  }
  return {
    ids: [...cleanIds, slug].slice(0, 45),
    added: true,
    blocked: false,
  };
}

export function getRemainingAiQuota(usedToday: number, dailyLimit: number): number {
  const safeLimit = Math.max(0, Math.floor(dailyLimit));
  const safeUsed = Math.max(0, Math.floor(usedToday));
  return Math.max(0, safeLimit - safeUsed);
}

export function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : DEFAULT_PREMIUM_PRICE_INR;
  return `₹${safe.toLocaleString('en-IN')}`;
}

export interface ProfileTotals {
  totalQuizzes: number;
  totalScore: number;
  totalMaxScore: number;
  totalCorrect: number;
  totalQuestions: number;
  totalTimeSeconds: number;
}

/**
 * Computes safe, non-negative decremented profile totals when a single quiz attempt is deleted.
 * Guarantees score <= maxScore and correct <= questions so Firestore rules always stay valid.
 */
export function computeDecrementedProfileTotals(
  current: ProfileTotals,
  removed: Pick<QuizAttemptRecord, 'score' | 'maxScore' | 'correctCount' | 'totalQuestions' | 'timeSeconds'>,
): ProfileTotals {
  const nextQuizzes = Math.max(0, Math.round(current.totalQuizzes) - 1);
  if (nextQuizzes === 0) {
    return {
      totalQuizzes: 0,
      totalScore: 0,
      totalMaxScore: 0,
      totalCorrect: 0,
      totalQuestions: 0,
      totalTimeSeconds: 0,
    };
  }
  const nextMaxScore = Math.max(0, Math.round(current.totalMaxScore) - Math.max(0, Math.round(removed.maxScore)));
  const rawScore = Math.max(0, Math.round(current.totalScore) - Math.max(0, Math.round(removed.score)));
  const nextScore = Math.min(rawScore, nextMaxScore);

  const nextQuestions = Math.max(0, Math.round(current.totalQuestions) - Math.max(0, Math.round(removed.totalQuestions)));
  const rawCorrect = Math.max(0, Math.round(current.totalCorrect) - Math.max(0, Math.round(removed.correctCount)));
  const nextCorrect = Math.min(rawCorrect, nextQuestions);

  const nextTimeSeconds = Math.max(
    0,
    Math.round(current.totalTimeSeconds) - Math.max(0, Math.round(removed.timeSeconds)),
  );

  return {
    totalQuizzes: nextQuizzes,
    totalScore: nextScore,
    totalMaxScore: nextMaxScore,
    totalCorrect: nextCorrect,
    totalQuestions: nextQuestions,
    totalTimeSeconds: nextTimeSeconds,
  };
}

export interface AnalyticsTrendPoint {
  id: string;
  label: string;
  regionName: string;
  mode: 'map' | 'mcq';
  accuracy: number;
  timeSeconds: number;
  completedAtIso: string;
}

export interface ModeComparisonStat {
  mode: 'map' | 'mcq';
  quizzes: number;
  questions: number;
  correct: number;
  accuracy: number;
  avgSecondsPerQuestion: number;
}

export interface SubjectAnalyticsRow {
  subject: string;
  quizzes: number;
  questions: number;
  correct: number;
  accuracy: number;
}

export interface RegionAnalyticsRow {
  regionId: string;
  regionName: string;
  quizzes: number;
  questions: number;
  accuracy: number;
}

export interface DetailedAnalyticsReport {
  totalQuizzes: number;
  totalQuestions: number;
  overallAccuracy: number;
  firstTryRate: number;
  avgSecondsPerQuestion: number;
  readinessScore: number;
  readinessBand: 'needs-focus' | 'building' | 'strong' | 'exam-ready';
  recentDelta: number | null;
  regionsCovered: number;
  totalRegionCount: number;
  trend: AnalyticsTrendPoint[];
  mapStats: ModeComparisonStat;
  mcqStats: ModeComparisonStat;
  subjects: SubjectAnalyticsRow[];
  weakestRegions: RegionAnalyticsRow[];
  strongestRegions: RegionAnalyticsRow[];
}

function buildModeStat(
  attempts: readonly QuizAttemptRecord[],
  mode: 'map' | 'mcq',
): ModeComparisonStat {
  const list = attempts.filter((a) => a.mode === mode);
  const questions = list.reduce((sum, a) => sum + Math.max(0, a.totalQuestions), 0);
  const correct = list.reduce((sum, a) => sum + Math.max(0, a.correctCount), 0);
  const seconds = list.reduce((sum, a) => sum + Math.max(0, a.timeSeconds), 0);
  return {
    mode,
    quizzes: list.length,
    questions,
    correct,
    accuracy: questions > 0 ? Math.round((correct / questions) * 100) : 0,
    avgSecondsPerQuestion: questions > 0 ? Math.round((seconds / questions) * 10) / 10 : 0,
  };
}

export function computeDetailedAnalytics(
  attempts: readonly QuizAttemptRecord[],
  totalRegionCount = 45,
): DetailedAnalyticsReport {
  const sortedAsc = [...attempts].sort(
    (a, b) => new Date(a.completedAtIso).getTime() - new Date(b.completedAtIso).getTime(),
  );

  const totalQuizzes = sortedAsc.length;
  const totalQuestions = sortedAsc.reduce((s, a) => s + Math.max(0, a.totalQuestions), 0);
  const totalCorrect = sortedAsc.reduce((s, a) => s + Math.max(0, a.correctCount), 0);
  const totalFirstTry = sortedAsc.reduce((s, a) => s + Math.max(0, a.firstTryCount), 0);
  const totalSeconds = sortedAsc.reduce((s, a) => s + Math.max(0, a.timeSeconds), 0);

  const overallAccuracy = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;
  const firstTryRate = totalQuestions > 0 ? Math.round((totalFirstTry / totalQuestions) * 100) : 0;
  const avgSecondsPerQuestion =
    totalQuestions > 0 ? Math.round((totalSeconds / totalQuestions) * 10) / 10 : 0;

  // Trend: last 12 quizzes oldest -> newest
  const trendSlice = sortedAsc.slice(-12);
  const trend: AnalyticsTrendPoint[] = trendSlice.map((a, idx) => ({
    id: a.id,
    label: `#${Math.max(1, sortedAsc.length - trendSlice.length + idx + 1)}`,
    regionName: a.regionName,
    mode: a.mode,
    accuracy: Math.max(0, Math.min(100, Math.round(a.accuracy))),
    timeSeconds: Math.max(0, a.timeSeconds),
    completedAtIso: a.completedAtIso,
  }));

  // Recent accuracy delta (last 3 vs previous 3)
  let recentDelta: number | null = null;
  if (sortedAsc.length >= 6) {
    const last3 = sortedAsc.slice(-3);
    const prev3 = sortedAsc.slice(-6, -3);
    const avg = (list: QuizAttemptRecord[]) =>
      list.reduce((s, a) => s + a.accuracy, 0) / list.length;
    recentDelta = Math.round(avg(last3) - avg(prev3));
  }

  // Unique regions covered
  const regionMap = new Map<string, { regionName: string; quizzes: number; questions: number; correct: number }>();
  for (const a of sortedAsc) {
    const prev = regionMap.get(a.regionId) ?? {
      regionName: a.regionName,
      quizzes: 0,
      questions: 0,
      correct: 0,
    };
    prev.quizzes += 1;
    prev.questions += Math.max(0, a.totalQuestions);
    prev.correct += Math.max(0, a.correctCount);
    regionMap.set(a.regionId, prev);
  }

  const regionsList: RegionAnalyticsRow[] = Array.from(regionMap.entries()).map(
    ([regionId, row]) => ({
      regionId,
      regionName: row.regionName,
      quizzes: row.quizzes,
      questions: row.questions,
      accuracy: row.questions > 0 ? Math.round((row.correct / row.questions) * 100) : 0,
    }),
  );

  const weakestRegions = [...regionsList]
    .sort((a, b) => a.accuracy - b.accuracy || b.questions - a.questions)
    .slice(0, 4);
  const strongestRegions = [...regionsList]
    .sort((a, b) => b.accuracy - a.accuracy || b.questions - a.questions)
    .slice(0, 4);

  // Subject breakdown sorted weakest first so students know what to revise
  const subjectMap = new Map<string, { quizzes: number; questions: number; correct: number }>();
  for (const a of sortedAsc) {
    const key = a.subject && a.subject !== 'All Subjects' ? a.subject : 'Mixed / General';
    const prev = subjectMap.get(key) ?? { quizzes: 0, questions: 0, correct: 0 };
    prev.quizzes += 1;
    prev.questions += Math.max(0, a.totalQuestions);
    prev.correct += Math.max(0, a.correctCount);
    subjectMap.set(key, prev);
  }
  const subjects: SubjectAnalyticsRow[] = Array.from(subjectMap.entries())
    .map(([subject, row]) => ({
      subject,
      quizzes: row.quizzes,
      questions: row.questions,
      correct: row.correct,
      accuracy: row.questions > 0 ? Math.round((row.correct / row.questions) * 100) : 0,
    }))
    .sort((a, b) => a.accuracy - b.accuracy || b.questions - a.questions);

  // Readiness Score (0-100): 60% accuracy, 20% first-try recall, 20% coverage + volume
  const coverageRatio = Math.min(1, regionMap.size / Math.max(1, Math.min(15, totalRegionCount)));
  const volumeRatio = Math.min(1, totalQuizzes / 12);
  const rawReadiness =
    totalQuizzes === 0
      ? 0
      : Math.round(overallAccuracy * 0.6 + firstTryRate * 0.2 + (coverageRatio * 0.6 + volumeRatio * 0.4) * 20);
  const readinessScore = Math.max(0, Math.min(100, rawReadiness));
  const readinessBand: DetailedAnalyticsReport['readinessBand'] =
    readinessScore >= 80
      ? 'exam-ready'
      : readinessScore >= 62
        ? 'strong'
        : readinessScore >= 40
          ? 'building'
          : 'needs-focus';

  return {
    totalQuizzes,
    totalQuestions,
    overallAccuracy,
    firstTryRate,
    avgSecondsPerQuestion,
    readinessScore,
    readinessBand,
    recentDelta,
    regionsCovered: regionMap.size,
    totalRegionCount,
    trend,
    mapStats: buildModeStat(sortedAsc, 'map'),
    mcqStats: buildModeStat(sortedAsc, 'mcq'),
    subjects,
    weakestRegions,
    strongestRegions,
  };
}
