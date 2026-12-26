import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  deleteUser,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { ArrowRight, Compass, Crown, ListChecks, Loader2, Lock, Map as MapIcon, Search, Sparkles } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LegalModal, type LegalTab } from './components/LegalModal';
import { LoginModal } from './components/LoginModal';
import { Header, type AppView } from './components/Header';
import { LandingPage } from './components/LandingPage';
import { MiniRegionMap } from './components/MiniRegionMap';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';

const AiTutorView = lazy(() => import('./components/AiTutorView').then((m) => ({ default: m.AiTutorView })));
const ExamModeQuizView = lazy(() => import('./components/ExamModeQuizView').then((m) => ({ default: m.ExamModeQuizView })));
const ExploreMapView = lazy(() => import('./components/ExploreMapView').then((m) => ({ default: m.ExploreMapView })));
const GlobalSearchModal = lazy(() => import('./components/GlobalSearchModal').then((m) => ({ default: m.GlobalSearchModal })));
const MapQuizView = lazy(() => import('./components/MapQuizView').then((m) => ({ default: m.MapQuizView })));
const McqQuizView = lazy(() => import('./components/McqQuizView').then((m) => ({ default: m.McqQuizView })));
const ProfileView = lazy(() => import('./components/ProfileView').then((m) => ({ default: m.ProfileView })));
const PyqModeView = lazy(() => import('./components/PyqModeView').then((m) => ({ default: m.PyqModeView })));
const QuizResultsView = lazy(() => import('./components/QuizResultsView').then((m) => ({ default: m.QuizResultsView })));
const TopicPickerModal = lazy(() => import('./components/TopicPickerModal').then((m) => ({ default: m.TopicPickerModal })));
const UpgradeModal = lazy(() => import('./components/UpgradeModal').then((m) => ({ default: m.UpgradeModal })));

function ViewFallback() {
  return (
    <div className="min-h-[40vh] flex items-center justify-center text-sm text-slate-600">
      Loading…
    </div>
  );
}
import { useLanguage } from './i18n/LanguageContext';
import {
  clearStoredEntitlementToken,
  DEFAULT_BILLING_STATUS,
  fetchBillingStatus,
} from './lib/billingService';
import {
  canAccessRegion,
  formatInr,
  mergePracticedMapIds,
  registerFreeMapUnlock,
  type AiUsageStatus,
  type BillingStatusResponse,
  type UpgradeReason,
} from './utils/billing';
import { resolvePreferredRegionForTopic } from './utils/coachPlanner';
import { removeMigratedStorageItem } from './utils/browserStorage';
import type { AtlasSearchResult, NegativeMarkingScheme } from './utils/examTools';
import { EXAM_TRACKS, EXAM_TRACK_BY_ID, getExamTrackLabel, type ExamTrackId } from './data/exams';
import { loadRegionMapData } from './data/mapLoader';
import type { RegionMapData } from './data/maps/types';
import {
  ALL_QUESTIONS,
  NCERT_PYQ_QUESTIONS,
  type MapQuestion,
  type McqQuestion,
  type QuizQuestion,
} from './data/questions';
import { STUDY_PRESETS } from './data/studyPresets';
import {
  REGION_BY_ID,
  REGIONS,
  SUBJECTS,
  type RegionInfo,
} from './data/regions';
import { auth, googleProvider, testConnection } from './lib/firebase';
import {
  createAttemptId,
  deleteAllUserCloudData,
  deleteCloudAttempt,
  ensureCloudProfile,
  fetchCloudAttempts,
  getDefaultGuestProfile,
  recordCloudAttempt,
  updateCloudPracticedMapIds,
  updateCloudProfileDetails,
  type QuizAttemptRecord,
  type StudentProfile,
} from './lib/profileService';
import { buildQuizSessionQuestions } from './utils/quizGenerator';
import {
  computeQuizSummary,
  filterQuizItems,
  sanitizeDisplayName,
  type QuestionOutcome,
  type QuizSummary,
  type SourceFilter,
} from './utils/quizLogic';

type CatalogTab = 'all' | 'india-states' | 'uts' | 'global';

interface ActiveSession {
  sessionKey: number;
  region: RegionInfo;
  mapData: RegionMapData;
  mode: 'map' | 'mcq';
  subject: string;
  topic: string;
  classLevel: number | 'all';
  examTrack?: ExamTrackId;
  sourceFilter?: SourceFilter;
  curatedOnly?: boolean;
  desiredCount: number | 'all';
  skipTinyUnits?: boolean;
  markingScheme?: NegativeMarkingScheme;
  filterLabel: string;
  questions: QuizQuestion[];
  isCustomAiSession?: boolean;
  customTitle?: string;
}

interface CompletedSession extends ActiveSession {
  outcomes: QuestionOutcome[];
  summary: QuizSummary;
  timeSeconds: number;
  saveState: 'saving' | 'cloud' | 'local' | 'error';
}

function buildFilterLabel(
  subject: string,
  topic: string,
  classLevel: number | 'all',
  examTrack?: ExamTrackId,
  sourceFilter?: SourceFilter,
): string {
  const trackText =
    examTrack && examTrack !== 'all'
      ? getExamTrackLabel(examTrack)
      : classLevel === 'all'
        ? 'Classes 7–12'
        : `Class ${classLevel}`;
  const parts = [
    subject === 'all' ? 'All Subjects' : subject,
    topic === 'all' ? 'All Topics' : topic,
    trackText,
  ];
  if (sourceFilter === 'pyq') parts.push('PYQs');
  if (sourceFilter === 'ncert') parts.push('NCERT');
  return parts.join(' · ');
}

function QuizApp() {
  const { t, lang, formatRegionName, formatSubject } = useLanguage();
  const [view, setView] = useState<AppView>('landing');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<StudentProfile>(getDefaultGuestProfile());
  const [attempts, setAttempts] = useState<QuizAttemptRecord[]>([]);
  const [loadingAttempts, setLoadingAttempts] = useState(false);

  // Home catalog filters: category tabs + search + Class/Exam + Subject / Topic
  const [catalogTab, setCatalogTab] = useState<CatalogTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedExamTrack, setSelectedExamTrack] = useState<ExamTrackId>('all');
  const [pyqInitialTrack, setPyqInitialTrack] = useState<ExamTrackId>('all');
  const [selectedSubject, setSelectedSubject] = useState<string>('all');
  const [selectedTopic, setSelectedTopic] = useState<string>('all');
  const [showAllCards] = useState(true);

  const selectedClass: number | 'all' =
    selectedExamTrack === 'all' ? 'all' : (EXAM_TRACK_BY_ID[selectedExamTrack]?.classLevel ?? 'all');

  // Modal state & map loading
  const [pickerState, setPickerState] = useState<{ region: RegionInfo; mode: 'map' | 'mcq' } | null>(null);
  const [startingQuiz, setStartingQuiz] = useState(false);
  const [switchingMap, setSwitchingMap] = useState(false);
  const [mapLoadError, setMapLoadError] = useState<string | null>(null);

  // Explore (free study) state & global search modal
  const [exploreState, setExploreState] = useState<{
    region: RegionInfo;
    mapData: RegionMapData;
    initialUnitId?: string | null;
  } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const pendingAuthActionRef = useRef<(() => void) | null>(null);
  const [billing, setBilling] = useState<BillingStatusResponse>(DEFAULT_BILLING_STATUS);
  const [upgradeModal, setUpgradeModal] = useState<{
    open: boolean;
    reason: UpgradeReason;
    blockedRegionName?: string;
  }>({ open: false, reason: 'general' });
  const [legalModal, setLegalModal] = useState<{ open: boolean; tab: LegalTab }>({
    open: false,
    tab: 'privacy',
  });

  // Active & completed quiz sessions
  const [activeSession, setActiveSession] = useState<ActiveSession | null>(null);
  const [completedSession, setCompletedSession] = useState<CompletedSession | null>(null);
  const [coachInitialPrompt, setCoachInitialPrompt] = useState<string | null>(null);

  useEffect(() => {
    void testConnection();
    void getRedirectResult(auth).catch((err) => {
      console.error('Google redirect sign-in failed:', err);
      setAuthError('Google sign-in could not complete. Please try again.');
    });
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setLoginModalOpen(false);
        setAuthError(null);
        setLoadingAttempts(true);
        try {
          const [cloudProf, cloudAttempts] = await Promise.all([
            ensureCloudProfile(nextUser),
            fetchCloudAttempts(nextUser.uid),
          ]);
          setProfile(cloudProf);
          setAttempts(cloudAttempts);
        } catch (err) {
          console.error('Failed to load cloud student profile:', err);
        } finally {
          setLoadingAttempts(false);
        }
        const status = await fetchBillingStatus(nextUser);
        setBilling(status);
        if (pendingAuthActionRef.current) {
          const action = pendingAuthActionRef.current;
          pendingAuthActionRef.current = null;
          action();
        }
      } else {
        setProfile(getDefaultGuestProfile());
        setAttempts([]);
        setBilling(DEFAULT_BILLING_STATUS);
      }
    });
    return () => unsub();
  }, []);

  const practicedMapIds = useMemo(() => {
    const stored = mergePracticedMapIds(profile.practicedMapIds ?? [], billing.isPremium ? attempts : []);
    return billing.isPremium ? stored : stored.slice(0, Math.max(0, billing.freeMapLimit));
  }, [profile.practicedMapIds, attempts, billing.isPremium, billing.freeMapLimit]);

  const openUpgradeModal = (reason: UpgradeReason = 'general', blockedRegionName?: string) => {
    setPickerState(null);
    setUpgradeModal({ open: true, reason, blockedRegionName });
  };

  const handleUsageUpdate = (usage: AiUsageStatus) => {
    setBilling((prev) => ({
      ...prev,
      dateKey: usage.dateKey || prev.dateKey,
      aiUsedToday: usage.aiUsedToday,
      aiDailyLimit: usage.aiDailyLimit,
      aiRemainingToday: usage.aiRemainingToday,
      isPremium: usage.isPremium || prev.isPremium,
    }));
  };

  const tryUnlockRegionForPractice = (regionId: string, regionName: string): boolean => {
    const result = registerFreeMapUnlock(
      regionId,
      practicedMapIds,
      billing.isPremium,
      billing.freeMapLimit,
    );
    if (result.blocked) {
      openUpgradeModal('map-limit', formatRegionName(regionId, regionName));
      return false;
    }
    if (result.added) {
      setProfile((prev) => {
        const nextProfile = { ...prev, practicedMapIds: result.ids };
        return nextProfile;
      });
      if (user) {
        void updateCloudPracticedMapIds(user.uid, result.ids).catch(() => {
          // Non-fatal: attempt recording will also preserve practiced regionId
        });
      }
    }
    return true;
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!user) {
          setLoginModalOpen(true);
          return;
        }
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user]);

  const requireAuth = (action: () => void) => {
    if (user) {
      action();
      return;
    }
    pendingAuthActionRef.current = action;
    setAuthError(null);
    setLoginModalOpen(true);
  };

  const launchExplore = async (region: RegionInfo, initialUnitId: string | null = null) => {
    if (!user) {
      requireAuth(() => {
        void launchExplore(region, initialUnitId);
      });
      return;
    }
    setMapLoadError(null);
    setSwitchingMap(true);
    try {
      const mapData = await loadRegionMapData(region.id);
      setPickerState(null);
      setExploreState({ region, mapData, initialUnitId });
      setView('explore');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      console.error('Failed to load SVG map for explore mode:', err);
      setMapLoadError(`Could not load the map for ${region.name}. Please try again.`);
    } finally {
      setSwitchingMap(false);
    }
  };

  const launchQuiz = async (params: {
    region: RegionInfo;
    mode: 'map' | 'mcq';
    subject: string;
    topic: string;
    classLevel: number | 'all';
    examTrack?: ExamTrackId;
    sourceFilter?: SourceFilter;
    curatedOnly?: boolean;
    desiredCount: number | 'all';
    seed?: number;
    skipTinyUnits?: boolean;
    markingScheme?: NegativeMarkingScheme;
    customQuestions?: QuizQuestion[];
    customTitle?: string;
  }) => {
    if (!user) {
      requireAuth(() => {
        void launchQuiz(params);
      });
      return;
    }
    if (!tryUnlockRegionForPractice(params.region.id, params.region.name)) {
      return;
    }
    setMapLoadError(null);
    setStartingQuiz(true);
    setSwitchingMap(true);
    try {
      const mapData = await loadRegionMapData(params.region.id);
      const hasCustom = Array.isArray(params.customQuestions) && params.customQuestions.length > 0;
      const pool =
        params.sourceFilter && params.sourceFilter !== 'all'
          ? NCERT_PYQ_QUESTIONS
          : ALL_QUESTIONS;
      const questions = hasCustom
        ? params.customQuestions!
        : buildQuizSessionQuestions({
            region: params.region,
            mapData,
            mode: params.mode,
            curatedPool: pool,
            desiredCount: params.desiredCount,
            subject: params.subject,
            topic: params.topic,
            classLevel: params.classLevel,
            examTrack: params.examTrack,
            sourceFilter: params.sourceFilter,
            curatedOnly: params.curatedOnly,
            seed: params.seed ?? Date.now(),
            skipTinyUnits: params.skipTinyUnits,
          });
      setPickerState(null);
      setCompletedSession(null);
      setActiveSession({
        sessionKey: Date.now() + Math.floor(Math.random() * 10000),
        region: params.region,
        mapData,
        mode: params.mode,
        subject: params.subject,
        topic: params.topic,
        classLevel: params.classLevel,
        examTrack: params.examTrack,
        sourceFilter: params.sourceFilter,
        curatedOnly: params.curatedOnly,
        desiredCount: hasCustom ? questions.length : params.desiredCount,
        skipTinyUnits: params.skipTinyUnits,
        markingScheme: params.markingScheme ?? 'none',
        filterLabel:
          params.customTitle && params.customTitle.trim().length > 0
            ? params.customTitle.trim()
            : buildFilterLabel(
                params.subject,
                params.topic,
                params.classLevel,
                params.examTrack,
                params.sourceFilter,
              ),
        questions,
        isCustomAiSession: hasCustom,
        customTitle: params.customTitle,
      });
      setView(params.mode === 'map' ? 'map-quiz' : 'mcq-quiz');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      console.error('Failed to load SVG map:', err);
      setMapLoadError(`Could not load the map for ${params.region.name}. Please try again.`);
    } finally {
      setStartingQuiz(false);
      setSwitchingMap(false);
    }
  };

  const handleRetryMissed = () => {
    if (!completedSession) return;
    const missedQuestions = completedSession.questions.filter((q) => {
      const o = completedSession.outcomes.find((item) => item.questionId === q.id);
      return !o || !o.correct;
    });
    if (missedQuestions.length === 0) return;

    setActiveSession({
      sessionKey: Date.now() + Math.floor(Math.random() * 10000),
      region: completedSession.region,
      mapData: completedSession.mapData,
      mode: completedSession.mode,
      subject: completedSession.subject,
      topic: completedSession.topic,
      classLevel: completedSession.classLevel,
      examTrack: completedSession.examTrack,
      sourceFilter: completedSession.sourceFilter,
      curatedOnly: completedSession.curatedOnly,
      desiredCount: missedQuestions.length,
      skipTinyUnits: completedSession.skipTinyUnits,
      markingScheme: completedSession.markingScheme,
      filterLabel: `Retry Missed (${missedQuestions.length}) · ${completedSession.region.name}`,
      questions: missedQuestions,
    });
    setCompletedSession(null);
    setView(completedSession.mode === 'map' ? 'map-quiz' : 'mcq-quiz');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Support ?autostart=1 to jump directly into the India Map Quiz
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      void launchQuiz({
        region: REGION_BY_ID.india,
        mode: 'map',
        subject: 'all',
        topic: 'all',
        classLevel: 'all',
        desiredCount: 10,
      });
    }
  }, []);

  const allTopicsForFilter = useMemo(() => {
    const pool =
      selectedSubject === 'all'
        ? ALL_QUESTIONS
        : ALL_QUESTIONS.filter((q) => q.subject === selectedSubject);
    return Array.from(
      new Set([
        ...pool.map((q) => q.topic),
        'District Locations',
        'Countries & Locations',
        'States & Capitals',
      ]),
    ).sort();
  }, [selectedSubject]);

  useEffect(() => {
    if (selectedTopic !== 'all' && !allTopicsForFilter.includes(selectedTopic)) {
      setSelectedTopic('all');
    }
  }, [allTopicsForFilter, selectedTopic]);

  const counts = useMemo(() => {
    return {
      all: REGIONS.length,
      indiaStates: REGIONS.filter((r) => r.category === 'national' || r.category === 'state').length,
      uts: REGIONS.filter((r) => r.category === 'ut').length,
      global: REGIONS.filter((r) => r.category === 'global').length,
    };
  }, []);

  const filteredRegions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return REGIONS.filter((r) => {
      if (catalogTab === 'india-states' && r.category !== 'national' && r.category !== 'state') {
        return false;
      }
      if (catalogTab === 'uts' && r.category !== 'ut') return false;
      if (catalogTab === 'global' && r.category !== 'global') return false;
      if (q) {
        const hiName = formatRegionName(r.id, r.name).toLowerCase();
        return (
          r.name.toLowerCase().includes(q) ||
          hiName.includes(q) ||
          r.capital.toLowerCase().includes(q) ||
          r.subtitle.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [catalogTab, searchQuery, formatRegionName]);

  // Display all matching maps immediately so no state, UT, or continent is hidden behind pagination
  const shouldPaginate = false && !showAllCards;
  const visibleRegions = filteredRegions;

  const openLoginModal = () => {
    setAuthError(null);
    setLoginModalOpen(true);
  };

  const handleSignIn = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      const ios = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
      if (standalone || ios) {
        await signInWithRedirect(auth, googleProvider);
        return;
      }
      await signInWithPopup(auth, googleProvider);
      setLoginModalOpen(false);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      const message = err instanceof Error ? err.message : '';
      if (code === 'auth/unauthorized-domain' || /not authorized|unauthorized domain/i.test(message)) {
        setAuthError(
          'This website domain is not authorized for Google Sign-In. Add it in Firebase Authentication → Settings → Authorized domains.',
        );
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(null);
      } else if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch {
          setAuthError('Google sign-in could not complete. Please try again.');
        }
      } else if (code === 'auth/network-request-failed') {
        setAuthError('Network error while contacting Google. Please check your connection and retry.');
      } else {
        setAuthError('Google sign-in could not complete. Please allow pop-ups and try again.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    pendingAuthActionRef.current = null;
    setActiveSession(null);
    setCompletedSession(null);
    setExploreState(null);
    setPickerState(null);
    setView('landing');
    await signOut(auth);
  };

  const handleNavigate = (nextView: AppView, anchorId?: string) => {
    if (nextView !== 'landing' && !user) {
      requireAuth(() => {
        setView(nextView);
        if (nextView === 'home' && anchorId) {
          window.setTimeout(() => {
            document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth' });
          }, 60);
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
      return;
    }
    setView(nextView);
    if (nextView === 'home' && anchorId) {
      window.setTimeout(() => {
        document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleQuizComplete = async (result: {
    outcomes: QuestionOutcome[];
    timeSeconds: number;
  }) => {
    if (!activeSession) return;
    const summary = computeQuizSummary(result.outcomes);
    const attemptId = createAttemptId();
    const recordBase = {
      id: attemptId,
      mode: activeSession.mode,
      regionId: activeSession.region.id,
      regionName: activeSession.region.name,
      subject: activeSession.subject === 'all' ? 'All Subjects' : activeSession.subject,
      topic: activeSession.topic === 'all' ? 'All Topics' : activeSession.topic,
      classLevel: activeSession.classLevel === 'all' ? 0 : activeSession.classLevel,
      score: summary.score,
      maxScore: summary.maxScore,
      correctCount: summary.correctCount,
      firstTryCount: summary.firstTryCount,
      totalQuestions: summary.totalQuestions,
      accuracy: summary.accuracy,
      timeSeconds: result.timeSeconds,
    };

    const initialSaveState: CompletedSession['saveState'] = user ? 'saving' : 'local';
    setCompletedSession({
      ...activeSession,
      outcomes: result.outcomes,
      summary,
      timeSeconds: result.timeSeconds,
      saveState: initialSaveState,
    });
    setView('results');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (user && authReady) {
      try {
        const saved = await recordCloudAttempt(user.uid, recordBase);
        setAttempts((prev) => [saved, ...prev]);
        setProfile((prev) => ({
          ...prev,
          totalQuizzes: prev.totalQuizzes + 1,
          totalScore: prev.totalScore + saved.score,
          totalMaxScore: prev.totalMaxScore + saved.maxScore,
          totalCorrect: prev.totalCorrect + saved.correctCount,
          totalQuestions: prev.totalQuestions + saved.totalQuestions,
          totalTimeSeconds: prev.totalTimeSeconds + saved.timeSeconds,
        }));
        setCompletedSession((prev) => (prev ? { ...prev, saveState: 'cloud' } : prev));
      } catch (err) {
        console.error('Failed to save cloud quiz attempt:', err);
        setCompletedSession((prev) => (prev ? { ...prev, saveState: 'error' } : prev));
      }
    }
  };

  const persistAttemptRecord = async (recordInput: Omit<QuizAttemptRecord, 'id' | 'userId' | 'completedAtIso'>) => {
    const attemptId = createAttemptId();
    const recordBase = { id: attemptId, ...recordInput };
    if (user && authReady) {
      try {
        const saved = await recordCloudAttempt(user.uid, recordBase);
        setAttempts((prev) => [saved, ...prev]);
        setProfile((prev) => ({
          ...prev,
          totalQuizzes: prev.totalQuizzes + 1,
          totalScore: prev.totalScore + saved.score,
          totalMaxScore: prev.totalMaxScore + saved.maxScore,
          totalCorrect: prev.totalCorrect + saved.correctCount,
          totalQuestions: prev.totalQuestions + saved.totalQuestions,
          totalTimeSeconds: prev.totalTimeSeconds + saved.timeSeconds,
        }));
      } catch (err) {
        console.error('Failed to save cloud attempt record:', err);
      }
    }
  };

  const handleSaveProfile = async (updates: { displayName: string; studentClass: number }) => {
    const cleanName = sanitizeDisplayName(updates.displayName);
    if (user) {
      await updateCloudProfileDetails(user.uid, {
        displayName: cleanName,
        studentClass: updates.studentClass,
      });
      setProfile((prev) => ({
        ...prev,
        displayName: cleanName,
        studentClass: updates.studentClass,
      }));
    }
  };

  const handleDeleteAttempt = async (attemptId: string) => {
    if (user) {
      const target = attempts.find((a) => a.id === attemptId);
      if (!target) return;
      const nextTotals = await deleteCloudAttempt(user.uid, target, {
        totalQuizzes: profile.totalQuizzes,
        totalScore: profile.totalScore,
        totalMaxScore: profile.totalMaxScore,
        totalCorrect: profile.totalCorrect,
        totalQuestions: profile.totalQuestions,
        totalTimeSeconds: profile.totalTimeSeconds,
      });
      setAttempts((prev) => prev.filter((a) => a.id !== attemptId));
      if (nextTotals) {
        setProfile((prev) => ({
          ...prev,
          ...nextTotals,
        }));
      }
    }
  };

  const handleDeleteAccount = async (): Promise<{ ok: boolean; error?: string }> => {
    try {
      if (user) {
        const uid = user.uid;
        await deleteAllUserCloudData(uid);
        clearStoredEntitlementToken(uid);
        try {
          await deleteUser(user);
        } catch (authErr: unknown) {
          const code =
            typeof authErr === 'object' && authErr !== null && 'code' in authErr
              ? String((authErr as { code: unknown }).code)
              : '';
          if (code === 'auth/requires-recent-login') {
            return {
              ok: false,
              error:
                lang === 'hi'
                  ? 'आपके क्लाउड डेटा हटाए जा चुके हैं। सुरक्षा के लिए कृपया साइन आउट करके पुनः साइन इन करें और दोबारा खाता हटाएँ।'
                  : 'Your cloud quiz data was deleted. For security, please sign out, sign back in, and click Delete Account once more to finish removing your login.',
            };
          }
          return {
            ok: false,
            error:
              lang === 'hi'
                ? 'आपके क्लाउड डेटा हटा दिए गए हैं, लेकिन लॉग-इन खाता हटाया नहीं जा सका। कृपया पुनः साइन इन करके फिर से प्रयास करें।'
                : 'Your cloud quiz data was deleted, but your sign-in account could not be removed right now. Please sign in again and retry Delete Account.',
          };
        }
      }
      try {
        removeMigratedStorageItem('guest_profile_v1');
        removeMigratedStorageItem('guest_attempts_v1');
      } catch {
        // Ignore storage errors
      }
      setProfile(getDefaultGuestProfile());
      setAttempts([]);
      setBilling(DEFAULT_BILLING_STATUS);
      setView('home');
      return { ok: true };
    } catch {
      return {
        ok: false,
        error:
          lang === 'hi'
            ? 'खाता हटाने में समस्या आई। कृपया पुनः प्रयास करें।'
            : 'Could not delete account right now. Please try again.',
      };
    }
  };

  const statesGroup = useMemo(() => REGIONS.filter((r) => r.category === 'state'), []);
  const utsGroup = useMemo(() => REGIONS.filter((r) => r.category === 'ut'), []);
  const globalGroup = useMemo(() => REGIONS.filter((r) => r.category === 'global'), []);
  const classTracks = useMemo(() => EXAM_TRACKS.filter((t) => t.group === 'class'), []);
  const competitiveTracks = useMemo(() => EXAM_TRACKS.filter((t) => t.group === 'exam'), []);

  const openPyqWithTrack = (track: ExamTrackId = 'all') => {
    requireAuth(() => {
      setPyqInitialTrack(track);
      setView('pyq');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  const openCoachWithPrompt = (prompt: string) => {
    requireAuth(() => {
      setCoachInitialPrompt(prompt);
      setView('coach');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  const handleLandFromGlobe = (regionId: string) => {
    const target = REGION_BY_ID[regionId] ?? REGION_BY_ID.world;
    if (target) {
      requireAuth(() => {
        void launchExplore(target);
      });
    }
  };

  const handleOpenQuizFromGlobe = (regionId: string, mode: 'map' | 'mcq') => {
    const target = REGION_BY_ID[regionId] ?? REGION_BY_ID.world;
    if (target) {
      requireAuth(() => {
        setView('home');
        setPickerState({ region: target, mode });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }
  };

  if (view === 'landing') {
    return (
      <>
        <LandingPage
          user={user}
          displayName={profile.displayName}
          authLoading={authLoading}
          attemptTimestamps={attempts
            .map((a) => Date.parse(a.completedAtIso))
            .filter((ts) => Number.isFinite(ts))}
          onSignIn={openLoginModal}
          onEnterCatalog={() => handleNavigate('home')}
          onOpenPyq={() => openPyqWithTrack('all')}
          onOpenCoach={() => handleNavigate('coach')}
          onOpenProfile={() => handleNavigate('profile')}
          onLandRegion={handleLandFromGlobe}
          onOpenQuizPicker={handleOpenQuizFromGlobe}
        />
        {loginModalOpen && (
          <LoginModal
            loading={authLoading}
            error={authError}
            onContinueWithGoogle={() => void handleSignIn()}
            onDismissError={() => setAuthError(null)}
            onClose={() => {
              pendingAuthActionRef.current = null;
              setAuthError(null);
              setLoginModalOpen(false);
            }}
          />
        )}
      </>
    );
  }

  // Mandatory login gate: block all internal app views until signed in with Google
  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#f6f8fb] text-slate-700 gap-3 px-4">
        <Loader2 className="w-7 h-7 animate-spin text-sky-700" aria-hidden="true" />
        <p className="text-sm font-medium">
          {lang === 'hi' ? 'खाता जांच हो रही है…' : 'Checking your account…'}
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#f6f8fb] text-slate-900 px-4 py-10">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-lg p-7 text-center space-y-5">
          <div className="space-y-1.5">
            <p className="font-display text-2xl font-bold text-slate-900 tracking-tight">MapSingh</p>
            <h1 className="text-lg font-semibold text-slate-900">
              {lang === 'hi' ? 'आगे बढ़ने के लिए साइन इन करें' : 'Sign in to continue'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {lang === 'hi'
                ? 'मानचित्र क्विज़, NCERT/PYQ बैंक और AI भूगोल कोच का उपयोग करने के लिए अपने Google खाते से लॉग इन करें।'
                : 'Sign in with your Google account to access interactive maps, NCERT/PYQ quizzes, progress tracking, and the AI Coach.'}
            </p>
          </div>
          {authError && (
            <div
              role="alert"
              className="px-3.5 py-2.5 text-xs text-amber-950 bg-amber-50 border border-amber-200 rounded-lg text-left"
            >
              {authError}
            </div>
          )}
          <button
            type="button"
            onClick={() => void handleSignIn()}
            disabled={authLoading}
            className="w-full h-12 px-4 inline-flex items-center justify-center gap-3 rounded-xl bg-sky-700 text-white text-sm font-semibold hover:bg-sky-800 disabled:opacity-65 cursor-pointer"
          >
            {authLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {authLoading ? t('login.signingIn') : t('login.googleBtn')}
          </button>
          <div className="flex items-center justify-center gap-4 text-xs text-slate-500 pt-1">
            <button
              type="button"
              onClick={() => setView('landing')}
              className="hover:text-slate-800 underline cursor-pointer"
            >
              {lang === 'hi' ? '3D पृथ्वी देखें' : 'Back to Home'}
            </button>
            <button
              type="button"
              onClick={() => setLegalModal({ open: true, tab: 'privacy' })}
              className="hover:text-slate-800 underline cursor-pointer"
            >
              {lang === 'hi' ? 'गोपनीयता' : 'Privacy'}
            </button>
            <button
              type="button"
              onClick={() => setLegalModal({ open: true, tab: 'terms' })}
              className="hover:text-slate-800 underline cursor-pointer"
            >
              {lang === 'hi' ? 'शर्तें' : 'Terms'}
            </button>
          </div>
        </div>
        {legalModal.open && (
          <LegalModal
            initialTab={legalModal.tab}
            onClose={() => setLegalModal((prev) => ({ ...prev, open: false }))}
          />
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f8fb] text-slate-900">
      <Header
        activeView={view}
        user={user}
        displayName={profile.displayName}
        onNavigate={handleNavigate}
        onSignIn={openLoginModal}
        authLoading={authLoading}
        onOpenSearch={() => setSearchOpen(true)}
        isPremium={billing.isPremium}
        onOpenUpgrade={() => openUpgradeModal('general')}
      />

      {switchingMap && (
        <div
          className="fixed top-16 left-0 right-0 h-0.5 z-40 overflow-hidden bg-sky-100 pointer-events-none"
          aria-hidden="true"
        >
          <div className="h-full w-1/2 bg-sky-700 animate-pulse" />
        </div>
      )}

      {authError && (
        <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-4">
          <div className="px-4 py-2.5 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg flex items-center justify-between gap-4">
            <span>{authError}</span>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              className="text-xs font-medium text-amber-900 underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {mapLoadError && (
        <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-4">
          <div className="px-4 py-2.5 text-sm text-red-900 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between gap-4">
            <span>{mapLoadError}</span>
            <button
              type="button"
              onClick={() => setMapLoadError(null)}
              className="text-xs font-medium text-red-900 underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <Suspense fallback={<ViewFallback />}>
      <main className="flex-1">
        {view === 'home' && (
          <div className="animate-view-enter">
            {/* Editorial Cartographic Hero Section */}
            <section className="atlas-hero-surface border-b border-slate-200/70">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-11 pb-8 sm:pb-9">
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8">
                  <div className="max-w-3xl space-y-3.5">
                    <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-semibold tracking-tight text-slate-900 leading-[1.08]">
                      {t('home.title')}
                    </h1>
                    <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
                      {t('home.subtitle')}
                    </p>
                  </div>

                  {/* Direct Jump Controls: Map OR Class/Exam */}
                  <div className="w-full lg:w-80 shrink-0 bg-white/95 backdrop-blur-sm atlas-panel rounded-xl p-4 space-y-3">
                    <div className="space-y-1.5">
                      <label htmlFor="quick-map-select" className="block text-xs font-medium text-slate-600">
                        {lang === 'hi' ? 'सीधे मानचित्र खोलें' : 'Open a map directly'}
                      </label>
                      <select
                        id="quick-map-select"
                        defaultValue=""
                        onChange={(e) => {
                          const chosen = REGION_BY_ID[e.target.value];
                          if (chosen) {
                            void launchQuiz({
                              region: chosen,
                              mode: 'map',
                              subject: selectedSubject,
                              topic: selectedTopic,
                              classLevel: selectedClass,
                              examTrack: selectedExamTrack,
                              desiredCount: chosen.unitCount <= 5 ? Math.max(1, chosen.unitCount) : 8,
                            });
                            e.target.value = '';
                          }
                        }}
                        className="atlas-select w-full h-10 px-3 text-sm bg-white border border-slate-300/90 rounded-lg text-slate-900 focus:outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-700/15 cursor-pointer"
                      >
                        <option value="" disabled>
                          {lang === 'hi' ? 'राज्य या विश्व मानचित्र चुनें…' : 'Select a state or world map…'}
                        </option>
                        <optgroup label={lang === 'hi' ? 'राष्ट्रीय और संयुक्त' : 'National & Combined'}>
                          <option value="india">{formatRegionName('india', 'India (National)')}</option>
                          <option value="union-territories">{formatRegionName('union-territories', 'All Union Territories (8)')}</option>
                        </optgroup>
                        <optgroup label={lang === 'hi' ? 'भारतीय राज्य (28)' : 'Indian States (28)'}>
                          {statesGroup.map((r) => (
                            <option key={r.id} value={r.id}>
                              {formatRegionName(r.id, r.name)}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label={lang === 'hi' ? 'केंद्र शासित प्रदेश (व्यक्तिगत)' : 'Union Territories (Individual)'}>
                          {utsGroup
                            .filter((r) => r.id !== 'union-territories')
                            .map((r) => (
                              <option key={r.id} value={r.id}>
                                {formatRegionName(r.id, r.name)}
                              </option>
                            ))}
                        </optgroup>
                        <optgroup label={lang === 'hi' ? 'विश्व और महाद्वीप (7)' : 'Global & Continents (7)'}>
                          {globalGroup.map((r) => (
                            <option key={r.id} value={r.id}>
                              {formatRegionName(r.id, r.name)}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
                      <label htmlFor="quick-exam-select" className="block text-xs font-medium text-slate-600">
                        {lang === 'hi' ? 'या कक्षा / प्रतियोगी परीक्षा चुनें' : 'Or choose a class / competitive exam'}
                      </label>
                      <select
                        id="quick-exam-select"
                        defaultValue=""
                        onChange={(e) => {
                          const trackId = e.target.value as ExamTrackId;
                          if (trackId) {
                            openPyqWithTrack(trackId);
                            e.target.value = '';
                          }
                        }}
                        className="atlas-select w-full h-10 px-3 text-sm bg-white border border-slate-300/90 rounded-lg text-slate-900 focus:outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-700/15 cursor-pointer"
                      >
                        <option value="" disabled>
                          {lang === 'hi' ? 'कक्षा 7–12, UPSC, SSC, NDA…' : 'Class 7–12, UPSC, SSC, NDA…'}
                        </option>
                        <optgroup label={lang === 'hi' ? 'कक्षाएँ (NCERT)' : 'Classes (NCERT)'}>
                          {classTracks.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.label}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label={lang === 'hi' ? 'प्रतियोगी परीक्षाएँ' : 'Competitive Exams'}>
                          {competitiveTracks.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.label}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </div>
                  </div>
                </div>

                {/* One-Click Study Packs & NCERT/PYQ Launchers */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-8">
                  {STUDY_PRESETS.map((preset, idx) => {
                    const target = REGION_BY_ID[preset.regionId];
                    if (!target) return null;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          if (preset.action === 'pyq-view') {
                            openPyqWithTrack(preset.examTrack ?? 'all');
                            return;
                          }
                          void launchQuiz({
                            region: target,
                            mode: preset.mode,
                            subject: preset.subject,
                            topic: preset.topic,
                            classLevel: preset.classLevel,
                            examTrack: preset.examTrack,
                            desiredCount: preset.desiredCount,
                            curatedOnly: preset.examTrack === 'class-10',
                            skipTinyUnits: preset.regionId === 'world',
                          });
                        }}
                        style={{ animationDelay: `${idx * 45}ms` }}
                        className="animate-fade-in-up atlas-preset text-left px-4 py-3.5 bg-white/95 rounded-xl flex items-center justify-between gap-3 cursor-pointer group"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate group-hover:text-sky-800 transition-colors">
                            {preset.title}
                          </p>
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {preset.subtitle}
                          </p>
                        </div>
                        <ArrowRight
                          className="w-4 h-4 text-slate-400 group-hover:text-sky-700 group-hover:translate-x-1 shrink-0 transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]"
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Filter Controls Bar */}
            <section
              id="regions"
              className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-7"
            >
              <div className="bg-white atlas-panel rounded-xl p-4 sm:p-5 space-y-4">
                {/* Row 1: Category Tabs + Search */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100/90 rounded-lg" role="tablist" aria-label="Map categories">
                    {(
                      [
                        { id: 'all', label: `${t('home.tabAll')} (${counts.all})` },
                        { id: 'india-states', label: `${t('home.tabIndiaStates')} (${counts.indiaStates})` },
                        { id: 'uts', label: `${t('home.tabUts')} (${counts.uts})` },
                        { id: 'global', label: `${t('home.tabGlobal')} (${counts.global})` },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={catalogTab === tab.id}
                        onClick={() => setCatalogTab(tab.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md pressable whitespace-nowrap shrink-0 cursor-pointer ${
                          catalogTab === tab.id
                            ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full md:w-72">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <input
                      type="search"
                      aria-label={t('home.searchPlaceholder')}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t('home.searchPlaceholder')}
                      className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50/70 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 transition-colors focus:bg-white focus:outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-700/12"
                    />
                  </div>
                </div>

                {/* Row 2: Simplified Class/Exam + Subject + Topic selectors */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3.5 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={t('home.examLabel')}
                      value={selectedExamTrack}
                      onChange={(e) => setSelectedExamTrack(e.target.value as ExamTrackId)}
                      className="atlas-select h-9 pl-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-700/12 cursor-pointer"
                    >
                      <option value="all">{t('home.allExams')}</option>
                      <optgroup label={lang === 'hi' ? 'कक्षाएँ (NCERT)' : 'Classes (NCERT)'}>
                        {classTracks.map((tItem) => (
                          <option key={tItem.id} value={tItem.id}>
                            {tItem.label}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label={lang === 'hi' ? 'प्रतियोगी परीक्षाएँ' : 'Competitive Exams'}>
                        {competitiveTracks.map((tItem) => (
                          <option key={tItem.id} value={tItem.id}>
                            {tItem.label}
                          </option>
                        ))}
                      </optgroup>
                    </select>

                    <select
                      aria-label={t('home.subjectLabel')}
                      value={selectedSubject}
                      onChange={(e) => setSelectedSubject(e.target.value)}
                      className="atlas-select h-9 pl-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-700/12 cursor-pointer"
                    >
                      <option value="all">{t('home.allSubjects')}</option>
                      {SUBJECTS.map((sub) => (
                        <option key={sub} value={sub}>
                          {formatSubject(sub)}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label={t('home.topicLabel')}
                      value={selectedTopic}
                      onChange={(e) => setSelectedTopic(e.target.value)}
                      className="atlas-select h-9 pl-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-700/12 max-w-[200px] cursor-pointer"
                    >
                      <option value="all">{t('home.allTopics')}</option>
                      {allTopicsForFilter.map((topicItem) => (
                        <option key={topicItem} value={topicItem}>
                          {topicItem}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => openPyqWithTrack(selectedExamTrack)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 hover:text-sky-900 whitespace-nowrap cursor-pointer"
                  >
                    {t('home.openPyqBannerCta')}
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Free 5-Map Quota / Pro Active Strip */}
              <div
                className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                  billing.isPremium
                    ? 'bg-emerald-50/55 border-emerald-200'
                    : 'bg-sky-50/55 border-sky-200'
                }`}
                data-testid="plan-quota-bar"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                  <Crown
                    className={`w-4 h-4 shrink-0 ${
                      billing.isPremium ? 'text-emerald-700' : 'text-amber-600'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-slate-900 tabular-nums">
                    {billing.isPremium
                      ? t('home.planProBar', { total: REGIONS.length })
                      : t('home.planFreeBar', {
                          used: Math.min(practicedMapIds.length, billing.freeMapLimit),
                          limit: billing.freeMapLimit,
                        })}
                  </span>
                  {!billing.isPremium && (
                    <span className="text-xs text-slate-500 tabular-nums">
                      · {t('coach.quotaLeft', {
                        remaining: billing.aiRemainingToday,
                        limit: billing.aiDailyLimit,
                      })}
                    </span>
                  )}
                </div>
                {!billing.isPremium && (
                  <button
                    type="button"
                    onClick={() => openUpgradeModal('general')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {t('home.planUpgradeBtn', { price: formatInr(billing.priceInr) })}
                  </button>
                )}
              </div>

              {/* Region Cards Grid */}
              {filteredRegions.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                  <p className="text-sm text-slate-600">
                    No maps matched &ldquo;{searchQuery}&rdquo;. Try clearing your search or switching tabs.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setCatalogTab('all');
                    }}
                    className="px-4 py-2 text-sm font-medium text-white bg-sky-700 rounded-lg hover:bg-sky-800 cursor-pointer"
                  >
                    Show All {REGIONS.length} Maps
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  <div
                    key={catalogTab}
                    className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6"
                  >
                    {visibleRegions.map((region, idx) => {
                      const regionQuestions = ALL_QUESTIONS.filter((q) => q.regionId === region.id);
                      const matchingMap = filterQuizItems(
                        regionQuestions.filter((q) => q.mode === 'map'),
                        {
                          subject: selectedSubject,
                          topic: selectedTopic,
                          examTrack: selectedExamTrack,
                        },
                      );
                      const matchingMcq = filterQuizItems(
                        regionQuestions.filter((q) => q.mode === 'mcq'),
                        {
                          subject: selectedSubject,
                          topic: selectedTopic,
                          examTrack: selectedExamTrack,
                        },
                      );
                      const regionHistory = attempts.filter((a) => a.regionId === region.id);
                      const bestAccuracy =
                        regionHistory.length > 0
                          ? Math.max(...regionHistory.map((a) => a.accuracy))
                          : null;
                      const categoryLabel =
                        region.category === 'global'
                          ? region.id === 'world'
                            ? t('cat.worldAtlas')
                            : t('cat.continent')
                          : region.id === 'union-territories'
                            ? t('cat.combinedUts')
                            : region.category === 'ut'
                              ? t('cat.ut')
                              : region.category === 'national'
                                ? t('cat.national')
                                : t('cat.state');
                      const localizedName = formatRegionName(region.id, region.name);
                      const isLockedForFree = !canAccessRegion(
                        region.id,
                        practicedMapIds,
                        billing.isPremium,
                        billing.freeMapLimit,
                      );

                      return (
                        <article
                          key={region.id}
                          style={idx < 12 ? { animationDelay: `${idx * 28}ms` } : undefined}
                          className={`relative group animate-fade-in-up atlas-card bg-white rounded-xl overflow-hidden flex flex-col ${
                            isLockedForFree ? 'ring-1 ring-amber-200/80' : ''
                          }`}
                          data-testid={`region-card-${region.id}`}
                        >
                          {isLockedForFree && (
                            <button
                              type="button"
                              onClick={() => openUpgradeModal('map-limit', localizedName)}
                              className="absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-amber-900 bg-white/95 border border-amber-300 rounded-md shadow-xs cursor-pointer"
                              aria-label={`${localizedName} ${t('home.mapLockedTag')}`}
                            >
                              <Lock className="w-3 h-3 text-amber-700" aria-hidden="true" />
                              {t('home.mapLockedTag')}
                            </button>
                          )}
                          <MiniRegionMap
                            preview={region.preview}
                            accentHex={region.accentHex}
                            regionId={region.id}
                          />

                          <div className="p-5 flex-1 flex flex-col gap-4">
                            <div className="space-y-1.5">
                              <div className="flex items-baseline justify-between gap-2">
                                <h2 className="text-xl font-semibold text-slate-900 truncate group-hover:text-sky-900 transition-colors">
                                  {localizedName}
                                </h2>
                                <span className="text-xs text-slate-500 whitespace-nowrap tabular-nums shrink-0">
                                  {region.unitSummary}
                                </span>
                              </div>
                              <p className="text-sm text-slate-600 leading-relaxed line-clamp-2">
                                {region.subtitle}
                              </p>
                              <p className="text-xs text-slate-500 pt-0.5 tabular-nums">
                                <span>{categoryLabel}</span>
                                <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                                {matchingMap.length > 0 || matchingMcq.length > 0 ? (
                                  <span>
                                    {t('home.curatedCount', {
                                      map: matchingMap.length,
                                      mcq: matchingMcq.length,
                                    })}
                                  </span>
                                ) : (
                                  <span>{t('home.factsPlusQuiz')}</span>
                                )}
                                {bestAccuracy !== null && (
                                  <>
                                    <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                                    <span className="text-emerald-800 font-medium">
                                      {t('home.bestScore', { accuracy: bestAccuracy })}
                                    </span>
                                  </>
                                )}
                              </p>
                            </div>

                            <div className="mt-auto space-y-2 pt-2">
                              <div className="grid grid-cols-2 gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isLockedForFree) {
                                      openUpgradeModal('map-limit', localizedName);
                                      return;
                                    }
                                    setPickerState({ region, mode: 'map' });
                                  }}
                                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm font-medium text-white bg-sky-700 rounded-lg shadow-[0_1px_2px_rgba(3,105,161,0.25),inset_0_1px_0_rgba(255,255,255,0.14)] hover:bg-sky-800 hover:shadow-[0_6px_14px_-4px_rgba(3,105,161,0.38)] pressable whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700"
                                  aria-label={`${localizedName} ${t('home.mapQuizBtn')}`}
                                >
                                  {isLockedForFree ? (
                                    <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  ) : (
                                    <MapIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                                  )}
                                  {t('home.mapQuizBtn')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isLockedForFree) {
                                      openUpgradeModal('map-limit', localizedName);
                                      return;
                                    }
                                    setPickerState({ region, mode: 'mcq' });
                                  }}
                                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm font-medium text-slate-900 bg-slate-100/90 border border-slate-200/90 rounded-lg hover:bg-slate-200/75 hover:border-slate-300 pressable whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700"
                                  aria-label={`${localizedName} ${t('home.mcqQuizBtn')}`}
                                >
                                  {isLockedForFree ? (
                                    <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  ) : (
                                    <ListChecks className="w-4 h-4 shrink-0" aria-hidden="true" />
                                  )}
                                  {t('home.mcqQuizBtn')}
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => void launchExplore(region)}
                                className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium text-slate-500 hover:text-sky-700 transition-colors cursor-pointer group/explore"
                                aria-label={`${localizedName} ${t('home.exploreBtn')}`}
                              >
                                <Compass className="w-3.5 h-3.5 transition-transform duration-200 group-hover/explore:rotate-12" aria-hidden="true" />
                                {t('home.exploreBtn')}
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  {shouldPaginate && filteredRegions.length > visibleRegions.length && (
                    <div className="flex justify-center pt-3">
                      <span className="text-xs text-slate-500">
                        {t('home.showingCount', { shown: visibleRegions.length, total: filteredRegions.length })}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* How It Works Section */}
            <section
              id="how-it-works"
              className="border-t border-slate-200 bg-white"
            >
              <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16 space-y-8">
                <div className="max-w-2xl space-y-2">
                  <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900">
                    How MapSingh Works
                  </h2>
                  <p className="text-sm sm:text-base text-slate-600">
                    Every Indian state, union territory, and global continent has a clickable SVG map ready to quiz.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-2">
                  <div className="space-y-2.5 pt-4 border-t border-slate-200/80">
                    <p className="font-mono text-xs font-medium text-sky-700">01.</p>
                    <h3 className="text-lg font-semibold text-slate-900">
                      Pick any state or world map
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Switch effortlessly across India, all 28 state district maps, 8 union territories, the World map, and 6 continents—no setup required.
                    </p>
                  </div>
                  <div className="space-y-2.5 pt-4 border-t border-slate-200/80">
                    <p className="font-mono text-xs font-medium text-sky-700">02.</p>
                    <h3 className="text-lg font-semibold text-slate-900">
                      Instant quiz generation &amp; countdown
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Curated syllabus questions blend seamlessly with freshly generated map and MCQ questions. Three attempts per question with a live countdown timer.
                    </p>
                  </div>
                  <div className="space-y-2.5 pt-4 border-t border-slate-200/80">
                    <p className="font-mono text-xs font-medium text-sky-700">03.</p>
                    <h3 className="text-lg font-semibold text-slate-900">
                      Track progress in your profile
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Every completed session logs your score, accuracy, and completion time to your student profile in Firestore or on your device.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {view === 'pyq' && (
          <PyqModeView
            initialExamTrack={pyqInitialTrack}
            initialSubject={selectedSubject}
            onStartQuiz={(params) => void launchQuiz(params)}
            onExploreIndia={() => {
              if (REGION_BY_ID.india) void launchExplore(REGION_BY_ID.india);
            }}
            onAskCoach={openCoachWithPrompt}
            onBack={() => handleNavigate('home')}
          />
        )}

        {view === 'coach' && (
          <AiTutorView
            profile={profile}
            attempts={attempts}
            onRecordAttempt={(record) => persistAttemptRecord(record)}
            onLaunchFullQuiz={(params) => void launchQuiz(params)}
            user={user}
            billing={billing}
            onUsageUpdate={handleUsageUpdate}
            onOpenUpgrade={(reason, blockedRegionName) =>
              openUpgradeModal(reason, blockedRegionName)
            }
            onTryUnlockRegion={tryUnlockRegionForPractice}
            initialPrompt={coachInitialPrompt}
            onConsumeInitialPrompt={() => setCoachInitialPrompt(null)}
            onBackHome={() => handleNavigate('home')}
          />
        )}

        {view === 'explore' && exploreState && (
          <ExploreMapView
            key={`explore-${exploreState.region.id}`}
            region={exploreState.region}
            mapData={exploreState.mapData}
            switchingMap={switchingMap}
            initialUnitId={exploreState.initialUnitId}
            onSwitchRegion={(nextId) => {
              const target = REGION_BY_ID[nextId];
              if (target) void launchExplore(target);
            }}
            onOpenSearch={() => setSearchOpen(true)}
            onStartMapQuiz={() =>
              void launchQuiz({
                region: exploreState.region,
                mode: 'map',
                subject: 'all',
                topic: 'all',
                classLevel: selectedClass,
                desiredCount:
                  exploreState.region.unitCount <= 5
                    ? Math.max(1, exploreState.region.unitCount)
                    : 8,
                skipTinyUnits: exploreState.region.id === 'world',
              })
            }
            onStartMcqQuiz={() =>
              void launchQuiz({
                region: exploreState.region,
                mode: 'mcq',
                subject: 'all',
                topic: 'all',
                classLevel: selectedClass,
                desiredCount:
                  exploreState.region.unitCount <= 5
                    ? Math.max(1, exploreState.region.unitCount)
                    : 8,
                skipTinyUnits: exploreState.region.id === 'world',
              })
            }
            onStartTopicQuiz={(mode, subject, topic) =>
              void launchQuiz({
                region: exploreState.region,
                mode,
                subject,
                topic,
                classLevel: 'all',
                desiredCount: 'all',
                curatedOnly: true,
                skipTinyUnits: exploreState.region.id === 'world',
              })
            }
            onAskCoach={openCoachWithPrompt}
            onExit={() => handleNavigate('home')}
          />
        )}

        {view === 'map-quiz' && activeSession && activeSession.mode === 'map' && (
          <MapQuizView
            key={activeSession.sessionKey}
            region={activeSession.region}
            mapData={activeSession.mapData}
            questions={activeSession.questions as MapQuestion[]}
            filterLabel={activeSession.filterLabel}
            switchingMap={switchingMap}
            onSwitchRegion={(nextRegionId) => {
              const target = REGION_BY_ID[nextRegionId];
              if (!target) return;
              void launchQuiz({
                region: target,
                mode: 'map',
                subject: 'all',
                topic: 'all',
                classLevel: activeSession.classLevel,
                desiredCount: target.unitCount <= 5 ? Math.max(1, target.unitCount) : 8,
                skipTinyUnits: target.id === 'world',
              });
            }}
            onRegenerate={() => {
              if (activeSession.isCustomAiSession) {
                const shuffled = [...activeSession.questions].sort(() => Math.random() - 0.5);
                void launchQuiz({
                  region: activeSession.region,
                  mode: 'map',
                  subject: activeSession.subject,
                  topic: activeSession.topic,
                  classLevel: activeSession.classLevel,
                  examTrack: activeSession.examTrack,
                  sourceFilter: activeSession.sourceFilter,
                  curatedOnly: activeSession.curatedOnly,
                  desiredCount: shuffled.length,
                  skipTinyUnits: activeSession.skipTinyUnits,
                  customQuestions: shuffled,
                  customTitle: activeSession.customTitle ?? activeSession.filterLabel,
                });
                return;
              }
              void launchQuiz({
                region: activeSession.region,
                mode: 'map',
                subject: activeSession.subject,
                topic: activeSession.topic,
                classLevel: activeSession.classLevel,
                examTrack: activeSession.examTrack,
                sourceFilter: activeSession.sourceFilter,
                curatedOnly: activeSession.curatedOnly,
                desiredCount: activeSession.desiredCount,
                seed: Date.now() + Math.floor(Math.random() * 99999),
                skipTinyUnits: activeSession.skipTinyUnits,
              });
            }}
            onExplore={() => void launchExplore(activeSession.region)}
            onExit={() => handleNavigate('home')}
            onComplete={handleQuizComplete}
          />
        )}

        {view === 'mcq-quiz' && activeSession && activeSession.mode === 'mcq' && (
          activeSession.markingScheme && activeSession.markingScheme !== 'none' ? (
            <ExamModeQuizView
              key={activeSession.sessionKey}
              region={activeSession.region}
              questions={activeSession.questions as McqQuestion[]}
              filterLabel={activeSession.filterLabel}
              scheme={activeSession.markingScheme}
              onExit={() => handleNavigate('home')}
              onAskCoach={openCoachWithPrompt}
              onComplete={handleQuizComplete}
            />
          ) : (
            <McqQuizView
              key={activeSession.sessionKey}
              region={activeSession.region}
              questions={activeSession.questions as McqQuestion[]}
              filterLabel={activeSession.filterLabel}
              onExit={() => handleNavigate('home')}
              onComplete={handleQuizComplete}
            />
          )
        )}

        {view === 'results' && completedSession && (
          <QuizResultsView
            region={completedSession.region}
            mode={completedSession.mode}
            filterLabel={completedSession.filterLabel}
            questions={completedSession.questions}
            outcomes={completedSession.outcomes}
            summary={completedSession.summary}
            timeSeconds={completedSession.timeSeconds}
            saveState={completedSession.saveState}
            onRetake={() => {
              if (completedSession.isCustomAiSession) {
                const shuffled = [...completedSession.questions].sort(() => Math.random() - 0.5);
                void launchQuiz({
                  region: completedSession.region,
                  mode: completedSession.mode,
                  subject: completedSession.subject,
                  topic: completedSession.topic,
                  classLevel: completedSession.classLevel,
                  examTrack: completedSession.examTrack,
                  sourceFilter: completedSession.sourceFilter,
                  curatedOnly: completedSession.curatedOnly,
                  desiredCount: shuffled.length,
                  skipTinyUnits: completedSession.skipTinyUnits,
                  markingScheme: completedSession.markingScheme,
                  customQuestions: shuffled,
                  customTitle: completedSession.customTitle ?? completedSession.filterLabel,
                });
                return;
              }
              void launchQuiz({
                region: completedSession.region,
                mode: completedSession.mode,
                subject: completedSession.subject,
                topic: completedSession.topic,
                classLevel: completedSession.classLevel,
                examTrack: completedSession.examTrack,
                sourceFilter: completedSession.sourceFilter,
                curatedOnly: completedSession.curatedOnly,
                desiredCount: completedSession.desiredCount,
                seed: Date.now() + Math.floor(Math.random() * 99999),
                skipTinyUnits: completedSession.skipTinyUnits,
                markingScheme: completedSession.markingScheme,
              });
            }}
            onRetryMissed={handleRetryMissed}
            onAskCoach={openCoachWithPrompt}
            onViewProfile={() => handleNavigate('profile')}
            onBackHome={() => handleNavigate('home')}
            onSignIn={openLoginModal}
          />
        )}

        {view === 'profile' && (
          <ProfileView
            user={user}
            profile={profile}
            attempts={attempts}
            loadingAttempts={loadingAttempts}
            billing={billing}
            practicedMapCount={practicedMapIds.length}
            onOpenUpgrade={(reason) => openUpgradeModal(reason)}
            onSignIn={openLoginModal}
            onSignOut={handleSignOut}
            onSaveProfile={handleSaveProfile}
            onDeleteAttempt={handleDeleteAttempt}
            onDeleteAccount={handleDeleteAccount}
            onPracticeRegion={(regionId, mode) => {
              const target = REGION_BY_ID[regionId];
              if (!target) return;
              void launchQuiz({
                region: target,
                mode,
                subject: 'all',
                topic: 'all',
                classLevel: selectedClass,
                desiredCount: target.unitCount <= 5 ? Math.max(1, target.unitCount) : 8,
                skipTinyUnits: target.id === 'world',
              });
            }}
            onPracticeTopic={(weakTopic) => {
              const regionId = resolvePreferredRegionForTopic(weakTopic);
              const target = REGION_BY_ID[regionId] ?? REGION_BY_ID.india;
              if (!target) return;
              void launchQuiz({
                region: target,
                mode: 'mcq',
                subject: 'all',
                topic: weakTopic,
                classLevel: 'all',
                desiredCount: 10,
                curatedOnly: true,
              });
            }}
            onAskCoach={openCoachWithPrompt}
            onBackHome={() => handleNavigate('home')}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-auto print:hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <p>{t('home.footerNote')}</p>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <button
              type="button"
              onClick={() => handleNavigate('landing')}
              className="hover:text-slate-900 cursor-pointer"
            >
              {lang === 'hi' ? '3D पृथ्वी' : '3D Earth'}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('home', 'regions')}
              className="hover:text-slate-900 cursor-pointer"
            >
              {t('nav.regions')}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('pyq')}
              className="hover:text-slate-900 cursor-pointer"
            >
              {t('nav.pyqFull')}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('coach')}
              className="hover:text-slate-900 cursor-pointer"
            >
              {t('nav.coach')}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('profile')}
              className="hover:text-slate-900 cursor-pointer"
            >
              {t('nav.progress')}
            </button>
            <button
              type="button"
              onClick={() => setLegalModal({ open: true, tab: 'privacy' })}
              className="hover:text-slate-900 cursor-pointer"
            >
              {lang === 'hi' ? 'गोपनीयता' : 'Privacy'}
            </button>
            <button
              type="button"
              onClick={() => setLegalModal({ open: true, tab: 'terms' })}
              className="hover:text-slate-900 cursor-pointer"
            >
              {lang === 'hi' ? 'शर्तें और रिफंड' : 'Terms & Refunds'}
            </button>
            <PWAInstallButton variant="footer" />
          </div>
        </div>
      </footer>

      {(view === 'home' || view === 'pyq' || view === 'explore' || view === 'profile') && (
        <button
          type="button"
          onClick={() => handleNavigate('coach')}
          aria-label="Open AI Geography Coach"
          className="hidden sm:inline-flex fixed bottom-5 right-5 z-40 items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-sky-700 rounded-full shadow-[0_12px_28px_-8px_rgba(3,105,161,0.55),0_0_0_1px_rgba(255,255,255,0.2)] hover:bg-sky-800 pressable cursor-pointer print:hidden"
        >
          <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
          AI Coach
        </button>
      )}

      {pickerState && (
        <TopicPickerModal
          region={pickerState.region}
          mode={pickerState.mode}
          initialSubject={selectedSubject}
          initialTopic={selectedTopic}
          initialClass={selectedClass}
          initialExamTrack={selectedExamTrack}
          isStarting={startingQuiz}
          onClose={() => setPickerState(null)}
          onExplore={(region) => void launchExplore(region)}
          onSwitchToAllUTs={() => {
            const allUts = REGION_BY_ID['union-territories'];
            if (allUts) {
              setPickerState({ region: allUts, mode: pickerState.mode });
            }
          }}
          onStartQuiz={(params) => void launchQuiz(params)}
        />
      )}

      {searchOpen && (
        <GlobalSearchModal
          onClose={() => setSearchOpen(false)}
          onSelectResult={(result: AtlasSearchResult) => {
            setSearchOpen(false);
            const target = REGION_BY_ID[result.regionId] ?? REGION_BY_ID.india;
            if (target) {
              void launchExplore(target, result.unitId ?? null);
            }
          }}
        />
      )}

      {loginModalOpen && (
        <LoginModal
          loading={authLoading}
          error={authError}
          onContinueWithGoogle={() => void handleSignIn()}
          onDismissError={() => setAuthError(null)}
          onClose={() => {
            setAuthError(null);
            setLoginModalOpen(false);
          }}
        />
      )}

      {upgradeModal.open && (
        <UpgradeModal
          reason={upgradeModal.reason}
          blockedRegionName={upgradeModal.blockedRegionName}
          user={user}
          displayName={profile.displayName}
          billing={billing}
          practicedCount={practicedMapIds.length}
          onSignIn={() => {
            setUpgradeModal((prev) => ({ ...prev, open: false }));
            openLoginModal();
          }}
          onUpgraded={(usage, planExpiresAt) => {
            setBilling((prev) => ({
              ...prev,
              isPremium: true,
              planExpiresAt,
              planSource: 'razorpay',
              aiUsedToday: usage.aiUsedToday,
              aiDailyLimit: usage.aiDailyLimit,
              aiRemainingToday: usage.aiRemainingToday,
              dateKey: usage.dateKey || prev.dateKey,
            }));
          }}
          onOpenTerms={() => {
            setUpgradeModal((prev) => ({ ...prev, open: false }));
            setLegalModal({ open: true, tab: 'terms' });
          }}
          onClose={() => setUpgradeModal((prev) => ({ ...prev, open: false }))}
        />
      )}

      {legalModal.open && (
        <LegalModal
          initialTab={legalModal.tab}
          onOpenProfile={() => handleNavigate('profile')}
          onClose={() => setLegalModal((prev) => ({ ...prev, open: false }))}
        />
      )}

      </Suspense>

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <QuizApp />
    </ErrorBoundary>
  );
}
