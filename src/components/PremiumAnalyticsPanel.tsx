import { useMemo } from 'react';
import {
  BarChart3,
  Crown,
  Gauge,
  Lock,
  Map as MapIcon,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { REGIONS } from '../data/regions';
import { useLanguage } from '../i18n/LanguageContext';
import type { QuizAttemptRecord } from '../lib/profileService';
import { computeDetailedAnalytics, formatInr } from '../utils/billing';

interface PremiumAnalyticsPanelProps {
  attempts: QuizAttemptRecord[];
  isPremium: boolean;
  priceInr: number;
  onUpgradeClick: () => void;
  onPracticeRegion: (regionId: string, mode: 'map' | 'mcq') => void;
}

export function PremiumAnalyticsPanel({
  attempts,
  isPremium,
  priceInr,
  onUpgradeClick,
  onPracticeRegion,
}: PremiumAnalyticsPanelProps) {
  const { t, lang, formatRegionName, formatSubject } = useLanguage();
  const report = useMemo(
    () => computeDetailedAnalytics(attempts, REGIONS.length),
    [attempts],
  );

  if (!isPremium) {
    return (
      <div className="bg-white atlas-panel rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-sky-700" aria-hidden="true" />
            <h2 className="text-lg font-semibold text-slate-900">
              {t('analytics.title')}
            </h2>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-md">
            <Crown className="w-3 h-3 text-amber-600" aria-hidden="true" />
            {t('pro.badge')}
          </span>
        </div>

        <div className="relative p-6 min-h-[230px] flex items-center justify-center">
          {/* Abstract blurred visual placeholder — no fake user scores */}
          <div
            aria-hidden="true"
            className="absolute inset-6 grid grid-cols-1 sm:grid-cols-3 gap-4 select-none pointer-events-none blur-[4px] opacity-50"
          >
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5 flex flex-col justify-center">
              <div className="h-3 w-24 bg-slate-300 rounded" />
              <div className="h-9 w-20 bg-sky-200 rounded" />
              <div className="h-2 w-full bg-slate-200 rounded-full" />
            </div>
            <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-4 flex items-end gap-2">
              {[38, 52, 46, 65, 58, 74, 80, 72].map((h, i) => (
                <div
                  key={i}
                  className="flex-1 rounded-t bg-sky-300"
                  style={{ height: `${h}%` }}
                />
              ))}
            </div>
          </div>

          <div className="relative z-10 max-w-md text-center space-y-3 rounded-xl bg-white/85 backdrop-blur-[2px] px-5 py-5 border border-slate-200/70 shadow-sm">
            <div className="w-10 h-10 rounded-full bg-sky-50 border border-sky-200 flex items-center justify-center mx-auto">
              <Lock className="w-4 h-4 text-sky-700" aria-hidden="true" />
            </div>
            <p className="text-sm sm:text-base font-semibold text-slate-900">
              {t('analytics.lockedTitle')}
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              {t('analytics.lockedDesc')}
            </p>
            <button
              type="button"
              onClick={onUpgradeClick}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 cursor-pointer"
            >
              <Crown className="w-3.5 h-3.5" aria-hidden="true" />
              {t('analytics.unlockBtn', { price: formatInr(priceInr) })}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const bandLabel =
    report.readinessBand === 'exam-ready'
      ? lang === 'hi'
        ? 'परीक्षा के लिए तैयार'
        : 'Exam Ready'
      : report.readinessBand === 'strong'
        ? lang === 'hi'
          ? 'मज़बूत पकड़'
          : 'Strong'
        : report.readinessBand === 'building'
          ? lang === 'hi'
            ? 'प्रगति पर'
            : 'Building'
          : lang === 'hi'
            ? 'अभ्यास ज़रूरी'
            : 'Needs Focus';

  return (
    <div className="bg-white atlas-panel rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-sky-700" aria-hidden="true" />
            <h2 className="text-lg font-semibold text-slate-900">
              {t('analytics.title')}
            </h2>
          </div>
          <p className="text-xs text-slate-500">{t('analytics.subtitle')}</p>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md">
          <Crown className="w-3 h-3 text-emerald-700" aria-hidden="true" />
          {t('pro.activeLabel')}
        </span>
      </div>

      {report.totalQuizzes === 0 ? (
        <div className="p-8 text-center text-sm text-slate-600">
          {t('analytics.empty')}
        </div>
      ) : (
        <div className="p-6 space-y-6">
          {/* Top Metrics Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-sky-200 bg-sky-50/55 p-4 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-sky-900 font-medium">{t('analytics.readiness')}</p>
                <Gauge className="w-4 h-4 text-sky-700" aria-hidden="true" />
              </div>
              <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                {report.readinessScore}
                <span className="text-sm font-sans text-slate-500">/100</span>
              </p>
              <p className="text-[11px] font-medium text-sky-800">{bandLabel}</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-1">
              <p className="text-xs text-slate-500">{t('analytics.firstTry')}</p>
              <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                {report.firstTryRate}%
              </p>
              {report.recentDelta !== null && (
                <p
                  className={`inline-flex items-center gap-1 text-[11px] font-medium tabular-nums ${
                    report.recentDelta >= 0 ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {report.recentDelta >= 0 ? (
                    <TrendingUp className="w-3 h-3" aria-hidden="true" />
                  ) : (
                    <TrendingDown className="w-3 h-3" aria-hidden="true" />
                  )}
                  {report.recentDelta >= 0 ? `+${report.recentDelta}%` : `${report.recentDelta}%`}{' '}
                  {lang === 'hi' ? 'हाल का बदलाव' : 'recent trend'}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-1">
              <p className="text-xs text-slate-500">{t('analytics.avgSpeed')}</p>
              <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                {report.avgSecondsPerQuestion}s
              </p>
              <p className="text-[11px] text-slate-500">
                {lang === 'hi' ? 'प्रति प्रश्न औसत' : 'per question'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-1">
              <p className="text-xs text-slate-500">{t('analytics.coverage')}</p>
              <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                {report.regionsCovered}
                <span className="text-sm font-sans text-slate-500">/{report.totalRegionCount}</span>
              </p>
              <p className="text-[11px] text-slate-500">
                {Math.round((report.regionsCovered / report.totalRegionCount) * 100)}%{' '}
                {lang === 'hi' ? 'एटलस पूरा' : 'atlas explored'}
              </p>
            </div>
          </div>

          {/* Accuracy Trend + Mode Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  {t('analytics.trendTitle')}
                </h3>
                <span className="text-[11px] text-slate-500">
                  {lang === 'hi'
                    ? `पिछले ${report.trend.length} सत्र`
                    : `Last ${report.trend.length} sessions`}
                </span>
              </div>
              <div className="flex items-end gap-2 h-36 pt-3">
                {report.trend.map((pt) => (
                  <div
                    key={pt.id}
                    className="flex-1 flex flex-col items-center gap-1 min-w-0 h-full justify-end"
                    title={`${pt.regionName} (${pt.mode.toUpperCase()}): ${pt.accuracy}%`}
                  >
                    <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                      {pt.accuracy}
                    </span>
                    <div className="w-full max-w-[28px] bg-slate-100 rounded-t-md flex items-end overflow-hidden h-24">
                      <div
                        className={`w-full rounded-t-md transition-all duration-500 ${
                          pt.accuracy >= 75
                            ? 'bg-emerald-600'
                            : pt.accuracy >= 50
                              ? 'bg-sky-600'
                              : 'bg-amber-500'
                        }`}
                        style={{ height: `${Math.max(8, pt.accuracy)}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono text-slate-400 truncate max-w-full">
                      {pt.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 rounded-xl border border-slate-200 p-4 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                {t('analytics.modeSplit')}
              </h3>
              <div className="space-y-3">
                {[report.mapStats, report.mcqStats].map((stat) => (
                  <div
                    key={stat.mode}
                    className="rounded-lg bg-slate-50 border border-slate-200/70 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                        <MapIcon className="w-3.5 h-3.5 text-sky-700" aria-hidden="true" />
                        {stat.mode === 'map' ? t('home.mapQuizBtn') : t('home.mcqQuizBtn')}
                      </span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {stat.accuracy}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          stat.mode === 'map' ? 'bg-sky-600' : 'bg-teal-600'
                        }`}
                        style={{ width: `${stat.accuracy}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {stat.quizzes} {lang === 'hi' ? 'सत्र' : 'quizzes'} · {stat.questions}{' '}
                      {lang === 'hi' ? 'प्रश्न' : 'Qs'} · {stat.avgSecondsPerQuestion}s/Q
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Weakest & Strongest Regions + Subject Priority */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50/35 p-4 space-y-2.5">
              <h3 className="text-sm font-semibold text-amber-950">
                {t('analytics.weakestRegions')}
              </h3>
              <ul className="space-y-2">
                {report.weakestRegions.map((row) => (
                  <li key={row.regionId} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-800 font-medium truncate">
                      {formatRegionName(row.regionId, row.regionName)}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-semibold text-amber-800 tabular-nums">
                        {row.accuracy}%
                      </span>
                      <button
                        type="button"
                        onClick={() => onPracticeRegion(row.regionId, 'map')}
                        className="text-sky-700 hover:text-sky-900 font-medium underline cursor-pointer"
                      >
                        {lang === 'hi' ? 'अभ्यास' : 'Drill'}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/35 p-4 space-y-2.5">
              <h3 className="text-sm font-semibold text-emerald-950">
                {t('analytics.strongestRegions')}
              </h3>
              <ul className="space-y-2">
                {report.strongestRegions.map((row) => (
                  <li key={row.regionId} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-800 font-medium truncate">
                      {formatRegionName(row.regionId, row.regionName)}
                    </span>
                    <span className="font-mono font-semibold text-emerald-800 tabular-nums">
                      {row.accuracy}%
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                {t('analytics.subjectPriority')}
              </h3>
              <ul className="space-y-2">
                {report.subjects.slice(0, 4).map((row) => (
                  <li key={row.subject} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-800 font-medium truncate">
                        {formatSubject(row.subject)}
                      </span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        {row.accuracy}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          row.accuracy >= 70 ? 'bg-emerald-600' : 'bg-sky-600'
                        }`}
                        style={{ width: `${row.accuracy}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
