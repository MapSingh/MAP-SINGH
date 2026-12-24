import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRegionMapData } from './mapLoader';
import { MAP_QUESTIONS, MCQ_QUESTIONS, STANDALONE_MCQ_QUESTIONS } from './questions';
import { REGION_BY_ID, REGIONS } from './regions';
import { buildQuizSessionQuestions } from '../utils/quizGenerator';

const CURATED_REGION_IDS = [
  'india',
  'rajasthan',
  'uttar-pradesh',
  'maharashtra',
  'madhya-pradesh',
  'gujarat',
];

test('every curated map question targets a valid unit ID in its real SVG map geometry', async () => {
  const unitIdCache = new Map<string, Set<string>>();

  for (const q of MAP_QUESTIONS) {
    const region = REGION_BY_ID[q.regionId];
    assert.ok(region, `Missing region ${q.regionId} for ${q.id}`);

    let unitIds = unitIdCache.get(q.regionId);
    if (!unitIds) {
      const mapData = await loadRegionMapData(q.regionId);
      unitIds = new Set(mapData.units.map((u) => u.id));
      unitIdCache.set(q.regionId, unitIds);
    }

    assert.ok(
      unitIds.has(q.targetUnitId),
      `Invalid targetUnitId "${q.targetUnitId}" in region "${q.regionId}" for question "${q.id}"`,
    );
  }
});

test('all 6 curated regions have both Map and MCQ questions', () => {
  for (const regionId of CURATED_REGION_IDS) {
    const mapCount = MAP_QUESTIONS.filter((q) => q.regionId === regionId).length;
    const mcqCount = MCQ_QUESTIONS.filter((q) => q.regionId === regionId).length;
    assert.ok(mapCount >= 5, `Expected >= 5 map questions for ${regionId}, got ${mapCount}`);
    assert.ok(mcqCount >= 4, `Expected >= 4 mcq questions for ${regionId}, got ${mcqCount}`);
  }
});

test('every region in the 44-region catalog supports both Map and MCQ sessions', async () => {
  for (const region of REGIONS) {
    const mapData = await loadRegionMapData(region.id);
    const mapSession = buildQuizSessionQuestions({
      region,
      mapData,
      mode: 'map',
      curatedPool: MAP_QUESTIONS,
      desiredCount: 5,
      subject: 'all',
      topic: 'all',
      classLevel: 'all',
      seed: 42,
    });
    const mcqSession = buildQuizSessionQuestions({
      region,
      mapData,
      mode: 'mcq',
      curatedPool: MCQ_QUESTIONS,
      desiredCount: 5,
      subject: 'all',
      topic: 'all',
      classLevel: 'all',
      seed: 42,
    });
    assert.ok(mapSession.length >= 1, `Expected >= 1 map question for ${region.id}`);
    assert.ok(mcqSession.length >= 1, `Expected >= 1 mcq question for ${region.id}`);
  }
});

test('every MCQ question has 4 unique options and a valid correctOptionId', () => {
  for (const q of MCQ_QUESTIONS) {
    assert.equal(q.options.length, 4, `Expected 4 options for ${q.id}`);
    const ids = new Set(q.options.map((o) => o.id));
    assert.equal(ids.size, 4, `Duplicate option id in ${q.id}`);
    assert.ok(ids.has(q.correctOptionId), `Missing correctOptionId "${q.correctOptionId}" in ${q.id}`);
  }
});

test('full Map-to-MCQ parity converts every map question cleanly without leaking answers', () => {
  assert.equal(
    MCQ_QUESTIONS.length,
    MAP_QUESTIONS.length + STANDALONE_MCQ_QUESTIONS.length,
    'Every map question must have a matching MCQ counterpart',
  );
  assert.ok(MCQ_QUESTIONS.length >= 1000, `Expected >= 1000 MCQs, got ${MCQ_QUESTIONS.length}`);

  const derived = MCQ_QUESTIONS.filter((q) => q.id.startsWith('mcq-map-'));
  assert.equal(derived.length, MAP_QUESTIONS.length);

  const badVerbs = derived.filter((q) =>
    /^(click|locate|select|find|identify on the map|tap)\b/i.test(q.prompt.trim()),
  );
  assert.deepEqual(
    badVerbs.map((q) => q.id),
    [],
    `Found raw map verbs in derived MCQ prompts: ${badVerbs.map((q) => q.id).join(', ')}`,
  );

  const leaks = derived.filter((q) => {
    const ans = q.options.find((o) => o.id === q.correctOptionId)?.text ?? '';
    if (ans.length < 4) return false;
    const escaped = ans.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(q.prompt);
  });
  assert.deepEqual(
    leaks.map((q) => `${q.id}:${q.prompt}`),
    [],
    `Found answer leaks in derived MCQ prompts: ${leaks.map((q) => q.id).join(', ')}`,
  );
});

test('all curated questions have unique IDs and broad multi-topic coverage', () => {
  const all = [...MAP_QUESTIONS, ...MCQ_QUESTIONS];
  const seen = new Set<string>();
  const duplicates: string[] = [];
  const topics = new Set<string>();

  for (const q of all) {
    if (seen.has(q.id)) duplicates.push(q.id);
    seen.add(q.id);
    topics.add(q.topic);
  }

  assert.deepEqual(duplicates, [], `Duplicate question IDs found: ${duplicates.join(', ')}`);
  assert.ok(all.length >= 1000, `Expected >= 1000 total curated questions, got ${all.length}`);
  assert.ok(topics.size >= 18, `Expected >= 18 distinct syllabus topics, got ${topics.size}`);
});
