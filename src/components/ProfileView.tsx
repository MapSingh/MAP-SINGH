import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { ArrowLeft, Cloud, Crown, HardDrive, LogOut, RotateCcw, Sparkles, Target, Trash2 } from 'lucide-react';
import { CLASS_LEVELS, REGIONS, SUBJECTS } from '../data/regions';
import type { QuizAttemptRecord, StudentProfile } from '../lib/profileService';
import { formatInr, type BillingStatusResponse, type UpgradeReason } from '../utils/billing';
import { computeTopicWeakness } from '../utils/examTools';
import { useLanguage } from '../i18n/LanguageContext';
import { formatElapsedTime } from '../utils/quizLogic';
import { PremiumAnalyticsPanel } from './PremiumAnalyticsPanel';

interface ProfileViewProps {
  user: User | null;
  profile: StudentProfile;
  attempts: QuizAttemptRecord[];
  loadingAttempts: boolean;
  billing: BillingStatusResponse;
  practicedMapCount: number;
  onOpenUpgrade: (reason: UpgradeReason) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onSaveProfile: (updates: { displayName: string; studentClass: number }) => Promise<void>;
  onDeleteAttempt: (attemptId: string) => Promise<void>;
  onDeleteAccount?: () => Promise<{ ok: boolean; error?: string }>;
  onPracticeRegion: (regionId: string, mode: 'map' | 'mcq') => void;
  onPracticeTopic?: (topic: string) => void;
  onAskCoach?: (prompt: string) => void;
  onBackHome: () => void;
}

export function ProfileView({
  user,
  profile,
  attempts,
  loadingAttempts,
  billing,
  practicedMapCount,
  onOpenUpgrade,
  onSignIn,
  onSignOut,
  onSaveProfile,
  onDeleteAttempt,
  onDeleteAccount,
  onPracticeRegion,
  onPracticeTopic,
  onAskCoach,
  onBackHome,
}: ProfileViewProps) {
  const { t, lang, formatRegionName, formatSubject } = useLanguage();
  const [nameInput, setNameInput] = useState(profile.displayName);
  const [classInput, setClassInput] = useState(profile.studentClass);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSavedNotice, setProfileSavedNotice] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setNameInput(profile.displayName);
    setClassInput(profile.studentClass);
  }, [profile.displayName, profile.studentClass]);

  const [modeFilter, setModeFilter] = useState<'all' | 'map' | 'mcq'>('all');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [showAllRegions, setShowAllRegions] = useState(false);
  const [barsReady, setBarsReady] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setBarsReady(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const overallAccuracy = useMemo(() => {
    if (profile.totalQuestions > 0) {
      return Math.round((profile.totalCorrect / profile.totalQuestions) * 100);
    }
    if (attempts.length === 0) return 0;
    const totQ = attempts.reduce((s, a) => s + a.totalQuestions, 0);
    const totC = attempts.reduce((s, a) => s + a.correctCount, 0);
    return totQ > 0 ? Math.round((totC / totQ) * 100) : 0;
  }, [profile, attempts]);

  const filteredAttempts = useMemo(() => {
    return attempts.filter((a) => {
      if (modeFilter !== 'all' && a.mode !== modeFilter) return false;
      if (regionFilter !== 'all' && a.regionId !== regionFilter) return false;
      return true;
    });
  }, [attempts, modeFilter, regionFilter]);

  const regionStats = useMemo(() => {
    return REGIONS.map((region) => {
      const list = attempts.filter((a) => a.regionId === region.id);
      const totalQ = list.reduce((s, a) => s + a.totalQuestions, 0);
      const totalC = list.reduce((s, a) => s + a.correctCount, 0);
      return {
        id: region.id,
        name: region.name,
        quizzes: list.length,
        accuracy: totalQ > 0 ? Math.round((totalC / totalQ) * 100) : 0,
      };
    }).sort((a, b) => b.quizzes - a.quizzes || b.accuracy - a.accuracy || a.name.localeCompare(b.name));
  }, [attempts]);

  const practicedCount = regionStats.filter((s) => s.quizzes > 0).length;
  const visibleRegionStats = showAllRegions
    ? regionStats
    : regionStats.slice(0, Math.max(6, Math.min(10, practicedCount)));

  const subjectStats = useMemo(() => {
    return SUBJECTS.map((subject) => {
      const list = attempts.filter(
        (a) => a.subject === subject || a.subject.toLowerCase().includes(subject.toLowerCase()),
      );
      const totalQ = list.reduce((s, a) => s + a.totalQuestions, 0);
      const totalC = list.reduce((s, a) => s + a.correctCount, 0);
      return {
        subject,
        quizzes: list.length,
        accuracy: totalQ > 0 ? Math.round((totalC / totalQ) * 100) : 0,
      };
    });
  }, [attempts]);

  const topicWeakness = useMemo(() => computeTopicWeakness(attempts), [attempts]);
  const weakTopics = useMemo(() => topicWeakness.filter((t) => t.isWeak), [topicWeakness]);

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileSavedNotice(false);
    try {
      await onSaveProfile({ displayName: nameInput, studentClass: classInput });
      setProfileSavedNotice(true);
    } finally {
      setSavingProfile(false);
    }
  };

  const formatDate = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(new Date(iso));
    } catch {
      return lang === 'hi' ? 'हाल ही में' : 'Recent';
    }
  };

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-view-enter">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 mb-1 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            {t('quiz.backToRegions')}
          </button>
          <h1 className="text-3xl font-semibold text-slate-900">{t('profile.title')}</h1>
          <div className="flex items-center gap-2 text-sm text-slate-500">
            {user ? (
              <>
                <Cloud className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                <span>{t('home.footerSignedIn')} ({user.email})</span>
              </>
            ) : (
              <>
                <HardDrive className="w-4 h-4 text-slate-400" aria-hidden="true" />
                <span>{t('profile.signInPrompt')}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3">
          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              {t('profile.signOutBtn')}
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 text-sm font-medium text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors cursor-pointer"
            >
              {t('profile.signInBtn')}
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 atlas-panel rounded-xl bg-white overflow-hidden">
        <div className="p-5 border-b border-r border-slate-200 lg:border-b-0">
          <p className="text-xs text-slate-500">{t('profile.totalQuizzes')}</p>
          <p className="mt-1 font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
            {profile.totalQuizzes}
          </p>
        </div>
        <div className="p-5 border-b border-slate-200 lg:border-b-0 lg:border-r">
          <p className="text-xs text-slate-500">{t('profile.avgAccuracy')}</p>
          <p className="mt-1 font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
            {overallAccuracy}%
          </p>
        </div>
        <div className="p-5 border-r border-slate-200">
          <p className="text-xs text-slate-500">{lang === 'hi' ? 'कुल अंक' : 'Total Points'}</p>
          <p className="mt-1 font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
            {profile.totalScore.toLocaleString()}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">{lang === 'hi' ? 'अभ्यास समय' : 'Time Practiced'}</p>
          <p className="mt-1 font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
            {formatElapsedTime(profile.totalTimeSeconds)}
          </p>
        </div>
      </div>

      {/* Plan & Usage Summary */}
      <div
        className={`rounded-xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          billing.isPremium
            ? 'bg-emerald-50/55 border-emerald-200'
            : 'bg-white atlas-panel'
        }`}
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Crown
              className={`w-4 h-4 ${billing.isPremium ? 'text-emerald-700' : 'text-amber-600'}`}
              aria-hidden="true"
            />
            <h2 className="text-sm sm:text-base font-semibold text-slate-900">
              {t('pro.planSummaryTitle')}:{' '}
              <span className={billing.isPremium ? 'text-emerald-800' : 'text-slate-700'}>
                {billing.isPremium ? t('pro.badge') : t('pro.freeLabel')}
              </span>
            </h2>
            {billing.isPremium && billing.planExpiresAt && (
              <span className="text-xs text-emerald-800">
                · {t('pro.planExpires', { date: formatDate(billing.planExpiresAt) })}
              </span>
            )}
            {billing.isPremium && !billing.planExpiresAt && billing.planSource === 'admin' && (
              <span className="text-xs text-emerald-800">
                · {lang === 'hi' ? 'एडमिन एक्सेस' : 'Admin access'}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 tabular-nums">
            {billing.isPremium
              ? t('pro.mapsUnlimitedStat')
              : t('pro.mapsUnlockedStat', {
                  used: Math.min(practicedMapCount, billing.freeMapLimit),
                  limit: billing.freeMapLimit,
                })}
            {' · '}
            {t('coach.quotaLeft', {
              remaining: billing.aiRemainingToday,
              limit: billing.aiDailyLimit,
            })}
          </p>
        </div>

        {!billing.isPremium && (
          <button
            type="button"
            onClick={() => onOpenUpgrade('general')}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Crown className="w-3.5 h-3.5" aria-hidden="true" />
            {t('home.planUpgradeBtn', { price: formatInr(billing.priceInr) })}
          </button>
        )}
      </div>

      {/* Detailed Performance Analytics (Pro feature / locked preview for Free) */}
      <PremiumAnalyticsPanel
        attempts={attempts}
        isPremium={billing.isPremium}
        priceInr={billing.priceInr}
        onUpgradeClick={() => onOpenUpgrade('analytics')}
        onPracticeRegion={onPracticeRegion}
      />

      {/* Settings + Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:items-stretch">
        {/* Editable Student Details */}
        <form
          onSubmit={handleProfileSubmit}
          className="lg:col-span-4 bg-white atlas-panel rounded-xl p-6 space-y-4 flex flex-col h-full"
        >
          <h2 className="text-lg font-semibold text-slate-900">
            {lang === 'hi' ? 'छात्र विवरण' : 'Student Details'}
          </h2>
          <div className="space-y-1.5">
            <label htmlFor="profile-name" className="block text-sm font-medium text-slate-700">
              {lang === 'hi' ? 'नाम' : 'Display Name'}
            </label>
            <input
              id="profile-name"
              type="text"
              required
              maxLength={80}
              value={nameInput}
              onChange={(e) => {
                setNameInput(e.target.value);
                setProfileSavedNotice(false);
              }}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-700/15"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="profile-class" className="block text-sm font-medium text-slate-700">
              {lang === 'hi' ? 'वर्तमान कक्षा' : 'Current Class'}
            </label>
            <select
              id="profile-class"
              value={classInput}
              onChange={(e) => {
                setClassInput(Number(e.target.value));
                setProfileSavedNotice(false);
              }}
              className="atlas-select w-full h-10 pl-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-700/15 cursor-pointer"
            >
              {CLASS_LEVELS.map((cls) => (
                <option key={cls} value={cls}>
                  {lang === 'hi' ? `कक्षा ${cls}` : `Class ${cls}`}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="submit"
              disabled={savingProfile}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 pressable cursor-pointer"
            >
              {savingProfile
                ? lang === 'hi'
                  ? 'सहेजा जा रहा है…'
                  : 'Saving…'
                : lang === 'hi'
                  ? 'विवरण सहेजें'
                  : 'Save Details'}
            </button>
            {profileSavedNotice && (
              <span className="text-xs font-medium text-emerald-700 animate-pop-in">
                {lang === 'hi' ? 'सहेजा गया' : 'Saved'}
              </span>
            )}
          </div>
        </form>

        {/* Region & Subject Mastery */}
        <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-6 items-stretch">
          <div className="bg-white atlas-panel rounded-xl p-6 space-y-4 flex flex-col h-full">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold text-slate-900">
                {lang === 'hi' ? 'क्षेत्र के अनुसार' : 'By Region'}
              </h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {practicedCount}/{regionStats.length} {lang === 'hi' ? 'शुरू किए' : 'started'}
              </span>
            </div>
            <ul className="space-y-3">
              {visibleRegionStats.map((stat) => (
                <li key={stat.id} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-800 font-medium truncate pr-2">
                      {formatRegionName(stat.id, stat.name)}
                    </span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
                      {stat.quizzes > 0 ? `${stat.accuracy}% · ${stat.quizzes}` : '—'}
                    </span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-sky-700 to-sky-500 rounded-full origin-left transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
                      style={{ transform: `scaleX(${barsReady ? stat.accuracy / 100 : 0})` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
            {regionStats.length > visibleRegionStats.length && (
              <button
                type="button"
                onClick={() => setShowAllRegions(true)}
                className="text-xs font-medium text-sky-700 hover:text-sky-800 pt-1 cursor-pointer"
              >
                {lang === 'hi'
                  ? `सभी ${regionStats.length} क्षेत्र दिखाएँ`
                  : `Show all ${regionStats.length} regions`}
              </button>
            )}
            {showAllRegions && regionStats.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAllRegions(false)}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 pt-1 cursor-pointer"
              >
                {lang === 'hi' ? 'कम दिखाएँ' : 'Show fewer'}
              </button>
            )}
          </div>

          <div className="bg-white atlas-panel rounded-xl p-6 space-y-4 flex flex-col h-full">
            <h2 className="text-lg font-semibold text-slate-900">
              {lang === 'hi' ? 'विषय के अनुसार' : 'By Subject'}
            </h2>
            <ul className="space-y-3">
              {subjectStats.map((stat) => (
                <li key={stat.subject} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-800 font-medium">{formatSubject(stat.subject)}</span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      {stat.quizzes > 0 ? `${stat.accuracy}% · ${stat.quizzes}` : '—'}
                    </span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-teal-700 to-teal-500 rounded-full origin-left transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
                      style={{ transform: `scaleX(${barsReady ? stat.accuracy / 100 : 0})` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
            {subjectStats.every((s) => s.quizzes === 0) && attempts.length > 0 && (
              <p className="text-xs text-slate-500 leading-relaxed pt-1">
                {lang === 'hi'
                  ? 'विषयवार प्रदर्शन ट्रैक करने के लिए किसी विशिष्ट विषय का क्विज़ चुनें।'
                  : 'Filter a quiz to a specific subject to track per-subject mastery here.'}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Weak Areas & Topic Accuracy Tracker */}
      {topicWeakness.length > 0 && (
        <div className="bg-white atlas-panel rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                <Target className="w-4 h-4 text-sky-700" aria-hidden="true" />
                {lang === 'hi' ? 'टॉपिक सटीकता और कमज़ोर क्षेत्र' : 'Topic Accuracy & Weak Areas'}
              </h2>
              <p className="text-xs text-slate-500">
                {lang === 'hi'
                  ? '65% से कम सटीकता वाले विषय यहाँ हाइलाइट किए गए हैं ताकि आप पहले उनका अभ्यास कर सकें।'
                  : 'Topics below 65% accuracy are highlighted so you can revise them first.'}
              </p>
            </div>
            {weakTopics.length > 0 && (
              <span className="text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                {lang === 'hi'
                  ? `${weakTopics.length} विषय दोहराने योग्य`
                  : `${weakTopics.length} ${weakTopics.length === 1 ? 'topic' : 'topics'} need revision`}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {topicWeakness.slice(0, 9).map((row) => (
              <div
                key={row.topic}
                className={`rounded-lg border p-3.5 flex flex-col justify-between gap-3 ${
                  row.isWeak
                    ? 'bg-amber-50/45 border-amber-200'
                    : 'bg-slate-50/50 border-slate-200/80'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900 leading-snug">
                      {row.topic}
                    </span>
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                        row.isWeak ? 'text-amber-800' : 'text-emerald-800'
                      }`}
                    >
                      {row.accuracy}%
                    </span>
                  </div>
                  <div className="h-1.5 bg-slate-200/70 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full origin-left transition-transform duration-500 ${
                        row.isWeak ? 'bg-amber-500' : 'bg-emerald-600'
                      }`}
                      style={{ transform: `scaleX(${barsReady ? row.accuracy / 100 : 0})` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {lang === 'hi'
                      ? `${row.quizzes} क्विज़ में ${row.correctCount}/${row.totalQuestions} सही`
                      : `${row.correctCount}/${row.totalQuestions} correct across ${row.quizzes} ${row.quizzes === 1 ? 'quiz' : 'quizzes'}`}
                  </p>
                </div>
                {row.isWeak && (onPracticeTopic || onAskCoach) && (
                  <div className="flex flex-wrap items-center gap-3 pt-0.5">
                    {onPracticeTopic && (
                      <button
                        type="button"
                        onClick={() => onPracticeTopic(row.topic)}
                        className="text-xs font-medium text-sky-800 hover:text-sky-950 underline cursor-pointer"
                      >
                        {lang === 'hi' ? 'कमज़ोर विषय का अभ्यास करें' : 'Practice Weak Topic'}
                      </button>
                    )}
                    {onAskCoach && (
                      <button
                        type="button"
                        onClick={() =>
                          onAskCoach(
                            `My accuracy in ${row.topic} is ${row.accuracy}%. Teach me the core NCERT facts with memory tricks and start a focused practice drill.`,
                          )
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-amber-900 hover:text-amber-950 cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" aria-hidden="true" />
                        {lang === 'hi' ? 'कोच से पूछें' : 'Ask Coach'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Attempt History Table */}
      <div className="bg-white atlas-panel rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">
            {lang === 'hi' ? 'क्विज़ इतिहास' : 'Quiz History'}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={lang === 'hi' ? 'क्विज़ मोड के अनुसार फ़िल्टर करें' : 'Filter history by quiz mode'}
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value as 'all' | 'map' | 'mcq')}
              className="atlas-select h-9 pl-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-sky-700 cursor-pointer"
            >
              <option value="all">{lang === 'hi' ? 'सभी मोड' : 'All Modes'}</option>
              <option value="map">{t('home.mapQuizBtn')}</option>
              <option value="mcq">{t('home.mcqQuizBtn')}</option>
            </select>
            <select
              aria-label={lang === 'hi' ? 'क्षेत्र के अनुसार फ़िल्टर करें' : 'Filter history by region'}
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              className="atlas-select h-9 pl-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-sky-700 cursor-pointer"
            >
              <option value="all">{lang === 'hi' ? 'सभी क्षेत्र' : 'All Regions'}</option>
              {REGIONS.map((r) => (
                <option key={r.id} value={r.id}>
                  {formatRegionName(r.id, r.name)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loadingAttempts ? (
          <div className="p-8 text-center text-sm text-slate-500">
            {lang === 'hi' ? 'आपका क्विज़ इतिहास लोड हो रहा है…' : 'Loading your quiz history…'}
          </div>
        ) : filteredAttempts.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-600">
              {attempts.length === 0
                ? lang === 'hi'
                  ? 'अभी कोई क्विज़ दर्ज नहीं है। पहला मैप या MCQ क्विज़ शुरू करने के लिए कोई क्षेत्र चुनें।'
                  : 'No quizzes recorded yet. Pick any region card to take your first Map or MCQ quiz.'
                : lang === 'hi'
                  ? 'चुने गए फ़िल्टर से कोई क्विज़ नहीं मिला।'
                  : 'No quiz attempts match the selected filters.'}
            </p>
            {attempts.length === 0 && (
              <button
                type="button"
                onClick={onBackHome}
                className="px-4 py-2 text-sm font-medium text-white bg-sky-700 rounded-lg hover:bg-sky-800 cursor-pointer"
              >
                {lang === 'hi' ? 'क्षेत्र देखें' : 'Explore Regions'}
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <th className="py-3 px-4 font-medium">
                    {lang === 'hi' ? 'क्षेत्र और मोड' : 'Region & Mode'}
                  </th>
                  <th className="py-3 px-4 font-medium">
                    {lang === 'hi' ? 'विषय / टॉपिक' : 'Subject / Topic'}
                  </th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">
                    {lang === 'hi' ? 'कक्षा' : 'Class'}
                  </th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">
                    {lang === 'hi' ? 'अंक' : 'Score'}
                  </th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">
                    {lang === 'hi' ? 'सटीकता' : 'Accuracy'}
                  </th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">
                    {lang === 'hi' ? 'समय' : 'Time'}
                  </th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">
                    {lang === 'hi' ? 'तारीख़' : 'Date'}
                  </th>
                  <th className="py-3 px-4 font-medium text-right">
                    <span className="sr-only">Delete</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredAttempts.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-medium text-slate-900">
                        {formatRegionName(item.regionId, item.regionName)}
                      </span>
                      <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                      <span className="text-xs text-slate-600">
                        {item.mode === 'map'
                          ? lang === 'hi'
                            ? 'मैप'
                            : 'Map'
                          : 'MCQ'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      <span>{formatSubject(item.subject)}</span>
                      <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                      <span className="text-slate-500">{item.topic}</span>
                    </td>
                    <td className="py-3 px-4 text-slate-600 tabular-nums whitespace-nowrap">
                      {item.classLevel > 0
                        ? lang === 'hi'
                          ? `कक्षा ${item.classLevel}`
                          : `Class ${item.classLevel}`
                        : lang === 'hi'
                          ? 'सभी'
                          : 'All'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {item.score}/{item.maxScore}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {item.accuracy}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {formatElapsedTime(item.timeSeconds)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                      {formatDate(item.completedAtIso)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onPracticeRegion(item.regionId, item.mode)}
                          aria-label={`Practice ${item.regionName} ${item.mode} quiz again`}
                          title={lang === 'hi' ? 'फिर से अभ्यास करें' : 'Practice again'}
                          className="p-1.5 text-slate-500 hover:text-sky-700 rounded transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteAttempt(item.id)}
                          aria-label={`Delete ${item.regionName} ${item.mode} quiz attempt`}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Account & Data Deletion (Play Store & Privacy Compliance) */}
      {onDeleteAccount && (
        <div className="bg-white border border-red-200/80 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900">
              {user
                ? lang === 'hi'
                  ? 'मेरा खाता और डेटा हटाएँ'
                  : 'Delete Account & Data'
                : lang === 'hi'
                  ? 'स्थानीय डेटा साफ़ करें'
                  : 'Clear Local Data'}
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed max-w-xl">
              {user
                ? lang === 'hi'
                  ? 'यह आपका प्रोफ़ाइल, पूरा क्विज़ इतिहास और MapSingh साइन-इन खाता स्थायी रूप से हटा देगा।'
                  : 'Permanently removes your student profile, cloud quiz history, and MapSingh sign-in account.'
                : lang === 'hi'
                  ? 'इस ब्राउज़र पर सहेजा गया आपका सभी स्थानीय क्विज़ इतिहास साफ़ हो जाएगा।'
                  : 'Clears all guest quiz history saved in this browser.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDeleteError(null);
              setConfirmDeleteOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            {user
              ? lang === 'hi'
                ? 'खाता हटाएँ'
                : 'Delete Account'
              : lang === 'hi'
                ? 'डेटा साफ़ करें'
                : 'Clear Data'}
          </button>
        </div>
      )}

      {confirmDeleteOpen && onDeleteAccount && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingAccount) setConfirmDeleteOpen(false);
          }}
        >
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4 animate-pop-in">
            <h3 id="delete-account-title" className="text-lg font-semibold text-slate-900">
              {user
                ? lang === 'hi'
                  ? 'क्या आप वाकई अपना खाता हटाना चाहते हैं?'
                  : 'Delete your account permanently?'
                : lang === 'hi'
                  ? 'क्या स्थानीय डेटा साफ़ करें?'
                  : 'Clear all local practice data?'}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {user
                ? lang === 'hi'
                  ? 'यह क्रिया वापस नहीं ली जा सकती। आपका प्रोफ़ाइल, सभी क्विज़ स्कोर और साइन-इन खाता तुरंत हटा दिया जाएगा।'
                  : 'This action cannot be undone. Your profile, all saved quiz attempts, and your MapSingh sign-in record will be deleted immediately.'
                : lang === 'hi'
                  ? 'इस डिवाइस पर सहेजे गए सभी स्थानीय स्कोर और इतिहास हट जाएँगे।'
                  : 'All guest quiz history and scores saved on this device will be permanently removed.'}
            </p>
            {deleteError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
                {deleteError}
              </div>
            )}
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50 cursor-pointer"
              >
                {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={async () => {
                  setDeletingAccount(true);
                  setDeleteError(null);
                  try {
                    const res = await onDeleteAccount();
                    if (res.ok) {
                      setConfirmDeleteOpen(false);
                    } else {
                      setDeleteError(
                        res.error ||
                          (lang === 'hi'
                            ? 'खाता हटाने में समस्या आई। कृपया पुनः साइन इन करके प्रयास करें।'
                            : 'Could not delete account. Please sign in again and retry.'),
                      );
                    }
                  } finally {
                    setDeletingAccount(false);
                  }
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-60 cursor-pointer"
              >
                {deletingAccount
                  ? lang === 'hi'
                    ? 'हटाया जा रहा है…'
                    : 'Deleting…'
                  : user
                    ? lang === 'hi'
                      ? 'हाँ, स्थायी रूप से हटाएँ'
                      : 'Yes, Delete Permanently'
                    : lang === 'hi'
                      ? 'हाँ, साफ़ करें'
                      : 'Yes, Clear Data'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
