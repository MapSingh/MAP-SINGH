import { ALL_QUESTIONS, type MapQuestion, type McqQuestion, type QuizQuestion } from '../data/questions';
import { getStoredHindi } from '../data/storedHindi';
import { focusSignature, focusTokens } from './generatedQuestionFocus';
import { questionIsBankReady } from './hindiQuality';

export interface BankQuestionRecord {
  id: string;
  regionId: string;
  mode: 'map' | 'mcq';
  focusKey: string;
  examTrack: string;
  question: MapQuestion | McqQuestion;
  createdAt: string;
}

function withStoredHindi<T extends QuizQuestion>(q: T): T {
  if (q.hindi) return q;
  const hindi = getStoredHindi(q.id);
  return hindi ? ({ ...q, hindi } as T) : q;
}

function questionHaystack(q: QuizQuestion): Set<string> {
  const hindi = q.hindi ?? getStoredHindi(q.id);
  const optionText = q.mode === 'mcq' ? q.options.map((opt) => opt.text).join(' ') : q.targetName;
  const hindiOptions = hindi?.options?.map((opt) => opt.text).join(' ') ?? '';
  return new Set(
    focusTokens(`${q.topic} ${q.prompt} ${optionText} ${hindi?.prompt ?? ''} ${hindi?.topic ?? ''} ${hindiOptions}`),
  );
}

export function questionMatchesFocus(
  q: QuizQuestion,
  focus: string,
  examTrack = 'all',
): boolean {
  const requestTokens = focusTokens(focus);
  const content = requestTokens.filter((token) => !/^\d+$/.test(token));
  const classNumbers = requestTokens.filter((token) => /^\d+$/.test(token)).map(Number);
  if (content.length === 0) return false;

  const haystack = questionHaystack(q);
  if (!content.every((token) => haystack.has(token))) return false;

  const requestedClass =
    classNumbers.find((value) => value >= 7 && value <= 12) ??
    (examTrack.startsWith('class-') ? Number(examTrack.replace('class-', '')) : undefined);
  if (requestedClass && q.classLevel !== requestedClass) return false;
  return true;
}

export function broadQuestionMatches(q: QuizQuestion, focus: string): boolean {
  const content = focusTokens(focus).filter((token) => !/^\d+$/.test(token));
  if (content.length === 0) return false;
  const haystack = questionHaystack(q);
  return content.some((token) => haystack.has(token));
}

export function collectBankCandidates(params: {
  curated: readonly QuizQuestion[];
  generated: readonly BankQuestionRecord[];
  regionId: string;
  mode: 'map' | 'mcq';
  focus: string;
  excludePrompts?: readonly string[];
  limit?: number;
}): Array<MapQuestion | McqQuestion> {
  const excluded = new Set((params.excludePrompts ?? []).map((prompt) => prompt.trim().toLowerCase()));
  const limit = params.limit ?? 40;
  const out: Array<MapQuestion | McqQuestion> = [];
  const seen = new Set<string>();
  const consider = (question: MapQuestion | McqQuestion) => {
    if (question.regionId !== params.regionId || question.mode !== params.mode) return;
    if (excluded.has(question.prompt.trim().toLowerCase()) || seen.has(question.id)) return;
    if (!broadQuestionMatches(question, params.focus)) return;
    seen.add(question.id);
    out.push(withStoredHindi(question));
  };
  for (const record of params.generated) consider(record.question);
  for (const question of params.curated) {
    if (question.mode === 'map' || question.mode === 'mcq') consider(question);
    if (out.length >= limit) break;
  }
  return out.slice(0, limit);
}

export function curatedBankMatches(params: {
  regionId: string;
  mode: 'map' | 'mcq';
  focus: string;
  examTrack?: string;
  excludePrompts?: readonly string[];
  limit: number;
}): Array<MapQuestion | McqQuestion> {
  const excluded = new Set((params.excludePrompts ?? []).map((prompt) => prompt.trim().toLowerCase()));
  return ALL_QUESTIONS.filter((q) => {
    if (q.regionId !== params.regionId || q.mode !== params.mode) return false;
    if (excluded.has(q.prompt.trim().toLowerCase())) return false;
    return questionMatchesFocus(q, params.focus, params.examTrack ?? 'all');
  })
    .slice(0, params.limit)
    .map((q) => withStoredHindi(q));
}

export function generatedBankMatches(params: {
  records: readonly BankQuestionRecord[];
  regionId: string;
  mode: 'map' | 'mcq';
  focus: string;
  examTrack?: string;
  excludePrompts?: readonly string[];
  limit: number;
}): Array<MapQuestion | McqQuestion> {
  const focusKey = focusSignature(params.focus);
  const excluded = new Set((params.excludePrompts ?? []).map((prompt) => prompt.trim().toLowerCase()));
  const matched: Array<MapQuestion | McqQuestion> = [];
  for (const record of params.records) {
    if (record.regionId !== params.regionId || record.mode !== params.mode) continue;
    if (params.examTrack && params.examTrack !== 'all' && record.examTrack !== 'all' && record.examTrack !== params.examTrack) {
      continue;
    }
    if (excluded.has(record.question.prompt.trim().toLowerCase())) continue;
    if (!questionIsBankReady(record.question)) continue;
    const sameFocus = record.focusKey === focusKey;
    if (!sameFocus && !questionMatchesFocus(record.question, params.focus, params.examTrack ?? 'all')) continue;
    matched.push(record.question);
    if (matched.length >= params.limit) break;
  }
  return matched;
}

export function mergeBankQuestions<T extends MapQuestion | McqQuestion>(
  primary: readonly T[],
  secondary: readonly T[],
  limit: number,
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const question of [...primary, ...secondary]) {
    const key = question.prompt.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(question);
    if (out.length >= limit) break;
  }
  return out;
}
