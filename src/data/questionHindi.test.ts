import assert from 'node:assert/strict';
import test from 'node:test';
import { ALL_QUESTIONS } from './questions';
import { getStoredHindi, storedHindiCount } from './storedHindi';
import { generatedQuestionHindi } from '../utils/generatedHindi';
import { containsDevanagari } from '../utils/questionTranslation';

test('every curated question has stored Hindi prompt, hint, and explanation', () => {
  assert.equal(storedHindiCount(), ALL_QUESTIONS.length);
  for (const q of ALL_QUESTIONS) {
    const hi = getStoredHindi(q.id);
    assert.ok(hi?.prompt && hi.hint && hi.explanation, q.id);
    assert.equal(containsDevanagari(hi.prompt), true, q.id);
  }
});

test('generated map questions get Hindi without a translation request', () => {
  const hi = generatedQuestionHindi({
    id: 'gen-map-india-rj-0',
    mode: 'map',
    regionId: 'india',
    subject: 'Geography',
    topic: 'States & Capitals',
    classLevel: 7,
    prompt: 'Identify and click the state or union territory whose capital is Jaipur.',
    hint: 'Look in the northwestern part of India, bordering Punjab.',
    targetUnitId: 'rj',
    targetName: 'Rajasthan',
    explanation: 'Rajasthan is situated in the northwestern region of India.',
  });
  assert.ok(hi?.prompt);
  assert.equal(containsDevanagari(hi.prompt), true);
});
