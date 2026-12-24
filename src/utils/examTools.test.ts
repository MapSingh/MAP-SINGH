import test from 'node:test';
import assert from 'node:assert/strict';
import { computeExamScore, computeTopicWeakness, searchAtlasIndex } from './examTools';

test('computeExamScore calculates authentic UPSC (-1/3) and SSC (-1/4) negative marking', () => {
  const qs = [
    { id: 'q1', correctOptionId: 'a' },
    { id: 'q2', correctOptionId: 'b' },
    { id: 'q3', correctOptionId: 'c' },
    { id: 'q4', correctOptionId: 'd' },
  ];
  const answers = {
    q1: 'a', // right (+2)
    q2: 'b', // right (+2)
    q3: 'a', // wrong
    // q4 skipped (0)
  };

  const upsc = computeExamScore(qs, answers, 'upsc');
  assert.equal(upsc.correct, 2);
  assert.equal(upsc.wrong, 1);
  assert.equal(upsc.skipped, 1);
  assert.equal(upsc.maxMarks, 8);
  assert.equal(upsc.rawMarks, 3.33);
  assert.equal(upsc.accuracy, 67);

  const ssc = computeExamScore(qs, answers, 'ssc');
  assert.equal(ssc.rawMarks, 3.5);
});

test('computeTopicWeakness aggregates accuracy and flags weak topics below 65%', () => {
  const rows = computeTopicWeakness([
    {
      id: '1',
      userId: 'guest',
      regionId: 'india',
      regionName: 'India',
      mode: 'mcq',
      subject: 'Geography',
      topic: 'Rivers & Lakes',
      classLevel: 10,
      score: 400,
      maxScore: 500,
      accuracy: 80,
      correctCount: 4,
      firstTryCount: 4,
      totalQuestions: 5,
      timeSeconds: 90,
      completedAtIso: '2026-01-01T00:00:00.000Z',
    },
    {
      id: '2',
      userId: 'guest',
      regionId: 'india',
      regionName: 'India',
      mode: 'mcq',
      subject: 'Economy & Culture',
      topic: 'Mines & Minerals',
      classLevel: 10,
      score: 200,
      maxScore: 500,
      accuracy: 40,
      correctCount: 2,
      firstTryCount: 2,
      totalQuestions: 5,
      timeSeconds: 90,
      completedAtIso: '2026-01-02T00:00:00.000Z',
    },
  ]);

  assert.equal(rows[0].topic, 'Mines & Minerals');
  assert.equal(rows[0].accuracy, 40);
  assert.equal(rows[0].isWeak, true);
  assert.equal(rows[1].topic, 'Rivers & Lakes');
  assert.equal(rows[1].isWeak, false);
});

test('searchAtlasIndex finds Indian states, mines, lakes, and countries across dossiers', () => {
  const kudremukh = searchAtlasIndex('Kudremukh');
  assert.ok(kudremukh.length >= 1, 'expected Kudremukh match');

  const loktak = searchAtlasIndex('Loktak');
  assert.ok(loktak.length >= 1, 'expected Loktak match');

  const suez = searchAtlasIndex('Suez');
  assert.ok(suez.some((r) => r.name.includes('Egypt')), 'expected Egypt readable name for Suez');

  const empty = searchAtlasIndex('a');
  assert.equal(empty.length, 0);
});
