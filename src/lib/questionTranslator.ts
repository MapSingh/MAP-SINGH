import { useMemo } from 'react';
import type { QuizQuestion } from '../data/questions';
import { getStoredHindi } from '../data/storedHindi';
import type { Language } from '../i18n/types';
import { generatedQuestionHindi } from '../utils/generatedHindi';
import {
  applyQuestionTranslation,
  isQuestionAlreadyHindi,
} from '../utils/questionTranslation';

/**
 * Returns quiz questions in the active language from stored Hindi text.
 * Hindi mode does not call the translation API.
 */
export function useLocalizedQuestions<T extends QuizQuestion>(
  questions: readonly T[],
  lang: Language,
): { localizedQuestions: T[]; isTranslating: boolean } {
  const localizedQuestions = useMemo(() => {
    if (lang !== 'hi') return questions as T[];
    return questions.map((q) => {
      if (isQuestionAlreadyHindi(q)) return q;
      const stored = q.hindi ?? getStoredHindi(q.id) ?? generatedQuestionHindi(q) ?? undefined;
      return applyQuestionTranslation(q, stored);
    });
  }, [questions, lang]);

  return { localizedQuestions, isTranslating: false };
}
