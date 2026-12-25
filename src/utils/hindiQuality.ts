import type { MapQuestion, McqQuestion, QuizQuestion } from '../data/questions';
import type { TranslatedQuestionFields } from './questionTranslation';
import { containsDevanagari } from './questionTranslation';

const BROKEN_MARKERS = [
  '<blank>',
  'नामक स्थान',
  'बुलाया',
  'English',
  'Available in:',
];

const ENGLISH_QUESTION_LEAK =
  /\b(state or union territory|state or ut|this region|district is|country is|which district|which state|which country|click the|locate the|identify the|find it)\b/i;

const LATIN_WORD = /[A-Za-z]{4,}/;
const DEVANAGARI = /[\u0900-\u097F]/;

/** Known wrong Hindi spellings that must never reach a student. */
const SPELLING_FIXES: Array<[RegExp, string]> = [
  [/उतार प्रदेश।?/g, 'उत्तर प्रदेश'],
  [/हरयाणा/g, 'हरियाणा'],
  [/छत्तीसगढ/g, 'छत्तीसगढ़'],
  [/फ्रेंच गिनी/g, 'फ्रांसीसी गयाना'],
  [/चौधरी चौरा/g, 'चौरी चौरा'],
];

export function polishStoredHindi(text: string): string {
  let out = text;
  for (const [pattern, replacement] of SPELLING_FIXES) {
    out = out.replace(pattern, replacement);
  }
  return out.replace(/\s+/g, ' ').trim();
}

function repeatedFragment(text: string): boolean {
  const words = text.split(/\s+/).filter(Boolean);
  for (let i = 0; i < words.length - 2; i++) {
    if (words[i] === words[i + 1] && words[i] === words[i + 2]) return true;
  }
  return /(.{6,}?)\1\1/.test(text);
}

export function isNumericOrCode(text: string): boolean {
  return /^[\d\s°′'".,:%+\-–—/()A-Za-z]{1,24}$/.test(text) && !/[A-Za-z]{5,}/.test(text);
}

export function isBrokenHindi(text: string | undefined, source?: string): boolean {
  if (!text || !text.trim()) return true;
  const value = text.trim();
  if (BROKEN_MARKERS.some((marker) => value.includes(marker))) return true;
  if (/^(हिन्दी|हिंदी)\b/.test(value)) return true;
  if (/^[।.\s]+$/.test(value)) return true;
  if (repeatedFragment(value)) return true;
  if (ENGLISH_QUESTION_LEAK.test(value)) return true;
  if (source && value === source && LATIN_WORD.test(source) && !DEVANAGARI.test(source)) return true;
  if (!DEVANAGARI.test(value)) {
    if (isNumericOrCode(value)) return false;
    if (LATIN_WORD.test(value)) return true;
  }
  if (
    DEVANAGARI.test(value) &&
    /\b(the|and|with|from|that|this|which|protected areas|industrial profile|key crops|river system)\b/i.test(value)
  ) {
    return true;
  }
  if (source && source.length >= 40 && value.length < 12) return true;
  return false;
}

export function isUsableHindi(text: string | undefined, source?: string): boolean {
  if (!text || isBrokenHindi(text, source)) return false;
  if (containsDevanagari(text) || isNumericOrCode(text)) return true;
  return false;
}

export function usableHindiOrUndefined(text: string | undefined, source?: string): string | undefined {
  if (!text) return undefined;
  const polished = polishStoredHindi(text);
  return isUsableHindi(polished, source) ? polished : undefined;
}

export function hindiFieldsAreComplete(
  q: QuizQuestion,
  hindi: TranslatedQuestionFields | undefined,
): boolean {
  if (!hindi) return false;
  if (!isUsableHindi(hindi.prompt, q.prompt)) return false;
  if (!isUsableHindi(hindi.hint, q.hint)) return false;
  if (!isUsableHindi(hindi.explanation, q.explanation)) return false;
  if (q.mode === 'map') {
    return Boolean(hindi.targetName && isUsableHindi(hindi.targetName, q.targetName));
  }
  const options = hindi.options ?? [];
  return q.options.every((opt) => {
    const hi = options.find((item) => item.id === opt.id);
    return Boolean(hi && (isUsableHindi(hi.text, opt.text) || isNumericOrCode(hi.text)));
  });
}

export function questionHasCompleteHindi(q: MapQuestion | McqQuestion): boolean {
  return hindiFieldsAreComplete(q, q.hindi);
}

export function sanitizeHindiFields(
  q: QuizQuestion,
  hindi: TranslatedQuestionFields | undefined,
): TranslatedQuestionFields | undefined {
  if (!hindi) return undefined;
  const next: TranslatedQuestionFields = {};
  const prompt = usableHindiOrUndefined(hindi.prompt, q.prompt);
  const hint = usableHindiOrUndefined(hindi.hint, q.hint);
  const explanation = usableHindiOrUndefined(hindi.explanation, q.explanation);
  if (prompt) next.prompt = prompt;
  if (hint) next.hint = hint;
  if (explanation) next.explanation = explanation;
  if (hindi.topic) {
    const topic = usableHindiOrUndefined(hindi.topic, q.topic) ?? (containsDevanagari(hindi.topic) ? polishStoredHindi(hindi.topic) : undefined);
    if (topic) next.topic = topic;
  }
  if (q.mode === 'map' && hindi.targetName) {
    const target = usableHindiOrUndefined(hindi.targetName, q.targetName) ?? polishStoredHindi(hindi.targetName);
    if (target) next.targetName = target;
  }
  if (q.mode === 'mcq' && hindi.options) {
    next.options = q.options.map((opt) => {
      const found = hindi.options?.find((item) => item.id === opt.id);
      const text = usableHindiOrUndefined(found?.text, opt.text) ?? found?.text?.trim() ?? '';
      return { id: opt.id, text };
    });
  }
  return next;
}
