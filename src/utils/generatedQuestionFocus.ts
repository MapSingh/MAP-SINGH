const FOCUS_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'you', 'are',
  'was', 'were', 'have', 'has', 'had', 'not', 'but', 'all', 'any', 'can',
  'quiz', 'practice', 'question', 'questions', 'give', 'please', 'about',
  'map', 'mcq', 'drill', 'test', 'start', 'show', 'make', 'want', 'need',
  'india', 'indian', 'world', 'me', 'on', 'class', 'chapter', 'ncert',
  'board', 'exam', 'some', 'more', 'also', 'just',
  'कक्षा', 'प्रश्न', 'प्रश्नों', 'क्विज', 'अभ्यास', 'दो', 'मुझे', 'बारे',
]);

const NONSENSE_PROMPT = /\b(asdf|qwerty|lorem|ipsum|foo|bar|baz|blah|xxx|test123|nonsense)\b/i;

const PHRASE_ALIASES: Array<[RegExp, string]> = [
  [/\btropic of cancer\b/gi, ' tropiccancer '],
  [/कर्क\s*रेखा/g, ' tropiccancer '],
  [/\bwest flowing\b/gi, ' westflowing '],
  [/पश्चिम\s*वाहिनी/g, ' westflowing '],
  [/\biron ore\b/gi, ' ironore '],
  [/लौह\s*अयस्क/g, ' ironore '],
  [/\bwest flowing rivers\b/gi, ' westflowing river '],
];

const TOKEN_ALIASES: Record<string, string> = {
  dam: 'dam',
  dams: 'dam',
  बांध: 'dam',
  बाँध: 'dam',
  बांधों: 'dam',
  बाँधों: 'dam',
  mine: 'mine',
  mines: 'mine',
  खान: 'mine',
  खानों: 'mine',
  ore: 'ore',
  अयस्क: 'ore',
  river: 'river',
  rivers: 'river',
  नदी: 'river',
  नदियाँ: 'river',
  नदियों: 'river',
  lake: 'lake',
  lakes: 'lake',
  झील: 'lake',
  झीलें: 'lake',
  state: 'state',
  states: 'state',
  राज्य: 'state',
  राज्यों: 'state',
  rajasthan: 'rajasthan',
  राजस्थान: 'rajasthan',
  gujarat: 'gujarat',
  गुजरात: 'gujarat',
};

export function normalizeFocusKey(text: string): string {
  let out = text.normalize('NFKC');
  for (const [pattern, replacement] of PHRASE_ALIASES) {
    out = out.replace(pattern, replacement);
  }
  return out
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function canonicalToken(token: string): string {
  if (TOKEN_ALIASES[token]) return TOKEN_ALIASES[token];
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss') && TOKEN_ALIASES[token.slice(0, -1)]) {
    return TOKEN_ALIASES[token.slice(0, -1)];
  }
  return token;
}

export function focusTokens(text: string): string[] {
  return normalizeFocusKey(text)
    .split(' ')
    .filter((token) => (token.length >= 3 || /^\d+$/.test(token)) && !FOCUS_STOPWORDS.has(token))
    .map(canonicalToken);
}

export function focusSignature(text: string): string {
  return [...new Set(focusTokens(text))].sort().join(' ');
}

export function studentPromptLooksProper(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 3 || NONSENSE_PROMPT.test(trimmed)) return false;
  return focusTokens(trimmed).length > 0;
}

/** True only when two prompts are the same request, including the same request in Hindi or English. */
export function focusesAreSameRequest(a: string, b: string): boolean {
  const left = focusSignature(a);
  const right = focusSignature(b);
  return Boolean(left) && left === right;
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
