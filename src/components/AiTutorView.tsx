import { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Crown,
  Lightbulb,
  ListChecks,
  Loader2,
  Map as MapIcon,
  Maximize2,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { getExamTrackLabel, type ExamTrackId } from '../data/exams';
import { loadRegionMapData } from '../data/mapLoader';
import type { RegionMapData } from '../data/maps/types';
import {
  ALL_QUESTIONS,
  NCERT_PYQ_QUESTIONS,
  type MapQuestion,
  type McqQuestion,
  type QuizQuestion,
} from '../data/questions';
import { getUnitFact } from '../data/regionFacts';
import { REGION_BY_ID, REGIONS, type RegionInfo } from '../data/regions';
import { buildBillingAuthHeaders } from '../lib/billingService';
import type { QuizAttemptRecord, StudentProfile } from '../lib/profileService';
import type { AiUsageStatus, BillingStatusResponse, UpgradeReason } from '../utils/billing';
import {
  buildMissedQuestionsCoachPrompt,
  clearStoredCoachMessages,
  formatCoachStudentContext,
  getCoachStarterPrompts,
  loadStoredCoachMessages,
  loadStoredCoachRegion,
  saveStoredCoachMessages,
  saveStoredCoachRegion,
  type CoachApiResponse,
  type CoachChatMessage,
  type CoachGenerateQuestionsResponse,
  type CoachSessionPlan,
} from '../utils/coachPlanner';
import { MARKING_SCHEMES, type NegativeMarkingScheme } from '../utils/examTools';
import { convertMapPoolToMcqs } from '../utils/mapToMcq';
import { buildQuizSessionQuestions } from '../utils/quizGenerator';
import {
  calculateQuestionPoints,
  computeQuizSummary,
  formatElapsedTime,
  type QuestionOutcome,
} from '../utils/quizLogic';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalizedQuestions } from '../lib/questionTranslator';
import { generatedQuestionHindi } from '../utils/generatedHindi';
import { InteractiveSvgMap } from './InteractiveSvgMap';

type StageMode = 'atlas' | 'map-practice' | 'mcq-practice';

interface EmbeddedSessionState {
  plan: CoachSessionPlan;
  region: RegionInfo;
  mapQuestions: MapQuestion[];
  mcqQuestions: McqQuestion[];
  mapSource: 'ai' | 'bank';
  mcqSource: 'ai' | 'derived' | 'bank';
  index: number;
  attemptsUsed: number;
  wrongSelections: string[];
  resolved: boolean;
  wasCorrect: boolean;
  outcomes: QuestionOutcome[];
  startedAtMs: number;
  completed: boolean;
  saved: boolean;
  elapsedSeconds: number;
  examMarks: number;
}

interface AiTutorViewProps {
  profile: StudentProfile;
  attempts: QuizAttemptRecord[];
  onRecordAttempt: (attempt: {
    mode: 'map' | 'mcq';
    regionId: string;
    regionName: string;
    subject: string;
    topic: string;
    classLevel: number;
    score: number;
    maxScore: number;
    correctCount: number;
    firstTryCount: number;
    totalQuestions: number;
    accuracy: number;
    timeSeconds: number;
  }) => Promise<void> | void;
  onLaunchFullQuiz: (params: {
    region: RegionInfo;
    mode: 'map' | 'mcq';
    subject: string;
    topic: string;
    classLevel: number | 'all';
    examTrack?: ExamTrackId;
    sourceFilter?: 'all' | 'ncert' | 'pyq';
    desiredCount: number | 'all';
    markingScheme?: NegativeMarkingScheme;
    skipTinyUnits?: boolean;
    customQuestions?: QuizQuestion[];
    customTitle?: string;
  }) => void;
  user: User | null;
  billing: BillingStatusResponse;
  onUsageUpdate: (usage: AiUsageStatus) => void;
  onOpenUpgrade: (reason: UpgradeReason, blockedRegionName?: string) => void;
  onTryUnlockRegion: (regionId: string, regionName: string) => boolean;
  initialPrompt?: string | null;
  onConsumeInitialPrompt?: () => void;
  onBackHome: () => void;
}

const OPTION_KEYS = ['A', 'B', 'C', 'D'];
const QUICK_REGIONS = REGIONS.filter(
  (r) => r.category === 'national' || r.category === 'global' || r.featured,
);
const QUICK_REGION_IDS = new Set(QUICK_REGIONS.map((r) => r.id));
const OTHER_REGIONS = REGIONS.filter((r) => !QUICK_REGION_IDS.has(r.id));

function getWelcomeMessage(profile: StudentProfile, lang: 'en' | 'hi' = 'en'): CoachChatMessage {
  if (lang === 'hi') {
    return {
      id: 'welcome-coach',
      role: 'assistant',
      content: `नमस्ते ${profile.displayName || 'छात्र'}! कोई भी विषय बताएँ जिसका आप अध्ययन या अभ्यास करना चाहते हैं — जैसे "कर्क रेखा के 8 राज्य", "भारत के प्रमुख लौह अयस्क क्षेत्र", "पश्चिम की ओर बहने वाली नदियाँ", "यूरोप की राजधानियाँ", या कक्षा 7–12 NCERT का कोई अध्याय — मैं तुरंत यहीं लाइव मैप या MCQ सत्र तैयार कर दूँगा।`,
      followUps: [
        'भारत के मानचित्र पर कर्क रेखा के 8 राज्यों का क्विज़ दो',
        'पश्चिम की ओर बहने वाली नदियों पर UPSC Prelims MCQ अभ्यास (-1/3)',
        'यूरोप के देशों और राजधानियों का मैप क्विज़ दो',
      ],
    };
  }
  return {
    id: 'welcome-coach',
    role: 'assistant',
    content: `Namaste ${profile.displayName || 'Student'}! Tell me any exact topic you want to study or practice—like "8 states on the Tropic of Cancer", "only iron ore mines", "west-flowing rivers", "European capitals", or a Class 7–12 NCERT chapter—and I’ll build a tailored live map or MCQ session right beside us.`,
    followUps: [
      'Quiz me on the 8 Tropic of Cancer states on the live India map',
      'UPSC Prelims MCQ drill on west-flowing rivers & passes (-1/3)',
      'Quiz me on European countries and capitals on the map',
    ],
  };
}

function getPlanQuestionCount(plan: CoachSessionPlan): number {
  if (plan.mode === 'map' && plan.customMapQuestions && plan.customMapQuestions.length > 0) {
    return plan.customMapQuestions.length;
  }
  if (plan.mode === 'mcq' && plan.customMcqQuestions && plan.customMcqQuestions.length > 0) {
    return plan.customMcqQuestions.length;
  }
  return plan.desiredCount;
}

export function AiTutorView({
  profile,
  attempts,
  onRecordAttempt,
  onLaunchFullQuiz,
  user,
  billing,
  onUsageUpdate,
  onOpenUpgrade,
  onTryUnlockRegion,
  initialPrompt = null,
  onConsumeInitialPrompt,
  onBackHome,
}: AiTutorViewProps) {
  const { t, lang } = useLanguage();
  const [messages, setMessages] = useState<CoachChatMessage[]>(
    () => loadStoredCoachMessages() ?? [getWelcomeMessage(profile, lang)],
  );
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [generatingSet, setGeneratingSet] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);

  const [mobileTab, setMobileTab] = useState<'chat' | 'stage'>('chat');
  const [newStageBadge, setNewStageBadge] = useState(false);

  // Live right-pane map & practice state
  const [stageMode, setStageMode] = useState<StageMode>('atlas');
  const [regionId, setRegionId] = useState<string>(() => loadStoredCoachRegion() ?? 'india');
  const [mapData, setMapData] = useState<RegionMapData | null>(null);
  const [loadingMap, setLoadingMap] = useState(false);
  const [selectedAtlasUnitId, setSelectedAtlasUnitId] = useState<string | null>('rj');
  const [shakeKey, setShakeKey] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [session, setSession] = useState<EmbeddedSessionState | null>(null);
  const [liveSeconds, setLiveSeconds] = useState(0);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const consumedPromptRef = useRef<string | null>(null);
  const activeRegion = REGION_BY_ID[regionId] ?? REGION_BY_ID.india;

  const studentContext = useMemo(
    () => formatCoachStudentContext(profile, attempts),
    [profile, attempts],
  );
  const starterPrompts = useMemo(
    () => getCoachStarterPrompts(profile.studentClass, attempts),
    [profile.studentClass, attempts],
  );

  // Load initial SVG map and switch whenever regionId changes
  useEffect(() => {
    let cancelled = false;
    setLoadingMap(true);
    loadRegionMapData(activeRegion.id)
      .then((data) => {
        if (cancelled) return;
        setMapData(data);
        setSelectedAtlasUnitId((prev) =>
          prev && data.units.some((u) => u.id === prev) ? prev : data.units[0]?.id ?? null,
        );
      })
      .catch((err) => {
        console.error('AI Coach failed to load map data:', err);
      })
      .finally(() => {
        if (!cancelled) setLoadingMap(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeRegion.id]);

  // Live elapsed timer for embedded practice sessions
  useEffect(() => {
    if (!session || session.completed || stageMode === 'atlas') return;
    const id = window.setInterval(() => {
      setLiveSeconds(Math.floor((Date.now() - session.startedAtMs) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [session, stageMode]);

  // Auto-scroll chat timeline on new messages & persist conversation locally
  useEffect(() => {
    chatScrollRef.current?.scrollTo({
      top: chatScrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
    saveStoredCoachMessages(messages);
  }, [messages, loading]);

  useEffect(() => {
    saveStoredCoachRegion(regionId);
  }, [regionId]);

  const startEmbeddedSession = async (
    plan: CoachSessionPlan,
    overrideMode?: 'map' | 'mcq',
    autoFocusMobile = false,
  ) => {
    const requestedMode = overrideMode ?? plan.mode;
    const targetRegion = REGION_BY_ID[plan.regionId] ?? REGION_BY_ID.india;
    if (!onTryUnlockRegion(targetRegion.id, targetRegion.name)) {
      return;
    }
    const effectivePlan: CoachSessionPlan = {
      ...plan,
      mode: requestedMode,
      markingScheme: requestedMode === 'mcq' ? plan.markingScheme : 'none',
    };

    setStageError(null);
    setLoadingMap(true);
    setRegionId(targetRegion.id);
    try {
      const data = await loadRegionMapData(targetRegion.id);
      setMapData(data);

      const classLevel: number | 'all' = effectivePlan.examTrack.startsWith('class-')
        ? Number(effectivePlan.examTrack.replace('class-', ''))
        : 'all';
      const validUnitIds = new Set(data.units.map((u) => u.id));
      const buildFallbackForMode = (quizMode: 'map' | 'mcq', seedOffset: number) => {
        const requestedPool =
          effectivePlan.sourceFilter !== 'all' ? NCERT_PYQ_QUESTIONS : ALL_QUESTIONS;

        const primary = buildQuizSessionQuestions({
          region: targetRegion,
          mapData: data,
          mode: quizMode,
          curatedPool: requestedPool,
          desiredCount: effectivePlan.desiredCount,
          subject: effectivePlan.subject,
          topic: effectivePlan.topic,
          classLevel,
          examTrack: effectivePlan.examTrack,
          sourceFilter: effectivePlan.sourceFilter,
          seed: Date.now() + seedOffset,
          skipTinyUnits: targetRegion.id === 'world',
        });

        if (effectivePlan.topic !== 'all') {
          const curatedTopicCount = ALL_QUESTIONS.filter(
            (q) =>
              q.regionId === targetRegion.id &&
              q.mode === quizMode &&
              q.topic === effectivePlan.topic,
          ).length;
          const strictTopicMatches = requestedPool.filter(
            (q) =>
              q.regionId === targetRegion.id &&
              q.mode === quizMode &&
              q.topic === effectivePlan.topic &&
              (effectivePlan.examTrack === 'all' ||
                q.classLevel === classLevel ||
                (q.examTags && q.examTags.some((t) => effectivePlan.examTrack.includes(t)))),
          ).length;

          if (strictTopicMatches < 3 && curatedTopicCount >= 3) {
            return buildQuizSessionQuestions({
              region: targetRegion,
              mapData: data,
              mode: quizMode,
              curatedPool: ALL_QUESTIONS,
              desiredCount: effectivePlan.desiredCount,
              subject: 'all',
              topic: effectivePlan.topic,
              classLevel: 'all',
              examTrack: 'all',
              sourceFilter: 'all',
              curatedOnly: true,
              seed: Date.now() + seedOffset,
              skipTinyUnits: targetRegion.id === 'world',
            });
          }
        }
        return primary;
      };

      // Priority 1: Bespoke AI-generated map questions validated against live SVG unit IDs
      const aiMapQuestions = (effectivePlan.customMapQuestions ?? []).filter(
        (q) => q.regionId === targetRegion.id && validUnitIds.has(q.targetUnitId),
      );
      let mapQuestions: MapQuestion[];
      let mapSource: 'ai' | 'bank';
      if (aiMapQuestions.length > 0) {
        mapQuestions = aiMapQuestions;
        mapSource = 'ai';
      } else if (effectivePlan.studentPrompt || effectivePlan.customFocus) {
        setStageError(
          lang === 'hi'
            ? 'इस विषय के लिए नए प्रश्न नहीं बन सके। कृपया दोबारा पूछें।'
            : 'Could not create questions for this request. Please ask again.',
        );
        return;
      } else {
        mapQuestions = buildFallbackForMode('map', 0) as MapQuestion[];
        mapSource = 'bank';
      }

      // Priority 1: Bespoke AI-generated MCQs -> Priority 2: MCQs derived from bespoke AI map questions -> Priority 3: bank
      const aiMcqQuestions = (effectivePlan.customMcqQuestions ?? []).filter(
        (q) => q.options.length === 4,
      );
      let mcqQuestions: McqQuestion[];
      let mcqSource: 'ai' | 'derived' | 'bank';
      if (aiMcqQuestions.length > 0) {
        mcqQuestions = aiMcqQuestions;
        mcqSource = 'ai';
      } else if (aiMapQuestions.length >= 2) {
        const converted = convertMapPoolToMcqs(aiMapQuestions).map((mcq) => {
          const source = aiMapQuestions.find((q) => mcq.id === `mcq-map-${q.id}`);
          const generated = generatedQuestionHindi({ ...mcq, id: `gen-${mcq.id}` });
          return {
            ...mcq,
            hindi: {
              prompt: generated?.prompt ?? source?.hindi?.prompt,
              hint: source?.hindi?.hint ?? generated?.hint,
              explanation: source?.hindi?.explanation ?? generated?.explanation,
              topic: source?.hindi?.topic ?? generated?.topic,
              options: generated?.options,
            },
          };
        });
        if (converted.length >= 2) {
          mcqQuestions = converted;
          mcqSource = 'derived';
        } else if (effectivePlan.studentPrompt || effectivePlan.customFocus) {
          setStageError(
            lang === 'hi'
              ? 'इस विषय के लिए नए प्रश्न नहीं बन सके। कृपया दोबारा पूछें।'
              : 'Could not create questions for this request. Please ask again.',
          );
          return;
        } else {
          mcqQuestions = buildFallbackForMode('mcq', 17) as McqQuestion[];
          mcqSource = 'bank';
        }
      } else if (effectivePlan.studentPrompt || effectivePlan.customFocus) {
        setStageError(
          lang === 'hi'
            ? 'इस विषय के लिए नए प्रश्न नहीं बन सके। कृपया दोबारा पूछें।'
            : 'Could not create questions for this request. Please ask again.',
        );
        return;
      } else {
        mcqQuestions = buildFallbackForMode('mcq', 17) as McqQuestion[];
        mcqSource = 'bank';
      }

      const finalMode =
        requestedMode === 'map' && mapQuestions.length === 0 && mcqQuestions.length > 0
          ? 'mcq'
          : requestedMode;

      setSession({
        plan: { ...effectivePlan, mode: finalMode },
        region: targetRegion,
        mapQuestions,
        mcqQuestions,
        mapSource,
        mcqSource,
        index: 0,
        attemptsUsed: 0,
        wrongSelections: [],
        resolved: false,
        wasCorrect: false,
        outcomes: [],
        startedAtMs: Date.now(),
        completed: false,
        saved: false,
        elapsedSeconds: 0,
        examMarks: 0,
      });
      setShowHint(false);
      setLiveSeconds(0);
      setStageMode(finalMode === 'map' ? 'map-practice' : 'mcq-practice');
      if (autoFocusMobile) {
        setNewStageBadge(true);
      }
    } catch (err) {
      console.error('Could not launch embedded practice session:', err);
      setStageError('Could not load the interactive map for this session. Please try again.');
    } finally {
      setLoadingMap(false);
    }
  };

  const handleGenerateFreshSet = async (targetMode?: 'map' | 'mcq') => {
    if (!session || generatingSet) return;
    const mode = targetMode ?? (stageMode === 'map-practice' ? 'map' : 'mcq');
    const focus = session.plan.studentPrompt || session.plan.customFocus || session.plan.title;
    const excludePrompts =
      mode === 'map'
        ? session.mapQuestions.map((q) => q.prompt)
        : session.mcqQuestions.map((q) => q.prompt);

    setStageError(null);
    setGeneratingSet(true);
    try {
      const authHeaders = await buildBillingAuthHeaders(user);
      const resp = await fetch('/api/coach/generate-questions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          regionId: session.region.id,
          focus,
          studentPrompt: session.plan.studentPrompt || focus,
          mode,
          count: Math.min(10, Math.max(5, session.plan.desiredCount)),
          examTrack: session.plan.examTrack,
          markingScheme: session.plan.markingScheme,
          excludePrompts,
          language: lang,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as Partial<CoachGenerateQuestionsResponse> & {
        error?: string;
        code?: string;
        usage?: AiUsageStatus;
        aiUsedToday?: number;
        aiDailyLimit?: number;
        dateKey?: string;
        isPremium?: boolean;
      };
      if (data.usage) {
        onUsageUpdate(data.usage);
      }
      if (!resp.ok) {
        if (resp.status === 429 && data.code === 'AI_LIMIT_REACHED') {
          onUsageUpdate({
            dateKey: data.dateKey ?? billing.dateKey,
            aiUsedToday: data.aiUsedToday ?? billing.aiDailyLimit,
            aiDailyLimit: data.aiDailyLimit ?? billing.aiDailyLimit,
            aiRemainingToday: 0,
            isPremium: Boolean(data.isPremium),
          });
          if (!data.isPremium) {
            onOpenUpgrade('ai-limit');
          }
        }
        throw new Error(data.error || 'Could not generate a fresh question set right now.');
      }

      const freshMap = Array.isArray(data.mapQuestions) ? data.mapQuestions : [];
      const freshMcq = Array.isArray(data.mcqQuestions) ? data.mcqQuestions : [];

      if (mode === 'map' && freshMap.length === 0) {
        setStageError(
          `Could not map "${focus}" directly onto ${session.region.name} polygons — try switching to MCQ Drill.`,
        );
        return;
      }
      if (mode === 'mcq' && freshMcq.length === 0) {
        setStageError('Could not generate fresh MCQs right now. Please try again.');
        return;
      }

      setSession((prev) => {
        if (!prev) return prev;
        const nextMap = mode === 'map' ? freshMap : prev.mapQuestions;
        const nextMcq = mode === 'mcq' ? freshMcq : prev.mcqQuestions;
        return {
          ...prev,
          plan: {
            ...prev.plan,
            mode,
            customMapQuestions: nextMap.length > 0 ? nextMap : prev.plan.customMapQuestions,
            customMcqQuestions: nextMcq.length > 0 ? nextMcq : prev.plan.customMcqQuestions,
          },
          mapQuestions: nextMap,
          mcqQuestions: nextMcq,
          mapSource: mode === 'map' ? 'ai' : prev.mapSource,
          mcqSource: mode === 'mcq' ? 'ai' : prev.mcqSource,
          index: 0,
          attemptsUsed: 0,
          wrongSelections: [],
          resolved: false,
          wasCorrect: false,
          outcomes: [],
          startedAtMs: Date.now(),
          completed: false,
          saved: false,
          examMarks: 0,
        };
      });
      setStageMode(mode === 'map' ? 'map-practice' : 'mcq-practice');
      setShowHint(false);
      setLiveSeconds(0);
    } catch (err) {
      setStageError(
        err instanceof Error ? err.message : 'Unable to generate a fresh question set.',
      );
    } finally {
      setGeneratingSet(false);
    }
  };

  const getActiveQuestionContext = (): string | undefined => {
    if (!session || session.completed || stageMode === 'atlas') return undefined;
    if (stageMode === 'map-practice') {
      const q = session.mapQuestions[session.index];
      if (!q) return undefined;
      return `Map Question on ${session.region.name} (${q.topic}): "${q.prompt}" | Correct answer: ${q.targetName}`;
    }
    const q = session.mcqQuestions[session.index];
    if (!q) return undefined;
    const right = q.options.find((o) => o.id === q.correctOptionId)?.text ?? '';
    return `MCQ Question on ${session.region.name} (${q.topic}): "${q.prompt}" | Options: ${q.options.map((o) => o.text).join(', ')} | Correct: ${right}`;
  };

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || loading) return;

    const userMsg: CoachChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLastFailedPrompt(null);
    setStageError(null);
    setLoading(true);

    try {
      const authHeaders = await buildBillingAuthHeaders(user);
      const resp = await fetch('/api/coach', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          messages: nextHistory
            .filter((m) => m.id !== 'welcome-coach' && !m.error)
            .map((m) => ({ role: m.role, content: m.content })),
          activeRegionId: regionId,
          studentContext,
          activeQuestion: getActiveQuestionContext(),
          language: lang,
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as Partial<CoachApiResponse> & {
        error?: string;
        code?: string;
        usage?: AiUsageStatus;
        aiUsedToday?: number;
        aiDailyLimit?: number;
        dateKey?: string;
        isPremium?: boolean;
      };

      if (data.usage) {
        onUsageUpdate(data.usage);
      }

      if (!resp.ok) {
        if (resp.status === 429 && data.code === 'AI_LIMIT_REACHED') {
          onUsageUpdate({
            dateKey: data.dateKey ?? billing.dateKey,
            aiUsedToday: data.aiUsedToday ?? billing.aiDailyLimit,
            aiDailyLimit: data.aiDailyLimit ?? billing.aiDailyLimit,
            aiRemainingToday: 0,
            isPremium: Boolean(data.isPremium),
          });
          if (!data.isPremium) {
            onOpenUpgrade('ai-limit');
          }
        }
        throw new Error(data.error || 'Could not reach the AI Coach right now.');
      }

      const assistantMsg: CoachChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: data.reply || 'Here is your practice plan.',
        conceptCard: data.conceptCard,
        sessionPlan: data.sessionPlan,
        followUps: Array.isArray(data.followUps) ? data.followUps : [],
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (data.sessionPlan) {
        void startEmbeddedSession(data.sessionPlan, data.sessionPlan.mode, true);
      }
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message : 'Something went wrong talking to the AI Coach.';
      setLastFailedPrompt(trimmed);
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: errMsg,
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  // Auto-send contextual prompt when launched from Results, Exam Report, Profile, Explore, or PYQ Bank
  useEffect(() => {
    if (!initialPrompt || loading || consumedPromptRef.current === initialPrompt) return;
    consumedPromptRef.current = initialPrompt;
    setMobileTab('chat');
    onConsumeInitialPrompt?.();
    void sendMessage(initialPrompt);
  }, [initialPrompt, loading]);

  const { localizedQuestions: localizedMapQuestions } = useLocalizedQuestions(
    session?.mapQuestions ?? [],
    lang,
  );
  const { localizedQuestions: localizedMcqQuestions } = useLocalizedQuestions(
    session?.mcqQuestions ?? [],
    lang,
  );
  const currentMapQuestion =
    session && stageMode === 'map-practice' ? localizedMapQuestions[session.index] : undefined;
  const currentMcqQuestion =
    session && stageMode === 'mcq-practice' ? localizedMcqQuestions[session.index] : undefined;
  const activeQuestionsLength =
    session && stageMode === 'map-practice'
      ? session.mapQuestions.length
      : session && stageMode === 'mcq-practice'
        ? session.mcqQuestions.length
        : 0;

  const activeSourceLabel =
    stageMode === 'map-practice'
      ? session?.mapSource === 'ai'
        ? 'Tailored'
        : 'Bank'
      : session?.mcqSource === 'ai'
        ? 'Tailored'
        : session?.mcqSource === 'derived'
          ? 'Tailored'
          : 'Bank';

  const isNegativeMode =
    stageMode === 'mcq-practice' &&
    session?.plan.markingScheme &&
    session.plan.markingScheme !== 'none';
  const activeSchemeCfg = isNegativeMode
    ? MARKING_SCHEMES[session.plan.markingScheme]
    : null;

  const handleLaunchFullScreenForPlan = (plan: CoachSessionPlan) => {
    const r = REGION_BY_ID[plan.regionId] ?? REGION_BY_ID.india;
    const cls = plan.examTrack.startsWith('class-')
      ? Number(plan.examTrack.replace('class-', ''))
      : 'all';
    const isSameLiveSession =
      session &&
      session.region.id === r.id &&
      session.plan.title === plan.title &&
      session.plan.customFocus === plan.customFocus;

    const targetMode: 'map' | 'mcq' = isSameLiveSession && stageMode !== 'atlas'
      ? stageMode === 'map-practice'
        ? 'map'
        : 'mcq'
      : plan.mode;

    const customQuestions: QuizQuestion[] | undefined =
      targetMode === 'map'
        ? isSameLiveSession && session.mapQuestions.length > 0
          ? session.mapQuestions
          : plan.customMapQuestions && plan.customMapQuestions.length > 0
            ? plan.customMapQuestions
            : undefined
        : isSameLiveSession && session.mcqQuestions.length > 0
          ? session.mcqQuestions
          : plan.customMcqQuestions && plan.customMcqQuestions.length > 0
            ? plan.customMcqQuestions
            : plan.customMapQuestions && plan.customMapQuestions.length >= 2
              ? convertMapPoolToMcqs(plan.customMapQuestions)
              : undefined;

    onLaunchFullQuiz({
      region: r,
      mode: targetMode,
      subject: plan.subject,
      topic: plan.topic,
      classLevel: cls,
      examTrack: plan.examTrack,
      sourceFilter: plan.sourceFilter,
      desiredCount: customQuestions ? customQuestions.length : plan.desiredCount,
      markingScheme: targetMode === 'mcq' ? plan.markingScheme : 'none',
      skipTinyUnits: r.id === 'world',
      customQuestions,
      customTitle: customQuestions ? plan.customFocus || plan.title : undefined,
    });
  };

  const handleEmbeddedMapAnswer = (unitId: string) => {
    if (!session || !currentMapQuestion || session.resolved) return;
    if (session.wrongSelections.includes(unitId)) return;

    const nextAttempts = session.attemptsUsed + 1;
    if (unitId === currentMapQuestion.targetUnitId) {
      const pts = calculateQuestionPoints(nextAttempts, true);
      const outcome: QuestionOutcome = {
        questionId: currentMapQuestion.id,
        attemptsUsed: nextAttempts,
        correct: true,
        pointsEarned: pts,
        wrongSelections: session.wrongSelections,
        timedOutOrExhausted: false,
      };
      setSession({
        ...session,
        attemptsUsed: nextAttempts,
        resolved: true,
        wasCorrect: true,
        outcomes: [...session.outcomes, outcome],
      });
      return;
    }

    const nextWrong = [...session.wrongSelections, unitId];
    setShakeKey((k) => k + 1);
    if (nextAttempts >= 3) {
      const outcome: QuestionOutcome = {
        questionId: currentMapQuestion.id,
        attemptsUsed: nextAttempts,
        correct: false,
        pointsEarned: 0,
        wrongSelections: nextWrong,
        timedOutOrExhausted: true,
      };
      setSession({
        ...session,
        attemptsUsed: nextAttempts,
        wrongSelections: nextWrong,
        resolved: true,
        wasCorrect: false,
        outcomes: [...session.outcomes, outcome],
      });
    } else {
      setSession({
        ...session,
        attemptsUsed: nextAttempts,
        wrongSelections: nextWrong,
      });
    }
  };

  const handleEmbeddedMcqAnswer = (optionId: string) => {
    if (!session || !currentMcqQuestion || session.resolved) return;
    if (session.wrongSelections.includes(optionId)) return;

    const nextAttempts = session.attemptsUsed + 1;
    const isRight = optionId === currentMcqQuestion.correctOptionId;

    if (isRight) {
      const pts = isNegativeMode ? 100 : calculateQuestionPoints(nextAttempts, true);
      const marksDelta = activeSchemeCfg ? activeSchemeCfg.correctMarks : 0;
      const outcome: QuestionOutcome = {
        questionId: currentMcqQuestion.id,
        attemptsUsed: nextAttempts,
        correct: true,
        pointsEarned: pts,
        wrongSelections: session.wrongSelections,
        timedOutOrExhausted: false,
      };
      setSession({
        ...session,
        attemptsUsed: nextAttempts,
        resolved: true,
        wasCorrect: true,
        examMarks: Math.round((session.examMarks + marksDelta) * 100) / 100,
        outcomes: [...session.outcomes, outcome],
      });
      return;
    }

    const nextWrong = [...session.wrongSelections, optionId];
    if (isNegativeMode || nextAttempts >= 3) {
      const penalty = activeSchemeCfg ? activeSchemeCfg.wrongPenalty : 0;
      const outcome: QuestionOutcome = {
        questionId: currentMcqQuestion.id,
        attemptsUsed: nextAttempts,
        correct: false,
        pointsEarned: 0,
        wrongSelections: nextWrong,
        timedOutOrExhausted: !isNegativeMode,
      };
      setSession({
        ...session,
        attemptsUsed: nextAttempts,
        wrongSelections: nextWrong,
        resolved: true,
        wasCorrect: false,
        examMarks: Math.round((session.examMarks - penalty) * 100) / 100,
        outcomes: [...session.outcomes, outcome],
      });
    } else {
      setSession({
        ...session,
        attemptsUsed: nextAttempts,
        wrongSelections: nextWrong,
      });
    }
  };

  const handleNextEmbeddedQuestion = () => {
    if (!session) return;
    if (session.index + 1 < activeQuestionsLength) {
      setSession({
        ...session,
        index: session.index + 1,
        attemptsUsed: 0,
        wrongSelections: [],
        resolved: false,
        wasCorrect: false,
      });
      setShowHint(false);
      return;
    }

    const elapsed = Math.max(1, Math.floor((Date.now() - session.startedAtMs) / 1000));
    const summary = computeQuizSummary(session.outcomes);
    const classNum = session.plan.examTrack.startsWith('class-')
      ? Number(session.plan.examTrack.replace('class-', ''))
      : profile.studentClass;

    setSession({
      ...session,
      completed: true,
      elapsedSeconds: elapsed,
      saved: true,
    });

    void onRecordAttempt({
      mode: stageMode === 'map-practice' ? 'map' : 'mcq',
      regionId: session.region.id,
      regionName: session.region.name,
      subject: session.plan.subject === 'all' ? 'All Subjects' : session.plan.subject,
      topic:
        session.plan.topic !== 'all'
          ? session.plan.topic
          : session.plan.customFocus || 'All Topics',
      classLevel: classNum,
      score: summary.score,
      maxScore: summary.maxScore,
      correctCount: summary.correctCount,
      firstTryCount: summary.firstTryCount,
      totalQuestions: summary.totalQuestions,
      accuracy: summary.accuracy,
      timeSeconds: elapsed,
    });
  };

  const handleSwitchStageMode = (nextMode: StageMode) => {
    setStageError(null);
    if (nextMode === 'atlas') {
      setStageMode('atlas');
      return;
    }
    if (session && session.region.id === activeRegion.id) {
      const targetLen =
        nextMode === 'map-practice'
          ? session.mapQuestions.length
          : session.mcqQuestions.length;
      if (targetLen === 0) {
        void handleGenerateFreshSet(nextMode === 'map-practice' ? 'map' : 'mcq');
        return;
      }
      setStageMode(nextMode);
      setSession({
        ...session,
        index: 0,
        attemptsUsed: 0,
        wrongSelections: [],
        resolved: false,
        wasCorrect: false,
        outcomes: [],
        startedAtMs: Date.now(),
        completed: false,
        saved: false,
        examMarks: 0,
      });
      setShowHint(false);
      return;
    }
    void startEmbeddedSession(
      {
        title: `${activeRegion.name} ${nextMode === 'map-practice' ? 'Map' : 'MCQ'} Practice`,
        regionId: activeRegion.id,
        mode: nextMode === 'map-practice' ? 'map' : 'mcq',
        subject: 'all',
        topic: 'all',
        examTrack: 'all',
        sourceFilter: 'all',
        markingScheme: 'none',
        desiredCount: activeRegion.unitCount <= 5 ? Math.max(1, activeRegion.unitCount) : 8,
        reason: `Quick ${activeRegion.name} session`,
      },
      nextMode === 'map-practice' ? 'map' : 'mcq',
    );
  };

  const selectedAtlasUnit =
    mapData?.units.find((u) => u.id === selectedAtlasUnitId) ?? null;
  const selectedAtlasFact = selectedAtlasUnit
    ? getUnitFact(activeRegion.id, selectedAtlasUnit.id, selectedAtlasUnit.name)
    : null;

  const latestAssistantIdx = [...messages]
    .map((m, i) => (m.role === 'assistant' && !m.error ? i : -1))
    .reduce((a, b) => Math.max(a, b), -1);

  return (
    <section className="max-w-[1380px] mx-auto px-3 sm:px-6 py-4 sm:py-5 space-y-3 animate-view-enter">
      {/* Compact top bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-white atlas-panel rounded-lg hover:bg-slate-50 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">{t('nav.regions')}</span>
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-base sm:text-xl font-semibold text-slate-900 flex items-center gap-1.5 sm:gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-sky-700 shrink-0" aria-hidden="true" />
              <span className="truncate">{t('coach.title')}</span>
              <span className="hidden md:inline truncate">
                {lang === 'hi' ? 'और लाइव अभ्यास' : '& Live Practice'}
              </span>
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-500 truncate">
              {t('coach.langNotice')}
            </p>
          </div>
        </div>

        {/* Mobile pane switcher */}
        <div className="flex lg:hidden items-center gap-1 p-1 bg-slate-200/75 rounded-lg">
          <button
            type="button"
            onClick={() => setMobileTab('chat')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              mobileTab === 'chat' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            {lang === 'hi' ? 'कोच' : 'Coach'}
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileTab('stage');
              setNewStageBadge(false);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              mobileTab === 'stage' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" />
            {lang === 'hi' ? 'लाइव मैप' : 'Live Map'}
            {newStageBadge && (
              <span className="w-2 h-2 rounded-full bg-sky-600" aria-label="New session ready" />
            )}
          </button>
        </div>
      </div>

      {/* Main Split-Screen Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch lg:h-[calc(100svh-148px)] lg:min-h-[600px]">
        {/* LEFT PANE: AI Coach Chat */}
        <div
          className={`lg:col-span-5 flex flex-col bg-white atlas-panel rounded-2xl overflow-hidden h-[calc(100svh-185px)] min-h-[480px] lg:h-full ${
            mobileTab === 'chat' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="px-4 py-3 border-b border-slate-200/85 bg-[#f9fbfd] flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900">{t('coach.title')}</p>
              <p className="text-[11px] text-slate-500 truncate">
                NCERT Classes 7–12 · UPSC · SSC · NDA/CDS
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                clearStoredCoachMessages();
                setMessages([getWelcomeMessage(profile, lang)]);
                setLastFailedPrompt(null);
                setStageError(null);
                consumedPromptRef.current = null;
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-md cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              {t('coach.newChat')}
            </button>
          </div>

          {/* Scrollable Timeline */}
          <div
            ref={chatScrollRef}
            className="flex-1 overflow-y-auto atlas-scroll px-4 py-4 space-y-4"
          >
            {messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              return (
                <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} gap-2`}>
                  <div
                    className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                      isUser
                        ? 'bg-sky-700 text-white rounded-br-sm'
                        : msg.error
                          ? 'bg-red-50 text-red-900 border border-red-200 rounded-bl-sm'
                          : 'bg-slate-100/90 text-slate-900 rounded-bl-sm'
                    }`}
                  >
                    {msg.error && (
                      <div className="flex items-center gap-1.5 text-xs font-semibold mb-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        Could not reach AI Coach
                      </div>
                    )}
                    {msg.content}
                    {msg.error && lastFailedPrompt && (
                      <button
                        type="button"
                        onClick={() => void sendMessage(lastFailedPrompt)}
                        className="mt-2 block text-xs font-semibold underline cursor-pointer"
                      >
                        Retry message
                      </button>
                    )}
                  </div>

                  {/* Structured Concept Revision Card */}
                  {msg.conceptCard && (
                    <div className="w-full max-w-[95%] rounded-xl border border-slate-200 bg-[#fbfdff] p-3.5 space-y-2">
                      <p className="text-xs font-semibold text-sky-900 flex items-center gap-1.5">
                        <Lightbulb className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                        {msg.conceptCard.title}
                      </p>
                      <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4 leading-relaxed">
                        {msg.conceptCard.points.map((pt, i) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                      {msg.conceptCard.examTip && (
                        <p className="text-[11px] text-amber-950 bg-amber-50/80 border border-amber-200/80 rounded-lg px-2.5 py-1.5 leading-snug">
                          <span className="font-semibold">Exam Tip: </span>
                          {msg.conceptCard.examTip}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Ready-to-Launch Practice Session Card */}
                  {msg.sessionPlan && (
                    <div className="w-full max-w-[95%] rounded-xl border border-sky-200 bg-sky-50/65 p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900">
                            {msg.sessionPlan.title}
                          </p>
                          <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                            {msg.sessionPlan.reason}
                          </p>
                        </div>
                        <span className="font-mono text-[11px] font-semibold text-sky-800 shrink-0 tabular-nums">
                          {getPlanQuestionCount(msg.sessionPlan)} Qs
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-700">
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                          {REGION_BY_ID[msg.sessionPlan.regionId]?.name ?? 'India'}
                        </span>
                        {msg.sessionPlan.customFocus && (
                          <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 font-medium">
                            {msg.sessionPlan.customFocus}
                          </span>
                        )}
                        {msg.sessionPlan.examTrack !== 'all' && (
                          <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                            {getExamTrackLabel(msg.sessionPlan.examTrack)}
                          </span>
                        )}
                        {msg.sessionPlan.markingScheme !== 'none' && (
                          <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-medium">
                            {MARKING_SCHEMES[msg.sessionPlan.markingScheme].shortLabel}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            void startEmbeddedSession(msg.sessionPlan!, 'map');
                            setMobileTab('stage');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-sky-700 rounded-lg hover:bg-sky-800 cursor-pointer"
                        >
                          <MapIcon className="w-3.5 h-3.5" />
                          Practice on Map
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void startEmbeddedSession(msg.sessionPlan!, 'mcq');
                            setMobileTab('stage');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          <ListChecks className="w-3.5 h-3.5" />
                          Practice MCQs
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLaunchFullScreenForPlan(msg.sessionPlan!)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-sky-800 hover:text-sky-950 cursor-pointer"
                        >
                          <Maximize2 className="w-3 h-3" />
                          Full Screen
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Clickable Follow-Up Chips (latest assistant message only) */}
                  {idx === latestAssistantIdx && msg.followUps && msg.followUps.length > 0 && !loading && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {msg.followUps.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => void sendMessage(chip)}
                          className="text-left px-2.5 py-1 text-[11px] font-medium text-sky-800 bg-white border border-sky-200 rounded-lg hover:bg-sky-50 transition-colors cursor-pointer"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Starter Prompts before student sends first message */}
            {messages.length === 1 && !loading && (
              <div className="space-y-2 pt-2">
                <p className="text-[11px] font-medium text-slate-500">Quick practice ideas:</p>
                <div className="grid grid-cols-1 gap-2">
                  {starterPrompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => void sendMessage(p)}
                      className="text-left px-3 py-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:border-sky-300 hover:bg-sky-50/60 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span>{p}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-slate-500 px-2 py-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-700" />
                Building your tailored map &amp; MCQ session…
              </div>
            )}
          </div>

          {/* Daily AI Quota Meter */}
          <div className="px-3.5 py-2 border-t border-slate-100 bg-slate-50/80 flex items-center justify-between gap-2 text-[11px] shrink-0">
            <span
              className={`font-medium tabular-nums ${
                billing.aiRemainingToday === 0
                  ? 'text-red-700'
                  : billing.aiRemainingToday <= 2 && !billing.isPremium
                    ? 'text-amber-800'
                    : 'text-slate-600'
              }`}
              data-testid="ai-quota-label"
            >
              {billing.aiRemainingToday === 0
                ? t('coach.quotaExhausted', { limit: billing.aiDailyLimit })
                : t('coach.quotaLeft', {
                    remaining: billing.aiRemainingToday,
                    limit: billing.aiDailyLimit,
                  })}
            </span>
            {!billing.isPremium && (
              <button
                type="button"
                onClick={() => onOpenUpgrade('ai-limit')}
                className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:text-sky-900 cursor-pointer shrink-0"
              >
                <Crown className="w-3 h-3 text-amber-600" aria-hidden="true" />
                {t('coach.quotaUpgrade')}
              </button>
            )}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="p-3 border-t border-slate-200 bg-white shrink-0 flex items-end gap-2"
          >
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage(input);
                }
              }}
              placeholder={t('coach.inputPlaceholder')}
              aria-label={t('coach.title')}
              className="flex-1 resize-none max-h-28 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-sky-700 focus:ring-2 focus:ring-sky-700/15"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label={t('coach.send')}
              className="h-10 w-10 rounded-xl bg-sky-700 text-white inline-flex items-center justify-center hover:bg-sky-800 disabled:opacity-45 shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>

        {/* RIGHT PANE: Live Interactive Map & Practice Stage */}
        <div
          className={`lg:col-span-7 flex flex-col bg-white atlas-panel rounded-2xl overflow-hidden h-[calc(100svh-185px)] min-h-[480px] lg:h-full ${
            mobileTab === 'stage' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {/* Stage Toolbar */}
          <div className="px-4 py-2.5 border-b border-slate-200/85 bg-[#f9fbfd] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <select
                aria-label="Choose live map region"
                value={regionId}
                onChange={(e) => {
                  const next = e.target.value;
                  setRegionId(next);
                  setStageMode('atlas');
                  setSession(null);
                  setStageError(null);
                }}
                className="atlas-select h-8 pl-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 max-w-[165px] cursor-pointer"
              >
                <optgroup label="Featured & Global">
                  {QUICK_REGIONS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="States & Union Territories">
                  {OTHER_REGIONS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </optgroup>
              </select>

              <div className="flex items-center gap-0.5 p-0.5 bg-slate-200/75 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => handleSwitchStageMode('atlas')}
                  className={`px-2.5 py-1 rounded-md font-medium cursor-pointer whitespace-nowrap ${
                    stageMode === 'atlas' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Live Atlas
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchStageMode('map-practice')}
                  className={`px-2.5 py-1 rounded-md font-medium cursor-pointer whitespace-nowrap ${
                    stageMode === 'map-practice' ? 'bg-white text-sky-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Map Drill
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchStageMode('mcq-practice')}
                  className={`px-2.5 py-1 rounded-md font-medium cursor-pointer whitespace-nowrap ${
                    stageMode === 'mcq-practice' ? 'bg-white text-sky-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  MCQ Drill
                </button>
              </div>
            </div>

            {session && stageMode !== 'atlas' && (
              <div className="flex items-center gap-2.5 text-xs font-mono text-slate-600 tabular-nums">
                {!session.completed && (
                  <>
                    <span>
                      Q{session.index + 1}/{activeQuestionsLength}
                    </span>
                    <span>{formatElapsedTime(liveSeconds)}</span>
                    {isNegativeMode && (
                      <span className="font-semibold text-sky-800">{session.examMarks} marks</span>
                    )}
                  </>
                )}
                <button
                  type="button"
                  disabled={generatingSet}
                  onClick={() =>
                    void handleGenerateFreshSet(
                      stageMode === 'map-practice' ? 'map' : 'mcq',
                    )
                  }
                  title="Generate a fresh set of questions on this exact topic"
                  className="font-sans inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-sky-800 bg-white border border-sky-200 rounded-md hover:bg-sky-50 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${generatingSet ? 'animate-spin' : ''}`} />
                  New Set
                </button>
              </div>
            )}
          </div>

          {stageError && (
            <div className="mx-4 mt-3 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-950 flex items-center justify-between gap-2 shrink-0">
              <span>{stageError}</span>
              <button
                type="button"
                onClick={() => setStageError(null)}
                className="font-medium underline cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Stage Body */}
          <div className="flex-1 overflow-y-auto atlas-scroll p-4 sm:p-5 flex flex-col gap-4">
            {(loadingMap || generatingSet) && (
              <div className="flex-1 flex flex-col items-center justify-center gap-2 text-sm text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin text-sky-700" />
                {generatingSet
                  ? `Generating fresh tailored questions on "${session?.plan.customFocus || session?.plan.title}"…`
                  : `Loading interactive SVG map for ${activeRegion.name}…`}
              </div>
            )}

            {/* MODE 1: FREE LIVE ATLAS EXPLORER */}
            {!loadingMap && !generatingSet && stageMode === 'atlas' && mapData && (
              <div className="flex flex-col gap-4 flex-1">
                <div>
                  <InteractiveSvgMap
                    mapData={mapData}
                    wrongUnitIds={[]}
                    correctUnitId={null}
                    revealedUnitId={null}
                    isLocked={false}
                    onSelectUnit={(id) => setSelectedAtlasUnitId(id)}
                    shakeKey={0}
                    mode="explore"
                    selectedUnitId={selectedAtlasUnitId}
                    compact
                  />
                </div>

                {selectedAtlasUnit && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/75 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <p className="text-xs font-semibold text-sky-800 flex items-center gap-1.5">
                        <Compass className="w-3.5 h-3.5" />
                        {selectedAtlasUnit.name}
                        {selectedAtlasFact?.capital ? ` · Capital: ${selectedAtlasFact.capital}` : ''}
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                        {selectedAtlasFact?.fact ??
                          `Click any region on the ${activeRegion.name} map or tell the AI Coach to drill you here.`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileTab('chat');
                        void sendMessage(
                          `Teach me high-yield NCERT facts about ${selectedAtlasUnit.name} and start a quick quiz`,
                        );
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-sky-900 bg-white border border-sky-200 rounded-lg hover:bg-sky-50 shrink-0 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-sky-700" />
                      Ask Coach
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* SESSION COMPLETED SUMMARY */}
            {!loadingMap && !generatingSet && session && session.completed && stageMode !== 'atlas' && (
              <div className="flex-1 flex items-center justify-center">
                {(() => {
                  const summary = computeQuizSummary(session.outcomes);
                  return (
                    <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-[#f9fbfd] p-6 space-y-5 text-center">
                      <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                      <div className="space-y-1">
                        <h2 className="text-2xl font-semibold text-slate-900">
                          {session.plan.title} Complete!
                        </h2>
                        <p className="text-xs text-slate-500">
                          Saved to your Progress tracker · {formatElapsedTime(session.elapsedSeconds)}
                        </p>
                      </div>
                      <div className="grid grid-cols-3 gap-3">
                        <div className="p-3 rounded-xl bg-white border border-slate-200">
                          <p className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                            {summary.correctCount}/{summary.totalQuestions}
                          </p>
                          <p className="text-[11px] text-slate-500">Correct</p>
                        </div>
                        <div className="p-3 rounded-xl bg-white border border-slate-200">
                          <p className="font-mono text-xl font-bold text-sky-800 tabular-nums">
                            {summary.accuracy}%
                          </p>
                          <p className="text-[11px] text-slate-500">Accuracy</p>
                        </div>
                        <div className="p-3 rounded-xl bg-white border border-slate-200">
                          <p className="font-mono text-xl font-bold text-emerald-800 tabular-nums">
                            {isNegativeMode ? session.examMarks : summary.score}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {isNegativeMode ? 'Net Marks' : 'Points'}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap justify-center gap-2.5">
                        {summary.correctCount < summary.totalQuestions && (
                          <button
                            type="button"
                            onClick={() => {
                              const sourceQuestions =
                                stageMode === 'map-practice'
                                  ? session.mapQuestions
                                  : session.mcqQuestions;
                              const missedPrompts = sourceQuestions
                                .filter((q) => {
                                  const o = session.outcomes.find((item) => item.questionId === q.id);
                                  return !o || !o.correct;
                                })
                                .map((q) => q.prompt);
                              const prompt = buildMissedQuestionsCoachPrompt(
                                session.region.name,
                                missedPrompts,
                                stageMode === 'map-practice' ? 'map' : 'mcq',
                              );
                              setMobileTab('chat');
                              void sendMessage(prompt);
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-sky-900 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 cursor-pointer"
                          >
                            <Sparkles className="w-3.5 h-3.5 text-sky-700" />
                            Review Mistakes with Coach
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void handleGenerateFreshSet(
                              stageMode === 'map-practice' ? 'map' : 'mcq',
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-700 rounded-lg hover:bg-sky-800 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          New Set on Same Topic
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleSwitchStageMode(
                              stageMode === 'map-practice' ? 'mcq-practice' : 'map-practice',
                            )
                          }
                          className="px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          Switch to {stageMode === 'map-practice' ? 'MCQ Drill' : 'Map Drill'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void startEmbeddedSession(
                              session.plan,
                              stageMode === 'map-practice' ? 'map' : 'mcq',
                            )
                          }
                          className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          Retry Session
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* MODE 2: LIVE EMBEDDED MAP PRACTICE */}
            {!loadingMap && !generatingSet && stageMode === 'map-practice' && mapData && session && !session.completed && currentMapQuestion && (
              <div className="flex flex-col gap-3 flex-1">
                <div className="rounded-xl border border-slate-200 bg-slate-50/75 px-4 py-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono">
                    <span>
                      {session.region.name} · {session.plan.customFocus || currentMapQuestion.topic}
                      {activeSourceLabel === 'Tailored' ? ' · Tailored' : ''}
                    </span>
                    <span>
                      {session.resolved
                        ? session.wasCorrect
                          ? 'Correct!'
                          : `Answer: ${currentMapQuestion.targetName}`
                        : `Attempts left: ${3 - session.attemptsUsed}`}
                    </span>
                  </div>
                  <p className="text-sm sm:text-base font-semibold text-slate-900 leading-snug">
                    {currentMapQuestion.prompt}
                  </p>
                  {showHint && !session.resolved && (
                    <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                      Hint: {currentMapQuestion.hint}
                    </p>
                  )}
                </div>

                <div>
                  <InteractiveSvgMap
                    mapData={mapData}
                    wrongUnitIds={session.wrongSelections}
                    correctUnitId={
                      session.resolved && session.wasCorrect
                        ? currentMapQuestion.targetUnitId
                        : null
                    }
                    revealedUnitId={
                      session.resolved && !session.wasCorrect
                        ? currentMapQuestion.targetUnitId
                        : null
                    }
                    isLocked={session.resolved}
                    onSelectUnit={(unitId) => handleEmbeddedMapAnswer(unitId)}
                    shakeKey={shakeKey}
                    mode="quiz"
                    compact
                  />
                </div>

                <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  {session.resolved ? (
                    <p className="text-xs text-slate-700 leading-relaxed flex-1">
                      <span className={`font-semibold ${session.wasCorrect ? 'text-emerald-700' : 'text-red-700'}`}>
                        {session.wasCorrect ? 'Spot on! ' : `It's ${currentMapQuestion.targetName}. `}
                      </span>
                      {currentMapQuestion.explanation}
                    </p>
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <button
                        type="button"
                        onClick={() => setShowHint(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 cursor-pointer"
                      >
                        <Lightbulb className="w-3.5 h-3.5" />
                        Show Hint
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMobileTab('chat');
                          void sendMessage(`Give me a subtle clue (no spoiler) for: ${currentMapQuestion.prompt}`);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Ask Coach
                      </button>
                    </div>
                  )}

                  {session.resolved && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setMobileTab('chat');
                          void sendMessage(
                            `Explain why ${currentMapQuestion.targetName} is the answer and give me a quick memory trick.`,
                          );
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 cursor-pointer"
                      >
                        Explain
                      </button>
                      <button
                        type="button"
                        onClick={handleNextEmbeddedQuestion}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-sky-700 rounded-lg hover:bg-sky-800 cursor-pointer"
                      >
                        {session.index + 1 < activeQuestionsLength ? 'Next Question' : 'Finish'}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* MODE 3: LIVE EMBEDDED MCQ / EXAM PRACTICE */}
            {!loadingMap && !generatingSet && stageMode === 'mcq-practice' && session && !session.completed && currentMcqQuestion && (
              <div className="flex flex-col justify-between gap-4 flex-1">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 font-mono">
                    <span>
                      {session.region.name} · {session.plan.customFocus || currentMcqQuestion.topic}
                      {activeSourceLabel === 'Tailored' ? ' · Tailored' : ''}
                    </span>
                    <span className={activeSchemeCfg ? 'text-amber-900 font-semibold' : ''}>
                      {activeSchemeCfg
                        ? `${activeSchemeCfg.shortLabel} (+${activeSchemeCfg.correctMarks} / -${activeSchemeCfg.wrongPenalty.toFixed(2)})`
                        : `Attempts left: ${3 - session.attemptsUsed}`}
                    </span>
                  </div>

                  <h2 className="text-lg sm:text-xl font-semibold text-slate-900 leading-snug">
                    {currentMcqQuestion.prompt}
                  </h2>

                  {showHint && !session.resolved && (
                    <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      Hint: {currentMcqQuestion.hint}
                    </p>
                  )}

                  <div className="space-y-2.5">
                    {currentMcqQuestion.options.map((opt, oIdx) => {
                      const isWrong = session.wrongSelections.includes(opt.id);
                      const isRightOption = opt.id === currentMcqQuestion.correctOptionId;
                      const showRight = session.resolved && isRightOption;
                      let cls =
                        'bg-white border-slate-200 text-slate-900 hover:border-sky-400 hover:bg-slate-50';
                      if (showRight) cls = 'bg-emerald-50 border-emerald-600 text-emerald-950 font-medium';
                      else if (isWrong) cls = 'bg-red-50 border-red-400 text-red-900 opacity-85';

                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={session.resolved || isWrong}
                          onClick={() => handleEmbeddedMcqAnswer(opt.id)}
                          className={`w-full text-left px-4 py-3 rounded-xl border flex items-center justify-between gap-3 cursor-pointer disabled:cursor-default transition-colors ${cls}`}
                        >
                          <span className="flex items-center gap-3">
                            <span className="w-7 h-7 rounded-md font-mono text-xs font-semibold bg-slate-100 border border-slate-200 inline-flex items-center justify-center shrink-0">
                              {OPTION_KEYS[oIdx]}
                            </span>
                            <span className="text-sm">{opt.text}</span>
                          </span>
                          {showRight && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                          {isWrong && <XCircle className="w-4 h-4 text-red-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>

                  {session.resolved && (
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-700 leading-relaxed space-y-1">
                      <p className={`font-semibold ${session.wasCorrect ? 'text-emerald-700' : 'text-red-700'}`}>
                        {session.wasCorrect ? 'Correct!' : 'Incorrect — review this NCERT point:'}
                      </p>
                      <p>{currentMcqQuestion.explanation}</p>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {!session.resolved && !isNegativeMode && (
                      <button
                        type="button"
                        onClick={() => setShowHint(true)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 cursor-pointer"
                      >
                        <Lightbulb className="w-3.5 h-3.5" />
                        Hint
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMobileTab('chat');
                        void sendMessage(
                          session.resolved
                            ? `Explain this MCQ clearly with a memory trick: ${currentMcqQuestion.prompt}`
                            : `Give me a subtle NCERT clue (no spoiler) for this MCQ: ${currentMcqQuestion.prompt}`,
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {session.resolved ? 'Explain with Coach' : 'Ask Coach'}
                    </button>
                  </div>

                  {session.resolved && (
                    <button
                      type="button"
                      onClick={handleNextEmbeddedQuestion}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-700 rounded-lg hover:bg-sky-800 cursor-pointer"
                    >
                      {session.index + 1 < activeQuestionsLength ? 'Next Question' : 'Finish & Save'}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
