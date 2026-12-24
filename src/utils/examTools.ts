import { INDIA_STATE_NAME } from '../data/banks/helpers';
import { DISTRICT_FACTS_BY_NAME } from '../data/facts/districts';
import { INDIA_STATE_FACTS } from '../data/facts/indiaStates';
import type { UnitFact } from '../data/facts/types';
import { COUNTRY_FACTS } from '../data/facts/world';
import { REGIONS } from '../data/regions';
import type { QuizAttemptRecord } from '../lib/profileService';

export type NegativeMarkingScheme = 'none' | 'upsc' | 'ssc';

export interface MarkingConfig {
  id: NegativeMarkingScheme;
  label: string;
  shortLabel: string;
  correctMarks: number;
  wrongPenalty: number;
  description: string;
}

export const MARKING_SCHEMES: Record<NegativeMarkingScheme, MarkingConfig> = {
  none: {
    id: 'none',
    label: 'Practice Mode (3 Attempts)',
    shortLabel: 'Practice',
    correctMarks: 100,
    wrongPenalty: 0,
    description: '3 tries per question with instant hints & learning feedback',
  },
  upsc: {
    id: 'upsc',
    label: 'UPSC / NDA Exam Mode (+2 / -0.67)',
    shortLabel: 'UPSC (-1/3)',
    correctMarks: 2,
    wrongPenalty: 2 / 3,
    description: 'Single attempt, flag for review, question palette, -1/3 negative marking',
  },
  ssc: {
    id: 'ssc',
    label: 'SSC / State PSC Mode (+2 / -0.50)',
    shortLabel: 'SSC (-1/4)',
    correctMarks: 2,
    wrongPenalty: 0.5,
    description: 'Single attempt, flag for review, question palette, -1/4 negative marking',
  },
};

export interface ExamScoreResult {
  rawMarks: number;
  maxMarks: number;
  correct: number;
  wrong: number;
  skipped: number;
  accuracy: number;
  percentage: number;
}

export function computeExamScore(
  questions: Array<{ id: string; correctOptionId: string }>,
  answersByQuestionId: Record<string, string | undefined>,
  scheme: NegativeMarkingScheme,
): ExamScoreResult {
  const cfg = MARKING_SCHEMES[scheme === 'none' ? 'upsc' : scheme];
  let correct = 0;
  let wrong = 0;
  let skipped = 0;

  for (const q of questions) {
    const pick = answersByQuestionId[q.id];
    if (!pick) {
      skipped++;
    } else if (pick === q.correctOptionId) {
      correct++;
    } else {
      wrong++;
    }
  }

  const rawMarks = Math.round((correct * cfg.correctMarks - wrong * cfg.wrongPenalty) * 100) / 100;
  const maxMarks = questions.length * cfg.correctMarks;
  const attempted = correct + wrong;
  const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
  const percentage = maxMarks > 0 ? Math.round((rawMarks / maxMarks) * 100) : 0;

  return { rawMarks, maxMarks, correct, wrong, skipped, accuracy, percentage };
}

export interface TopicWeaknessRow {
  topic: string;
  quizzes: number;
  totalQuestions: number;
  correctCount: number;
  accuracy: number;
  isWeak: boolean;
}

/**
 * Aggregates student attempt history by topic to identify weak areas (< 65% accuracy).
 */
export function computeTopicWeakness(attempts: QuizAttemptRecord[]): TopicWeaknessRow[] {
  const map = new Map<string, { quizzes: number; totalQ: number; totalC: number }>();
  for (const a of attempts) {
    const key = a.topic && a.topic !== 'All Topics' ? a.topic : a.subject || 'Mixed Topics';
    const cur = map.get(key) ?? { quizzes: 0, totalQ: 0, totalC: 0 };
    cur.quizzes += 1;
    cur.totalQ += a.totalQuestions;
    cur.totalC += a.correctCount;
    map.set(key, cur);
  }

  return [...map.entries()]
    .map(([topic, s]) => {
      const accuracy = s.totalQ > 0 ? Math.round((s.totalC / s.totalQ) * 100) : 0;
      return {
        topic,
        quizzes: s.quizzes,
        totalQuestions: s.totalQ,
        correctCount: s.totalC,
        accuracy,
        isWeak: s.totalQ >= 1 && accuracy < 65,
      };
    })
    .sort((a, b) => a.accuracy - b.accuracy || b.totalQuestions - a.totalQuestions);
}

export interface AtlasSearchResult {
  id: string;
  name: string;
  regionId: string;
  unitId?: string;
  categoryLabel: string;
  matchedField: string;
  snippet: string;
}

interface SearchDoc {
  id: string;
  name: string;
  regionId: string;
  unitId?: string;
  categoryLabel: string;
  fields: Array<{ label: string; text: string }>;
}

function buildFactFields(fact: UnitFact): Array<{ label: string; text: string }> {
  const out: Array<{ label: string; text: string }> = [];
  if (fact.capital) out.push({ label: 'Capital', text: fact.capital });
  if (fact.physical) out.push({ label: 'Physical', text: fact.physical });
  if (fact.rivers?.length) out.push({ label: 'Rivers & Dams', text: fact.rivers.join(' · ') });
  if (fact.minerals?.length) out.push({ label: 'Mines & Minerals', text: fact.minerals.join(' · ') });
  if (fact.crops?.length) out.push({ label: 'Crops & Soil', text: fact.crops.join(' · ') });
  if (fact.industries?.length) out.push({ label: 'Industries & Ports', text: fact.industries.join(' · ') });
  if (fact.parks?.length) out.push({ label: 'Parks & Reserves', text: fact.parks.join(' · ') });
  if (fact.history?.length) out.push({ label: 'History & Heritage', text: fact.history.join(' · ') });
  if (fact.polity) out.push({ label: 'Polity', text: fact.polity });
  if (fact.fact) out.push({ label: 'Overview', text: fact.fact });
  if (fact.examTip) out.push({ label: 'Exam Tip', text: fact.examTip });
  return out;
}

let cachedIndex: SearchDoc[] | null = null;

function getSearchIndex(): SearchDoc[] {
  if (cachedIndex) return cachedIndex;
  const docs: SearchDoc[] = [];

  for (const r of REGIONS) {
    docs.push({
      id: `region-${r.id}`,
      name: r.name,
      regionId: r.id,
      categoryLabel:
        r.category === 'national'
          ? 'National Map'
          : r.category === 'state'
            ? 'Indian State'
            : r.category === 'ut'
              ? 'Union Territory'
              : 'World / Continent',
      fields: [
        { label: 'Capital', text: r.capital },
        { label: 'Overview', text: r.subtitle },
      ],
    });
  }

  for (const [unitId, fact] of Object.entries(INDIA_STATE_FACTS)) {
    const name = INDIA_STATE_NAME[unitId] ?? unitId.toUpperCase();
    docs.push({
      id: `india-${unitId}`,
      name,
      regionId: 'india',
      unitId,
      categoryLabel: 'India State / UT',
      fields: buildFactFields(fact),
    });
  }

  const regionDisplayNames = (() => {
    try {
      return new Intl.DisplayNames(['en'], { type: 'region' });
    } catch {
      return null;
    }
  })();

  for (const [unitId, fact] of Object.entries(COUNTRY_FACTS)) {
    let countryName = unitId.toUpperCase();
    try {
      countryName = regionDisplayNames?.of(unitId.toUpperCase()) ?? countryName;
    } catch {
      // keep uppercase ISO fallback
    }
    const displayName = fact.capital ? `${countryName} (${fact.capital})` : countryName;
    docs.push({
      id: `world-${unitId}`,
      name: displayName,
      regionId: 'world',
      unitId,
      categoryLabel: 'World Country',
      fields: buildFactFields(fact),
    });
  }

  for (const [districtKey, fact] of Object.entries(DISTRICT_FACTS_BY_NAME)) {
    const niceName = districtKey.replace(/\b\w/g, (c) => c.toUpperCase());
    docs.push({
      id: `district-${districtKey}`,
      name: niceName,
      regionId: 'india',
      categoryLabel: 'District Dossier',
      fields: buildFactFields(fact),
    });
  }

  cachedIndex = docs;
  return docs;
}

function makeSnippet(text: string, qLower: string): string {
  const idx = text.toLowerCase().indexOf(qLower);
  if (idx === -1) return text.slice(0, 110);
  const start = Math.max(0, idx - 26);
  const end = Math.min(text.length, idx + qLower.length + 74);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  return `${prefix}${text.slice(start, end).trim()}${suffix}`;
}

export function searchAtlasIndex(rawQuery: string, limit = 14): AtlasSearchResult[] {
  const q = rawQuery.trim().toLowerCase();
  if (q.length < 2) return [];

  const index = getSearchIndex();
  const hits: Array<{ score: number; result: AtlasSearchResult }> = [];

  for (const doc of index) {
    const nameMatch = doc.name.toLowerCase().includes(q);
    let matchedField = '';
    let snippet = '';
    let score = 0;

    if (nameMatch) {
      matchedField = 'Name';
      snippet = doc.fields[0]?.text ?? doc.categoryLabel;
      score = doc.name.toLowerCase().startsWith(q) ? 100 : 75;
      if (doc.id.startsWith('region-') || doc.id.startsWith('india-')) score += 10;
    } else {
      for (const f of doc.fields) {
        if (f.text.toLowerCase().includes(q)) {
          matchedField = f.label;
          snippet = makeSnippet(f.text, q);
          score = f.label === 'Capital' ? 65 : f.label === 'Mines & Minerals' || f.label === 'Rivers & Dams' ? 52 : 40;
          break;
        }
      }
    }

    if (score > 0) {
      hits.push({
        score,
        result: {
          id: doc.id,
          name: doc.name,
          regionId: doc.regionId,
          unitId: doc.unitId,
          categoryLabel: doc.categoryLabel,
          matchedField,
          snippet,
        },
      });
    }
  }

  return hits
    .sort((a, b) => b.score - a.score || a.result.name.localeCompare(b.result.name))
    .slice(0, limit)
    .map((h) => h.result);
}
