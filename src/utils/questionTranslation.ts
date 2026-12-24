import type { QuizQuestion } from '../data/questions';

export interface TranslatableOption {
  id: string;
  text: string;
}

export interface QuestionTranslatableInput {
  key: string;
  id: string;
  mode: 'map' | 'mcq';
  prompt: string;
  hint: string;
  explanation: string;
  topic?: string;
  sourceLabel?: string;
  targetName?: string;
  options?: TranslatableOption[];
}

export interface TranslatedQuestionFields {
  prompt?: string;
  hint?: string;
  explanation?: string;
  topic?: string;
  sourceLabel?: string;
  targetName?: string;
  options?: TranslatableOption[];
}

const DEVANAGARI_RE = /[\u0900-\u097F]/;

/**
 * Returns true if the string already contains meaningful Devanagari Hindi text.
 */
export function containsDevanagari(text: string | undefined): boolean {
  if (!text) return false;
  const matches = text.match(/[\u0900-\u097F]/g);
  return (matches?.length ?? 0) >= 3;
}

/**
 * Fast deterministic FNV-1a 32-bit hash for stable cache keys.
 */
export function hashPromptText(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Builds a stable translation cache key tied to both question ID and prompt content.
 */
export function buildQuestionCacheKey(
  q: Pick<QuizQuestion, 'id' | 'prompt' | 'hint'>,
): string {
  return `${q.id}:${hashPromptText(`${q.prompt}|${q.hint}`)}`;
}

/**
 * Extracts only the translatable display fields of a quiz question.
 * Grading IDs (targetUnitId, correctOptionId, option.id) are never altered.
 */
export function toTranslatableInput(q: QuizQuestion): QuestionTranslatableInput {
  const base: QuestionTranslatableInput = {
    key: buildQuestionCacheKey(q),
    id: q.id,
    mode: q.mode,
    prompt: q.prompt,
    hint: q.hint,
    explanation: q.explanation,
    topic: q.topic,
    sourceLabel: q.sourceLabel,
  };
  if (q.mode === 'map') {
    base.targetName = q.targetName;
  } else {
    base.options = q.options.map((o) => ({ id: o.id, text: o.text }));
  }
  return base;
}

/**
 * Safely merges translated display fields back onto a question while strictly
 * preserving all grading identifiers (id, targetUnitId, correctOptionId, options[].id).
 */
export function applyQuestionTranslation<T extends QuizQuestion>(
  q: T,
  translated: TranslatedQuestionFields | undefined,
): T {
  if (!translated) return q;

  const prompt =
    typeof translated.prompt === 'string' && translated.prompt.trim().length > 0
      ? translated.prompt.trim()
      : q.prompt;
  const hint =
    typeof translated.hint === 'string' && translated.hint.trim().length > 0
      ? translated.hint.trim()
      : q.hint;
  const explanation =
    typeof translated.explanation === 'string' && translated.explanation.trim().length > 0
      ? translated.explanation.trim()
      : q.explanation;
  const topic =
    typeof translated.topic === 'string' && translated.topic.trim().length > 0
      ? translated.topic.trim()
      : q.topic;
  const sourceLabel =
    q.sourceLabel &&
    typeof translated.sourceLabel === 'string' &&
    translated.sourceLabel.trim().length > 0
      ? translated.sourceLabel.trim()
      : q.sourceLabel;

  if (q.mode === 'map') {
    const targetName =
      typeof translated.targetName === 'string' && translated.targetName.trim().length > 0
        ? translated.targetName.trim()
        : q.targetName;
    return {
      ...q,
      prompt,
      hint,
      explanation,
      topic,
      ...(sourceLabel ? { sourceLabel } : {}),
      targetName,
      // Explicitly preserve immutable grading IDs
      id: q.id,
      mode: 'map',
      targetUnitId: q.targetUnitId,
    } as T;
  }

  // MCQ: only apply translated option texts mapped strictly by original option id
  const translatedOptMap = new Map<string, string>();
  if (Array.isArray(translated.options)) {
    for (const opt of translated.options) {
      if (opt && typeof opt.id === 'string' && typeof opt.text === 'string' && opt.text.trim()) {
        translatedOptMap.set(opt.id, opt.text.trim());
      }
    }
  }
  const mergedOptions = q.options.map((opt) => ({
    id: opt.id,
    text: translatedOptMap.get(opt.id) ?? opt.text,
  }));

  return {
    ...q,
    prompt,
    hint,
    explanation,
    topic,
    ...(sourceLabel ? { sourceLabel } : {}),
    options: mergedOptions,
    // Explicitly preserve immutable grading IDs
    id: q.id,
    mode: 'mcq',
    correctOptionId: q.correctOptionId,
  } as T;
}

export function isQuestionAlreadyHindi(q: Pick<QuizQuestion, 'prompt'>): boolean {
  return DEVANAGARI_RE.test(q.prompt) && containsDevanagari(q.prompt);
}
