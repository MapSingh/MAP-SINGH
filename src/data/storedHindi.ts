import questionHindi from './questionHindi.json';
import { polishStoredHindi } from '../utils/hindiQuality';
import type { TranslatedQuestionFields } from '../utils/questionTranslation';

const STORED_HINDI = questionHindi as Record<string, TranslatedQuestionFields>;

function polishFields(fields: TranslatedQuestionFields): TranslatedQuestionFields {
  return {
    ...fields,
    prompt: fields.prompt ? polishStoredHindi(fields.prompt) : fields.prompt,
    hint: fields.hint ? polishStoredHindi(fields.hint) : fields.hint,
    explanation: fields.explanation ? polishStoredHindi(fields.explanation) : fields.explanation,
    topic: fields.topic ? polishStoredHindi(fields.topic) : fields.topic,
    targetName: fields.targetName ? polishStoredHindi(fields.targetName) : fields.targetName,
    options: fields.options?.map((opt) => ({ ...opt, text: polishStoredHindi(opt.text) })),
  };
}

export function getStoredHindi(questionId: string): TranslatedQuestionFields | undefined {
  const stored = STORED_HINDI[questionId];
  return stored ? polishFields(stored) : undefined;
}

export function storedHindiCount(): number {
  return Object.keys(STORED_HINDI).length;
}
