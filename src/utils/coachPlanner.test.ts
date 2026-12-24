import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_QUESTIONS } from '../data/questions';
import {
  buildMissedQuestionsCoachPrompt,
  buildPyqCoachPrompt,
  detectRegionFromText,
  formatCoachStudentContext,
  getCoachStarterPrompts,
  matchBankQuestionsByKeywords,
  normalizeCoachRegionId,
  normalizeCoachTopic,
  resolvePreferredRegionForTopic,
  resolveUnitIdFromList,
  sanitizeCoachMapQuestions,
  sanitizeCoachMcqQuestions,
  sanitizeCoachSessionPlan,
} from './coachPlanner';

test('normalizeCoachTopic maps exact names and fuzzy keywords to real bank topics', () => {
  assert.equal(normalizeCoachTopic('Dams & Water Projects'), 'Dams & Water Projects');
  assert.equal(normalizeCoachTopic('dams and reservoirs'), 'Dams & Water Projects');
  assert.equal(normalizeCoachTopic('iron ore mines'), 'Mines & Minerals');
  assert.equal(normalizeCoachTopic('tiger reserves and national parks'), 'National Parks & Sanctuaries');
  assert.equal(normalizeCoachTopic('unknown random gibberish'), 'all');
});

test('normalizeCoachRegionId resolves slugs, names, and falls back to india', () => {
  assert.equal(normalizeCoachRegionId('india'), 'india');
  assert.equal(normalizeCoachRegionId('Rajasthan'), 'rajasthan');
  assert.equal(normalizeCoachRegionId('Uttar Pradesh'), 'uttar-pradesh');
  assert.equal(normalizeCoachRegionId('World'), 'world');
  assert.equal(normalizeCoachRegionId('nonexistent-island'), 'india');
});

test('sanitizeCoachSessionPlan validates fields, clamps counts, preserves customFocus, and enforces mode marking rules', () => {
  const mapPlan = sanitizeCoachSessionPlan({
    title: 'Class 10 Dams Drill',
    customFocus: 'Tropic of Cancer States',
    regionId: 'India',
    mode: 'map',
    subject: 'Geography',
    topic: 'dams',
    examTrack: 'class-10',
    sourceFilter: 'ncert',
    markingScheme: 'upsc', // must downgrade to 'none' in map mode
    desiredCount: 99,
    reason: 'Matches CBSE Class 10 board list.',
  });
  assert.ok(mapPlan);
  assert.equal(mapPlan.regionId, 'india');
  assert.equal(mapPlan.topic, 'Dams & Water Projects');
  assert.equal(mapPlan.customFocus, 'Tropic of Cancer States');
  assert.equal(mapPlan.markingScheme, 'none');
  assert.equal(mapPlan.desiredCount, 25);

  const mcqPlan = sanitizeCoachSessionPlan({
    regionId: 'world',
    mode: 'mcq',
    subject: 'Geography',
    topic: 'straits',
    examTrack: 'upsc',
    sourceFilter: 'pyq',
    markingScheme: 'upsc',
    desiredCount: 2, // clamps up to 5
  });
  assert.ok(mcqPlan);
  assert.equal(mcqPlan.mode, 'mcq');
  assert.equal(mcqPlan.markingScheme, 'upsc');
  assert.equal(mcqPlan.desiredCount, 5);
  assert.equal(mcqPlan.topic, 'Borders, Straits & Coasts');
});

test('resolveUnitIdFromList and sanitizeCoachMapQuestions strictly validate real SVG targets', () => {
  const indiaUnits = [
    { id: 'gj', name: 'Gujarat' },
    { id: 'rj', name: 'Rajasthan' },
    { id: 'mp', name: 'Madhya Pradesh' },
    { id: 'ct', name: 'Chhattisgarh' },
    { id: 'od', name: 'Odisha' },
  ];

  assert.equal(resolveUnitIdFromList('gj', 'Gujarat', indiaUnits)?.id, 'gj');
  assert.equal(resolveUnitIdFromList('cg', 'Chattisgarh', indiaUnits)?.id, 'ct');
  assert.equal(resolveUnitIdFromList('or', 'Orissa', indiaUnits)?.id, 'od');
  assert.equal(resolveUnitIdFromList('xx', 'Atlantis', indiaUnits), null);

  const sanitized = sanitizeCoachMapQuestions(
    [
      {
        prompt: 'Click the westernmost state crossed by the Tropic of Cancer.',
        hint: 'Home to the Rann of Kutch.',
        targetUnitId: 'gj',
        targetName: 'Gujarat',
        explanation: 'The Tropic of Cancer enters India through Gujarat.',
        classLevel: 9,
      },
      {
        prompt: 'Click a fake state that does not exist on the map.',
        targetUnitId: 'zz',
        targetName: 'Narnia',
      },
      {
        prompt: 'Click the central state crossed by the Tropic of Cancer.',
        targetUnitId: 'cg', // alias -> ct
        targetName: 'Chhattisgarh',
        classLevel: 99, // clamps safely
      },
      {
        prompt: 'Click the westernmost state crossed by the Tropic of Cancer.',
        targetUnitId: 'gj',
        targetName: 'Gujarat',
      },
    ],
    'india',
    indiaUnits,
    { topic: 'Tropic of Cancer', idPrefix: 'test-map' },
  );

  assert.equal(sanitized.length, 2);
  assert.equal(sanitized[0].targetUnitId, 'gj');
  assert.equal(sanitized[0].sourceLabel, 'AI Coach');
  assert.equal(sanitized[1].targetUnitId, 'ct');
  assert.equal(sanitized[1].targetName, 'Chhattisgarh');
  assert.equal(sanitized[1].classLevel, 10);
});

test('sanitizeCoachMcqQuestions validates 4 unique options and answer indices', () => {
  const sanitized = sanitizeCoachMcqQuestions(
    [
      {
        prompt: 'Which river flows westward into the Arabian Sea through a rift valley?',
        options: ['Narmada', 'Godavari', 'Krishna', 'Kaveri'],
        correctIndex: 0,
        hint: 'Flows between Vindhya and Satpura.',
        explanation: 'The Narmada flows westward between Vindhya and Satpura ranges.',
      },
      {
        prompt: 'Invalid question with duplicate options',
        options: ['Ganga', 'ganga', 'Yamuna', 'Son'],
        correctIndex: 0,
      },
      {
        prompt: 'Invalid question with bad index',
        options: ['A', 'B', 'C', 'D'],
        correctIndex: 7,
      },
      {
        prompt: 'Which pass connects Leh to the Kashmir Valley?',
        options: ['Zoji La', 'Nathu La', 'Lipulekh', 'Bomdi La'],
        correctOptionId: 'a',
      },
    ],
    'india',
    { topic: 'Rivers & Passes', idPrefix: 'test-mcq' },
  );

  assert.equal(sanitized.length, 2);
  assert.equal(sanitized[0].correctOptionId, 'a');
  assert.equal(sanitized[0].options.length, 4);
  assert.equal(sanitized[1].correctOptionId, 'a');
});

test('detectRegionFromText picks the right map from natural prompts', () => {
  assert.equal(detectRegionFromText('Quiz me on European capitals on the map', 'india'), 'europe');
  assert.equal(detectRegionFromText('ASEAN countries map drill', 'india'), 'asia');
  assert.equal(detectRegionFromText('Tropic of Cancer states', 'europe'), 'india');
  assert.equal(detectRegionFromText('MP national parks drill', 'india'), 'madhya-pradesh');
  assert.equal(detectRegionFromText('Give me Rajasthan forts', 'india'), 'rajasthan');
  assert.equal(detectRegionFromText('General map drill', 'world'), 'world');
});

test('matchBankQuestionsByKeywords returns topic-relevant curated questions', () => {
  const ironMatches = matchBankQuestionsByKeywords(
    ALL_QUESTIONS,
    'iron ore mines',
    'map',
    'india',
    5,
  );
  assert.ok(ironMatches.length > 0);
  assert.ok(
    ironMatches.some((q) =>
      `${q.prompt} ${q.topic} ${q.explanation}`.toLowerCase().includes('iron'),
    ),
  );
});

test('formatCoachStudentContext and starter prompts surface class and weak topics', () => {
  const attempts = [
    {
      id: 'a1',
      userId: 'guest',
      mode: 'mcq' as const,
      regionId: 'india',
      regionName: 'India',
      subject: 'Geography',
      topic: 'Mines & Minerals',
      classLevel: 10,
      score: 100,
      maxScore: 500,
      correctCount: 1,
      firstTryCount: 1,
      totalQuestions: 5,
      accuracy: 20,
      timeSeconds: 60,
      completedAtIso: '2026-12-01T00:00:00.000Z',
    },
  ];
  const ctx = formatCoachStudentContext(
    { displayName: 'Student', studentClass: 10, totalQuizzes: 1, totalCorrect: 1, totalQuestions: 5 },
    attempts,
  );
  assert.ok(ctx.includes('Class 10'));
  assert.ok(ctx.includes('Mines & Minerals (20%)'));

  const starters = getCoachStarterPrompts(10, attempts);
  assert.equal(starters.length, 4);
  assert.ok(starters[0].includes('Mines & Minerals'));
});

test('contextual coach prompt builders include missed questions, exam scheme, and topic region fallback', () => {
  const missedPrompt = buildMissedQuestionsCoachPrompt(
    'India',
    ['Locate Hirakud Dam', 'Click Bailadila Iron Ore Mine'],
    'map',
  );
  assert.ok(missedPrompt.includes('India'));
  assert.ok(missedPrompt.includes('Hirakud Dam'));
  assert.ok(missedPrompt.includes('Bailadila'));

  const pyqPrompt = buildPyqCoachPrompt({
    examTrackLabel: 'UPSC Prelims',
    regionName: 'India',
    subject: 'Geography',
    topic: 'Dams & Water Projects',
    markingScheme: 'upsc',
  });
  assert.ok(pyqPrompt.includes('UPSC Prelims'));
  assert.ok(pyqPrompt.includes('Dams & Water Projects'));
  assert.ok(pyqPrompt.includes('-1/3'));

  assert.equal(resolvePreferredRegionForTopic('Dams & Water Projects'), 'india');
  assert.equal(resolvePreferredRegionForTopic('NonexistentTopicXYZ'), 'india');
});

