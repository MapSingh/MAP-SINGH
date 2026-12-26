import 'dotenv/config';
import compression from 'compression';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXAM_TRACKS } from './src/data/exams';
import { loadRegionMapData } from './src/data/mapLoader';
import { TINY_WORLD_UNIT_IDS } from './src/data/regionFacts';
import { REGION_BY_ID, REGIONS, SUBJECTS, type ClassLevel } from './src/data/regions';
import {
  ALL_BANK_TOPICS,
  detectRegionFromText,
  normalizeCoachRegionId,
  sanitizeCoachConceptCard,
  sanitizeCoachMapQuestions,
  sanitizeCoachMcqQuestions,
  sanitizeCoachSessionPlan,
  type MapUnitLite,
} from './src/utils/coachPlanner';
import {
  getServerBillingConfig,
  signEntitlementToken,
  toPublicBillingConfig,
  verifyEntitlementToken,
  verifyFirebaseIdToken,
  verifyRazorpaySignature,
  verifyRazorpayWebhookSignature,
  BillingStore,
  FirebaseAuthError,
  isEligibleStudent,
  type ServerBillingConfig,
  type VerifiedFirebaseUser,
} from './src/utils/serverBilling';
import { getAdminAuth, getAdminFirestore, writeCloudBillingSubscription } from './src/utils/firebaseAdmin';
import {
  BrevoDeliveryError,
  EmailOtpStore,
  MemoryOtpStorage,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  generateOtpCode,
  getBrevoConfig,
  isValidOtpCode,
  normalizeEmail,
  sendBrevoOtpEmail,
  toPublicEmailOtpConfig,
  type OtpChallengeRecord,
  type OtpChallengeStorage,
} from './src/utils/emailOtp';
import { buildQuestionCacheKey } from './src/utils/questionTranslation';
import { generateJsonWithRetry, getAiProvider, isAiConfigured } from './src/utils/aiClient';
import { GeneratedQuestionStore } from './src/utils/generatedQuestionStore';
import type { MapQuestion, McqQuestion } from './src/data/questions';
import { isUsableHindi, questionIsBankReady } from './src/utils/hindiQuality';
import {
  collectBankCandidates,
  mergeBankQuestions,
} from './src/utils/questionBank';
import { ALL_QUESTIONS } from './src/data/questions';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rawPort = Number.parseInt(process.env.PORT ?? '', 10);
const PORT = Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 3000;
const isProd =
  process.env.NODE_ENV === 'production' ||
  process.env.VERCEL === '1' ||
  path.basename(__filename) === 'server.js';

const REGION_CATALOG_TEXT = REGIONS.map((r) => `${r.id} (${r.name})`).join(', ');
const EXAM_CATALOG_TEXT = EXAM_TRACKS.map((t) => `${t.id}: ${t.label}`).join('; ');
const TOPIC_CATALOG_TEXT = ALL_BANK_TOPICS.join(', ');

// In-memory cache of real SVG unit catalogs so map questions always match clickable polygons
const unitCatalogCache = new Map<string, MapUnitLite[]>();

async function getRegionUnits(regionId: string): Promise<MapUnitLite[]> {
  const safeId = REGION_BY_ID[regionId] ? regionId : 'india';
  const cached = unitCatalogCache.get(safeId);
  if (cached) return cached;
  try {
    const mapData = await loadRegionMapData(safeId);
    const filtered =
      safeId === 'world'
        ? mapData.units.filter((u) => !TINY_WORLD_UNIT_IDS.has(u.id))
        : mapData.units;
    const lite: MapUnitLite[] = filtered.map((u) => ({ id: u.id, name: u.name }));
    unitCatalogCache.set(safeId, lite);
    return lite;
  } catch (err) {
    console.error(`[server] Failed to load map units for ${safeId}:`, err);
    return [];
  }
}

function formatUnitsForPrompt(units: MapUnitLite[], maxCount = 190): string {
  return units
    .slice(0, maxCount)
    .map((u) => `${u.id}=${u.name}`)
    .join(', ');
}

const MAP_QUESTION_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    prompt: {
      type: 'string',
      description:
        'Specific question asking the student to click the correct state/district/country on the map. NEVER include the answer unit name in the prompt.',
    },
    hint: {
      type: 'string',
      description: 'Short non-spoiler geographic clue.',
    },
    targetUnitId: {
      type: 'string',
      description: 'EXACT id copied verbatim from the provided SVG unit list.',
    },
    targetName: {
      type: 'string',
      description: 'EXACT display name matching targetUnitId.',
    },
    explanation: {
      type: 'string',
      description: '1-2 concise NCERT/exam factual sentences explaining why this location is right.',
    },
    promptHi: { type: 'string', description: 'The same prompt in clear Devanagari Hindi.' },
    hintHi: { type: 'string', description: 'The same hint in clear Devanagari Hindi.' },
    explanationHi: { type: 'string', description: 'The same explanation in clear Devanagari Hindi.' },
    targetNameHi: { type: 'string', description: 'Hindi display name for the target place.' },
    topic: { type: 'string' },
    subject: { type: 'string', enum: [...SUBJECTS] },
    classLevel: { type: 'integer' },
  },
  required: ['prompt', 'hint', 'targetUnitId', 'targetName', 'explanation', 'promptHi', 'hintHi', 'explanationHi'],
};

const MCQ_QUESTION_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    prompt: {
      type: 'string',
      description: 'Sharp, unambiguous NCERT/UPSC/SSC/NDA style multiple-choice question on the exact requested topic.',
    },
    hint: {
      type: 'string',
      description: 'Short non-spoiler hint.',
    },
    options: {
      type: 'array',
      items: { type: 'string' },
      description: 'Exactly 4 distinct, plausible answer options.',
    },
    correctIndex: {
      type: 'integer',
      description: '0-based index (0, 1, 2, or 3) of the single correct option in options.',
    },
    explanation: {
      type: 'string',
      description: '1-2 concise factual sentences grounded in NCERT/standard exam texts.',
    },
    promptHi: { type: 'string', description: 'The same prompt in clear Devanagari Hindi.' },
    hintHi: { type: 'string', description: 'The same hint in clear Devanagari Hindi.' },
    explanationHi: { type: 'string', description: 'The same explanation in clear Devanagari Hindi.' },
    optionsHi: {
      type: 'array',
      items: { type: 'string' },
      description: 'Hindi text for the 4 options, in the same order as options.',
    },
    topic: { type: 'string' },
    subject: { type: 'string', enum: [...SUBJECTS] },
    classLevel: { type: 'integer' },
  },
  required: ['prompt', 'hint', 'options', 'correctIndex', 'explanation', 'promptHi', 'hintHi', 'explanationHi', 'optionsHi'],
};

const COACH_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description:
        'Concise, accurate teacher-style coaching reply grounded in NCERT Classes 7-12, UPSC, SSC, and NDA/CDS syllabi. 2-5 short sentences or bullet lines (plain text, no markdown tables).',
    },
    conceptCard: {
      type: 'object',
      description:
        'Optional quick-revision card when explaining a geography/history/polity concept or answering a doubt.',
      properties: {
        title: { type: 'string' },
        points: {
          type: 'array',
          items: { type: 'string' },
          description: '3 to 5 crisp, high-yield exam facts.',
        },
        examTip: {
          type: 'string',
          description: 'One sharp mnemonic, map trick, or common exam trap.',
        },
      },
      required: ['title', 'points', 'examTip'],
    },
    sessionPlan: {
      type: 'object',
      description:
        'Include whenever the student wants to practice, drill, revise, test, quiz, or see a region/topic on the live map or MCQs.',
      properties: {
        title: { type: 'string' },
        customFocus: {
          type: 'string',
          description:
            'Short exact label of what the student specifically requested (e.g. "Tropic of Cancer States", "Iron Ore Mines of India", "European Capitals", "West-Flowing Rivers").',
        },
        regionId: {
          type: 'string',
          description: 'Must match a valid regionId from the catalog (e.g. india, world, rajasthan, europe).',
        },
        mode: { type: 'string', enum: ['map', 'mcq'] },
        subject: { type: 'string', enum: ['all', ...SUBJECTS] },
        topic: {
          type: 'string',
          description: 'Closest topic name from catalog or "all".',
        },
        examTrack: {
          type: 'string',
          enum: ['all', ...EXAM_TRACKS.map((t) => t.id)],
        },
        sourceFilter: { type: 'string', enum: ['all', 'ncert', 'pyq'] },
        markingScheme: { type: 'string', enum: ['none', 'upsc', 'ssc'] },
        desiredCount: { type: 'integer' },
        reason: { type: 'string' },
      },
      required: [
        'title',
        'customFocus',
        'regionId',
        'mode',
        'subject',
        'topic',
        'examTrack',
        'sourceFilter',
        'markingScheme',
        'desiredCount',
        'reason',
      ],
    },
    customMapQuestions: {
      type: 'array',
      description:
        'When including sessionPlan and the requested topic can be practiced on the SVG map, generate 5 to 10 bespoke clickable map questions strictly about the student’s EXACT requested topic (no generic filler). Leave empty only if the topic cannot be mapped onto polygons.',
      items: MAP_QUESTION_ITEM_SCHEMA,
    },
    customMcqQuestions: {
      type: 'array',
      description:
        'When including sessionPlan, generate 5 to 10 bespoke 4-option MCQs strictly about the student’s EXACT requested topic (no generic filler). Essential for MCQ/exam mode and conceptual topics.',
      items: MCQ_QUESTION_ITEM_SCHEMA,
    },
    followUps: {
      type: 'array',
      items: { type: 'string' },
      description: '2 or 3 short next prompts the student can click.',
    },
  },
  required: ['reply', 'followUps'],
};

const BESPOKE_QUESTIONS_SCHEMA = {
  type: 'object',
  properties: {
    mapQuestions: {
      type: 'array',
      items: MAP_QUESTION_ITEM_SCHEMA,
      description: 'Bespoke clickable SVG map questions strictly on the requested topic using exact unit IDs.',
    },
    mcqQuestions: {
      type: 'array',
      items: MCQ_QUESTION_ITEM_SCHEMA,
      description: 'Bespoke 4-option MCQs strictly on the requested topic.',
    },
  },
  required: ['mapQuestions', 'mcqQuestions'],
};

function buildSystemInstruction(
  candidateRegionId: string,
  candidateUnits: MapUnitLite[],
  studentContext?: string,
  activeQuestion?: string,
  language: 'en' | 'hi' = 'en',
): string {
  const regionName = REGION_BY_ID[candidateRegionId]?.name ?? 'India';
  const languageDirective =
    language === 'hi'
      ? 'LANGUAGE REQUIREMENT (CRITICAL): The student selected Hindi. Write `reply`, `conceptCard` (title, bullets, examTip), `followUps`, and `sessionPlan.title` in clear, natural Hindi. Keep proper exam acronyms (NCERT, UPSC, SSC, NDA, MCQ) natural. CRITICAL: Keep `targetUnitId` (and `regionId`, `subject`, `examTrack`, `markingScheme`) strictly in exact English/ID form copied verbatim from the SVG list so map click grading continues to work accurately.'
      : 'LANGUAGE: Write `reply`, `conceptCard`, `followUps`, and `sessionPlan.title` in clear, concise English.';
  const parts = [
    languageDirective,
    'You are the MapSingh AI Coach — a specialized Indian Geography, History, Civics, and World Atlas tutor for CBSE Classes 7-12, UPSC Prelims, SSC/State PSC, and NDA/CDS students.',
    'You are NOT a generic chatbot. You directly launch REAL interactive SVG Map Practice sessions and MCQ/Exam Mode tests right inside the student’s split-screen workspace using the bespoke questions you write.',
    'Critical Rules:',
    '1. Whenever the student asks to practice, drill, quiz, revise, test, or focus on ANY study topic, region, class, or exam, ALWAYS populate `sessionPlan` AND write bespoke `customMapQuestions` and/or `customMcqQuestions` strictly matching the student’s EXACT topic — NEVER substitute unrelated generic topics.',
    '   - Examples: "Tropic of Cancer states" -> ONLY the 8 states it crosses (Gujarat, Rajasthan, Madhya Pradesh, Chhattisgarh, Jharkhand, West Bengal, Tripura, Mizoram).',
    '   - "Only iron ore mines" -> ONLY major iron ore mines/belts (Bailadila, Kudremukh, Mayurbhanj/Badampahar, Keonjhar, Bellary-Hospet, Goa, etc.).',
    '   - "West-flowing rivers" -> ONLY west-flowing rivers (Narmada, Tapi, Mahi, Sabarmati, Luni, Periyar, Mandovi, Zuari, etc.).',
    '   - "European capitals" -> set regionId="europe" and ask ONLY European capitals.',
    '   - "ASEAN countries" -> set regionId="asia" (or "world") and ask ONLY ASEAN members.',
    '2. If the student asks for negative marking, exam mode, UPSC Prelims test, or SSC mock test, set `mode: "mcq"` and `markingScheme: "upsc"` (+2/-0.67) or `"ssc"` (+2/-0.50). For map drills ("on the map", "locate", "click"), set `mode: "map"` and `markingScheme: "none"`.',
    '3. Keep every factual claim strictly accurate according to official NCERT textbooks (Contemporary India I & II, India: Physical Environment, India: People & Economy, Fundamentals of Human Geography) and standard atlases.',
    '4. For `customMapQuestions`, EVERY `targetUnitId` MUST be copied verbatim from the clickable SVG unit list below. NEVER write the target state/district/country name in `prompt` or `hint` (no spoilers!).',
    '5. For `customMcqQuestions`, give exactly 4 distinct options and the exact 0-based `correctIndex`.',
    '6. If the topic is purely conceptual/non-map (e.g., Articles of the Constitution, Monsoon mechanism, Five-Year Plans), set `mode: "mcq"`, write strong `customMcqQuestions`, and leave `customMapQuestions` empty (or only map items that genuinely match a polygon).',
    '7. Keep `reply` warm, direct, and concise. Include a `conceptCard` with 3-5 high-yield bullet points and one sharp `examTip` whenever teaching or reviewing mistakes.',
    '8. Never ask the student for an API key. Never talk about JSON or internal tools.',
    '9. Every generated question must be written twice: English in `prompt`, `hint`, `explanation`, and `options`, and the same question in Devanagari Hindi in `promptHi`, `hintHi`, `explanationHi`, and `optionsHi`. The two versions must ask the same thing. Do not reuse a previous question set when the student asks a different topic.',
    `Valid regionIds: ${REGION_CATALOG_TEXT}`,
    `Valid subjects: all, ${SUBJECTS.join(', ')}`,
    `Valid examTracks: all, ${EXAM_CATALOG_TEXT}`,
    `Valid topics: all, ${TOPIC_CATALOG_TEXT}`,
  ];
  if (candidateUnits.length > 0) {
    parts.push(
      `Clickable SVG units for candidate region "${candidateRegionId}" (${regionName}) — copy targetUnitId verbatim:`,
      formatUnitsForPrompt(candidateUnits),
    );
  }
  if (studentContext) {
    parts.push(`Student Profile Context: ${studentContext}`);
  }
  if (activeQuestion) {
    parts.push(`Active Question Student Is Viewing Right Now: ${activeQuestion}`);
  }
  return parts.join('\n');
}

interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
}

function sanitizeMessages(raw: unknown): IncomingMessage[] {
  if (!Array.isArray(raw)) return [];
  const clean: IncomingMessage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const role = obj.role === 'assistant' ? 'assistant' : obj.role === 'user' ? 'user' : null;
    const content = typeof obj.content === 'string' ? obj.content.trim().slice(0, 1200) : '';
    if (role && content) clean.push({ role, content });
  }
  return clean.slice(-14);
}

async function createJsonInteractionWithRetry(
  prompt: string,
  systemInstruction: string,
  schema: Record<string, unknown>,
  maxRetries = 1,
  schemaName = 'mapsingh_json',
) {
  return generateJsonWithRetry({
    prompt,
    systemInstruction,
    schema,
    schemaName,
    maxRetries,
  });
}

async function generateBespokeQuestionsForRegion(params: {
  regionId: string;
  focus: string;
  mode: 'map' | 'mcq' | 'both';
  count: number;
  subject?: string;
  classLevel?: ClassLevel;
  examTrack?: string;
  excludePrompts?: string[];
  language?: 'en' | 'hi';
}): Promise<{
  mapQuestions: ReturnType<typeof sanitizeCoachMapQuestions>;
  mcqQuestions: ReturnType<typeof sanitizeCoachMcqQuestions>;
}> {
  const units = await getRegionUnits(params.regionId);
  const regionName = REGION_BY_ID[params.regionId]?.name ?? params.regionId;
  const targetCount = Math.max(4, Math.min(10, Math.round(params.count || 8)));
  const wantMap = params.mode === 'map' || params.mode === 'both';
  const wantMcq = params.mode === 'mcq' || params.mode === 'both';
  const sysLines = [
    'LANGUAGE: Write `prompt`, `hint`, `explanation`, and `options` in clear English. Write the same question in Devanagari Hindi in `promptHi`, `hintHi`, `explanationHi`, and `optionsHi`. CRITICAL: Keep `targetUnitId` copied strictly verbatim from the SVG unit list below so clickable map grading remains exact.',
    'You generate accurate, exam-grade interactive Geography/History/Polity quiz questions strictly matching the requested topic for NCERT Classes 7-12, UPSC Prelims, SSC, and NDA/CDS.',
    `Target region: "${params.regionId}" (${regionName}).`,
    `Exact topic requested: "${params.focus}".`,
    'Strict Rules:',
    `- Generate ${wantMap ? `${targetCount} mapQuestions` : '0 mapQuestions (empty array)'} and ${wantMcq ? `${targetCount} mcqQuestions` : '0 mcqQuestions (empty array)'}.`,
    '- Every single question must stay strictly on the exact requested topic (no generic filler).',
    '- Do not repeat questions from a different topic. Each prompt in this set must be unique.',
    '- For mapQuestions: copy targetUnitId verbatim from the clickable SVG units list below. Never mention the answer unit name in prompt or hint.',
    '- For mcqQuestions: provide exactly 4 distinct options and the exact 0-based correctIndex (0..3).',
    '- Keep all facts accurate according to NCERT textbooks and standard atlases.',
    units.length > 0
      ? `Clickable SVG units for "${params.regionId}" (${regionName}): ${formatUnitsForPrompt(units)}`
      : 'No SVG units available — return empty mapQuestions.',
  ];
  if (params.examTrack && params.examTrack !== 'all') {
    sysLines.push(`Exam/Class target: ${params.examTrack}.`);
  }

  const promptParts = [`Create a fresh tailored quiz set on: "${params.focus}" for ${regionName}.`];
  if (params.excludePrompts && params.excludePrompts.length > 0) {
    promptParts.push(
      `Avoid repeating these already-asked prompts:\n${params.excludePrompts
        .slice(0, 16)
        .map((p) => `- ${p.slice(0, 140)}`)
        .join('\n')}`,
    );
  }

  const interaction = await createJsonInteractionWithRetry(
    promptParts.join('\n\n'),
    sysLines.join('\n'),
    BESPOKE_QUESTIONS_SCHEMA,
    1,
    'bespoke_questions',
  );
  const rawText = interaction.output_text?.trim();
  if (!rawText) return { mapQuestions: [], mcqQuestions: [] };

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return { mapQuestions: [], mcqQuestions: [] };
  }

  const stamp = `${params.regionId}-${Date.now()}`;
  const mapQuestions = wantMap
    ? sanitizeCoachMapQuestions(parsed.mapQuestions, params.regionId, units, {
        topic: params.focus,
        subject: params.subject,
        classLevel: params.classLevel,
        idPrefix: `ai-map-${stamp}`,
      })
    : [];
  const mcqQuestions = wantMcq
    ? sanitizeCoachMcqQuestions(parsed.mcqQuestions, params.regionId, {
        topic: params.focus,
        subject: params.subject,
        classLevel: params.classLevel,
        idPrefix: `ai-mcq-${stamp}`,
      })
    : [];

  return { mapQuestions, mcqQuestions };
}

function questionNeedsHindi(q: MapQuestion | McqQuestion): boolean {
  return !questionIsBankReady(q);
}

async function fillMissingHindi(
  mapQuestions: MapQuestion[],
  mcqQuestions: McqQuestion[],
): Promise<{ mapQuestions: MapQuestion[]; mcqQuestions: McqQuestion[] }> {
  const missing = [...mapQuestions, ...mcqQuestions].filter(questionNeedsHindi);
  if (missing.length === 0 || !isAiConfigured()) {
    return { mapQuestions, mcqQuestions };
  }

  const items = missing.map((q) => ({
    key: q.id,
    id: q.id,
    prompt: q.prompt,
    hint: q.hint,
    explanation: q.explanation,
    topic: q.topic,
    ...(q.mode === 'map' ? { targetName: q.targetName } : { options: q.options }),
  }));

  try {
    const interaction = await createJsonInteractionWithRetry(
      JSON.stringify({ items }),
      [
        'Translate every quiz question into crisp, natural, exam-accurate Hindi.',
        'Copy each item key and every option id exactly.',
        'Translate prompt, hint, explanation, topic, targetName, and option text into Devanagari Hindi.',
        'Keep NCERT, UPSC, SSC, NDA, and place-name accuracy.',
      ].join('\n'),
      {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                key: { type: 'string' },
                prompt: { type: 'string' },
                hint: { type: 'string' },
                explanation: { type: 'string' },
                topic: { type: 'string' },
                targetName: { type: 'string' },
                options: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: { id: { type: 'string' }, text: { type: 'string' } },
                    required: ['id', 'text'],
                  },
                },
              },
              required: ['key', 'prompt', 'hint', 'explanation'],
            },
          },
        },
        required: ['items'],
      },
      1,
      'store_question_hindi',
    );
    const rawText = interaction.output_text?.trim();
    if (!rawText) return { mapQuestions, mcqQuestions };
    const parsed = JSON.parse(rawText) as { items?: Array<Record<string, unknown>> };
    const byKey = new Map<string, Record<string, unknown>>();
    for (const item of parsed.items ?? []) {
      if (item && typeof item.key === 'string') byKey.set(item.key, item);
    }
    const apply = <T extends MapQuestion | McqQuestion>(q: T): T => {
      const hi = byKey.get(q.id);
      if (!hi || typeof hi.prompt !== 'string' || !isUsableHindi(hi.prompt, q.prompt)) return q;
      if (typeof hi.hint !== 'string' || !isUsableHindi(hi.hint, q.hint)) return q;
      if (typeof hi.explanation !== 'string' || !isUsableHindi(hi.explanation, q.explanation)) return q;
      return {
        ...q,
        hindi: {
          prompt: hi.prompt.trim(),
          hint: hi.hint.trim(),
          explanation: hi.explanation.trim(),
          ...(typeof hi.topic === 'string' ? { topic: hi.topic.trim() } : {}),
          ...(typeof hi.targetName === 'string' && isUsableHindi(hi.targetName, q.mode === 'map' ? q.targetName : undefined)
            ? { targetName: hi.targetName.trim() }
            : {}),
          ...(Array.isArray(hi.options)
            ? {
                options: hi.options
                  .filter((opt): opt is { id: string; text: string } =>
                    Boolean(opt) && typeof opt.id === 'string' && typeof opt.text === 'string' && isUsableHindi(opt.text),
                  )
                  .map((opt) => ({ id: opt.id, text: opt.text.trim() })),
              }
            : {}),
        },
      };
    };
    return {
      mapQuestions: mapQuestions.map(apply),
      mcqQuestions: mcqQuestions.map(apply),
    };
  } catch (err) {
    console.error('[questions] Hindi fill failed:', err instanceof Error ? err.message : err);
    return { mapQuestions, mcqQuestions };
  }
}

async function resolveStoredOrFreshQuestions(params: {
  regionId: string;
  mode: 'map' | 'mcq' | 'both';
  studentPrompt: string;
  customFocus: string;
  examTrack: string;
  count: number;
  classLevel: ClassLevel;
  excludePrompts?: string[];
  seedMap?: MapQuestion[];
  seedMcq?: McqQuestion[];
}): Promise<{ mapQuestions: MapQuestion[]; mcqQuestions: McqQuestion[]; reused: boolean }> {
  const banked = await selectBankQuestionsWithAi(params);
  const wantMap = params.mode === 'map' || params.mode === 'both';
  const wantMcq = params.mode === 'mcq' || params.mode === 'both';
  const mapReady = !wantMap || banked.mapQuestions.length >= params.count;
  const mcqReady = !wantMcq || banked.mcqQuestions.length >= params.count;
  if (mapReady && mcqReady && (banked.mapQuestions.length > 0 || banked.mcqQuestions.length > 0)) {
    return { ...banked, reused: true };
  }

  const focus = params.studentPrompt || params.customFocus;
  const bankMap = banked.mapQuestions;
  const bankMcq = banked.mcqQuestions;
  const neededMapBeforeSeed = wantMap ? Math.max(0, params.count - bankMap.length) : 0;
  const neededMcqBeforeSeed = wantMcq ? Math.max(0, params.count - bankMcq.length) : 0;
  const rawSeedMap = neededMapBeforeSeed > 0 ? (params.seedMap ?? []).slice(0, neededMapBeforeSeed) : [];
  const rawSeedMcq = neededMcqBeforeSeed > 0 ? (params.seedMcq ?? []).slice(0, neededMcqBeforeSeed) : [];
  const seedNeedsHindi =
    rawSeedMap.some((q) => !questionIsBankReady(q)) ||
    rawSeedMcq.some((q) => !questionIsBankReady(q));
  const filledSeed =
    seedNeedsHindi && isAiConfigured()
      ? await fillMissingHindi(rawSeedMap, rawSeedMcq)
      : { mapQuestions: rawSeedMap, mcqQuestions: rawSeedMcq };
  const readySeedMap = wantMap ? filledSeed.mapQuestions.filter(questionIsBankReady) : [];
  const readySeedMcq = wantMcq ? filledSeed.mcqQuestions.filter(questionIsBankReady) : [];
  const bankAndSeedMap = mergeBankQuestions(bankMap, readySeedMap, params.count);
  const bankAndSeedMcq = mergeBankQuestions(bankMcq, readySeedMcq, params.count);

  const missingMap = wantMap ? Math.max(0, params.count - bankAndSeedMap.length) : 0;
  const missingMcq = wantMcq ? Math.max(0, params.count - bankAndSeedMcq.length) : 0;
  let generatedMap: MapQuestion[] = [];
  let generatedMcq: McqQuestion[] = [];
  if ((missingMap > 0 || missingMcq > 0) && isAiConfigured()) {
    const generated = await generateBespokeQuestionsForRegion({
      regionId: params.regionId,
      focus,
      mode: missingMap > 0 && missingMcq > 0 ? 'both' : missingMap > 0 ? 'map' : 'mcq',
      count: Math.max(missingMap, missingMcq, 4),
      classLevel: params.classLevel,
      examTrack: params.examTrack,
      excludePrompts: [
        ...(params.excludePrompts ?? []),
        ...bankAndSeedMap.map((q) => q.prompt),
        ...bankAndSeedMcq.map((q) => q.prompt),
      ],
    });
    const filled = await fillMissingHindi(generated.mapQuestions, generated.mcqQuestions);
    generatedMap = filled.mapQuestions.filter(questionIsBankReady).slice(0, missingMap);
    generatedMcq = filled.mcqQuestions.filter(questionIsBankReady).slice(0, missingMcq);
  }

  const mapQuestions = mergeBankQuestions(bankAndSeedMap, generatedMap, params.count);
  const mcqQuestions = mergeBankQuestions(bankAndSeedMcq, generatedMcq, params.count);

  const existingBankIds = new Set([...bankMap, ...bankMcq].map((q) => q.id));
  const newQuestionsToSave = [...mapQuestions, ...mcqQuestions].filter((q) => !existingBankIds.has(q.id));
  if (newQuestionsToSave.length > 0) {
    await generatedQuestionStore.saveBankQuestions({
      regionId: params.regionId,
      focus,
      examTrack: params.examTrack,
      questions: newQuestionsToSave,
    });
  }

  return {
    mapQuestions,
    mcqQuestions,
    reused: newQuestionsToSave.length === 0 && (bankMap.length > 0 || bankMcq.length > 0),
  };
}

async function selectBankQuestionsWithAi(params: {
  regionId: string;
  mode: 'map' | 'mcq' | 'both';
  studentPrompt: string;
  customFocus: string;
  examTrack: string;
  count: number;
  excludePrompts?: string[];
}): Promise<{ mapQuestions: MapQuestion[]; mcqQuestions: McqQuestion[] }> {
  const focus = params.studentPrompt || params.customFocus;
  const wantMap = params.mode === 'map' || params.mode === 'both';
  const wantMcq = params.mode === 'mcq' || params.mode === 'both';
  const bankRecords = await generatedQuestionStore.listBankQuestions(params.regionId);
  const candidates = [
    ...(wantMap
      ? collectBankCandidates({
          curated: ALL_QUESTIONS,
          generated: bankRecords,
          regionId: params.regionId,
          mode: 'map',
          focus,
          excludePrompts: params.excludePrompts,
        })
      : []),
    ...(wantMcq
      ? collectBankCandidates({
          curated: ALL_QUESTIONS,
          generated: bankRecords,
          regionId: params.regionId,
          mode: 'mcq',
          focus,
          excludePrompts: params.excludePrompts,
        })
      : []),
  ];
  if (candidates.length === 0 || !isAiConfigured()) {
    return { mapQuestions: [], mcqQuestions: [] };
  }

  const catalog = candidates.map((question) => ({
    id: question.id,
    mode: question.mode,
    topic: question.topic,
    classLevel: question.classLevel,
    prompt: question.prompt,
    promptHi: question.hindi?.prompt ?? '',
  }));

  try {
    const interaction = await createJsonInteractionWithRetry(
      JSON.stringify({
        studentRequest: focus,
        examTrack: params.examTrack,
        needed: params.count,
        candidates: catalog,
      }),
      [
        'Understand the student request, including Hindi or English wording.',
        'Select only candidate questions that ask for the same thing the student wants.',
        'Reject a candidate if it is only loosely related, such as a lake question for a rivers request or a dam question for a west-flowing rivers request.',
        'Keep class, place, and subject limits from the student request.',
        'Return matchedIds copied exactly from the candidate ids. Return at most the needed count for each mode.',
      ].join('\n'),
      {
        type: 'object',
        properties: {
          understoodTopic: { type: 'string' },
          matchedIds: { type: 'array', items: { type: 'string' } },
        },
        required: ['understoodTopic', 'matchedIds'],
      },
      1,
      'bank_question_match',
    );
    const rawText = interaction.output_text?.trim();
    if (!rawText) return { mapQuestions: [], mcqQuestions: [] };
    const parsed = JSON.parse(rawText) as { matchedIds?: unknown };
    const matchedIds = new Set(
      Array.isArray(parsed.matchedIds) ? parsed.matchedIds.filter((id): id is string => typeof id === 'string') : [],
    );
    const selected = candidates.filter((question) => matchedIds.has(question.id));
    return {
      mapQuestions: selected.filter((q): q is MapQuestion => q.mode === 'map').slice(0, params.count),
      mcqQuestions: selected.filter((q): q is McqQuestion => q.mode === 'mcq').slice(0, params.count),
    };
  } catch (err) {
    console.error('[questions] AI bank search failed:', err instanceof Error ? err.message : err);
    return { mapQuestions: [], mcqQuestions: [] };
  }
}

function sendAiError(res: Response, err: unknown, label: string) {
  const msg = err instanceof Error ? err.message : 'Unable to reach AI Coach.';
  console.error(`[${label}] AI error:`, msg);
  if (
    msg.includes('API_KEY_INVALID') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('401') ||
    msg.includes('403') ||
    msg.includes('No auth') ||
    msg.includes('User not found')
  ) {
    res.status(502).json({
      error: 'Could not connect to the AI Coach. Please verify the OpenRouter API key.',
    });
    return;
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    res.status(429).json({
      error: 'AI Coach is temporarily busy (rate limit reached). Please wait a few seconds and retry.',
    });
    return;
  }
  res.status(502).json({
    error: 'The AI Coach could not complete your request right now. Please try again.',
  });
}

const billingStore = new BillingStore();
const generatedQuestionStore = new GeneratedQuestionStore();

const fallbackOtpStorage = new MemoryOtpStorage();
const hybridOtpStorage: OtpChallengeStorage = {
  async get(emailHash: string): Promise<OtpChallengeRecord | null> {
    const db = getAdminFirestore();
    if (!db) return fallbackOtpStorage.get(emailHash);
    const snap = await db.doc(`serverEmailOtps/${emailHash}`).get();
    if (!snap.exists) return null;
    const data = snap.data() as Partial<OtpChallengeRecord> | undefined;
    if (!data || typeof data.salt !== 'string') return null;
    return {
      emailHash,
      codeHash: typeof data.codeHash === 'string' ? data.codeHash : '',
      salt: data.salt,
      expiresAtMs: typeof data.expiresAtMs === 'number' ? data.expiresAtMs : 0,
      attempts: typeof data.attempts === 'number' ? data.attempts : 0,
      lastSentAtMs: typeof data.lastSentAtMs === 'number' ? data.lastSentAtMs : 0,
      sendTimestamps: Array.isArray(data.sendTimestamps)
        ? data.sendTimestamps.filter((t): t is number => typeof t === 'number')
        : [],
    };
  },
  async set(emailHash: string, record: OtpChallengeRecord): Promise<void> {
    const db = getAdminFirestore();
    if (!db) {
      await fallbackOtpStorage.set(emailHash, record);
      return;
    }
    await db.doc(`serverEmailOtps/${emailHash}`).set({
      emailHash: record.emailHash,
      codeHash: record.codeHash,
      salt: record.salt,
      expiresAtMs: record.expiresAtMs,
      attempts: record.attempts,
      lastSentAtMs: record.lastSentAtMs,
      sendTimestamps: record.sendTimestamps,
    });
  },
  async delete(emailHash: string): Promise<void> {
    const db = getAdminFirestore();
    if (!db) {
      await fallbackOtpStorage.delete(emailHash);
      return;
    }
    await db.doc(`serverEmailOtps/${emailHash}`).delete();
  },
};
const emailOtpStore = new EmailOtpStore(hybridOtpStorage);

function readFirebasePublicApiKey(): string | null {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
      return typeof parsed.apiKey === 'string' && parsed.apiKey.trim() ? parsed.apiKey.trim() : null;
    }
  } catch {
    // Ignore missing config file
  }
  return process.env.VITE_FIREBASE_API_KEY?.trim() || null;
}

const FIREBASE_PUBLIC_API_KEY = readFirebasePublicApiKey();

function getClientIp(req: Request): string {
  if (process.env.TRUST_PROXY === '1' || process.env.VERCEL === '1') {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) {
      return fwd.split(',')[0].trim().slice(0, 64);
    }
  }
  return (req.socket.remoteAddress || req.ip || 'unknown').slice(0, 64);
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') return null;
  if (!authHeader.toLowerCase().startsWith('bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

async function resolveCallerBilling(
  req: Request,
  cfg: ServerBillingConfig,
): Promise<{
  user: VerifiedFirebaseUser | null;
  isPremium: boolean;
  planExpiresAt: string | null;
  planSource: 'razorpay' | 'admin' | null;
  orderId: string | null;
  subjectKey: string;
  aiDailyLimit: number;
}> {
  const bearer = extractBearerToken(req);
  const ip = getClientIp(req);
  const rawUser = bearer ? await verifyFirebaseIdToken(bearer, FIREBASE_PUBLIC_API_KEY, ip) : null;
  const user = isEligibleStudent(rawUser) ? rawUser : null;

  let isPremium = false;
  let planExpiresAt: string | null = null;
  let planSource: 'razorpay' | 'admin' | null = null;
  let orderId: string | null = null;

  if (user) {
    if (cfg.adminEmails.includes(user.email)) {
      isPremium = true;
      planSource = 'admin';
      orderId = 'admin';
    } else {
      const activeSub = await billingStore.getActiveSubscription(user.uid);
      if (activeSub) {
        isPremium = true;
        planExpiresAt = activeSub.expiresAt;
        planSource = activeSub.source;
        orderId = activeSub.orderId;
      } else {
        const entHeader = req.headers['x-entitlement-token'];
        const entToken = typeof entHeader === 'string' ? entHeader.trim() : null;
        const verifiedEnt = verifyEntitlementToken(entToken, cfg.entitlementSecret, user.uid);
        if (verifiedEnt) {
          isPremium = true;
          planExpiresAt = verifiedEnt.expiresAt;
          planSource = 'razorpay';
          orderId = verifiedEnt.orderId;
        }
      }
    }
  }

  const subjectKey = user ? `uid:${user.uid}` : `ip:${ip}`;
  const aiDailyLimit = isPremium ? cfg.premiumAiDailyLimit : cfg.freeAiDailyLimit;
  return { user, isPremium, planExpiresAt, planSource, orderId, subjectKey, aiDailyLimit };
}

async function resolveCallerOrReject(
  req: Request,
  res: Response,
  cfg: ServerBillingConfig,
): Promise<Awaited<ReturnType<typeof resolveCallerBilling>> | null> {
  try {
    return await resolveCallerBilling(req, cfg);
  } catch (err) {
    if (err instanceof FirebaseAuthError) {
      res.status(err.status).json({ error: err.message, code: 'AUTH_CHECK_FAILED' });
      return null;
    }
    throw err;
  }
}

async function fetchCapturedRazorpayPayment(
  paymentId: string,
  keyId: string,
  keySecret: string,
): Promise<{ orderId: string; amount: number; status: string } | null> {
  const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const resp = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `Basic ${basicAuth}` },
  });
  if (!resp.ok) return null;
  const data = (await resp.json()) as { order_id?: string; amount?: number; status?: string };
  if (typeof data.order_id !== 'string' || typeof data.amount !== 'number' || typeof data.status !== 'string') {
    return null;
  }
  return { orderId: data.order_id, amount: data.amount, status: data.status };
}

const app = express();
const isVercel = process.env.VERCEL === '1';

let initPromise: Promise<void> | null = null;
function ensureServerReady(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      try {
        getServerBillingConfig();
      } catch (err) {
        console.error('[billing] Configuration error:', err instanceof Error ? err.message : err);
      }
      try {
        await billingStore.hydrate();
      } catch (err) {
        console.error('[billing] Failed to hydrate billing store:', err instanceof Error ? err.message : err);
      }
      if (isProd) {
        try {
          await billingStore.assertWritable();
        } catch (err) {
          console.warn('[billing] Persistent billing store is not writable:', err instanceof Error ? err.message : err);
        }
        if (!getAdminFirestore()) {
          console.warn('[billing] FIREBASE_SERVICE_ACCOUNT is missing; Pro documents cannot be written until it is set.');
        }
        if (!isAiConfigured()) {
          console.warn('[ai] OPENROUTER_API_KEY is missing; AI Coach stays unavailable until it is set.');
        }
      }
    })();
  }
  return initPromise;
}

if (process.env.TRUST_PROXY === '1' || isVercel) {
  app.set('trust proxy', 1);
}
app.use(compression());
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (isProd && process.env.ALLOW_IFRAME !== '1') {
    res.setHeader('X-Frame-Options', 'DENY');
  }
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(
  express.json({
    limit: '128kb',
    verify: (req, _res, buf) => {
      (req as Request & { rawBody?: Buffer }).rawBody = buf;
    },
  }),
);
app.use('/api', (_req, _res, next) => {
  ensureServerReady().then(() => next(), next);
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    aiConfigured: isAiConfigured(),
    aiProvider: getAiProvider(),
  });
});

  // Public non-secret Email OTP configuration (Brevo email OTP only)
  app.get('/api/auth/email-otp/config', (_req: Request, res: Response) => {
    const brevoCfg = getBrevoConfig();
    const adminAuthReady = Boolean(getAdminAuth());
    res.json(toPublicEmailOtpConfig(brevoCfg, adminAuthReady));
  });

  const handleEmailOtpSend = async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (!billingStore.checkBurstRateLimit(`otp-send:${ip}`, 10)) {
      res.status(429).json({
        error: 'Too many OTP requests. Please wait a minute and try again.',
        code: 'RATE_LIMITED',
      });
      return;
    }
    const brevoCfg = getBrevoConfig();
    if (!brevoCfg.enabled || !getAdminAuth()) {
      res.status(503).json({
        error: 'Email OTP is not configured on the server yet. Please continue with Google for now.',
        code: 'EMAIL_OTP_UNAVAILABLE',
      });
      return;
    }
    const email = normalizeEmail(req.body?.email);
    if (!email) {
      res.status(400).json({
        error: 'Please enter a valid email address.',
        code: 'INVALID_EMAIL',
      });
      return;
    }
    const lang: 'en' | 'hi' = req.body?.lang === 'hi' ? 'hi' : 'en';
    try {
      let canSend;
      try {
        canSend = await emailOtpStore.checkCanSend(email);
      } catch (storageErr) {
        console.error('[email-otp] Storage read failed:', storageErr instanceof Error ? storageErr.message : storageErr);
        res.status(500).json({
          error: 'Could not prepare the OTP challenge right now. Check server Firestore permissions.',
          code: 'OTP_STORAGE_ERROR',
        });
        return;
      }
      if (!canSend.allowed) {
        const message =
          canSend.reason === 'cooldown'
            ? `Please wait ${canSend.retryAfterSeconds}s before requesting another code.`
            : 'Too many codes requested for this email. Please try again later.';
        res.status(429).json({
          error: message,
          code: canSend.reason === 'cooldown' ? 'OTP_COOLDOWN' : 'OTP_HOURLY_LIMIT',
          retryAfterSeconds: canSend.retryAfterSeconds,
        });
        return;
      }

      const cfg = getServerBillingConfig();
      const code = generateOtpCode();
      try {
        await emailOtpStore.saveChallenge(email, code, cfg.entitlementSecret, canSend.recentSends);
      } catch (storageErr) {
        console.error('[email-otp] Storage write failed:', storageErr instanceof Error ? storageErr.message : storageErr);
        res.status(500).json({
          error: 'Could not save the OTP challenge right now. Check server Firestore permissions.',
          code: 'OTP_STORAGE_ERROR',
        });
        return;
      }
      try {
        const sent = await sendBrevoOtpEmail({ email, code, config: brevoCfg, lang });
        console.log(`[email-otp] Queued via Brevo messageId=${sent.messageId ?? 'unknown'}`);
      } catch (sendErr) {
        await emailOtpStore.clearActiveCode(email).catch(() => undefined);
        if (sendErr instanceof BrevoDeliveryError) {
          console.error(`[email-otp] Brevo delivery error (${sendErr.code}): ${sendErr.message}`);
          res.status(sendErr.status).json({
            error: sendErr.message,
            code: sendErr.code,
          });
          return;
        }
        console.error('[email-otp] Delivery failed:', sendErr instanceof Error ? sendErr.message : sendErr);
        res.status(502).json({
          error: 'Could not send the OTP email right now. Please try again shortly.',
          code: 'EMAIL_SEND_FAILED',
        });
        return;
      }

      res.json({
        ok: true,
        expiresInSeconds: Math.round(OTP_TTL_MS / 1000),
        cooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
      });
    } catch (err) {
      console.error('[email-otp] Send error:', err instanceof Error ? err.message : err);
      res.status(500).json({
        error: 'Unable to send OTP right now. Please try again.',
        code: 'EMAIL_OTP_ERROR',
      });
    }
  };
  app.post('/api/auth/email-otp/send', handleEmailOtpSend);
  app.post('/api/auth/email/send', handleEmailOtpSend);

  const handleEmailOtpVerify = async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (!billingStore.checkBurstRateLimit(`otp-verify:${ip}`, 20)) {
      res.status(429).json({
        error: 'Too many verification attempts. Please wait a minute and try again.',
        code: 'RATE_LIMITED',
      });
      return;
    }
    const adminAuth = getAdminAuth();
    if (!adminAuth) {
      res.status(503).json({
        error: 'Email OTP sign-in is not configured on the server yet.',
        code: 'EMAIL_OTP_UNAVAILABLE',
      });
      return;
    }
    const email = normalizeEmail(req.body?.email);
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!email || !isValidOtpCode(rawCode)) {
      res.status(400).json({
        error: 'Please enter a valid email and 6-digit OTP code.',
        code: 'INVALID_OTP_INPUT',
      });
      return;
    }

    try {
      const cfg = getServerBillingConfig();
      const verification = await emailOtpStore.verifyChallenge(email, rawCode, cfg.entitlementSecret);
      if (verification.status === 'expired') {
        res.status(400).json({
          error: 'This code has expired or was already used. Please request a new OTP.',
          code: 'OTP_EXPIRED',
        });
        return;
      }
      if (verification.status === 'locked') {
        res.status(429).json({
          error: 'Too many wrong attempts. Please request a new OTP.',
          code: 'OTP_LOCKED',
        });
        return;
      }
      if (verification.status === 'invalid') {
        res.status(400).json({
          error: `Incorrect code. ${verification.attemptsRemaining} attempt(s) left.`,
          code: 'OTP_INVALID',
          attemptsRemaining: verification.attemptsRemaining,
        });
        return;
      }

      let uid: string;
      try {
        const existingUser = await adminAuth.getUserByEmail(email);
        if (!existingUser.emailVerified) {
          await adminAuth.updateUser(existingUser.uid, { emailVerified: true });
        }
        uid = existingUser.uid;
      } catch (lookupErr) {
        const errCode =
          typeof lookupErr === 'object' && lookupErr !== null && 'code' in lookupErr
            ? String((lookupErr as { code?: unknown }).code ?? '')
            : '';
        if (errCode !== 'auth/user-not-found') {
          throw lookupErr;
        }
        const fallbackName = email.split('@')[0]?.replace(/[._-]+/g, ' ').trim().slice(0, 60) || 'Student';
        const created = await adminAuth.createUser({
          email,
          emailVerified: true,
          displayName: fallbackName,
        });
        uid = created.uid;
      }

      const customToken = await adminAuth.createCustomToken(uid);
      res.json({ ok: true, customToken, email });
    } catch (err) {
      console.error('[email-otp] Verify error:', err instanceof Error ? err.message : err);
      res.status(500).json({
        error: 'Unable to complete sign-in right now. Please try again.',
        code: 'EMAIL_OTP_VERIFY_ERROR',
      });
    }
  };
  app.post('/api/auth/email-otp/verify', handleEmailOtpVerify);
  app.post('/api/auth/email/verify', handleEmailOtpVerify);

  // Public non-secret billing configuration (never exposes Razorpay secrets)
  app.get('/api/billing/config', (_req: Request, res: Response) => {
    const cfg = getServerBillingConfig();
    res.json(toPublicBillingConfig(cfg));
  });

  app.get('/api/billing/status', async (req: Request, res: Response) => {
    const cfg = getServerBillingConfig();
    const caller = await resolveCallerOrReject(req, res, cfg);
    if (!caller) return;
    if (!caller.user) {
      res.status(401).json({
        error: 'Please sign in with Google to view billing status.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }
    const today = await billingStore.getAiUsageToday(caller.subjectKey);
    const entitlementToken =
      caller.isPremium && caller.planExpiresAt
        ? signEntitlementToken(
            {
              uid: caller.user.uid,
              expiresAt: caller.planExpiresAt,
              orderId: caller.orderId ?? 'admin',
              iat: Date.now(),
            },
            cfg.entitlementSecret,
          )
        : null;
    res.json({
      ...toPublicBillingConfig(cfg),
      isPremium: caller.isPremium,
      planExpiresAt: caller.planExpiresAt,
      planSource: caller.planSource,
      authenticated: true,
      entitlementToken,
      aiUsedToday: today.count,
      aiDailyLimit: caller.aiDailyLimit,
      aiRemainingToday: Math.max(0, caller.aiDailyLimit - today.count),
      dateKey: today.dateKey,
    });
  });

  // Create real Razorpay order (price strictly taken from server PREMIUM_PRICE_INR)
  app.post('/api/payments/razorpay/create-order', async (req: Request, res: Response) => {
    const cfg = getServerBillingConfig();
    const caller = await resolveCallerOrReject(req, res, cfg);
    if (!caller) return;
    if (!caller.user) {
      res.status(401).json({
        error: 'Please sign in with Google before purchasing MapSingh Pro.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }
    if (!cfg.razorpayEnabled || !cfg.razorpayKeyId || !cfg.razorpayKeySecret) {
      res.status(503).json({
        error:
          'Online payments are not configured yet. The site owner needs to add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings > Secrets.',
        code: 'RAZORPAY_NOT_CONFIGURED',
      });
      return;
    }

    const amountPaise = cfg.priceInr * 100;
    const receipt = `aq_${caller.user.uid.slice(0, 12)}_${Date.now().toString(36)}`;
    const basicAuth = Buffer.from(`${cfg.razorpayKeyId}:${cfg.razorpayKeySecret}`).toString('base64');

    try {
      const rpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt,
          notes: {
            uid: caller.user.uid,
            email: caller.user.email,
            plan: cfg.planName,
          },
        }),
      });

      const rpData = (await rpRes.json().catch(() => ({}))) as {
        id?: string;
        amount?: number;
        currency?: string;
        error?: { description?: string };
      };

      if (!rpRes.ok || !rpData.id) {
        console.error('[razorpay/create-order] Failed:', rpRes.status, rpData.error?.description);
        res.status(502).json({
          error: rpData.error?.description || 'Could not start Razorpay checkout right now.',
        });
        return;
      }

      await billingStore.saveOrder({
        orderId: rpData.id,
        uid: caller.user.uid,
        email: caller.user.email,
        amountPaise,
        priceInr: cfg.priceInr,
        currency: 'INR',
        createdAt: new Date().toISOString(),
        status: 'created',
      });

      res.json({
        orderId: rpData.id,
        amount: amountPaise,
        currency: 'INR',
        keyId: cfg.razorpayKeyId,
        priceInr: cfg.priceInr,
        planName: cfg.planName,
        durationDays: cfg.durationDays,
      });
    } catch (err) {
      console.error('[razorpay/create-order] Network error:', err);
      res.status(502).json({ error: 'Unable to reach Razorpay right now. Please try again.' });
    }
  });

  // Verify Razorpay payment signature (timing-safe HMAC-SHA256) and activate Pro
  app.post('/api/payments/razorpay/verify', async (req: Request, res: Response) => {
    const cfg = getServerBillingConfig();
    const caller = await resolveCallerOrReject(req, res, cfg);
    if (!caller) return;
    if (!caller.user) {
      res.status(401).json({
        error: 'Please sign in with Google to verify your payment.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }
    if (!cfg.razorpayEnabled || !cfg.razorpayKeySecret) {
      res.status(503).json({
        error: 'Online payments are not configured on the server.',
        code: 'RAZORPAY_NOT_CONFIGURED',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const orderId = typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id.trim() : '';
    const paymentId =
      typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id.trim() : '';
    const signature =
      typeof body.razorpay_signature === 'string' ? body.razorpay_signature.trim() : '';

    if (!orderId || !paymentId || !signature) {
      res.status(400).json({ error: 'Missing payment verification details.' });
      return;
    }

    if (!/^order_[A-Za-z0-9]+$/.test(orderId) || !/^pay_[A-Za-z0-9]+$/.test(paymentId)) {
      res.status(400).json({ error: 'Invalid payment identifier format.' });
      return;
    }

    let orderPriceInr = cfg.priceInr;
    const existingOrder = await billingStore.getOrder(orderId);
    if (existingOrder) {
      if (existingOrder.uid !== caller.user.uid) {
        res.status(403).json({ error: 'Payment order does not match your account.' });
        return;
      }
      orderPriceInr = existingOrder.priceInr;
    } else if (cfg.razorpayKeyId) {
      // Resilience across container restarts / scale-out: verify order ownership directly with Razorpay
      try {
        const basicAuth = Buffer.from(`${cfg.razorpayKeyId}:${cfg.razorpayKeySecret}`).toString('base64');
        const rpOrderRes = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}`, {
          headers: { Authorization: `Basic ${basicAuth}` },
        });
        if (!rpOrderRes.ok) {
          res.status(403).json({ error: 'Could not verify this payment order with Razorpay.' });
          return;
        }
        const rpOrder = (await rpOrderRes.json()) as {
          amount?: number;
          notes?: { uid?: string };
        };
        if (rpOrder.notes?.uid !== caller.user.uid) {
          res.status(403).json({ error: 'Payment order does not match your account.' });
          return;
        }
        if (typeof rpOrder.amount === 'number' && rpOrder.amount >= 100) {
          orderPriceInr = Math.round(rpOrder.amount / 100);
        }
      } catch (err) {
        console.error('[razorpay/verify] Order lookup failed:', err);
        res.status(502).json({ error: 'Unable to confirm payment order right now. Please retry.' });
        return;
      }
    } else {
      res.status(403).json({ error: 'Payment order does not match your account.' });
      return;
    }

    const valid = verifyRazorpaySignature(orderId, paymentId, signature, cfg.razorpayKeySecret);
    if (!valid) {
      res.status(400).json({ error: 'Payment signature verification failed.' });
      return;
    }

    if (!cfg.razorpayKeyId) {
      res.status(503).json({ error: 'Online payments are not configured on the server.' });
      return;
    }
    try {
      const payment = await fetchCapturedRazorpayPayment(paymentId, cfg.razorpayKeyId, cfg.razorpayKeySecret);
      const expectedPaise = (existingOrder?.amountPaise ?? orderPriceInr * 100);
      if (!payment || payment.status !== 'captured' || payment.orderId !== orderId || payment.amount !== expectedPaise) {
        res.status(400).json({ error: 'Payment is not a captured Razorpay payment for this order.' });
        return;
      }
    } catch (err) {
      console.error('[razorpay/verify] Payment lookup failed:', err);
      res.status(502).json({ error: 'Unable to confirm payment right now. Please retry.' });
      return;
    }

    const already = await billingStore.getProcessedPayment(paymentId);
    if (already && already.uid !== caller.user.uid) {
      res.status(403).json({ error: 'Payment order does not match your account.' });
      return;
    }

    const sub = await billingStore.markOrderPaidAndActivateSubscription({
      orderId,
      paymentId,
      uid: caller.user.uid,
      email: caller.user.email,
      planName: cfg.planName,
      priceInr: orderPriceInr,
      durationDays: cfg.durationDays,
    });

    const entitlementToken = signEntitlementToken(
      {
        uid: sub.uid,
        expiresAt: sub.expiresAt,
        orderId: sub.orderId,
        iat: Date.now(),
      },
      cfg.entitlementSecret,
    );

    let cloudSynced = false;
    try {
      cloudSynced = await writeCloudBillingSubscription({
        uid: sub.uid,
        planName: sub.planName,
        priceInr: sub.priceInr,
        orderId: sub.orderId,
        paymentId: sub.paymentId,
        expiresAt: sub.expiresAt,
        entitlementToken,
      });
      if (!cloudSynced) {
        console.warn('[razorpay/verify] Cloud billing doc sync skipped or failed; returning verified server entitlement.');
      }
    } catch (err) {
      console.error('[razorpay/verify] Failed to write cloud billing doc:', err);
    }

    const today = await billingStore.getAiUsageToday(`uid:${sub.uid}`);
    res.json({
      verified: true,
      cloudSynced,
      isPremium: true,
      planName: sub.planName,
      priceInr: sub.priceInr,
      orderId: sub.orderId,
      paymentId: sub.paymentId,
      planExpiresAt: sub.expiresAt,
      planSource: 'razorpay',
      entitlementToken,
      aiUsedToday: today.count,
      aiDailyLimit: cfg.premiumAiDailyLimit,
      aiRemainingToday: Math.max(0, cfg.premiumAiDailyLimit - today.count),
      dateKey: today.dateKey,
    });
  });

  // Optional Razorpay webhook endpoint (verifies x-razorpay-signature against raw body)
  app.post('/api/payments/razorpay/webhook', async (req: Request, res: Response) => {
    const cfg = getServerBillingConfig();
    if (!cfg.razorpayWebhookSecret) {
      res.status(503).json({ error: 'Webhook secret not configured.' });
      return;
    }
    const sigHeader = req.headers['x-razorpay-signature'];
    const signature = typeof sigHeader === 'string' ? sigHeader : '';
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    if (!rawBody || !verifyRazorpayWebhookSignature(rawBody, signature, cfg.razorpayWebhookSecret)) {
      res.status(400).json({ error: 'Invalid webhook signature.' });
      return;
    }

    const payload = (req.body ?? {}) as {
      event?: string;
      payload?: { payment?: { entity?: { id?: string; order_id?: string; email?: string } } };
    };
    if (payload.event === 'payment.captured' || payload.event === 'order.paid') {
      const entity = payload.payload?.payment?.entity;
      const orderId = entity?.order_id;
      const paymentId = entity?.id;
      if (orderId && paymentId) {
        if (cfg.razorpayKeyId && cfg.razorpayKeySecret) {
          try {
            const payment = await fetchCapturedRazorpayPayment(paymentId, cfg.razorpayKeyId, cfg.razorpayKeySecret);
            if (!payment || payment.status !== 'captured' || payment.orderId !== orderId) {
              res.status(400).json({ error: 'Webhook payment is not captured for this order.' });
              return;
            }
          } catch (err) {
            console.error('[razorpay/webhook] Payment lookup failed:', err);
            res.status(502).json({ error: 'Unable to confirm webhook payment right now.' });
            return;
          }
        }
        const order = await billingStore.getOrder(orderId);
        if (order) {
          const sub = await billingStore.markOrderPaidAndActivateSubscription({
            orderId,
            paymentId,
            uid: order.uid,
            email: order.email || entity?.email || '',
            planName: cfg.planName,
            priceInr: order.priceInr,
            durationDays: cfg.durationDays,
          });
          const entitlementToken = signEntitlementToken(
            { uid: sub.uid, expiresAt: sub.expiresAt, orderId: sub.orderId, iat: Date.now() },
            cfg.entitlementSecret,
          );
          try {
            const wroteCloud = await writeCloudBillingSubscription({
              uid: sub.uid,
              planName: sub.planName,
              priceInr: sub.priceInr,
              orderId: sub.orderId,
              paymentId: sub.paymentId,
              expiresAt: sub.expiresAt,
              entitlementToken,
            });
            if (!wroteCloud) {
              console.warn('[razorpay/webhook] Cloud billing doc sync skipped or failed after saving subscription.');
            }
          } catch (err) {
            console.error('[razorpay/webhook] Failed to write cloud billing doc:', err);
          }
        } else if (cfg.razorpayKeyId && cfg.razorpayKeySecret && /^order_[A-Za-z0-9]+$/.test(orderId)) {
          // Resilience across container restarts: look up order notes.uid from Razorpay
          try {
            const basicAuth = Buffer.from(`${cfg.razorpayKeyId}:${cfg.razorpayKeySecret}`).toString('base64');
            const rpOrderRes = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}`, {
              headers: { Authorization: `Basic ${basicAuth}` },
            });
            if (rpOrderRes.ok) {
              const rpOrder = (await rpOrderRes.json()) as {
                amount?: number;
                notes?: { uid?: string; email?: string };
              };
              const uid = typeof rpOrder.notes?.uid === 'string' ? rpOrder.notes.uid.trim() : '';
              if (uid) {
                const priceInr =
                  typeof rpOrder.amount === 'number' && rpOrder.amount >= 100
                    ? Math.round(rpOrder.amount / 100)
                    : cfg.priceInr;
                const sub = await billingStore.markOrderPaidAndActivateSubscription({
                  orderId,
                  paymentId,
                  uid,
                  email: rpOrder.notes?.email || entity?.email || '',
                  planName: cfg.planName,
                  priceInr,
                  durationDays: cfg.durationDays,
                });
                const entitlementToken = signEntitlementToken(
                  { uid: sub.uid, expiresAt: sub.expiresAt, orderId: sub.orderId, iat: Date.now() },
                  cfg.entitlementSecret,
                );
                try {
                  const wroteCloud = await writeCloudBillingSubscription({
                    uid: sub.uid,
                    planName: sub.planName,
                    priceInr: sub.priceInr,
                    orderId: sub.orderId,
                    paymentId: sub.paymentId,
                    expiresAt: sub.expiresAt,
                    entitlementToken,
                  });
                  if (!wroteCloud) {
                    console.warn('[razorpay/webhook] Cloud billing doc sync skipped or failed after saving subscription.');
                  }
                } catch (err) {
                  console.error('[razorpay/webhook] Failed to write cloud billing doc:', err);
                }
              }
            }
          } catch (err) {
            console.error('[razorpay/webhook] Order lookup failed:', err);
          }
        }
      }
    }
    res.json({ ok: true });
  });

  app.post('/api/coach', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (!billingStore.checkBurstRateLimit(ip, 20)) {
      res.status(429).json({
        error: 'Too many requests in a minute. Please wait a moment and try again.',
        code: 'RATE_LIMIT',
      });
      return;
    }

    const cfg = getServerBillingConfig();
    const caller = await resolveCallerOrReject(req, res, cfg);
    if (!caller) return;
    if (!caller.user) {
      res.status(401).json({
        error: 'Please sign in with Google to use the AI Coach.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }
    if (!isAiConfigured()) {
      res.status(503).json({
        error: 'The AI Coach service is not configured yet. Add OPENROUTER_API_KEY on the server.',
      });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const messages = sanitizeMessages(body.messages);
    if (messages.length === 0 || messages[messages.length - 1].role !== 'user') {
      res.status(400).json({ error: 'Please send a student message for the AI Coach.' });
      return;
    }

    const quota = await billingStore.consumeAiQuota(caller.subjectKey, caller.aiDailyLimit);
    if (!quota.allowed) {
      res.status(429).json({
        error: caller.isPremium
          ? `You have reached today's AI Coach limit (${quota.dailyLimit} prompts). Your quota resets at midnight IST.`
          : `You have used all ${quota.dailyLimit} free AI Coach prompts for today. Upgrade to MapSingh Pro (₹${cfg.priceInr}/month) for ${cfg.premiumAiDailyLimit} daily prompts, all 45 maps, and detailed analytics.`,
        code: 'AI_LIMIT_REACHED',
        aiUsedToday: quota.usedToday,
        aiDailyLimit: quota.dailyLimit,
        aiRemainingToday: 0,
        isPremium: caller.isPremium,
        upgradeAvailable: !caller.isPremium,
        dateKey: quota.dateKey,
      });
      return;
    }

    const usageMeta = {
      dateKey: quota.dateKey,
      aiUsedToday: quota.usedToday,
      aiDailyLimit: quota.dailyLimit,
      aiRemainingToday: quota.remainingToday,
      isPremium: caller.isPremium,
    };

    const latestUserMessage = messages[messages.length - 1].content;
    const activeRegionId =
      typeof body.activeRegionId === 'string' && REGION_BY_ID[body.activeRegionId]
        ? body.activeRegionId
        : 'india';
    const candidateRegionId = detectRegionFromText(latestUserMessage, activeRegionId);
    const candidateUnits = await getRegionUnits(candidateRegionId);

    const studentContext =
      typeof body.studentContext === 'string' ? body.studentContext.trim().slice(0, 500) : undefined;
    const activeQuestion =
      typeof body.activeQuestion === 'string' ? body.activeQuestion.trim().slice(0, 800) : undefined;
    const language: 'en' | 'hi' = body.language === 'hi' ? 'hi' : 'en';

    const transcript = messages
      .map((m) => `${m.role === 'user' ? 'Student' : 'Coach'}: ${m.content}`)
      .join('\n\n');

    try {
      const interaction = await createJsonInteractionWithRetry(
        transcript,
        buildSystemInstruction(candidateRegionId, candidateUnits, studentContext, activeQuestion, language),
        COACH_RESPONSE_SCHEMA,
        1,
        'coach_response',
      );
      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        await billingStore.refundAiQuota(caller.subjectKey, quota.dateKey);
        res.status(502).json({ error: 'The AI Coach returned an empty response. Please try again.' });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        res.json({
          reply: rawText.slice(0, 1200),
          followUps:
            language === 'hi'
              ? ['इसका लाइव मैप क्विज़ शुरू करें', '10 प्रश्नों का MCQ अभ्यास दें']
              : ['Quiz me on this on the live map', 'Start a 10-question MCQ drill'],
          usage: usageMeta,
        });
        return;
      }

      const reply =
        typeof parsed.reply === 'string' && parsed.reply.trim().length > 0
          ? parsed.reply.trim()
          : language === 'hi'
            ? 'आइए इस विषय का अभ्यास तुरंत शुरू करते हैं।'
            : 'Let’s practice this topic together right away.';

      const conceptCard = sanitizeCoachConceptCard(parsed.conceptCard);
      const sessionPlan = sanitizeCoachSessionPlan(parsed.sessionPlan);
      const followUps = Array.isArray(parsed.followUps)
        ? parsed.followUps
            .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
            .map((f) => f.trim().slice(0, 90))
            .slice(0, 3)
        : [];

      if (sessionPlan) {
        const planRegionId = sessionPlan.regionId;
        const planUnits =
          planRegionId === candidateRegionId
            ? candidateUnits
            : await getRegionUnits(planRegionId);
        const focusLabel =
          sessionPlan.customFocus ||
          (sessionPlan.topic !== 'all' ? sessionPlan.topic : sessionPlan.title);
        const classLevel: ClassLevel = sessionPlan.examTrack.startsWith('class-')
          ? (Number(sessionPlan.examTrack.replace('class-', '')) as ClassLevel)
          : 10;
        const stamp = `${planRegionId}-${Date.now()}`;
        const studentPrompt = latestUserMessage.slice(0, 240);

        const seedMap = sanitizeCoachMapQuestions(
          parsed.customMapQuestions,
          planRegionId,
          planUnits,
          {
            topic: focusLabel,
            subject: sessionPlan.subject === 'all' ? 'Geography' : sessionPlan.subject,
            classLevel,
            idPrefix: `ai-map-${stamp}`,
          },
        );
        const seedMcq = sanitizeCoachMcqQuestions(
          parsed.customMcqQuestions,
          planRegionId,
          {
            topic: focusLabel,
            subject: sessionPlan.subject === 'all' ? 'Geography' : sessionPlan.subject,
            classLevel,
            idPrefix: `ai-mcq-${stamp}`,
          },
        );

        const resolved = await resolveStoredOrFreshQuestions({
          regionId: planRegionId,
          mode: 'both',
          studentPrompt,
          customFocus: focusLabel,
          examTrack: sessionPlan.examTrack,
          count: Math.min(10, Math.max(5, sessionPlan.desiredCount)),
          classLevel,
          seedMap,
          seedMcq,
        });

        if (resolved.mapQuestions.length > 0) {
          sessionPlan.customMapQuestions = resolved.mapQuestions;
        }
        if (resolved.mcqQuestions.length > 0) {
          sessionPlan.customMcqQuestions = resolved.mcqQuestions;
        }
        sessionPlan.studentPrompt = studentPrompt;
        if (!sessionPlan.customFocus && focusLabel) {
          sessionPlan.customFocus = focusLabel;
        }
      }

      res.json({
        reply,
        ...(conceptCard ? { conceptCard } : {}),
        ...(sessionPlan ? { sessionPlan } : {}),
        followUps,
        usage: usageMeta,
      });
    } catch (err) {
      await billingStore.refundAiQuota(caller.subjectKey, quota.dateKey);
      sendAiError(res, err, '/api/coach');
    }
  });

  app.post('/api/coach/generate-questions', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (!billingStore.checkBurstRateLimit(ip, 20)) {
      res.status(429).json({
        error: 'Too many requests in a minute. Please wait a moment and try again.',
        code: 'RATE_LIMIT',
      });
      return;
    }

    const cfg = getServerBillingConfig();
    const caller = await resolveCallerOrReject(req, res, cfg);
    if (!caller) return;
    if (!caller.user) {
      res.status(401).json({
        error: 'Please sign in with Google to generate AI questions.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const regionId = normalizeCoachRegionId(body.regionId);
    const focus =
      typeof body.focus === 'string' && body.focus.trim().length >= 2
        ? body.focus.trim().slice(0, 140)
        : '';
    if (!focus) {
      res.status(400).json({ error: 'Please specify a study topic to generate questions for.' });
      return;
    }

    if (!isAiConfigured()) {
      res.status(503).json({
        error: 'The AI Coach service is not configured yet. Add OPENROUTER_API_KEY on the server.',
      });
      return;
    }

    const quota = await billingStore.consumeAiQuota(caller.subjectKey, caller.aiDailyLimit);
    if (!quota.allowed) {
      res.status(429).json({
        error: caller.isPremium
          ? `You have reached today's AI Coach limit (${quota.dailyLimit} prompts). Your quota resets at midnight IST.`
          : `You have used all ${quota.dailyLimit} free AI Coach prompts for today. Upgrade to MapSingh Pro (₹${cfg.priceInr}/month) for ${cfg.premiumAiDailyLimit} daily prompts, all 45 maps, and detailed analytics.`,
        code: 'AI_LIMIT_REACHED',
        aiUsedToday: quota.usedToday,
        aiDailyLimit: quota.dailyLimit,
        aiRemainingToday: 0,
        isPremium: caller.isPremium,
        upgradeAvailable: !caller.isPremium,
        dateKey: quota.dateKey,
      });
      return;
    }

    const mode: 'map' | 'mcq' | 'both' =
      body.mode === 'map' || body.mode === 'mcq' ? body.mode : 'both';
    const rawCount = Number(body.count);
    const count = Number.isFinite(rawCount) ? Math.max(4, Math.min(10, Math.round(rawCount))) : 8;
    const examTrack = typeof body.examTrack === 'string' ? body.examTrack.trim() : 'all';
    const classLevel: ClassLevel = examTrack.startsWith('class-')
      ? (Number(examTrack.replace('class-', '')) as ClassLevel)
      : 10;
    const excludePrompts = Array.isArray(body.excludePrompts)
      ? body.excludePrompts
          .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
          .slice(0, 20)
      : [];

    try {
      const studentPrompt =
        typeof body.studentPrompt === 'string' && body.studentPrompt.trim().length >= 2
          ? body.studentPrompt.trim().slice(0, 240)
          : focus;
      const result = await resolveStoredOrFreshQuestions({
        regionId,
        mode,
        studentPrompt,
        customFocus: focus,
        examTrack,
        count,
        classLevel,
        excludePrompts,
      });
      res.json({
        focus,
        regionId,
        mapQuestions: result.mapQuestions,
        mcqQuestions: result.mcqQuestions,
        reused: result.reused,
        usage: {
          dateKey: quota.dateKey,
          aiUsedToday: quota.usedToday,
          aiDailyLimit: quota.dailyLimit,
          aiRemainingToday: quota.remainingToday,
          isPremium: caller.isPremium,
        },
      });
    } catch (err) {
      await billingStore.refundAiQuota(caller.subjectKey, quota.dateKey);
      sendAiError(res, err, '/api/coach/generate-questions');
    }
  });

  // Persistent platform-wide Hindi question translation cache so each question
  // is translated at most once across all students (does NOT consume AI Coach quota).
  const hiCacheDir = process.env.BILLING_STORE_PATH?.trim()
    ? path.resolve(process.env.BILLING_STORE_PATH.trim())
    : path.resolve(__dirname, '.data');
  const hiCacheFile = path.join(hiCacheDir, 'hi-question-cache.json');
  const hiQuestionCache = new Map<string, Record<string, unknown>>();
  try {
    if (fs.existsSync(hiCacheFile)) {
      const loaded = JSON.parse(fs.readFileSync(hiCacheFile, 'utf8')) as Record<string, Record<string, unknown>>;
      if (loaded && typeof loaded === 'object') {
        for (const [k, v] of Object.entries(loaded)) {
          if (v && typeof v === 'object' && typeof v.prompt === 'string') {
            hiQuestionCache.set(k, v);
          }
        }
      }
    }
  } catch {
    // Ignore unreadable cache file on startup
  }

  let hiCacheFlushTimer: NodeJS.Timeout | null = null;
  function scheduleHiCacheFlush() {
    if (hiCacheFlushTimer) return;
    hiCacheFlushTimer = setTimeout(() => {
      hiCacheFlushTimer = null;
      try {
        fs.mkdirSync(hiCacheDir, { recursive: true });
        const obj: Record<string, Record<string, unknown>> = {};
        for (const [k, v] of hiQuestionCache.entries()) {
          obj[k] = v;
        }
        const tmp = `${hiCacheFile}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(obj), 'utf8');
        fs.renameSync(tmp, hiCacheFile);
      } catch (err) {
        console.error('[translate-cache] Failed to persist cache:', err);
      }
    }, 600);
  }

  const TRANSLATE_QUESTIONS_SCHEMA = {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            key: { type: 'string' },
            prompt: { type: 'string' },
            hint: { type: 'string' },
            explanation: { type: 'string' },
            topic: { type: 'string' },
            sourceLabel: { type: 'string' },
            targetName: { type: 'string' },
            options: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  text: { type: 'string' },
                },
                required: ['id', 'text'],
              },
            },
          },
          required: ['key', 'prompt', 'hint', 'explanation'],
        },
      },
    },
    required: ['items'],
  };

  app.post('/api/translate-questions', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawQuestions = Array.isArray(body.questions) ? body.questions : [];
    const targetLang = body.targetLang === 'hi' ? 'hi' : 'en';

    if (targetLang !== 'hi' || rawQuestions.length === 0) {
      res.json({ translations: {} });
      return;
    }

    const ip = getClientIp(req);
    if (!billingStore.checkBurstRateLimit(ip, 35)) {
      res.status(429).json({
        error: 'Too many translation requests in a minute. Please pause briefly.',
        code: 'RATE_LIMIT',
      });
      return;
    }

    const cfg = getServerBillingConfig();
    const caller = await resolveCallerOrReject(req, res, cfg);
    if (!caller) return;
    if (!caller.user) {
      res.status(401).json({
        error: 'Please sign in with Google to translate quiz questions.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }
    if (!billingStore.checkBurstRateLimit(`tr:${caller.user.uid}`, 20)) {
      res.status(429).json({
        error: 'Too many translation requests in a minute. Please pause briefly.',
        code: 'RATE_LIMIT',
      });
      return;
    }

    const sanitized = rawQuestions
      .slice(0, 25)
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const rec = item as Record<string, unknown>;
        const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 140) : '';
        const prompt = typeof rec.prompt === 'string' ? rec.prompt.trim().slice(0, 700) : '';
        const hint = typeof rec.hint === 'string' ? rec.hint.trim().slice(0, 500) : '';
        const explanation =
          typeof rec.explanation === 'string' ? rec.explanation.trim().slice(0, 900) : '';
        if (!id || !prompt) return null;
        const key = buildQuestionCacheKey({ id, prompt, hint });
        const out: Record<string, unknown> = { key, id, prompt, hint, explanation };
        if (typeof rec.topic === 'string' && rec.topic.trim()) {
          out.topic = rec.topic.trim().slice(0, 120);
        }
        if (typeof rec.sourceLabel === 'string' && rec.sourceLabel.trim()) {
          out.sourceLabel = rec.sourceLabel.trim().slice(0, 100);
        }
        if (typeof rec.targetName === 'string' && rec.targetName.trim()) {
          out.targetName = rec.targetName.trim().slice(0, 120);
        }
        if (Array.isArray(rec.options)) {
          out.options = rec.options
            .slice(0, 6)
            .filter(
              (o): o is { id: string; text: string } =>
                Boolean(o) &&
                typeof (o as { id?: unknown }).id === 'string' &&
                typeof (o as { text?: unknown }).text === 'string',
            )
            .map((o) => ({
              id: o.id.slice(0, 16),
              text: o.text.trim().slice(0, 240),
            }));
        }
        return out;
      })
      .filter((x): x is Record<string, unknown> => x !== null);

    const translations: Record<string, Record<string, unknown>> = {};
    const uncached: Record<string, unknown>[] = [];
    for (const q of sanitized) {
      const k = q.key as string;
      const hit = hiQuestionCache.get(k);
      if (hit) {
        translations[k] = hit;
      } else {
        uncached.push(q);
      }
    }

    if (uncached.length === 0) {
      res.json({ translations, cached: true });
      return;
    }

    const translateLimit = caller.isPremium ? 80 : 30;
    const translateQuota = await billingStore.consumeAiQuota(`tr:${caller.user.uid}`, translateLimit);
    if (!translateQuota.allowed) {
      res.status(429).json({
        error: 'Daily translation limit reached. Cached Hindi questions still work. Try again after midnight IST.',
        code: 'TRANSLATE_LIMIT_REACHED',
      });
      return;
    }

    if (!isAiConfigured()) {
      await billingStore.refundAiQuota(`tr:${caller.user.uid}`, translateQuota.dateKey);
      res.json({ translations, cached: false });
      return;
    }

    try {
      const sys = [
        'You are an expert NCERT Geography, History, and Civics translator for Indian school & competitive exam students.',
        'Translate every provided quiz question into crisp, natural, exam-accurate Hindi (Devanagari script).',
        'STRICT RULES:',
        '- Copy each item `key` and every option `id` EXACTLY verbatim without changing them.',
        '- Translate `prompt`, `hint`, `explanation`, `topic`, `targetName` (if present), and each option `text` (if present) into clear Devanagari Hindi.',
        '- Keep standard acronyms/years/exam codes (NCERT, UPSC, SSC, NDA, PYQ, 1857, km, °N, °E) intact when natural.',
        '- Keep geographical names accurate in standard Hindi (e.g., Rajasthan -> राजस्थान, Panaji -> पणजी, North Goa -> उत्तरी गोवा, Ganga -> गंगा, Tropic of Cancer -> कर्क रेखा).',
        '- Never reveal the answer inside `prompt` or `hint` if it was not already revealed.',
      ].join('\n');

      const interaction = await createJsonInteractionWithRetry(
        JSON.stringify({ items: uncached }),
        sys,
        TRANSLATE_QUESTIONS_SCHEMA,
        1,
        'translate_questions',
      );
      const rawText = interaction.output_text?.trim();
      if (rawText) {
        const parsed = JSON.parse(rawText) as { items?: Array<Record<string, unknown>> };
        const items = Array.isArray(parsed.items) ? parsed.items : [];
        let added = 0;
        const allowedKeys = new Set(uncached.map((u) => u.key as string));
        for (const item of items) {
          if (!item || typeof item !== 'object') continue;
          const k = typeof item.key === 'string' ? item.key.trim() : '';
          const prompt = typeof item.prompt === 'string' ? item.prompt.trim() : '';
          if (!k || !prompt || !allowedKeys.has(k)) continue;
          const clean: Record<string, unknown> = {
            prompt,
            hint: typeof item.hint === 'string' ? item.hint.trim() : '',
            explanation: typeof item.explanation === 'string' ? item.explanation.trim() : '',
          };
          if (typeof item.topic === 'string' && item.topic.trim()) {
            clean.topic = item.topic.trim();
          }
          if (typeof item.sourceLabel === 'string' && item.sourceLabel.trim()) {
            clean.sourceLabel = item.sourceLabel.trim();
          }
          if (typeof item.targetName === 'string' && item.targetName.trim()) {
            clean.targetName = item.targetName.trim();
          }
          if (Array.isArray(item.options)) {
            clean.options = item.options
              .filter(
                (o): o is { id: string; text: string } =>
                  Boolean(o) &&
                  typeof (o as { id?: unknown }).id === 'string' &&
                  typeof (o as { text?: unknown }).text === 'string' &&
                  (o as { text: string }).text.trim().length > 0,
              )
              .map((o) => ({ id: o.id, text: o.text.trim() }));
          }
          hiQuestionCache.set(k, clean);
          translations[k] = clean;
          added += 1;
        }
        if (added > 0) {
          scheduleHiCacheFlush();
        }
      }
      res.json({ translations, cached: false });
    } catch (err) {
      await billingStore.refundAiQuota(`tr:${caller.user.uid}`, translateQuota.dateKey);
      console.error('[/api/translate-questions] Error:', err instanceof Error ? err.message : err);
      res.json({ translations, cached: false });
    }
  });

  const sendLegalPage = (fileName: string) => (_req: Request, res: Response) => {
    const filePath = path.resolve(__dirname, isProd ? 'dist' : 'public', fileName);
    if (fs.existsSync(filePath)) {
      res.sendFile(filePath);
      return;
    }
    res.status(404).send('Page not found.');
  };
  app.get('/privacy', sendLegalPage('privacy.html'));
  app.get('/terms', sendLegalPage('terms.html'));
  app.get('/refund', sendLegalPage('refund.html'));
  app.get('/delete-account', sendLegalPage('delete-account.html'));

  app.get('/.well-known/assetlinks.json', (_req: Request, res: Response) => {
    const filePath = path.resolve(__dirname, isProd ? 'dist' : 'public', '.well-known', 'assetlinks.json');
    if (fs.existsSync(filePath)) {
      res.setHeader('Cache-Control', 'no-cache');
      res.type('application/json').sendFile(filePath);
      return;
    }
    res.status(404).json({ error: 'assetlinks.json not found' });
  });

if (isProd) {
  const distDir = path.resolve(__dirname, 'dist');
  app.use(
    express.static(distDir, {
      setHeaders(res, filePath) {
        const normalized = filePath.replace(/\\/g, '/');
        if (normalized.includes('/assets/') || /\/workbox-[^/]+\.js$/.test(normalized)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          return;
        }
        if (
          normalized.endsWith('/index.html') ||
          normalized.endsWith('/sw.js') ||
          normalized.endsWith('/manifest.webmanifest')
        ) {
          res.setHeader('Cache-Control', 'no-cache');
          return;
        }
        res.setHeader('Cache-Control', 'public, max-age=86400');
      },
    }),
  );
  app.get('*', (_req: Request, res: Response) => {
    const indexFile = path.join(distDir, 'index.html');
    if (fs.existsSync(indexFile)) {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexFile);
    } else {
      res.status(404).send('Build output missing. Run npm run build first.');
    }
  });
}

async function startServer() {
  await ensureServerReady();
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) return next();
        const code = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled */',
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;',
          );
        res.type('application/javascript').send(code);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  }
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MapSingh server listening on http://localhost:${PORT}`);
  });
}

if (!isVercel) {
  startServer().catch((err) => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}

export default app;
