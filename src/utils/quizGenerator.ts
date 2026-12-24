import type { MapUnit, RegionMapData } from '../data/maps/types';
import type { MapQuestion, McqQuestion, QuizQuestion } from '../data/questions';
import {
  getUnitFact,
  TINY_WORLD_UNIT_IDS,
  type UnitFact,
  WORLD_CAPITAL_DISTRACTORS,
} from '../data/regionFacts';
import type { ClassLevel, RegionInfo, Subject } from '../data/regions';
import { CLASS_LEVELS } from '../data/regions';
import type { ExamTrackId } from '../data/exams';
import { matchesExamTrack, type SourceFilter } from './quizLogic';

/**
 * Deterministic seeded PRNG (Mulberry32) so tests and "Generate New Quiz" are clean and reproducible.
 */
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Computes human-readable compass zone (e.g. "northwestern", "central", "southern")
 * relative to the SVG map viewBox bounds.
 */
export function getCompassZone(unit: Pick<MapUnit, 'cx' | 'cy'>, viewBox: string): string {
  const parts = viewBox.split(/\s+/).map(Number);
  const [vx = 0, vy = 0, vw = 640, vh = 640] = parts.length === 4 ? parts : [0, 0, 640, 640];
  const nx = (unit.cx - vx) / Math.max(1, vw);
  const ny = (unit.cy - vy) / Math.max(1, vh);

  const vert = ny < 0.36 ? 'north' : ny > 0.64 ? 'south' : '';
  const horiz = nx < 0.36 ? 'west' : nx > 0.64 ? 'east' : '';

  if (vert && horiz) return `${vert}${horiz}ern`;
  if (vert) return `${vert}ern`;
  if (horiz) return `${horiz}ern`;
  return 'central';
}

function getNearestNeighbors(unit: MapUnit, allUnits: MapUnit[], limit = 2): string[] {
  return allUnits
    .filter((u) => u.id !== unit.id)
    .map((u) => ({
      name: u.name,
      dist: Math.hypot(u.cx - unit.cx, u.cy - unit.cy),
    }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, limit)
    .map((x) => x.name);
}

/**
 * Masks the target unit's own name inside clues/hints so students get real
 * geographic or historical reasoning instead of a giveaway or robotic letter hint.
 */
function stripSelfName(text: string, unitName: string): string {
  const cleanName = unitName.replace(/\(.*?\)/g, '').trim();
  if (!cleanName || cleanName.length < 3) return text;
  const escaped = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), 'this region');
}

function buildSmartMapHint(
  unit: MapUnit,
  fact: UnitFact | null,
  region: RegionInfo,
  mapData: RegionMapData,
  zone: string,
  avoidText?: string,
): string {
  if (fact?.hint) {
    return stripSelfName(fact.hint, unit.name);
  }
  if (fact?.neighbors && fact.neighbors.length >= 2) {
    return `Look in the ${zone} part of ${region.name}, bordering ${fact.neighbors.slice(0, 3).join(', ')}.`;
  }
  if (fact?.physical && (!avoidText || !avoidText.toLowerCase().includes(fact.physical.slice(0, 12).toLowerCase()))) {
    return `Key relief clue: ${stripSelfName(fact.physical, unit.name)}. It lies in the ${zone} section of ${region.name}.`;
  }
  const nearest = getNearestNeighbors(unit, mapData.units, 2);
  if (nearest.length >= 2) {
    return `Find it next to ${nearest[0]} and ${nearest[1]} in the ${zone} area of ${region.name}.`;
  }
  if (nearest.length === 1) {
    return `It lies adjacent to ${nearest[0]} in the ${zone} section of ${region.name}.`;
  }
  return `${region.name} occupies the main outline shown on this map.`;
}

function pickFactAnglePrompt(
  unit: MapUnit,
  fact: UnitFact,
  unitWord: string,
  region: RegionInfo,
  preferredSubject: string | undefined,
  rng: () => number,
): { prompt: string; mcqPrompt: string; subject: Subject; topic: string; explanation: string; cueText?: string } {
  const candidates: Array<{
    subject: Subject;
    topic: string;
    prompt: string;
    mcqPrompt: string;
    cueText: string;
    explanation: string;
  }> = [];

  if (fact.capital && !fact.capital.includes('/')) {
    candidates.push({
      subject: 'Civics',
      topic: region.category === 'global' ? 'Countries & Capitals' : 'States & Capitals',
      prompt: `Identify and click the ${unitWord} whose capital is ${fact.capital}.`,
      mcqPrompt: `Which ${unitWord} has ${fact.capital} as its capital?`,
      cueText: fact.capital,
      explanation: fact.fact,
    });
  }

  if (fact.minerals && fact.minerals.length > 0) {
    const mineral = fact.minerals[0];
    if (!mineral.toLowerCase().includes('minimal')) {
      const cleaned = stripSelfName(mineral, unit.name);
      candidates.push({
        subject: 'Economy & Culture',
        topic: 'Industry & Trade Hubs',
        prompt: `Locate the ${unitWord} known for ${cleaned}.`,
        mcqPrompt: `Which ${unitWord} in ${region.name} is known for ${cleaned}?`,
        cueText: cleaned,
        explanation: `${unit.name}: ${fact.minerals.join(', ')}. ${fact.examTip ?? fact.fact}`,
      });
    }
  }

  if (fact.rivers && fact.rivers.length > 0) {
    const river = stripSelfName(fact.rivers[0], unit.name);
    candidates.push({
      subject: 'Geography',
      topic: 'Rivers & Lakes',
      prompt: `Click the ${unitWord} closely linked with ${river}.`,
      mcqPrompt: `Which ${unitWord} in ${region.name} is closely linked with ${river}?`,
      cueText: river,
      explanation: `${unit.name} river system includes ${fact.rivers.join(', ')}. ${fact.fact}`,
    });
  }

  if (fact.history && fact.history.length > 0) {
    const hist = stripSelfName(fact.history[0], unit.name);
    const isFreedom = /19\d\d|1857|satyagraha|inc|revolt|march|quit india|jallianwala|swadeshi|azad|bose|gandhi|ina/i.test(hist);
    candidates.push({
      subject: 'History',
      topic: isFreedom ? 'Freedom Movement' : 'Ancient & Medieval Sites',
      prompt: `Locate the ${unitWord} associated with: ${hist}.`,
      mcqPrompt: `Which ${unitWord} in ${region.name} is associated with ${hist}?`,
      cueText: hist,
      explanation: `${unit.name} — ${fact.history.slice(0, 2).join('; ')}. ${fact.examTip ?? ''}`.trim(),
    });
  }

  if (fact.crops && fact.crops.length > 0 && !fact.crops[0].toLowerCase().startsWith('urban')) {
    const crop = stripSelfName(fact.crops[0], unit.name);
    candidates.push({
      subject: 'Economy & Culture',
      topic: 'Agriculture & Soil',
      prompt: `Identify the ${unitWord} famous for producing ${crop}.`,
      mcqPrompt: `Which ${unitWord} in ${region.name} is famous for producing ${crop}?`,
      cueText: crop,
      explanation: `${unit.name} key crops: ${fact.crops.join(', ')}. ${fact.fact}`,
    });
  }

  if (fact.industries && fact.industries.length > 0) {
    const ind = stripSelfName(fact.industries[0], unit.name);
    candidates.push({
      subject: 'Economy & Culture',
      topic: 'Industry & Trade Hubs',
      prompt: `Locate the ${unitWord} that houses ${ind}.`,
      mcqPrompt: `Which ${unitWord} in ${region.name} houses ${ind}?`,
      cueText: ind,
      explanation: `${unit.name} industrial profile: ${fact.industries.join(', ')}. ${fact.examTip ?? ''}`.trim(),
    });
  }

  if (fact.parks && fact.parks.length > 0) {
    const park = stripSelfName(fact.parks[0], unit.name);
    candidates.push({
      subject: 'Geography',
      topic: 'National Parks & Sanctuaries',
      prompt: `Click the ${unitWord} containing ${park}.`,
      mcqPrompt: `Which ${unitWord} in ${region.name} contains ${park}?`,
      cueText: park,
      explanation: `${unit.name} protected areas: ${fact.parks.join(', ')}. ${fact.fact}`,
    });
  }

  if (candidates.length === 0) {
    const cleanClue = stripSelfName(fact.clue, unit.name);
    return {
      prompt: `Locate and click the ${unitWord}: ${cleanClue}.`,
      mcqPrompt: `Which ${unitWord} in ${region.name} matches: ${cleanClue}?`,
      subject: fact.subject ?? 'Geography',
      topic: fact.topic ?? 'Physical Features',
      explanation: fact.fact,
    };
  }

  if (preferredSubject && preferredSubject !== 'all') {
    const matching = candidates.filter((c) => c.subject === preferredSubject);
    if (matching.length > 0) {
      return matching[Math.floor(rng() * matching.length)];
    }
  }

  // On global maps, keep capital clues prominent alongside richer geography/history
  if (region.category === 'global' && fact.capital && !fact.capital.includes('/') && rng() < 0.65) {
    return candidates[0];
  }

  return candidates[Math.floor(rng() * candidates.length)];
}

function inferClassLevel(index: number, preferredClass: number | 'all'): ClassLevel {
  if (preferredClass !== 'all' && preferredClass >= 7 && preferredClass <= 12) {
    return preferredClass as ClassLevel;
  }
  return CLASS_LEVELS[index % CLASS_LEVELS.length];
}

/**
 * Filters out tiny island/microstate polygons in the World map when beginner-friendly mode is enabled.
 */
export function filterSelectableMapUnits(
  regionId: string,
  units: MapUnit[],
  skipTinyUnits: boolean,
): MapUnit[] {
  if (!skipTinyUnits || regionId !== 'world') return units;
  const filtered = units.filter((u) => !TINY_WORLD_UNIT_IDS.has(u.id));
  return filtered.length >= 10 ? filtered : units;
}

/**
 * Dynamically generates clickable Map Quiz questions for any SVG map region,
 * drawing across mines, rivers, crops, industries, parks, history, and capitals.
 */
export function generateMapQuestions(
  region: RegionInfo,
  mapData: RegionMapData,
  options: {
    count?: number | 'all';
    subject?: string;
    topic?: string;
    classLevel?: number | 'all';
    seed?: number;
    excludeUnitIds?: Set<string>;
    skipTinyUnits?: boolean;
  } = {},
): MapQuestion[] {
  const isUnlimited = options.count === 'all';
  const rng = createRng(options.seed ?? Date.now());
  const exclude = options.excludeUnitIds ?? new Set<string>();
  const skipTiny =
    options.skipTinyUnits ??
    (region.id === 'world' && (options.classLevel === 'all' || (options.classLevel ?? 10) <= 10));

  const sizeFiltered = filterSelectableMapUnits(region.id, mapData.units, skipTiny);
  const candidates = sizeFiltered.filter((u) => !exclude.has(u.id));
  const pool = candidates.length > 0 ? candidates : sizeFiltered;

  // Prefer units with rich educational metadata first
  const richUnits = shuffleWithRng(
    pool.filter((u) => getUnitFact(region.id, u.id, u.name) !== null),
    rng,
  );
  const plainUnits = shuffleWithRng(
    pool.filter((u) => getUnitFact(region.id, u.id, u.name) === null),
    rng,
  );
  const desiredCount = isUnlimited
    ? pool.length
    : Math.max(1, Math.min(pool.length, typeof options.count === 'number' ? options.count : 8));
  const picked = [...richUnits, ...plainUnits].slice(0, desiredCount);

  const unitWord =
    region.category === 'global'
      ? 'country'
      : region.id === 'india'
        ? 'state or union territory'
        : region.id === 'union-territories'
          ? 'union territory'
          : mapData.unitLabel.toLowerCase();

  const defaultSubject: Subject =
    options.subject && options.subject !== 'all'
      ? (options.subject as Subject)
      : 'Geography';

  const defaultTopic =
    options.topic && options.topic !== 'all'
      ? options.topic
      : region.category === 'global'
        ? 'Countries & Capitals'
        : region.id === 'india'
          ? 'States & Capitals'
          : region.id === 'union-territories'
            ? 'Administrative Capitals'
            : 'District Locations';

  return picked.map((unit, idx) => {
    const zone = getCompassZone(unit, mapData.viewBox);
    const cls = inferClassLevel(idx, options.classLevel ?? 'all');
    const unitFact = getUnitFact(region.id, unit.id, unit.name);
    const isCapitalUnit =
      region.category === 'state' &&
      region.capital &&
      region.capital.toLowerCase().includes(unit.name.toLowerCase());

    let prompt: string;
    let hint: string;
    let explanation: string;
    let subject: Subject = defaultSubject;
    let topic: string = defaultTopic;

    if (unitFact) {
      const pickedAngle = pickFactAnglePrompt(unit, unitFact, unitWord, region, options.subject, rng);
      prompt = pickedAngle.prompt;
      subject = options.subject && options.subject !== 'all' ? defaultSubject : pickedAngle.subject;
      topic = options.topic && options.topic !== 'all' ? defaultTopic : pickedAngle.topic;
      hint = buildSmartMapHint(unit, unitFact, region, mapData, zone, pickedAngle.cueText);
      explanation = pickedAngle.explanation;
    } else if (isCapitalUnit) {
      prompt = `Locate and click ${unit.name}, the administrative capital district of ${region.name}.`;
      hint = buildSmartMapHint(unit, null, region, mapData, zone);
      explanation = `${unit.name} serves as the capital district of ${region.name}.`;
    } else {
      prompt =
        region.category === 'global'
          ? `Locate and click ${unit.name} on the ${region.name} map.`
          : `Locate and click ${unit.name} (${unitWord}) on the ${region.name} map.`;
      hint = buildSmartMapHint(unit, null, region, mapData, zone);
      explanation =
        region.category === 'global'
          ? `${unit.name} lies in the ${zone} area of the ${region.name} map.`
          : `${unit.name} is situated in the ${zone} region of ${region.name}.`;
    }

    return {
      id: `gen-map-${region.id}-${unit.id}-${idx}`,
      mode: 'map',
      regionId: region.id,
      subject,
      topic,
      classLevel: cls,
      prompt,
      hint,
      targetUnitId: unit.id,
      targetName: unit.name,
      explanation,
    };
  });
}

/**
 * Dynamically generates 4-option MCQ questions drawing across capitals, mines,
 * rivers/dams, crops, industries/ports, parks, and history — with thoughtful hints.
 */
export function generateMcqQuestions(
  region: RegionInfo,
  mapData: RegionMapData,
  options: {
    count?: number | 'all';
    subject?: string;
    topic?: string;
    classLevel?: number | 'all';
    seed?: number;
    skipTinyUnits?: boolean;
  } = {},
): McqQuestion[] {
  const isUnlimited = options.count === 'all';
  const rng = createRng(options.seed ?? Date.now());
  const defaultSubject: Subject =
    options.subject && options.subject !== 'all'
      ? (options.subject as Subject)
      : 'Geography';
  const defaultTopic =
    options.topic && options.topic !== 'all'
      ? options.topic
      : region.category === 'global'
        ? 'Countries & Capitals'
        : 'States & Districts';

  const skipTiny = options.skipTinyUnits ?? region.id === 'world';
  const units = filterSelectableMapUnits(region.id, mapData.units, skipTiny);
  if (units.length === 0) return [];
  const desiredCount = isUnlimited
    ? units.length
    : Math.max(1, typeof options.count === 'number' ? options.count : 6);

  const questions: McqQuestion[] = [];
  const optionKeys = ['a', 'b', 'c', 'd'];

  // 1. Indian state/UT capital question when applicable
  if (
    (region.category === 'state' || region.category === 'ut') &&
    region.id !== 'union-territories' &&
    region.capital &&
    units.length >= 4 &&
    !region.capital.includes('countries')
  ) {
    const capitalPool = [
      'Jaipur', 'Lucknow', 'Mumbai', 'Bhopal', 'Gandhinagar', 'Chennai', 'Kolkata',
      'Patna', 'Bengaluru', 'Hyderabad', 'Ranchi', 'Raipur', 'Dispur', 'Shimla',
      'Dehradun', 'Panaji', 'Shillong', 'Imphal', 'Aizawl', 'Kohima', 'Agartala',
      'Gangtok', 'Itanagar', 'Thiruvananthapuram', 'Bhubaneswar', 'Chandigarh',
    ].filter((c) => c.toLowerCase() !== region.capital.toLowerCase());
    const distractors = shuffleWithRng(capitalPool, rng).slice(0, 3);
    const rawOpts = shuffleWithRng(
      [
        { text: region.capital, isCorrect: true },
        ...distractors.map((t) => ({ text: t, isCorrect: false })),
      ],
      rng,
    );
    const opts = rawOpts.map((o, i) => ({ id: optionKeys[i], text: o.text }));
    const correctOptionId = opts[rawOpts.findIndex((o) => o.isCorrect)].id;
    const capUnit = units.find((u) => u.name.toLowerCase().includes(region.capital.toLowerCase()));
    const capFact = capUnit ? getUnitFact(region.id, capUnit.id, capUnit.name) : null;
    questions.push({
      id: `gen-mcq-${region.id}-capital`,
      mode: 'mcq',
      regionId: region.id,
      subject: 'Civics',
      topic: 'Administrative Capitals',
      classLevel: inferClassLevel(0, options.classLevel ?? 'all'),
      prompt: `What is the official capital of ${region.name}?`,
      hint: capFact?.clue
        ? capFact.clue
        : `Think of the key city serving as ${region.name}’s legislative and judicial hub.`,
      options: opts,
      correctOptionId,
      explanation: capFact?.fact ?? `${region.capital} is the official capital of ${region.name}.`,
    });
  }

  // 2. Rich structured fact MCQs (capitals, mines, rivers, history, crops, industries, parks)
  const richUnits = shuffleWithRng(
    units.filter((u) => getUnitFact(region.id, u.id, u.name) !== null),
    rng,
  );
  for (let i = 0; i < richUnits.length && questions.length < desiredCount; i++) {
    const unit = richUnits[i];
    const fact = getUnitFact(region.id, unit.id, unit.name)!;
    const zone = getCompassZone(unit, mapData.viewBox);

    if (fact.capital && !fact.capital.includes('/') && region.category === 'global') {
      const distractors = shuffleWithRng(
        WORLD_CAPITAL_DISTRACTORS.filter((c) => c !== fact.capital),
        rng,
      ).slice(0, 3);
      const rawOpts = shuffleWithRng(
        [
          { text: fact.capital, isCorrect: true },
          ...distractors.map((t) => ({ text: t, isCorrect: false })),
        ],
        rng,
      );
      const opts = rawOpts.map((o, idx) => ({ id: optionKeys[idx], text: o.text }));
      const correctOptionId = opts[rawOpts.findIndex((o) => o.isCorrect)].id;
      questions.push({
        id: `gen-mcq-${region.id}-cap-${unit.id}-${i}`,
        mode: 'mcq',
        regionId: region.id,
        subject: options.subject && options.subject !== 'all' ? defaultSubject : (fact.subject ?? 'Geography'),
        topic: options.topic && options.topic !== 'all' ? defaultTopic : 'Countries & Capitals',
        classLevel: inferClassLevel(questions.length, options.classLevel ?? 'all'),
        prompt: `What is the capital city of ${unit.name}?`,
        hint: fact.hint ?? fact.clue,
        options: opts,
        correctOptionId,
        explanation: fact.examTip ? `${fact.fact} (${fact.examTip})` : fact.fact,
      });
    } else if (units.length >= 4) {
      const unitWord = mapData.unitLabel.toLowerCase();
      const angle = pickFactAnglePrompt(unit, fact, unitWord, region, options.subject, rng);
      const otherUnits = shuffleWithRng(
        units.filter((u) => u.id !== unit.id),
        rng,
      ).slice(0, 3);
      const rawOpts = shuffleWithRng(
        [
          { text: unit.name, isCorrect: true },
          ...otherUnits.map((o) => ({ text: o.name, isCorrect: false })),
        ],
        rng,
      );
      const opts = rawOpts.map((o, idx) => ({ id: optionKeys[idx], text: o.text }));
      const correctOptionId = opts[rawOpts.findIndex((o) => o.isCorrect)].id;

      questions.push({
        id: `gen-mcq-${region.id}-fact-${unit.id}-${i}`,
        mode: 'mcq',
        regionId: region.id,
        subject: options.subject && options.subject !== 'all' ? defaultSubject : angle.subject,
        topic: options.topic && options.topic !== 'all' ? defaultTopic : angle.topic,
        classLevel: inferClassLevel(questions.length, options.classLevel ?? 'all'),
        prompt: angle.mcqPrompt,
        hint: buildSmartMapHint(unit, fact, region, mapData, zone, angle.cueText),
        options: opts,
        correctOptionId,
        explanation: angle.explanation,
      });
    }
  }

  // 3. Fallback compass-location MCQs with nearest-neighbor hints to hit desiredCount
  const plainUnits = shuffleWithRng(
    units.filter((u) => !richUnits.some((r) => r.id === u.id)),
    rng,
  );
  const fallbackPool = plainUnits.length > 0 ? plainUnits : shuffleWithRng(units, rng);
  for (let i = 0; i < fallbackPool.length && questions.length < desiredCount; i++) {
    const unit = fallbackPool[i];
    const zone = getCompassZone(unit, mapData.viewBox);
    const label = zone.charAt(0).toUpperCase() + zone.slice(1);
    const allZones = [
      'Northern', 'Southern', 'Eastern', 'Western',
      'Northeastern', 'Northwestern', 'Southeastern', 'Southwestern', 'Central',
    ];
    const distractors = shuffleWithRng(
      allZones.filter((z) => z !== label),
      rng,
    ).slice(0, 3);
    const rawOpts = shuffleWithRng(
      [
        { text: `${label} ${region.name}`, isCorrect: true },
        ...distractors.map((z) => ({ text: `${z} ${region.name}`, isCorrect: false })),
      ],
      rng,
    );
    const opts = rawOpts.map((o, idx) => ({ id: optionKeys[idx], text: o.text }));
    const correctOptionId = opts[rawOpts.findIndex((o) => o.isCorrect)].id;
    const nearest = getNearestNeighbors(unit, mapData.units, 2);

    questions.push({
      id: `gen-mcq-${region.id}-${unit.id}-${i}`,
      mode: 'mcq',
      regionId: region.id,
      subject: defaultSubject,
      topic: defaultTopic,
      classLevel: inferClassLevel(questions.length, options.classLevel ?? 'all'),
      prompt: `In which geographic section of ${region.name} is ${unit.name} situated?`,
      hint:
        nearest.length >= 1
          ? `Recall where its neighbor${nearest.length > 1 ? 's' : ''} ${nearest.join(' and ')} sit on the ${region.name} map.`
          : `Compare its position against ${region.name}’s main borders.`,
      options: opts,
      correctOptionId,
      explanation: `${unit.name} lies in the ${zone} part of ${region.name}.`,
    });
  }

  return questions.slice(0, desiredCount);
}

/**
 * Builds a complete quiz set blending curated syllabus questions (when available)
 * with dynamically generated fact-enriched questions so every map works seamlessly.
 */
export function buildQuizSessionQuestions(params: {
  region: RegionInfo;
  mapData: RegionMapData;
  mode: 'map' | 'mcq';
  curatedPool: QuizQuestion[];
  desiredCount: number | 'all';
  subject: string;
  topic: string;
  classLevel: number | 'all';
  examTrack?: ExamTrackId;
  sourceFilter?: SourceFilter;
  curatedOnly?: boolean;
  seed?: number;
  skipTinyUnits?: boolean;
}): QuizQuestion[] {
  const {
    region,
    mapData,
    mode,
    curatedPool,
    desiredCount,
    subject,
    topic,
    classLevel,
    examTrack,
    sourceFilter,
    curatedOnly = false,
    seed,
    skipTinyUnits,
  } = params;
  const isUnlimited = desiredCount === 'all';

  const filteredCurated = curatedPool.filter((q) => {
    if (q.regionId !== region.id || q.mode !== mode) return false;
    if (subject !== 'all' && q.subject !== subject) return false;
    if (topic !== 'all' && q.topic !== topic) return false;
    if (examTrack && examTrack !== 'all') {
      if (!matchesExamTrack(q, examTrack)) return false;
    } else if (classLevel !== 'all' && q.classLevel !== classLevel) {
      return false;
    }
    if (sourceFilter && sourceFilter !== 'all' && q.sourceKind !== sourceFilter) {
      return false;
    }
    return true;
  });

  const rng = createRng(seed ?? Date.now());
  const shuffledCurated = shuffleWithRng(filteredCurated, rng);

  // Pure NCERT / PYQ sessions return exact matching curated questions without random filler
  if (curatedOnly && shuffledCurated.length > 0) {
    return isUnlimited ? shuffledCurated : shuffledCurated.slice(0, Math.max(1, desiredCount));
  }

  if (isUnlimited) {
    // Include ALL matching curated questions first, then enrich remaining eligible units
    if (curatedOnly) return shuffledCurated;
    if (mode === 'map') {
      const usedIds = new Set(
        shuffledCurated.filter((q): q is MapQuestion => q.mode === 'map').map((q) => q.targetUnitId),
      );
      const remainingUnits = filterSelectableMapUnits(
        region.id,
        mapData.units,
        skipTinyUnits ?? region.id === 'world',
      ).filter((u) => !usedIds.has(u.id));
      if (remainingUnits.length === 0) return shuffledCurated;
      const extra = generateMapQuestions(region, mapData, {
        count: remainingUnits.length,
        subject,
        topic,
        classLevel,
        seed: (seed ?? Date.now()) + 17,
        excludeUnitIds: usedIds,
        skipTinyUnits,
      });
      return [...shuffledCurated, ...extra];
    }

    const extraCount = Math.max(0, Math.min(40, mapData.units.length) - shuffledCurated.length);
    if (extraCount === 0) return shuffledCurated;
    const extra = generateMcqQuestions(region, mapData, {
      count: extraCount,
      subject,
      topic,
      classLevel,
      seed: (seed ?? Date.now()) + 31,
      skipTinyUnits,
    });
    return [...shuffledCurated, ...extra];
  }

  const targetCount = Math.max(1, desiredCount);
  const selectedCurated = shuffledCurated.slice(0, targetCount);

  if (selectedCurated.length >= targetCount || selectedCurated.length >= mapData.units.length) {
    return selectedCurated;
  }

  const remaining = targetCount - selectedCurated.length;
  if (mode === 'map') {
    const usedIds = new Set(
      selectedCurated.filter((q): q is MapQuestion => q.mode === 'map').map((q) => q.targetUnitId),
    );
    const extra = generateMapQuestions(region, mapData, {
      count: remaining,
      subject,
      topic,
      classLevel,
      seed: (seed ?? Date.now()) + 17,
      excludeUnitIds: usedIds,
      skipTinyUnits,
    });
    return [...selectedCurated, ...extra];
  }

  const extra = generateMcqQuestions(region, mapData, {
    count: remaining,
    subject,
    topic,
    classLevel,
    seed: (seed ?? Date.now()) + 31,
    skipTinyUnits,
  });
  return [...selectedCurated, ...extra];
}
