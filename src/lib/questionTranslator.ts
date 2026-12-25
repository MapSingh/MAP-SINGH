import { useMemo } from 'react';
import type { QuizQuestion } from '../data/questions';
import { getStoredHindi } from '../data/storedHindi';
import type { Language } from '../i18n/types';
import { generatedQuestionHindi, mergeQuestionHindi } from '../utils/generatedHindi';
import {
  applyQuestionTranslation,
  isQuestionAlreadyHindi,
} from '../utils/questionTranslation';

/**
 * Returns quiz questions in the active language from stored Hindi text.
 * Hindi mode does not call the translation API. Broken or missing Hindi
 * is replaced from the verified generated/stored fallback, never left in English.
 */
export function useLocalizedQuestions<T extends QuizQuestion>(
  questions: readonly T[],
  lang: Language,
): { localizedQuestions: T[]; isTranslating: boolean } {
  const localizedQuestions = useMemo(() => {
    if (lang !== 'hi') return questions as T[];
    return questions.map((q) => {
      if (isQuestionAlreadyHindi(q)) return q;
      const generated = generatedQuestionHindi(q);
      const stored = mergeQuestionHindi(q, q.hindi ?? getStoredHindi(q.id), generated);
      return applyQuestionTranslation(q, stored);
    });
  }, [questions, lang]);

  return { localizedQuestions, isTranslating: false };
}
