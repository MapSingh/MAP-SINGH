import assert from 'node:assert/strict';
import test from 'node:test';
import { ALL_QUESTIONS } from './questions';
import { REGION_BY_ID } from './regions';
import { loadRegionMapData } from './mapLoader';
import { getStoredHindi, storedHindiCount } from './storedHindi';
import { generatedQuestionHindi } from '../utils/generatedHindi';
import { generateMapQuestions, generateMcqQuestions } from '../utils/quizGenerator';
import { convertMapPoolToMcqs } from '../utils/mapToMcq';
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

test('generated map and MCQ questions are stored in Hindi for unseen seeds', async () => {
  const region = REGION_BY_ID.india;
  const mapData = await loadRegionMapData('india');
  const maps = generateMapQuestions(region, mapData, { count: 'all', seed: 404 });
  const questions = [
    ...maps,
    ...generateMcqQuestions(region, mapData, { count: 'all', seed: 404 }),
    ...convertMapPoolToMcqs(maps),
  ];
  assert.ok(questions.length > 20);
  for (const q of questions) {
    const hi = q.hindi ?? generatedQuestionHindi(q);
    assert.ok(hi?.prompt && containsDevanagari(hi.prompt), q.prompt);
    assert.ok(hi?.hint && containsDevanagari(hi.hint), q.hint);
    assert.ok(hi?.explanation && containsDevanagari(hi.explanation), q.explanation);
    if (q.mode === 'mcq') {
      for (const opt of hi?.options ?? []) {
        assert.equal(containsDevanagari(opt.text) || !/[A-Za-z]{4,}/.test(opt.text), true, opt.text);
      }
    }
  }
});
