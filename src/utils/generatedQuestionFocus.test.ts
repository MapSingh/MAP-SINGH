import assert from 'node:assert/strict';
import test from 'node:test';
import {
  focusesAreSameRequest,
  questionPromptOverlap,
} from './generatedQuestionFocus';

test('the same student request reuses one stored question set', () => {
  assert.equal(
    focusesAreSameRequest('Quiz me on Tropic of Cancer states', 'tropic of cancer states'),
    true,
  );
  assert.equal(focusesAreSameRequest('class 10 dams', 'please give class 10 dam questions'), true);
  assert.equal(focusesAreSameRequest('class 10 dams', 'कक्षा 10 के बांध'), true);
  assert.equal(focusesAreSameRequest('Tropic of Cancer states', 'कर्क रेखा के राज्य'), true);
  assert.equal(
    focusesAreSameRequest('iron ore mines of India', 'west flowing rivers of India'),
    false,
  );
  assert.equal(focusesAreSameRequest('iron ore', 'iron ore mines of India'), false);
  assert.equal(focusesAreSameRequest('class 12 dams of India', 'class 10 dams of India'), false);
  assert.equal(focusesAreSameRequest('class 10 dams', 'class 10 ore mines'), false);
  assert.equal(focusesAreSameRequest('class 10 dams', 'class 10 dams of Rajasthan'), false);
  assert.equal(focusesAreSameRequest('कर्क रेखा के राज्य', 'पश्चिम वाहिनी नदियाँ'), false);
  assert.equal(focusesAreSameRequest('कर्क रेखा के राज्य', 'कर्क रेखा के राज्य'), true);
});

test('a new AI set is rejected when it copies another prompt’s questions', () => {
  const overlap = questionPromptOverlap(
    ['Click the state with Bailadila iron ore.', 'Click the Kudremukh iron ore belt.'],
    ['Click the state with Bailadila iron ore.', 'Click Odisha for iron ore.'],
  );
  assert.equal(overlap, 0.5);
});
