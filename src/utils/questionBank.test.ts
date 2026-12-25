import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { GeneratedQuestionStore } from './generatedQuestionStore';
import {
  collectBankCandidates,
  curatedBankMatches,
  generatedBankMatches,
  mergeBankQuestions,
  questionMatchesFocus,
} from './questionBank';
import { ALL_QUESTIONS } from '../data/questions';
import type { MapQuestion } from '../data/questions';

function damQuestion(id: string, prompt: string): MapQuestion {
  return {
    id,
    mode: 'map',
    regionId: 'india',
    subject: 'Geography',
    topic: 'Dams',
    classLevel: 10,
    prompt,
    hint: 'Look for the large reservoir on this river.',
    targetUnitId: 'gj',
    targetName: 'Gujarat',
    explanation: 'This dam stores river water for irrigation and power.',
    hindi: {
      prompt: 'इस नदी पर बने बाँध वाले राज्य पर क्लिक करें।',
      hint: 'इस नदी पर बड़ा जलाशय देखें।',
      explanation: 'यह बाँध सिंचाई और बिजली के लिए नदी का पानी रोकता है।',
      targetName: 'गुजरात',
    },
  };
}

test('bank search reuses matching questions and leaves a different topic out', () => {
  const dams = damQuestion('ai-map-dam-1', 'Click the state with the Sardar Sarovar dam.');
  assert.equal(questionMatchesFocus(dams, 'class 10 dams', 'class-10'), true);
  assert.equal(questionMatchesFocus(dams, 'कक्षा 10 के बांध', 'class-10'), true);
  assert.equal(questionMatchesFocus(dams, 'class 10 ore mines', 'class-10'), false);
  assert.equal(questionMatchesFocus(dams, 'class 12 dams', 'class-12'), false);

  const found = generatedBankMatches({
    records: [
      {
        id: dams.id,
        regionId: 'india',
        mode: 'map',
        focusKey: '10 dam',
        examTrack: 'class-10',
        question: dams,
        createdAt: '2026-12-25T00:00:00.000Z',
      },
    ],
    regionId: 'india',
    mode: 'map',
    focus: 'please give class 10 dam questions',
    examTrack: 'class-10',
    limit: 10,
  });
  assert.equal(found.length, 1);

  const merged = mergeBankQuestions(found, [dams, damQuestion('ai-map-dam-2', 'Click the state with the Hirakud dam.')], 10);
  assert.equal(merged.length, 2);
});

test('a partial bank hit keeps the found questions so only the missing ones need creating', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlasquiz-bank-'));
  const store = new GeneratedQuestionStore(dir);
  const saved = [
    damQuestion('ai-map-dam-1', 'Click the state with the Sardar Sarovar dam.'),
    damQuestion('ai-map-dam-2', 'Click the state with the Hirakud dam.'),
    damQuestion('ai-map-dam-3', 'Click the state with the Tehri dam.'),
    damQuestion('ai-map-dam-4', 'Click the state with the Bhakra dam.'),
    damQuestion('ai-map-dam-5', 'Click the state with the Nagarjuna Sagar dam.'),
  ];
  await store.saveBankQuestions({
    regionId: 'india',
    focus: 'class 10 dams',
    examTrack: 'class-10',
    questions: saved,
  });

  const records = await store.listBankQuestions('india');
  const found = generatedBankMatches({
    records,
    regionId: 'india',
    mode: 'map',
    focus: 'कक्षा 10 के बांध',
    examTrack: 'class-10',
    limit: 10,
  });
  assert.equal(found.length, 5);
  assert.equal(10 - found.length, 5);

  await store.saveBankQuestions({
    regionId: 'india',
    focus: 'class 10 dams',
    examTrack: 'class-10',
    questions: [
      {
        ...damQuestion('ai-map-bad', 'asdf qwerty banana click nowhere maybe???'),
        hint: 'lol whatever',
        explanation: 'this is not a real geography question at all',
      },
    ],
  });
  const afterBad = await store.listBankQuestions('india');
  assert.equal(afterBad.some((record) => record.id === 'ai-map-bad'), false);
});

test('candidate search stays broad so AI can reject loosely related questions', () => {
  const candidates = collectBankCandidates({
    curated: ALL_QUESTIONS,
    generated: [],
    regionId: 'india',
    mode: 'map',
    focus: 'rivers of India',
    limit: 40,
  });
  assert.ok(candidates.length > 0);
  assert.equal(candidates.every((q) => q.regionId === 'india' && q.mode === 'map'), true);
});

test('curated bank search can supply existing dam questions for the same request', () => {
  const found = curatedBankMatches({
    regionId: 'india',
    mode: 'map',
    focus: 'dams',
    examTrack: 'all',
    limit: 10,
  });
  assert.ok(found.length > 0);
  assert.equal(found.every((q) => q.mode === 'map' && Boolean(q.hindi?.prompt)), true);
});
