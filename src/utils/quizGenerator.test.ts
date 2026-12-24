import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuizSessionQuestions,
  filterSelectableMapUnits,
  generateMapQuestions,
  generateMcqQuestions,
  getCompassZone,
} from './quizGenerator';
import { REGIONS, REGION_BY_ID } from '../data/regions';
import { loadRegionMapData } from '../data/mapLoader';

test('regions catalog includes India, combined UTs, all 28 states, 8 individual UTs, World, and 6 continents', () => {
  const states = REGIONS.filter((r) => r.category === 'state');
  const uts = REGIONS.filter((r) => r.category === 'ut');
  const globals = REGIONS.filter((r) => r.category === 'global');

  assert.equal(states.length, 28, `Expected 28 states, got ${states.length}`);
  assert.equal(uts.length, 9, `Expected 9 UT entries (All UTs + 8 individual), got ${uts.length}`);
  assert.equal(globals.length, 7, `Expected 7 global maps (World + 6 continents), got ${globals.length}`);
  assert.ok(REGION_BY_ID.india, 'India must exist');
  assert.ok(REGION_BY_ID['union-territories'], 'Combined Union Territories map must exist');
  assert.ok(REGION_BY_ID.world, 'World must exist');
  assert.ok(REGION_BY_ID['tamil-nadu'], 'Tamil Nadu must exist');
  assert.ok(REGION_BY_ID.asia, 'Asia must exist');

  for (const region of REGIONS) {
    assert.ok(region.preview.d.length > 0, `Missing preview path for ${region.id}`);
  }
});

test('getCompassZone computes accurate directional quadrant inside arbitrary viewBox', () => {
  assert.equal(getCompassZone({ cx: 50, cy: 50 }, '0 0 600 600'), 'northwestern');
  assert.equal(getCompassZone({ cx: 300, cy: 300 }, '0 0 600 600'), 'central');
  assert.equal(getCompassZone({ cx: 550, cy: 550 }, '0 0 600 600'), 'southeastern');
  assert.equal(getCompassZone({ cx: 510, cy: 50 }, '480 20 480 400'), 'northwestern');
});

test('outdated country names are updated across world and continent maps', async () => {
  const world = await loadRegionMapData('world');
  const byId = new Map(world.units.map((u) => [u.id, u.name]));
  assert.equal(byId.get('mk'), 'North Macedonia');
  assert.equal(byId.get('sz'), 'Eswatini');
  assert.equal(byId.get('cz'), 'Czechia');
  assert.equal(byId.get('cv'), 'Cabo Verde');
  assert.equal(byId.get('tr'), 'Türkiye');
});

test('continent maps and union-territories include faint background neighbor outline context', async () => {
  for (const id of ['union-territories', 'asia', 'europe', 'africa', 'north-america', 'south-america', 'oceania']) {
    const mapData = await loadRegionMapData(id);
    assert.ok(mapData.backgroundD && mapData.backgroundD.length > 100, `Expected backgroundD context for ${id}`);
  }
});

test('beginner filter skips microscopic world territories', async () => {
  const world = await loadRegionMapData('world');
  const filtered = filterSelectableMapUnits('world', world.units, true);
  assert.ok(filtered.length < world.units.length, 'Expected tiny territories to be filtered');
  assert.ok(!filtered.some((u) => u.id === 'va' || u.id === 'mc' || u.id === 'sg'));
});

test('generateMapQuestions and generateMcqQuestions enrich questions with capitals and facts', async () => {
  for (const id of ['tamil-nadu', 'kerala', 'europe', 'world', 'union-territories', 'chandigarh']) {
    const region = REGION_BY_ID[id];
    const mapData = await loadRegionMapData(id);
    const validIds = new Set(mapData.units.map((u) => u.id));

    const mapQs = generateMapQuestions(region, mapData, { count: 6, seed: 42 });
    assert.ok(mapQs.length >= 1, `Expected map questions for ${id}`);
    for (const q of mapQs) {
      assert.ok(validIds.has(q.targetUnitId), `Invalid targetUnitId ${q.targetUnitId} in ${id}`);
    }

    const mcqQs = generateMcqQuestions(region, mapData, { count: 5, seed: 42 });
    assert.ok(mcqQs.length >= 1, `Expected MCQ questions for ${id}`);
    for (const q of mcqQs) {
      assert.equal(q.options.length, 4);
      assert.ok(q.options.some((o) => o.id === q.correctOptionId));
    }

    const blended = buildQuizSessionQuestions({
      region,
      mapData,
      mode: 'map',
      curatedPool: [],
      desiredCount: 8,
      subject: 'Geography',
      topic: 'all',
      classLevel: 9,
      seed: 100,
    });
    assert.ok(blended.length >= 1);
  }

  const worldRegion = REGION_BY_ID.world;
  const worldData = await loadRegionMapData('world');
  const worldMapQs = generateMapQuestions(worldRegion, worldData, { count: 6, seed: 7 });
  assert.ok(
    worldMapQs.some((q) => q.prompt.toLowerCase().includes('capital')),
    'Expected world map questions to include capital clues',
  );
  const worldMcqQs = generateMcqQuestions(worldRegion, worldData, { count: 6, seed: 7 });
  assert.ok(
    worldMcqQs.some((q) => q.prompt.toLowerCase().includes('capital')),
    'Expected world MCQs to ask capital questions',
  );
});

test('all 36 India map states and UTs have structured NCERT/UPSC facts and non-spoiler hints', async () => {
  const { getUnitFact } = await import('../data/regionFacts');
  const indiaData = await loadRegionMapData('india');
  assert.equal(indiaData.units.length, 36);
  for (const unit of indiaData.units) {
    const fact = getUnitFact('india', unit.id, unit.name);
    assert.ok(fact, `Missing fact for India unit ${unit.id} (${unit.name})`);
    assert.ok(fact.capital && fact.capital.length > 0, `Missing capital for ${unit.name}`);
    assert.ok(fact.hint && fact.hint.length > 20, `Missing rich hint for ${unit.name}`);
    assert.ok(
      (fact.rivers?.length ?? 0) + (fact.minerals?.length ?? 0) + (fact.history?.length ?? 0) + (fact.crops?.length ?? 0) >= 2,
      `Expected rich structured attributes for ${unit.name}`,
    );
  }
});

test('generated hints across India, states, and world contain no weak boilerplate phrases', async () => {
  const banned = ['starts with "', 'click anywhere on', 'picture the ', 'main administrative seat'];
  for (const id of ['india', 'rajasthan', 'jharkhand', 'odisha', 'chhattisgarh', 'tamil-nadu', 'world']) {
    const region = REGION_BY_ID[id];
    const mapData = await loadRegionMapData(id);
    const mapQs = generateMapQuestions(region, mapData, { count: 10, seed: 99 });
    const mcqQs = generateMcqQuestions(region, mapData, { count: 8, seed: 99 });
    for (const q of [...mapQs, ...mcqQs]) {
      const lowerHint = q.hint.toLowerCase();
      for (const phrase of banned) {
        assert.ok(!lowerHint.includes(phrase), `Weak hint boilerplate "${phrase}" in ${id}: ${q.hint}`);
      }
      assert.ok(!q.prompt.startsWith('Which the '), `Awkward phrasing in ${id}: ${q.prompt}`);
    }
  }
});

test('desiredCount "all" returns full matching NCERT & PYQ sets without a 20-question cap', async () => {
  const { ALL_QUESTIONS, NCERT_PYQ_QUESTIONS } = await import('../data/questions');
  const { computeCountdownSeconds, filterQuizItems } = await import('./quizLogic');
  const indiaRegion = REGION_BY_ID.india;
  const indiaData = await loadRegionMapData('india');

  // India curated map pool (base + PYQ) should exceed 20 questions!
  const allIndiaMap = buildQuizSessionQuestions({
    region: indiaRegion,
    mapData: indiaData,
    mode: 'map',
    curatedPool: ALL_QUESTIONS,
    desiredCount: 'all',
    subject: 'all',
    topic: 'all',
    classLevel: 'all',
    curatedOnly: true,
    seed: 123,
  });
  assert.ok(allIndiaMap.length > 30, `Expected >30 India map questions with no limit, got ${allIndiaMap.length}`);

  // All 5 major board/competitive tracks have rich curated question counts
  for (const track of ['class-10', 'class-12', 'upsc', 'ssc', 'nda-cds'] as const) {
    const matched = filterQuizItems(NCERT_PYQ_QUESTIONS, { examTrack: track });
    assert.ok(matched.length >= 10, `Expected >=10 NCERT/PYQ items for ${track}, got ${matched.length}`);
  }

  // Countdown scales past 20 minutes (1200s) for large unlimited quizzes
  assert.ok(computeCountdownSeconds(50) > 1200, 'Expected countdown > 1200s for 50 questions');
});
