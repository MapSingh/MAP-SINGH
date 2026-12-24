import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTimedOutOutcomes,
  calculateQuestionPoints,
  computeCountdownSeconds,
  computeQuizSummary,
  evaluateAttempt,
  filterQuizItems,
  formatElapsedTime,
  getCountdownTone,
  sanitizeDisplayName,
} from './quizLogic';

test('calculateQuestionPoints awards tiered points across 3 attempts', () => {
  assert.equal(calculateQuestionPoints(1, true), 100);
  assert.equal(calculateQuestionPoints(2, true), 70);
  assert.equal(calculateQuestionPoints(3, true), 40);
  assert.equal(calculateQuestionPoints(4, true), 0);
  assert.equal(calculateQuestionPoints(1, false), 0);
});

test('evaluateAttempt handles correct first try, retries, duplicates, and exhaustion', () => {
  const firstTry = evaluateAttempt('rj', 'rj', []);
  assert.equal(firstTry.isCorrect, true);
  assert.equal(firstTry.attemptsUsed, 1);
  assert.equal(firstTry.pointsEarned, 100);
  assert.equal(firstTry.exhausted, false);

  const wrongOne = evaluateAttempt('gj', 'rj', []);
  assert.equal(wrongOne.isCorrect, false);
  assert.equal(wrongOne.attemptsUsed, 1);
  assert.equal(wrongOne.attemptsRemaining, 2);
  assert.deepEqual(wrongOne.wrongSelections, ['gj']);

  const duplicate = evaluateAttempt('gj', 'rj', wrongOne.wrongSelections);
  assert.equal(duplicate.isDuplicate, true);
  assert.equal(duplicate.attemptsUsed, 1);
  assert.equal(duplicate.attemptsRemaining, 2);

  const secondTryHit = evaluateAttempt('rj', 'rj', wrongOne.wrongSelections);
  assert.equal(secondTryHit.isCorrect, true);
  assert.equal(secondTryHit.attemptsUsed, 2);
  assert.equal(secondTryHit.pointsEarned, 70);

  const wrongTwo = evaluateAttempt('mh', 'rj', ['gj']);
  assert.equal(wrongTwo.exhausted, false);
  assert.equal(wrongTwo.attemptsRemaining, 1);

  const wrongThree = evaluateAttempt('up', 'rj', ['gj', 'mh']);
  assert.equal(wrongThree.exhausted, true);
  assert.equal(wrongThree.attemptsRemaining, 0);
  assert.equal(wrongThree.pointsEarned, 0);
});

test('computeQuizSummary aggregates score, accuracy, and first-try hits', () => {
  const summary = computeQuizSummary([
    { questionId: 'q1', attemptsUsed: 1, correct: true, pointsEarned: 100, wrongSelections: [], timedOutOrExhausted: false },
    { questionId: 'q2', attemptsUsed: 2, correct: true, pointsEarned: 70, wrongSelections: ['a'], timedOutOrExhausted: false },
    { questionId: 'q3', attemptsUsed: 3, correct: false, pointsEarned: 0, wrongSelections: ['a', 'b', 'c'], timedOutOrExhausted: true },
    { questionId: 'q4', attemptsUsed: 1, correct: true, pointsEarned: 100, wrongSelections: [], timedOutOrExhausted: false },
  ]);
  assert.equal(summary.score, 270);
  assert.equal(summary.maxScore, 400);
  assert.equal(summary.correctCount, 3);
  assert.equal(summary.firstTryCount, 2);
  assert.equal(summary.accuracy, 75);
});

test('formatElapsedTime pads minutes and seconds and clamps negatives', () => {
  assert.equal(formatElapsedTime(0), '00:00');
  assert.equal(formatElapsedTime(9), '00:09');
  assert.equal(formatElapsedTime(65), '01:05');
  assert.equal(formatElapsedTime(605), '10:05');
  assert.equal(formatElapsedTime(-12), '00:00');
});

test('computeCountdownSeconds scales and clamps properly', () => {
  assert.equal(computeCountdownSeconds(0), 60);
  assert.equal(computeCountdownSeconds(1), 60);
  assert.equal(computeCountdownSeconds(4), 180);
  assert.equal(computeCountdownSeconds(12), 540);
  assert.equal(computeCountdownSeconds(40), 1800);
  assert.equal(computeCountdownSeconds(200), 5400);
});

test('getCountdownTone reports normal, warning, and urgent states', () => {
  assert.equal(getCountdownTone(120), 'normal');
  assert.equal(getCountdownTone(31), 'normal');
  assert.equal(getCountdownTone(30), 'warning');
  assert.equal(getCountdownTone(11), 'warning');
  assert.equal(getCountdownTone(10), 'urgent');
  assert.equal(getCountdownTone(0), 'urgent');
});

test('buildTimedOutOutcomes fills remaining unanswered questions as timed out', () => {
  const qs = [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }];
  const existing = [
    { questionId: 'q1', attemptsUsed: 1, correct: true, pointsEarned: 100, wrongSelections: [], timedOutOrExhausted: false },
  ];
  const out = buildTimedOutOutcomes(qs, existing, 'q2', ['gj']);
  assert.equal(out.length, 3);
  assert.equal(out[0].pointsEarned, 100);
  assert.equal(out[1].questionId, 'q2');
  assert.equal(out[1].attemptsUsed, 1);
  assert.deepEqual(out[1].wrongSelections, ['gj']);
  assert.equal(out[1].timedOutOrExhausted, true);
  assert.equal(out[2].questionId, 'q3');
  assert.equal(out[2].attemptsUsed, 0);
  assert.equal(out[2].timedOutOrExhausted, true);
});

test('filterQuizItems bifurcates by region, subject, topic, and class', () => {
  const sample = [
    { id: '1', regionId: 'india', subject: 'Geography', topic: 'Rivers', classLevel: 9 },
    { id: '2', regionId: 'india', subject: 'History', topic: 'Freedom Struggle', classLevel: 10 },
    { id: '3', regionId: 'rajasthan', subject: 'Geography', topic: 'Deserts & Hills', classLevel: 8 },
  ];
  assert.equal(filterQuizItems(sample, { regionId: 'india' }).length, 2);
  assert.equal(filterQuizItems(sample, { subject: 'Geography', classLevel: 9 }).length, 1);
  assert.equal(filterQuizItems(sample, { regionId: 'rajasthan', topic: 'Deserts & Hills' }).length, 1);
  assert.equal(filterQuizItems(sample, { classLevel: 'all' }).length, 3);
});

test('sanitizeDisplayName trims, collapses spaces, and limits length', () => {
  assert.equal(sanitizeDisplayName('  Aarav   Sharma '), 'Aarav Sharma');
  assert.equal(sanitizeDisplayName('   '), 'Student');
  assert.equal(sanitizeDisplayName('x'.repeat(120)).length, 80);
});
