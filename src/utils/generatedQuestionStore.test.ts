import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { GeneratedQuestionStore } from './generatedQuestionStore';

test('stored AI questions are reused for the same request and kept apart for a different request', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlasquiz-qs-'));
  const store = new GeneratedQuestionStore(dir);
  await store.save({
    id: 'qs-1',
    regionId: 'india',
    mode: 'both',
    studentPrompt: 'Quiz me on Tropic of Cancer states',
    customFocus: 'Tropic of Cancer States',
    examTrack: 'all',
    mapQuestions: [
      {
        id: 'ai-map-1',
        mode: 'map',
        regionId: 'india',
        subject: 'Geography',
        topic: 'Tropic of Cancer',
        classLevel: 9,
        prompt: 'Click the westernmost state crossed by this line.',
        hint: 'Home to the Rann of Kutch.',
        targetUnitId: 'gj',
        targetName: 'Gujarat',
        explanation: 'The Tropic of Cancer enters India through Gujarat.',
        hindi: {
          prompt: 'इस रेखा से कटे सबसे पश्चिमी राज्य पर क्लिक करें।',
          hint: 'यहाँ कच्छ का रण है।',
          explanation: 'कर्क रेखा गुजरात से भारत में प्रवेश करती है।',
          targetName: 'गुजरात',
        },
      },
    ],
    mcqQuestions: [],
    createdAt: '2026-12-25T00:00:00.000Z',
  });

  const reused = await store.findReusable({
    regionId: 'india',
    mode: 'map',
    studentPrompt: 'tropic of cancer states',
  });
  assert.equal(reused?.mapQuestions[0]?.hindi?.prompt, 'इस रेखा से कटे सबसे पश्चिमी राज्य पर क्लिक करें।');

  const paraphrased = await store.findReusable({
    regionId: 'india',
    mode: 'map',
    studentPrompt: 'please give tropic of cancer state questions',
  });
  assert.equal(paraphrased?.id, 'qs-1');

  const hindiSame = await store.findReusable({
    regionId: 'india',
    mode: 'map',
    studentPrompt: 'कर्क रेखा के राज्य',
  });
  assert.equal(hindiSame?.id, 'qs-1');
  assert.equal(hindiSame?.mapQuestions[0]?.prompt, 'Click the westernmost state crossed by this line.');
  assert.equal(hindiSame?.mapQuestions[0]?.hindi?.prompt, 'इस रेखा से कटे सबसे पश्चिमी राज्य पर क्लिक करें।');

  const other = await store.findReusable({
    regionId: 'india',
    mode: 'map',
    studentPrompt: 'west flowing rivers of India',
  });
  assert.equal(other, null);

  const conflict = await store.findConflictingSet({
    regionId: 'india',
    studentPrompt: 'west flowing rivers of India',
    prompts: ['Click the westernmost state crossed by this line.'],
  });
  assert.equal(conflict?.id, 'qs-1');

  await assert.rejects(
    () =>
      store.save({
        id: 'qs-nonsense',
        regionId: 'india',
        mode: 'map',
        studentPrompt: 'nonsense english set',
        customFocus: 'nonsense',
        examTrack: 'all',
        mapQuestions: [
          {
            ...reused!.mapQuestions[0],
            prompt: 'asdf qwerty banana click nowhere maybe???',
            hint: 'lol whatever',
            explanation: 'this is not a real geography question at all',
          },
        ],
        mcqQuestions: [],
        createdAt: '2026-12-25T00:00:01.000Z',
      }),
    /not proper quiz questions/,
  );
});
