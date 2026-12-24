import questionHindi from './questionHindi.json';
import type { TranslatedQuestionFields } from '../utils/questionTranslation';

const STORED_HINDI = questionHindi as Record<string, TranslatedQuestionFields>;

export function getStoredHindi(questionId: string): TranslatedQuestionFields | undefined {
  return STORED_HINDI[questionId];
}

export function storedHindiCount(): number {
  return Object.keys(STORED_HINDI).length;
}
