import { EXAM_TRACK_BY_ID, type ExamTrackId } from '../data/exams';
import {
  ALL_QUESTIONS,
  type MapQuestion,
  type McqQuestion,
  type QuizQuestion,
} from '../data/questions';
import {
  REGION_BY_ID,
  REGIONS,
  SUBJECTS,
  type ClassLevel,
  type Subject,
} from '../data/regions';
import type { QuizAttemptRecord, StudentProfile } from '../lib/profileService';
import { computeTopicWeakness, type NegativeMarkingScheme } from './examTools';
import type { SourceFilter } from './quizLogic';
import { containsDevanagari, type TranslatedQuestionFields } from './questionTranslation';
import {
  readMigratedStorageItem,
  removeMigratedStorageItem,
  writeMigratedStorageItem,
} from './browserStorage';

export interface MapUnitLite {
  id: string;
  name: string;
}

export interface CoachConceptCard {
  title: string;
  points: string[];
  examTip: string;
}

export interface CoachSessionPlan {
  title: string;
  regionId: string;
  mode: 'map' | 'mcq';
  subject: string;
  topic: string;
  examTrack: ExamTrackId;
  sourceFilter: SourceFilter;
  markingScheme: NegativeMarkingScheme;
  desiredCount: number;
  reason: string;
  customFocus?: string;
  studentPrompt?: string;
  customMapQuestions?: MapQuestion[];
  customMcqQuestions?: McqQuestion[];
}

export interface CoachChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  conceptCard?: CoachConceptCard;
  sessionPlan?: CoachSessionPlan;
  followUps?: string[];
  error?: boolean;
}

export interface CoachApiResponse {
  reply: string;
  conceptCard?: CoachConceptCard;
  sessionPlan?: CoachSessionPlan;
  followUps: string[];
}

export interface CoachGenerateQuestionsResponse {
  focus: string;
  regionId: string;
  mapQuestions: MapQuestion[];
  mcqQuestions: McqQuestion[];
}

export const ALL_BANK_TOPICS: string[] = Array.from(
  new Set([
    ...ALL_QUESTIONS.map((q) => q.topic),
    'States & Capitals',
    'District Locations',
    'Countries & Locations',
  ]),
).sort();

const TOPIC_KEYWORD_ALIASES: Array<{ keywords: string[]; canonical: string }> = [
  { keywords: ['dam', 'reservoir', 'multipurpose', 'irrigation', 'hydro'], canonical: 'Dams & Water Projects' },
  { keywords: ['river', 'tributar', 'drainage', 'estuar', 'delta'], canonical: 'Rivers & Lakes' },
  { keywords: ['lake', 'wetland', 'ramsar', 'lagoon'], canonical: 'Lakes & Ramsar Wetlands' },
  { keywords: ['mine', 'mineral', 'iron ore', 'coal', 'bauxite', 'copper', 'mica', 'manganese'], canonical: 'Mines & Minerals' },
  { keywords: ['energy', 'nuclear', 'thermal', 'power plant', 'oil field', 'petroleum'], canonical: 'Energy & Power Plants' },
  { keywords: ['port', 'waterway', 'steel', 'shipping', 'harbour', 'harbor', 'rail'], canonical: 'Ports, Waterways & Steel' },
  { keywords: ['park', 'sanctuar', 'biosphere', 'tiger', 'wildlife', 'reserve'], canonical: 'National Parks & Sanctuaries' },
  { keywords: ['mountain', 'pass', 'plateau', 'peak', 'range', 'ghat', 'himalay'], canonical: 'Mountains, Passes & Plateaus' },
  { keywords: ['soil', 'crop', 'agricult', 'kharif', 'rabi', 'wheat', 'rice', 'cotton', 'tea', 'coffee'], canonical: 'Agriculture & Soil' },
  { keywords: ['strait', 'canal', 'border', 'channel', 'coast', 'boundary', 'isthmus'], canonical: 'Borders, Straits & Coasts' },
  { keywords: ['freedom', 'inc', 'gandhi', 'satyagraha', 'congress', '1857', 'revolt', 'nationalism'], canonical: 'Freedom Movement' },
  { keywords: ['fort', 'heritage', 'unesco', 'monument', 'temple', 'cave'], canonical: 'Forts & Heritage' },
  { keywords: ['ancient', 'medieval', 'harappa', 'indus', 'maurya', 'ashoka', 'dynasty', 'edict'], canonical: 'Ancient & Medieval Sites' },
  { keywords: ['institution', 'article', 'polity', 'constitution', 'parliament', 'supreme court', 'civics'], canonical: 'Key Institutions' },
  { keywords: ['tribe', 'culture', 'dance', 'festival', 'art', 'census', 'population'], canonical: 'Tribes, Art & Culture' },
  { keywords: ['industry', 'corridor', 'software', 'textile', 'silicon', 'ruhr'], canonical: 'Industry & Trade Hubs' },
  { keywords: ['capital', 'headquarter', 'state capital'], canonical: 'States & Capitals' },
];

const UNIT_NAME_ALIASES: Record<string, string[]> = {
  odisha: ['orissa', 'od', 'or'],
  chhattisgarh: ['chattisgarh', 'cg', 'ct'],
  uttarakhand: ['uttaranchal', 'uk', 'ut'],
  telangana: ['tg', 'ts'],
  'jammu and kashmir': ['j&k', 'jk', 'jammu & kashmir'],
  'andaman and nicobar islands': ['andaman & nicobar', 'andaman and nicobar', 'an'],
  'dadra and nagar haveli and daman and diu': ['daman and diu', 'dadra and nagar haveli', 'dn', 'dd'],
  puducherry: ['pondicherry', 'py'],
  'delhi': ['nct of delhi', 'new delhi', 'dl'],
  'united states': ['usa', 'us', 'united states of america', 'america'],
  'united kingdom': ['uk', 'gb', 'great britain', 'britain'],
  'united arab emirates': ['uae', 'ae'],
  'russian federation': ['russia', 'ru'],
  'iran': ['islamic republic of iran', 'ir'],
  'south korea': ['republic of korea', 'korea, republic of', 'kr'],
  'north korea': ['dprk', 'kp'],
  'vietnam': ['viet nam', 'vn'],
  'turkey': ['turkiye', 'türkiye', 'tr'],
  'czech republic': ['czechia', 'cz'],
  'myanmar': ['burma', 'mm'],
  'sri lanka': ['ceylon', 'lk'],
  'democratic republic of the congo': ['drc', 'dr congo', 'zaire', 'cd'],
  'republic of the congo': ['congo', 'cg'],
  'ivory coast': ["cote d'ivoire", 'côte d’ivoire', 'ci'],
  'eswatini': ['swaziland', 'sz'],
  'north macedonia': ['macedonia', 'mk'],
  'tanzania': ['united republic of tanzania', 'tz'],
  'venezuela': ['bolivarian republic of venezuela', 've'],
  'bolivia': ['plurinational state of bolivia', 'bo'],
  'syria': ['syrian arab republic', 'sy'],
  'laos': ["lao people's democratic republic", 'la'],
  'egypt': ['arab republic of egypt', 'eg'],
};

const STATE_ABBR_REGION_MAP: Array<{ pattern: RegExp; regionId: string }> = [
  { pattern: /\bj\s*&\s*k\b|\bjammu\b/i, regionId: 'jammu-and-kashmir' },
  { pattern: /\bu\.?p\.?\b/i, regionId: 'uttar-pradesh' },
  { pattern: /\bm\.?p\.?\b/i, regionId: 'madhya-pradesh' },
  { pattern: /\bh\.?p\.?\b/i, regionId: 'himachal-pradesh' },
  { pattern: /\bw\.?b\.?\b/i, regionId: 'west-bengal' },
  { pattern: /\bt\.?n\.?\b/i, regionId: 'tamil-nadu' },
  { pattern: /\ba\.?p\.?\b/i, regionId: 'andhra-pradesh' },
  { pattern: /\beuropean\b|\beu\b|\bnato\b|\bmediterranean\b|\bbalkan\b|\bscandinav/i, regionId: 'europe' },
  { pattern: /\bafrican\b|\bsahara\b|\bsahel\b|\bhorn of africa\b|\bnile\b/i, regionId: 'africa' },
  { pattern: /\basean\b|\bsoutheast asia\b|\beast asia\b|\bcentral asia\b|\bmiddle east\b|\bwest asia\b/i, regionId: 'asia' },
  { pattern: /\bamazon\b|\bandes\b|\blatin america\b|\bmercosur\b/i, regionId: 'south-america' },
  { pattern: /\brockies\b|\bgreat lakes\b|\bcaribbean\b|\busa\b|\bcanada\b|\bmexico\b/i, regionId: 'north-america' },
  { pattern: /\baustralia\b|\bnew zealand\b|\bpacific islands\b|\bpolynesia\b/i, regionId: 'oceania' },
  { pattern: /\bworld map\b|\bglobal\b|\bstrait\b|\bcanal\b|\bopec\b|\bg7\b|\bg20\b|\bbri\b|\btropic of capricorn\b|\bequator\b/i, regionId: 'world' },
  { pattern: /\btropic of cancer\b|\bindian\b|\bncert\b|\bhimalay|\bwestern ghats\b|\beastern ghats\b|\bdeccan\b|\bganga\b|\bpeninsular\b|\bharappa|\bindus valley\b|\bsaarc\b|\bupsc\b|\bssc\b|\bnda\b|\bcds\b/i, regionId: 'india' },
];

const KEYWORD_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'only', 'about',
  'give', 'want', 'need', 'please', 'help', 'show', 'list', 'quiz', 'drill',
  'practice', 'session', 'test', 'exam', 'mode', 'map', 'mcq', 'mcqs', 'question',
  'questions', 'study', 'learn', 'revise', 'focus', 'focused', 'topic', 'chapter',
  'class', 'india', 'indian', 'world', 'global', 'state', 'states', 'district',
  'districts', 'country', 'countries', 'live', 'interactive', 'make', 'create',
  'start', 'launch', 'ask', 'some', 'more', 'all', 'ncert', 'pyq', 'pyqs', 'prelims',
  'through', 'which', 'what', 'where', 'pass', 'passes', 'passing',
]);

function normalizeAlphaNum(text: string): string {
  return text
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function resolveUnitIdFromList(
  rawId: unknown,
  rawName: unknown,
  units: MapUnitLite[],
): MapUnitLite | null {
  if (!units || units.length === 0) return null;

  const idStr = typeof rawId === 'string' ? rawId.trim().toLowerCase() : '';
  const nameStr = typeof rawName === 'string' ? rawName.trim() : '';

  if (idStr) {
    const exactId = units.find((u) => u.id.toLowerCase() === idStr);
    if (exactId) return exactId;
  }

  if (nameStr) {
    const lowerName = nameStr.toLowerCase();
    const exactName = units.find((u) => u.name.toLowerCase() === lowerName);
    if (exactName) return exactName;

    const normName = normalizeAlphaNum(nameStr);
    const normMatch = units.find((u) => normalizeAlphaNum(u.name) === normName);
    if (normMatch) return normMatch;

    // Check known historical/short aliases (Odisha/Orissa, USA/United States, etc.)
    for (const [canonical, aliases] of Object.entries(UNIT_NAME_ALIASES)) {
      const candidateSet = [canonical, ...aliases];
      if (candidateSet.some((a) => normalizeAlphaNum(a) === normName || a === idStr)) {
        const matched = units.find((u) => {
          const uNorm = normalizeAlphaNum(u.name);
          const uId = u.id.toLowerCase();
          return (
            candidateSet.some((a) => normalizeAlphaNum(a) === uNorm || a === uId)
          );
        });
        if (matched) return matched;
      }
    }

    // Safe unique substring match (avoid short accidental matches)
    if (normName.length >= 4) {
      const subMatches = units.filter((u) => {
        const uNorm = normalizeAlphaNum(u.name);
        return uNorm.includes(normName) || (uNorm.length >= 4 && normName.includes(uNorm));
      });
      if (subMatches.length === 1) return subMatches[0];
    }
  }

  // Try matching rawId via aliases (e.g. AI sent "cg" for "ct" or "or" for "od")
  if (idStr) {
    for (const [canonical, aliases] of Object.entries(UNIT_NAME_ALIASES)) {
      const candidateSet = [canonical, ...aliases];
      if (candidateSet.includes(idStr)) {
        const matched = units.find((u) => {
          const uNorm = normalizeAlphaNum(u.name);
          const uId = u.id.toLowerCase();
          return candidateSet.some((a) => normalizeAlphaNum(a) === uNorm || a === uId);
        });
        if (matched) return matched;
      }
    }
  }

  return null;
}

function clampClassLevel(raw: unknown, fallback: ClassLevel = 10): ClassLevel {
  const n = Math.round(Number(raw));
  if (n >= 7 && n <= 12) return n as ClassLevel;
  return fallback;
}

function normalizeSubject(raw: unknown, fallback: Subject = 'Geography'): Subject {
  if (typeof raw !== 'string') return fallback;
  const hit = SUBJECTS.find((s) => s.toLowerCase() === raw.trim().toLowerCase());
  return hit ?? fallback;
}

export function sanitizeCoachMapQuestions(
  raw: unknown,
  regionId: string,
  units: MapUnitLite[],
  defaults?: { topic?: string; subject?: string; classLevel?: ClassLevel; idPrefix?: string },
): MapQuestion[] {
  if (!Array.isArray(raw) || units.length === 0) return [];
  const defaultSubject = normalizeSubject(defaults?.subject, 'Geography');
  const defaultClass = defaults?.classLevel ?? 10;
  const defaultTopic = defaults?.topic?.trim() || 'Tailored Drill';
  const idPrefix = defaults?.idPrefix || `ai-map-${Date.now()}`;

  const out: MapQuestion[] = [];
  const seenPrompts = new Set<string>();
  const seenUnitPrompts = new Set<string>();

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;

    const prompt = typeof obj.prompt === 'string' ? obj.prompt.trim().slice(0, 260) : '';
    if (prompt.length < 8) continue;

    const unit = resolveUnitIdFromList(obj.targetUnitId, obj.targetName, units);
    if (!unit) continue;

    const promptKey = prompt.toLowerCase();
    const unitPromptKey = `${unit.id}::${promptKey}`;
    if (seenPrompts.has(promptKey) || seenUnitPrompts.has(unitPromptKey)) continue;
    seenPrompts.add(promptKey);
    seenUnitPrompts.add(unitPromptKey);

    const hint =
      typeof obj.hint === 'string' && obj.hint.trim().length > 0
        ? obj.hint.trim().slice(0, 220)
        : `Think carefully about the geographic location in ${REGION_BY_ID[regionId]?.name ?? 'this region'}.`;
    const explanation =
      typeof obj.explanation === 'string' && obj.explanation.trim().length > 0
        ? obj.explanation.trim().slice(0, 360)
        : `${unit.name} is the correct location for this question.`;
    const topic =
      typeof obj.topic === 'string' && obj.topic.trim().length > 0
        ? obj.topic.trim().slice(0, 60)
        : defaultTopic;

    out.push({
      id: `${idPrefix}-${out.length + 1}`,
      mode: 'map',
      regionId,
      subject: normalizeSubject(obj.subject, defaultSubject),
      topic,
      classLevel: clampClassLevel(obj.classLevel, defaultClass),
      prompt,
      hint,
      targetUnitId: unit.id,
      targetName: unit.name,
      explanation,
      sourceKind: 'practice',
      sourceLabel: 'AI Coach',
      ...(readHindiFields(obj) ? { hindi: readHindiFields(obj) } : {}),
    });

    if (out.length >= 12) break;
  }

  return out;
}

function readHindiFields(
  obj: Record<string, unknown>,
  optionIds?: readonly string[],
): TranslatedQuestionFields | undefined {
  const prompt = typeof obj.promptHi === 'string' ? obj.promptHi.trim().slice(0, 340) : '';
  const hint = typeof obj.hintHi === 'string' ? obj.hintHi.trim().slice(0, 280) : '';
  const explanation = typeof obj.explanationHi === 'string' ? obj.explanationHi.trim().slice(0, 480) : '';
  if (!containsDevanagari(prompt) || !containsDevanagari(hint) || !containsDevanagari(explanation)) {
    return undefined;
  }
  const hindi: TranslatedQuestionFields = { prompt, hint, explanation };
  if (typeof obj.topicHi === 'string' && containsDevanagari(obj.topicHi)) {
    hindi.topic = obj.topicHi.trim().slice(0, 80);
  }
  if (typeof obj.targetNameHi === 'string' && containsDevanagari(obj.targetNameHi)) {
    hindi.targetName = obj.targetNameHi.trim().slice(0, 120);
  }
  const optionsHi = Array.isArray(obj.optionsHi) ? obj.optionsHi : [];
  if (optionIds && optionsHi.length >= optionIds.length) {
    const options = optionIds.map((id, idx) => {
      const text = typeof optionsHi[idx] === 'string' ? optionsHi[idx].trim().slice(0, 180) : '';
      return { id, text };
    });
    if (options.every((opt) => opt.text.length > 0 && (containsDevanagari(opt.text) || /^[\d\s°′'".,:%+\-–—/()]+$/.test(opt.text)))) {
      hindi.options = options;
    }
  }
  if (optionIds && !hindi.options) return undefined;
  return hindi;
}

const MCQ_IDS = ['a', 'b', 'c', 'd'];

export function sanitizeCoachMcqQuestions(
  raw: unknown,
  regionId: string,
  defaults?: { topic?: string; subject?: string; classLevel?: ClassLevel; idPrefix?: string },
): McqQuestion[] {
  if (!Array.isArray(raw)) return [];
  const defaultSubject = normalizeSubject(defaults?.subject, 'Geography');
  const defaultClass = defaults?.classLevel ?? 10;
  const defaultTopic = defaults?.topic?.trim() || 'Tailored Drill';
  const idPrefix = defaults?.idPrefix || `ai-mcq-${Date.now()}`;

  const out: McqQuestion[] = [];
  const seenPrompts = new Set<string>();

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;

    const prompt = typeof obj.prompt === 'string' ? obj.prompt.trim().slice(0, 340) : '';
    if (prompt.length < 8) continue;
    const promptKey = prompt.toLowerCase();
    if (seenPrompts.has(promptKey)) continue;

    if (!Array.isArray(obj.options) || obj.options.length < 4) continue;
    const optionTexts: string[] = [];
    const seenOptionText = new Set<string>();
    for (const rawOpt of obj.options) {
      const txt =
        typeof rawOpt === 'string'
          ? rawOpt.trim()
          : rawOpt && typeof rawOpt === 'object' && typeof (rawOpt as { text?: unknown }).text === 'string'
            ? (rawOpt as { text: string }).text.trim()
            : '';
      if (!txt) continue;
      const lower = txt.toLowerCase();
      if (seenOptionText.has(lower)) continue;
      seenOptionText.add(lower);
      optionTexts.push(txt.slice(0, 140));
      if (optionTexts.length === 4) break;
    }
    if (optionTexts.length !== 4) continue;

    let correctIdx = -1;
    if (typeof obj.correctIndex === 'number' && Number.isInteger(obj.correctIndex)) {
      if (obj.correctIndex >= 0 && obj.correctIndex <= 3) correctIdx = obj.correctIndex;
    } else if (typeof obj.correctOptionId === 'string') {
      const cid = obj.correctOptionId.trim().toLowerCase();
      const letterIdx = MCQ_IDS.indexOf(cid);
      if (letterIdx >= 0) correctIdx = letterIdx;
      else if (/^[1-4]$/.test(cid)) correctIdx = Number(cid) - 1;
      else {
        const textMatch = optionTexts.findIndex((t) => t.toLowerCase() === cid);
        if (textMatch >= 0) correctIdx = textMatch;
      }
    }
    if (correctIdx < 0 || correctIdx > 3) continue;

    seenPrompts.add(promptKey);
    const hint =
      typeof obj.hint === 'string' && obj.hint.trim().length > 0
        ? obj.hint.trim().slice(0, 220)
        : 'Eliminate the options that belong to a different region or physical belt.';
    const explanation =
      typeof obj.explanation === 'string' && obj.explanation.trim().length > 0
        ? obj.explanation.trim().slice(0, 380)
        : `The correct answer is ${optionTexts[correctIdx]}.`;
    const topic =
      typeof obj.topic === 'string' && obj.topic.trim().length > 0
        ? obj.topic.trim().slice(0, 60)
        : defaultTopic;

    out.push({
      id: `${idPrefix}-${out.length + 1}`,
      mode: 'mcq',
      regionId,
      subject: normalizeSubject(obj.subject, defaultSubject),
      topic,
      classLevel: clampClassLevel(obj.classLevel, defaultClass),
      prompt,
      hint,
      options: optionTexts.map((text, idx) => ({ id: MCQ_IDS[idx], text })),
      correctOptionId: MCQ_IDS[correctIdx],
      explanation,
      sourceKind: 'practice',
      sourceLabel: 'AI Coach',
      ...(readHindiFields(obj, MCQ_IDS) ? { hindi: readHindiFields(obj, MCQ_IDS) } : {}),
    });

    if (out.length >= 12) break;
  }

  return out;
}

export function detectRegionFromText(text: string, fallbackRegionId = 'india'): string {
  const safeFallback = REGION_BY_ID[fallbackRegionId] ? fallbackRegionId : 'india';
  if (!text || !text.trim()) return safeFallback;

  const lower = text.toLowerCase();

  // Check exact region names longest-first so "Madhya Pradesh" / "South America" / "West Bengal" win
  const sortedRegions = [...REGIONS]
    .filter((r) => r.id !== 'india' && r.id !== 'world')
    .sort((a, b) => b.name.length - a.name.length);

  for (const r of sortedRegions) {
    const escaped = r.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    if (regex.test(lower)) return r.id;
  }

  // Check regional/global keywords & abbreviations
  for (const rule of STATE_ABBR_REGION_MAP) {
    if (rule.pattern.test(lower) && REGION_BY_ID[rule.regionId]) {
      return rule.regionId;
    }
  }

  if (/\bworld\b/i.test(lower)) return 'world';
  if (/\bindia\b/i.test(lower)) return 'india';

  return safeFallback;
}

export function matchBankQuestionsByKeywords<T extends QuizQuestion>(
  pool: T[],
  focusText: string,
  mode: 'map' | 'mcq',
  regionId: string,
  limit = 10,
): T[] {
  const rawTokens = normalizeAlphaNum(focusText)
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !KEYWORD_STOPWORDS.has(t));
  const tokens = Array.from(new Set(rawTokens));
  if (tokens.length === 0) return [];

  const scored: Array<{ q: T; score: number }> = [];
  for (const q of pool) {
    if (q.mode !== mode || q.regionId !== regionId) continue;
    const targetText = q.mode === 'map' ? q.targetName : '';
    const haystack = normalizeAlphaNum(
      `${q.topic} ${q.prompt} ${q.explanation} ${targetText}`,
    );
    let score = 0;
    for (const tok of tokens) {
      if (haystack.includes(tok)) {
        score += q.prompt.toLowerCase().includes(tok) ? 3 : q.topic.toLowerCase().includes(tok) ? 2 : 1;
      }
    }
    if (score >= 2 || (tokens.length === 1 && score >= 1)) {
      scored.push({ q, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.q);
}

export function normalizeCoachTopic(raw: unknown): string {
  if (typeof raw !== 'string') return 'all';
  const cleaned = raw.trim();
  if (!cleaned || cleaned.toLowerCase() === 'all' || cleaned.toLowerCase() === 'all topics') {
    return 'all';
  }
  const lower = cleaned.toLowerCase();
  const exact = ALL_BANK_TOPICS.find((t) => t.toLowerCase() === lower);
  if (exact) return exact;

  const partial = ALL_BANK_TOPICS.find(
    (t) => t.toLowerCase().includes(lower) || lower.includes(t.toLowerCase()),
  );
  if (partial) return partial;

  for (const rule of TOPIC_KEYWORD_ALIASES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      if (ALL_BANK_TOPICS.includes(rule.canonical)) return rule.canonical;
    }
  }
  return 'all';
}

export function normalizeCoachRegionId(raw: unknown): string {
  if (typeof raw !== 'string') return 'india';
  const cleaned = raw.trim().toLowerCase();
  if (REGION_BY_ID[cleaned]) return cleaned;

  const slug = cleaned.replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (REGION_BY_ID[slug]) return slug;

  const byName = REGIONS.find(
    (r) => r.name.toLowerCase() === cleaned || r.name.toLowerCase().includes(cleaned),
  );
  return byName?.id ?? 'india';
}

export function sanitizeCoachSessionPlan(raw: unknown): CoachSessionPlan | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;

  const regionId = normalizeCoachRegionId(obj.regionId);
  const regionName = REGION_BY_ID[regionId]?.name ?? 'India';
  const mode: 'map' | 'mcq' = obj.mode === 'mcq' ? 'mcq' : 'map';

  const rawSubject = typeof obj.subject === 'string' ? obj.subject.trim() : 'all';
  const validSubject =
    SUBJECTS.find((s) => s.toLowerCase() === rawSubject.toLowerCase()) ?? 'all';

  const topic = normalizeCoachTopic(obj.topic);

  const rawTrack = typeof obj.examTrack === 'string' ? obj.examTrack.trim().toLowerCase() : 'all';
  const examTrack: ExamTrackId =
    rawTrack !== 'all' && EXAM_TRACK_BY_ID[rawTrack] ? (rawTrack as ExamTrackId) : 'all';

  const rawSource = typeof obj.sourceFilter === 'string' ? obj.sourceFilter.toLowerCase() : 'all';
  const sourceFilter: SourceFilter =
    rawSource === 'ncert' || rawSource === 'pyq' ? rawSource : 'all';

  const rawScheme = typeof obj.markingScheme === 'string' ? obj.markingScheme.toLowerCase() : 'none';
  const markingScheme: NegativeMarkingScheme =
    mode === 'mcq' && (rawScheme === 'upsc' || rawScheme === 'ssc') ? rawScheme : 'none';

  const parsedCount = Number(obj.desiredCount);
  const desiredCount = Number.isFinite(parsedCount)
    ? Math.max(5, Math.min(25, Math.round(parsedCount)))
    : 8;

  const customFocus =
    typeof obj.customFocus === 'string' && obj.customFocus.trim().length > 0
      ? obj.customFocus.trim().slice(0, 90)
      : undefined;

  const title =
    typeof obj.title === 'string' && obj.title.trim().length > 0
      ? obj.title.trim().slice(0, 80)
      : customFocus
        ? `${customFocus} (${regionName})`
        : `${regionName} ${mode === 'map' ? 'Map' : 'MCQ'} Practice`;

  const reason =
    typeof obj.reason === 'string' && obj.reason.trim().length > 0
      ? obj.reason.trim().slice(0, 220)
      : `Focused ${mode === 'map' ? 'live map' : 'MCQ'} drill tailored to your request.`;

  return {
    title,
    regionId,
    mode,
    subject: validSubject,
    topic,
    examTrack,
    sourceFilter,
    markingScheme,
    desiredCount,
    reason,
    ...(customFocus ? { customFocus } : {}),
  };
}

export function sanitizeCoachConceptCard(raw: unknown): CoachConceptCard | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 100) : '';
  const points = Array.isArray(obj.points)
    ? obj.points
        .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        .map((p) => p.trim().slice(0, 220))
        .slice(0, 6)
    : [];
  const examTip = typeof obj.examTip === 'string' ? obj.examTip.trim().slice(0, 260) : '';
  if (!title || points.length === 0) return undefined;
  return { title, points, examTip };
}

export function formatCoachStudentContext(
  profile: Pick<StudentProfile, 'displayName' | 'studentClass' | 'totalQuizzes' | 'totalCorrect' | 'totalQuestions'>,
  attempts: QuizAttemptRecord[],
): string {
  const accuracy =
    profile.totalQuestions > 0
      ? Math.round((profile.totalCorrect / profile.totalQuestions) * 100)
      : null;
  const weakness = computeTopicWeakness(attempts);
  const weakList = weakness
    .filter((w) => w.isWeak)
    .slice(0, 4)
    .map((w) => `${w.topic} (${w.accuracy}%)`);

  const parts = [`Student Class: Class ${profile.studentClass}`];
  if (profile.totalQuizzes > 0 && accuracy !== null) {
    parts.push(`Quizzes completed: ${profile.totalQuizzes}, Overall accuracy: ${accuracy}%`);
  }
  if (weakList.length > 0) {
    parts.push(`Weak topics (<65%): ${weakList.join(', ')}`);
  }
  return parts.join(' | ');
}

export function getCoachStarterPrompts(
  studentClass: number,
  attempts: QuizAttemptRecord[],
): string[] {
  const weakTopic = computeTopicWeakness(attempts).find((w) => w.isWeak)?.topic;
  const prompts: string[] = [];

  if (weakTopic) {
    prompts.push(`Help me revise ${weakTopic} and launch a live drill`);
  }
  prompts.push(
    'Quiz me on the 8 states through which the Tropic of Cancer passes on the live India map',
  );
  prompts.push('Give me a UPSC Prelims MCQ drill on west-flowing rivers & passes (-1/3 marking)');
  prompts.push('Quiz me on European countries and capitals on the live Europe map');
  prompts.push(`Class ${studentClass} NCERT: drill me on only iron ore mines of India`);

  return prompts.slice(0, 4);
}

const COACH_STORAGE_SUFFIX = 'coach_messages_v1';
const COACH_REGION_STORAGE_SUFFIX = 'coach_region_v1';
const MAX_STORED_MESSAGES = 40;
const MAX_STORED_CUSTOM_PLANS = 4;

export function loadStoredCoachMessages(): CoachChatMessage[] | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = readMigratedStorageItem(COACH_STORAGE_SUFFIX);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const valid = parsed.filter(
      (m): m is CoachChatMessage =>
        Boolean(m) &&
        typeof m.id === 'string' &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        !m.error,
    );
    return valid.length > 0 ? valid.slice(-MAX_STORED_MESSAGES) : null;
  } catch {
    return null;
  }
}

export function saveStoredCoachMessages(messages: CoachChatMessage[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const clean = messages.filter((m) => !m.error).slice(-MAX_STORED_MESSAGES);
    // Keep custom question arrays only on the most recent few session cards to stay well under storage quota
    let keptCustomPlans = 0;
    const compacted: CoachChatMessage[] = [...clean].reverse().map((m) => {
      if (!m.sessionPlan) return m;
      const hasCustom =
        (m.sessionPlan.customMapQuestions?.length ?? 0) > 0 ||
        (m.sessionPlan.customMcqQuestions?.length ?? 0) > 0;
      if (!hasCustom) return m;
      if (keptCustomPlans < MAX_STORED_CUSTOM_PLANS) {
        keptCustomPlans += 1;
        return m;
      }
      const { customMapQuestions: _m, customMcqQuestions: _q, ...restPlan } = m.sessionPlan;
      return { ...m, sessionPlan: restPlan };
    }).reverse();
    writeMigratedStorageItem(COACH_STORAGE_SUFFIX, JSON.stringify(compacted));
  } catch {
    // ignore storage quota errors
  }
}

export function clearStoredCoachMessages(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    removeMigratedStorageItem(COACH_STORAGE_SUFFIX);
  } catch {
    // ignore
  }
}

export function loadStoredCoachRegion(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = readMigratedStorageItem(COACH_REGION_STORAGE_SUFFIX);
    return raw && REGION_BY_ID[raw] ? raw : null;
  } catch {
    return null;
  }
}

export function saveStoredCoachRegion(regionId: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (REGION_BY_ID[regionId]) {
      writeMigratedStorageItem(COACH_REGION_STORAGE_SUFFIX, regionId);
    }
  } catch {
    // ignore
  }
}

export function buildMissedQuestionsCoachPrompt(
  regionName: string,
  missedPrompts: string[],
  mode: 'map' | 'mcq',
): string {
  const sample = missedPrompts
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 4)
    .map((p) => `"${p.slice(0, 120)}"`)
    .join('; ');
  if (!sample) {
    return `I missed a few questions in my ${regionName} ${mode === 'map' ? 'map' : 'MCQ'} quiz. Help me revise those concepts and launch a quick practice drill.`;
  }
  return `I just missed these ${regionName} ${mode === 'map' ? 'map' : 'MCQ'} questions: ${sample}. Briefly explain the correct answers with quick memory tricks and start a focused follow-up drill.`;
}

export function buildPyqCoachPrompt(params: {
  examTrackLabel: string;
  regionName: string;
  subject: string;
  topic: string;
  markingScheme: NegativeMarkingScheme;
}): string {
  const parts: string[] = [];
  if (params.examTrackLabel && params.examTrackLabel !== 'All Classes & Exams') {
    parts.push(params.examTrackLabel);
  }
  parts.push(params.regionName);
  if (params.topic !== 'all') parts.push(params.topic);
  else if (params.subject !== 'all') parts.push(params.subject);

  const suffix =
    params.markingScheme === 'upsc'
      ? ' with UPSC (-1/3) negative marking'
      : params.markingScheme === 'ssc'
        ? ' with SSC (-1/4) negative marking'
        : ' on the live map and MCQs';

  return `Create a focused practice session for ${parts.join(' · ')}${suffix}, plus a short high-yield revision card.`;
}

export function resolvePreferredRegionForTopic(topic: string): string {
  const indiaMatches = ALL_QUESTIONS.filter(
    (q) => q.regionId === 'india' && q.topic === topic,
  ).length;
  if (indiaMatches > 0) return 'india';
  const worldMatches = ALL_QUESTIONS.filter(
    (q) => q.regionId === 'world' && q.topic === topic,
  ).length;
  if (worldMatches > 0) return 'world';
  const anyMatch = ALL_QUESTIONS.find((q) => q.topic === topic);
  return anyMatch?.regionId ?? 'india';
}

