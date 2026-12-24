import assert from 'node:assert/strict';
import test from 'node:test';
import type { MapQuestion, McqQuestion } from '../data/questions';
import {
  applyQuestionTranslation,
  buildQuestionCacheKey,
  containsDevanagari,
  isQuestionAlreadyHindi,
  toTranslatableInput,
} from './questionTranslation';

test('containsDevanagari detects Hindi text accurately', () => {
  assert.equal(containsDevanagari('Locate Panaji on the Goa map.'), false);
  assert.equal(containsDevanagari('गोवा के मानचित्र पर पणजी खोजें।'), true);
  assert.equal(isQuestionAlreadyHindi({ prompt: 'Which state has Jaipur as its capital?' }), false);
  assert.equal(isQuestionAlreadyHindi({ prompt: 'किस राज्य की राजधानी जयपुर है?' }), true);
});

test('applyQuestionTranslation preserves immutable map grading IDs', () => {
  const original: MapQuestion = {
    id: 'map-goa-north',
    mode: 'map',
    regionId: 'goa',
    subject: 'Geography',
    topic: 'District Locations',
    classLevel: 9,
    prompt: 'Locate North Goa on the Goa map.',
    hint: 'It lies north of the Mandovi river.',
    targetUnitId: 'north-goa',
    targetName: 'North Goa',
    explanation: 'North Goa contains the state capital Panaji.',
  };

  const merged = applyQuestionTranslation(original, {
    prompt: 'गोवा के मानचित्र पर उत्तरी गोवा को पहचानें और क्लिक करें।',
    hint: 'यह मांडवी नदी के उत्तर में स्थित है।',
    explanation: 'उत्तरी गोवा में राज्य की राजधानी पणजी स्थित है।',
    targetName: 'उत्तरी गोवा',
    topic: 'ज़िलों के स्थान',
  });

  assert.equal(merged.id, 'map-goa-north');
  assert.equal(merged.targetUnitId, 'north-goa');
  assert.equal(merged.targetName, 'उत्तरी गोवा');
  assert.equal(merged.prompt, 'गोवा के मानचित्र पर उत्तरी गोवा को पहचानें और क्लिक करें।');
  assert.equal(merged.mode, 'map');
});

test('applyQuestionTranslation preserves MCQ option IDs and correctOptionId', () => {
  const original: McqQuestion = {
    id: 'mcq-sikkim-cap',
    mode: 'mcq',
    regionId: 'sikkim',
    subject: 'Civics',
    topic: 'Administrative Capitals',
    classLevel: 8,
    prompt: 'What is the capital of Sikkim?',
    hint: 'Located in the eastern Himalayas.',
    options: [
      { id: 'a', text: 'Gangtok' },
      { id: 'b', text: 'Shillong' },
      { id: 'c', text: 'Aizawl' },
      { id: 'd', text: 'Itanagar' },
    ],
    correctOptionId: 'a',
    explanation: 'Gangtok is the capital of Sikkim.',
  };

  const merged = applyQuestionTranslation(original, {
    prompt: 'सिक्किम की राजधानी क्या है?',
    options: [
      { id: 'a', text: 'गंगटोक' },
      { id: 'b', text: 'शिलांग' },
      { id: 'c', text: 'आइज़ोल' },
      { id: 'd', text: 'ईटानगर' },
    ],
    explanation: 'गंगटोक सिक्किम की राजधानी है।',
  });

  assert.equal(merged.correctOptionId, 'a');
  assert.deepEqual(
    merged.options.map((o) => o.id),
    ['a', 'b', 'c', 'd'],
  );
  assert.equal(merged.options[0].text, 'गंगटोक');
  assert.equal(merged.hint, 'Located in the eastern Himalayas.');
});

test('buildQuestionCacheKey changes when prompt changes', () => {
  const key1 = buildQuestionCacheKey({ id: 'q1', prompt: 'Prompt A', hint: 'Hint 1' });
  const key2 = buildQuestionCacheKey({ id: 'q1', prompt: 'Prompt A', hint: 'Hint 1' });
  const key3 = buildQuestionCacheKey({ id: 'q1', prompt: 'Prompt B', hint: 'Hint 1' });
  assert.equal(key1, key2);
  assert.notEqual(key1, key3);

  const input = toTranslatableInput({
    id: 'q1',
    mode: 'map',
    regionId: 'india',
    subject: 'Geography',
    topic: 'States',
    classLevel: 10,
    prompt: 'Prompt A',
    hint: 'Hint 1',
    targetUnitId: 'rj',
    targetName: 'Rajasthan',
    explanation: 'Exp',
  });
  assert.equal(input.key, key1);
  assert.equal(input.targetName, 'Rajasthan');
});
