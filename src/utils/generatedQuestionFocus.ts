const FOCUS_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'you', 'are',
  'was', 'were', 'have', 'has', 'had', 'not', 'but', 'all', 'any', 'can',
  'quiz', 'practice', 'question', 'questions', 'give', 'please', 'about',
  'map', 'mcq', 'drill', 'test', 'start', 'show', 'make', 'want', 'need',
  'india', 'indian', 'world', 'me', 'on',
]);

export function normalizeFocusKey(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function focusTokens(text: string): string[] {
  return normalizeFocusKey(text)
    .split(' ')
    .filter((token) => (token.length >= 3 || /^\d+$/.test(token)) && !FOCUS_STOPWORDS.has(token));
}

export function focusSignature(text: string): string {
  return focusTokens(text).join(' ');
}

/** True only when two student prompts are the same stored request. */
export function focusesAreSameRequest(a: string, b: string): boolean {
  const left = normalizeFocusKey(a);
  const right = normalizeFocusKey(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const leftSig = focusSignature(a);
  const rightSig = focusSignature(b);
  return Boolean(leftSig) && leftSig === rightSig;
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
