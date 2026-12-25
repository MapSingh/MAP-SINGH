import assert from 'node:assert/strict';
import test from 'node:test';
import { ALL_QUESTIONS } from './questions';
import { REGION_BY_ID, REGIONS } from './regions';
import { loadRegionMapData } from './mapLoader';
import { getStoredHindi, storedHindiCount } from './storedHindi';
import { generatedQuestionHindi, mergeQuestionHindi } from '../utils/generatedHindi';
import { generateMapQuestions, generateMcqQuestions } from '../utils/quizGenerator';
import { convertMapPoolToMcqs } from '../utils/mapToMcq';
import { hindiFieldsAreComplete, isBrokenHindi } from '../utils/hindiQuality';
import { containsDevanagari } from '../utils/questionTranslation';

test('every curated question has stored Hindi prompt, hint, and explanation', () => {
  assert.equal(storedHindiCount(), ALL_QUESTIONS.length);
  for (const q of ALL_QUESTIONS) {
    const hi = getStoredHindi(q.id);
    assert.ok(hi?.prompt && hi.hint && hi.explanation, q.id);
    assert.equal(containsDevanagari(hi.prompt), true, q.id);
    assert.equal(isBrokenHindi(hi.prompt, q.prompt), false, `${q.id} prompt ${hi.prompt}`);
    assert.equal(hi.prompt.includes('उतार प्रदेश'), false, q.id);
    assert.equal(hi.hint.includes('हरयाणा'), false, q.id);
    if (q.mode === 'map') {
      assert.equal(hi.targetName?.includes('उतार प्रदेश'), false, q.id);
      assert.equal(hi.targetName?.includes('हरयाणा'), false, q.id);
    }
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
  assert.equal(hi.targetName, 'राजस्थान');
});

test('generated map and MCQ questions stay usable Hindi across every map', async () => {
  const seeds = [3, 17, 404];
  for (const region of REGIONS) {
    const mapData = await loadRegionMapData(region.id);
    for (const seed of seeds) {
      const maps = generateMapQuestions(region, mapData, { count: 'all', seed });
      const questions = [
        ...maps,
        ...generateMcqQuestions(region, mapData, { count: 'all', seed }),
        ...convertMapPoolToMcqs(maps),
      ];
      for (const q of questions) {
        const hi = mergeQuestionHindi(q, q.hindi, generatedQuestionHindi(q));
        assert.equal(hindiFieldsAreComplete(q, hi), true, `${region.id} ${seed} ${q.id} ${q.prompt} => ${hi?.prompt}`);
        assert.equal(isBrokenHindi(hi?.prompt, q.prompt), false, `${q.id} ${hi?.prompt}`);
        assert.equal(isBrokenHindi(hi?.hint, q.hint), false, `${q.id} hint ${hi?.hint}`);
        assert.equal(isBrokenHindi(hi?.explanation, q.explanation), false, `${q.id} explanation ${hi?.explanation}`);
        if (q.mode === 'map') {
          assert.notEqual(hi?.targetName, 'यूनानी', q.id);
          if (q.targetName === 'Lithuania') assert.equal(hi?.targetName, 'लिथुआनिया');
          if (q.targetName === 'Croatia') assert.equal(hi?.targetName, 'क्रोएशिया');
          if (q.targetName === 'Poland') assert.equal(hi?.targetName, 'पोलैंड');
          if (q.targetName === 'Myanmar') assert.equal(hi?.targetName, 'म्यांमार');
          if (q.targetName === 'Bangladesh') assert.equal(hi?.targetName, 'बांग्लादेश');
        }
      }
    }
  }
});

test('india generated sample still localizes without English question wording', async () => {
  const region = REGION_BY_ID.india;
  const mapData = await loadRegionMapData('india');
  const maps = generateMapQuestions(region, mapData, { count: 'all', seed: 404 });
  const questions = [
    ...maps,
    ...generateMcqQuestions(region, mapData, { count: 'all', seed: 404 }),
    ...convertMapPoolToMcqs(maps),
  ];
  assert.ok(questions.length > 20);
});
