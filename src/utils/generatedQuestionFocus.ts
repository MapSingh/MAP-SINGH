const FOCUS_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'you', 'are',
  'was', 'were', 'have', 'has', 'had', 'not', 'but', 'all', 'any', 'can',
  'quiz', 'practice', 'question', 'questions', 'give', 'please', 'about',
  'map', 'mcq', 'drill', 'test', 'start', 'show', 'make', 'want', 'need',
  'india', 'indian', 'world', 'me', 'on', 'class', 'chapter', 'ncert',
  'board', 'exam', 'some', 'more', 'also', 'just',
]);

const GENERIC_TOPIC_WORDS = new Set([
  'mine', 'dam', 'river', 'lake', 'state', 'district', 'country',
  'capital', 'topic', 'set', 'list',
]);

const NONSENSE_PROMPT = /\b(asdf|qwerty|lorem|ipsum|foo|bar|baz|blah|xxx|test123|nonsense)\b/i;

export function normalizeFocusKey(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function stemToken(token: string): string {
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1);
  return token;
}

export function focusTokens(text: string): string[] {
  return normalizeFocusKey(text)
    .split(' ')
    .filter((token) => (token.length >= 3 || /^\d+$/.test(token)) && !FOCUS_STOPWORDS.has(token))
    .map(stemToken);
}

export function focusSignature(text: string): string {
  return [...new Set(focusTokens(text))].sort().join(' ');
}

function numberTokens(tokens: readonly string[]): string[] {
  return tokens.filter((token) => /^\d+$/.test(token)).sort();
}

function contentTokens(tokens: readonly string[]): string[] {
  return tokens.filter((token) => !/^\d+$/.test(token));
}

export function studentPromptLooksProper(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 3 || NONSENSE_PROMPT.test(trimmed)) return false;
  return focusTokens(trimmed).length > 0;
}

/** True when two student prompts are asking for the same stored topic. */
export function focusesAreSameRequest(a: string, b: string): boolean {
  const left = normalizeFocusKey(a);
  const right = normalizeFocusKey(b);
  if (!left || !right) return false;
  if (left === right) return true;

  const leftTokens = focusTokens(a);
  const rightTokens = focusTokens(b);
  if (leftTokens.length === 0 || rightTokens.length === 0) return false;
  if (numberTokens(leftTokens).join(' ') !== numberTokens(rightTokens).join(' ')) return false;

  const leftContent = new Set(contentTokens(leftTokens));
  const rightContent = new Set(contentTokens(rightTokens));
  if (leftContent.size === 0 || rightContent.size === 0) return false;

  const shared = [...leftContent].filter((token) => rightContent.has(token));
  if (shared.length === 0) return false;

  const leftExtra = [...leftContent].filter((token) => !rightContent.has(token));
  const rightExtra = [...rightContent].filter((token) => !leftContent.has(token));
  const extrasAreGeneric = [...leftExtra, ...rightExtra].every((token) => GENERIC_TOPIC_WORDS.has(token));
  if (!extrasAreGeneric) return false;

  const smaller = Math.min(leftContent.size, rightContent.size);
  return shared.length >= smaller;
}

export function normalizeQuestionPrompt(prompt: string): string {
  return normalizeFocusKey(prompt);
}

export function questionPromptOverlap(left: readonly string[], right: readonly string[]): number {
  if (left.length === 0 || right.length === 0) return 0;
  const rightSet = new Set(right.map(normalizeQuestionPrompt));
  const hits = left.filter((prompt) => rightSet.has(normalizeQuestionPrompt(prompt))).length;
  return hits / left.length;
}
