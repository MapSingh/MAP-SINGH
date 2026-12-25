import type { MapQuestion, McqOption, McqQuestion } from '../data/questions';
import { INDIA_STATE_NAME } from '../data/banks/helpers';

const INDIA_STATES_ONLY: string[] = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
  'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand',
  'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
  'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab',
  'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

const INDIA_UTS_ONLY: string[] = [
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli',
  'Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Lakshadweep', 'Puducherry',
];

const INDIA_UT_NAMES = new Set(INDIA_UTS_ONLY);

const WORLD_MAJOR_COUNTRIES: string[] = [
  'Algeria', 'Argentina', 'Australia', 'Bolivia', 'Botswana', 'Brazil',
  'Canada', 'Chile', 'China', 'Colombia', 'Democratic Republic of the Congo',
  'Denmark', 'Djibouti', 'Ecuador', 'Egypt', 'Ethiopia', 'Finland', 'France',
  'Germany', 'Greenland', 'Iceland', 'India', 'Indonesia', 'Iran', 'Iraq',
  'Italy', 'Japan', 'Jordan', 'Kazakhstan', 'Kenya', 'Laos', 'Madagascar',
  'Mexico', 'Mongolia', 'Morocco', 'Myanmar', 'Namibia', 'New Zealand',
  'Nigeria', 'Norway', 'Pakistan', 'Panama', 'Papua New Guinea', 'Peru',
  'Poland', 'Russia', 'Saudi Arabia', 'South Africa', 'South Korea', 'Spain',
  'Sri Lanka', 'Sudan', 'Sweden', 'Switzerland', 'Tanzania', 'Thailand',
  'Türkiye', 'Ukraine', 'United Kingdom', 'United States', 'Uzbekistan',
  'Venezuela', 'Vietnam',
];

const DISTRICT_DISTRACTORS: Record<string, string[]> = {
  rajasthan: [
    'Jaipur', 'Jodhpur', 'Udaipur', 'Jaisalmer', 'Bikaner', 'Kota', 'Ajmer',
    'Alwar', 'Bhilwara', 'Chittorgarh', 'Sawai Madhopur', 'Sirohi',
    'Hanumangarh', 'Ganganagar', 'Barmer', 'Nagaur', 'Bharatpur', 'Banswara',
  ],
  'uttar-pradesh': [
    'Lucknow', 'Varanasi', 'Agra', 'Prayagraj', 'Kanpur Nagar', 'Meerut',
    'Jhansi', 'Gorakhpur', 'Sonbhadra', 'Lakhimpur Kheri', 'Mathura',
    'Ayodhya', 'Bareilly', 'Aligarh', 'Moradabad', 'Saharanpur', 'Mirzapur',
  ],
  maharashtra: [
    'Mumbai', 'Pune', 'Nagpur', 'Nashik', 'Aurangabad', 'Kolhapur',
    'Ratnagiri', 'Raigad', 'Solapur', 'Thane', 'Satara', 'Amravati',
    'Nanded', 'Sangli', 'Jalgaon', 'Chandrapur',
  ],
  'madhya-pradesh': [
    'Bhopal', 'Indore', 'Gwalior', 'Jabalpur', 'Ujjain', 'Raisen', 'Panna',
    'Singrauli', 'Sagar', 'Rewa', 'Satna', 'Ratlam', 'Khargone', 'Chhindwara',
    'Mandla', 'Balaghat', 'Betul',
  ],
  gujarat: [
    'Gandhinagar', 'Ahmedabad', 'Surat', 'Vadodara', 'Rajkot', 'Kutch',
    'Bhavnagar', 'Jamnagar', 'Porbandar', 'Navsari', 'Anand', 'Narmada',
    'Gir Somnath', 'Junagadh', 'Bharuch', 'Mehsana',
  ],
};

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function normalizeAnswerName(q: MapQuestion): string {
  if (q.regionId === 'india' && INDIA_STATE_NAME[q.targetUnitId]) {
    return INDIA_STATE_NAME[q.targetUnitId];
  }
  return q.targetName;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getEntityPronoun(regionId: string): string {
  if (regionId === 'india') return 'this state';
  if (regionId === 'world') return 'this country';
  return 'this district';
}

function maskAnswerLeaks(text: string, answer: string, regionId: string): string {
  if (!answer || answer.length < 4) return text;
  const escaped = escapeRegExp(answer);
  const pronoun = getEntityPronoun(regionId);
  const possessive = `${pronoun}’s`;
  let out = text;

  // Replace possessive references first: "Assam's only" -> "this state's only"
  out = out.replace(new RegExp(`\\b${escaped}[’']s\\b`, 'gi'), possessive);
  // Replace compound phrases where blanking reads naturally (e.g., "Gulf of Mexico", "Mt. Kenya", "Agra Fort", "Rajasthan Atomic")
  out = out.replace(
    new RegExp(`(Gulf of|Sea of|Bay of|Strait of|Mt\\.|Mount|Fort|Atomic|Hill Forts of|Sorrow of|Lifeline of|Rice Bowl of|in)\\s+${escaped}\\b`, 'gi'),
    (match, prefix: string) => {
      if (/^(Sorrow of|Lifeline of|Rice Bowl of|in|Hill Forts of)$/i.test(prefix)) {
        return `${prefix} ${pronoun}`;
      }
      return `${prefix} ______`;
    },
  );
  // Replace remaining standalone mentions of the answer name
  out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), '______');
  // Avoid root-word giveaway for Manipur / Manipuri classical dance in MCQ mode
  if (answer.toLowerCase() === 'manipur') {
    out = out.replace(/\bManipuri\s*\(Raas Lila\)/gi, 'Raas Lila');
  }
  return out;
}

/**
 * Rewrites imperative map instructions ("Click the state...", "Locate...")
 * into clean, natural exam-style MCQ phrasing with zero answer leaks.
 */
export function rewriteMapPromptToMcq(
  prompt: string,
  regionId: string,
  answerName = '',
): string {
  let text = prompt.trim();

  // Strip leading named district/state answers: "Locate Aurangabad (...), site of..."
  if (answerName) {
    const escapedAns = escapeRegExp(answerName);
    const leadingNamed = text.match(
      new RegExp(
        `^(?:Click|Locate|Select|Find)\\s+(?:the\\s+)?${escapedAns}(?:\\s+district)?(?:\\s*\\([^)]*\\))?\\s*(?:,|—|–|-|\\s+on\\s+the|\\s+at\\s+the)\\s*(.+)$`,
        'i',
      ),
    );
    if (leadingNamed && leadingNamed[1]) {
      let rest = leadingNamed[1].trim().replace(/\.+$/, '').replace(/^(which|that)\s+/i, '');
      if (/^site of\b/i.test(rest)) rest = `the ${rest}`;
      const noun =
        regionId === 'india' ? 'state' : regionId === 'world' ? 'country' : 'district';
      text = `Which ${noun} is ${rest}?`;
      return maskAnswerLeaks(text, answerName, regionId);
    }
  }

  // For district prompts like "Click Jaipur, the capital city known as the Pink City."
  const districtNamedMatch = text.match(
    /^(?:Click|Locate|Select|Find)\s+([A-Z][A-Za-z\s]+?)(?:\s+district)?\s*(?:,|\s+—|\s+on\s+the|\s+at\s+the)\s+(.+)$/,
  );
  if (
    regionId !== 'india' &&
    regionId !== 'world' &&
    districtNamedMatch &&
    districtNamedMatch[2]
  ) {
    const rest = districtNamedMatch[2].trim().replace(/\.$/, '');
    const cleanedRest = rest.replace(/^which\s+/i, '').replace(/^that\s+/i, '');
    return maskAnswerLeaks(`Which district is ${cleanedRest}?`, answerName, regionId);
  }

  // Direct imperative prefixes commonly used across curated map questions
  const replacements: Array<[RegExp, string]> = [
    [/^Click India’s smallest state\b/i, 'Which is India’s smallest state'],
    [/^Click India's smallest state\b/i, 'Which is India’s smallest state'],
    [/^Locate India’s newest state\b/i, 'Which is India’s newest state'],
    [/^Locate India's newest state\b/i, 'Which is India’s newest state'],
    [/^Locate India’s smallest state\b/i, 'Which is India’s smallest state'],
    [/^Locate India's smallest state\b/i, 'Which is India’s smallest state'],
    [/^Identify India’s most populous state\b/i, 'Which is India’s most populous state'],
    [/^Click the National Capital Territory of Delhi\.?$/i, 'Which Union Territory serves as India’s National Capital Territory housing Parliament and the Supreme Court?'],
    [/^Click the\s+/i, 'Which '],
    [/^Locate the\s+/i, 'Which '],
    [/^Select the\s+/i, 'Which '],
    [/^Identify the\s+/i, 'Which '],
    [/^Find the\s+/i, 'Which '],
    [/^Point to the\s+/i, 'Which '],
    [/^Click one of the\s+/i, 'Which of these is one of the '],
    [/^Locate one of the\s+/i, 'Which of these is one of the '],
    [/^Click AFRICA’S LARGEST country\b/i, 'Which is Africa’s largest country'],
    [/^Click\s+/i, regionId === 'india' ? 'Which state or UT matches: ' : regionId === 'world' ? 'Which country matches: ' : 'Which district matches: '],
    [/^Locate\s+/i, regionId === 'india' ? 'Which state or UT matches: ' : regionId === 'world' ? 'Which country matches: ' : 'Which district matches: '],
    [/^Select\s+/i, regionId === 'india' ? 'Which state or UT matches: ' : regionId === 'world' ? 'Which country matches: ' : 'Which district matches: '],
    [/^Find\s+/i, regionId === 'india' ? 'Which state or UT matches: ' : regionId === 'world' ? 'Which country matches: ' : 'Which district matches: '],
  ];

  for (const [pattern, replacement] of replacements) {
    if (pattern.test(text)) {
      text = text.replace(pattern, replacement);
      break;
    }
  }

  // Strip leaked target name from phrasing like "Find Sikkim, the small Himalayan state..."
  if (regionId === 'india') {
    const indiaNamed = prompt.match(
      /^(?:Click|Locate|Select|Find)\s+(Sikkim|Assam|Rajasthan|Kerala|Gujarat|Bihar|Maharashtra|Punjab|Goa|Delhi|Odisha|Karnataka|Telangana|Jharkhand|Haryana|Manipur|Meghalaya|Mizoram|Nagaland|Tripura|Uttarakhand|Chhattisgarh|West Bengal|Uttar Pradesh|Madhya Pradesh|Andhra Pradesh|Arunachal Pradesh|Himachal Pradesh|Tamil Nadu)\s*,\s*(.+)$/i,
    );
    if (indiaNamed) {
      text = `Which state is ${indiaNamed[2].trim().replace(/\.$/, '')}`;
    }
  }

  // Smooth out participial clauses ("Which state housing X" -> "Which state houses X")
  const verbFixes: Array<[RegExp, string]> = [
    [/^Which ([^,.;:]+?)\s+through which\s+/i, 'Identify the $1 through which '],
    [/^Which ([^,.;:]+?)\s+in which\s+/i, 'Identify the $1 in which '],
    [/^Which ([^,.;:]+?)\s+on which\s+/i, 'Identify the $1 on which '],
    [/^Which ([^,.;:]+?)\s+from which\s+/i, 'Identify the $1 from which '],
    [/^Which ([^,.;:]+?)\s+where\s+/i, 'Identify the $1 where '],
    [/^(Which [^,.;:]+?)\s+whose capital is\s+([^,.;:?]+)(?=\s|[?.!]|$)/i, '$1 has $2 as its capital'],
    [/^(Which [^,.;:]+?)\s+whose capital\s+/i, '$1 has its capital '],
    [/^(Which [^,.;:]+?)\s+whose\s+/i, '$1 has the following distinction — its '],
    [/^(Which [^,.;:]+?)\s+holding\s+/i, '$1 holds '],
    [/^(Which [^,.;:]+?)\s+containing\s+/i, '$1 contains '],
    [/^(Which [^,.;:]+?)\s+housing\s+/i, '$1 houses '],
    [/^(Which [^,.;:]+?)\s+having\s+/i, '$1 has '],
    [/^(Which [^,.;:]+?)\s+hosting\s+/i, '$1 hosts '],
    [/^(Which [^,.;:]+?)\s+featuring\s+/i, '$1 features '],
    [/^(Which [^,.;:]+?)\s+bordering\s+/i, '$1 borders '],
    [/^(Which [^,.;:]+?)\s+marking\s+/i, '$1 marks '],
    [/^(Which [^,.;:]+?)\s+spanning\s+/i, '$1 spans '],
    [/^(Which [^,.;:]+?)\s+sharing\s+/i, '$1 shares '],
    [/^(Which [^,.;:]+?)\s+producing\s+/i, '$1 produces '],
    [/^(Which [^,.;:]+?)\s+leading\s+/i, '$1 leads '],
    [/^(Which [^,.;:]+?)\s+lying\s+/i, '$1 lies '],
    [/^(Which [^,.;:]+?)\s+sitting\s+/i, '$1 sits '],
    [/^(Which [^,.;:]+?)\s+drained by\s+/i, '$1 is drained by '],
    [/^(Which [^,.;:]+?)\s+traversed by\s+/i, '$1 is traversed by '],
    [/^(Which [^,.;:]+?)\s+crowned by\s+/i, '$1 is crowned by '],
    [/^(Which [^,.;:]+?)\s+blessed with\s+/i, '$1 is blessed with '],
    [/^(Which [^,.;:]+?)\s+famed for\s+/i, '$1 is famed for '],
    [/^(Which [^,.;:]+?)\s+known for\s+/i, '$1 is known for '],
    [/^(Which [^,.;:]+?)\s+named\s+/i, '$1 is named '],
    [/^(Which [^,.;:]+?)\s+located\s+/i, '$1 is located '],
    [/^(Which [^,.;:]+?)\s+situated\s+/i, '$1 is situated '],
    [/^(Which [^,.;:]+?)\s+home to\s+/i, '$1 is home to '],
    [/^(Which [^,.;:]+?)\s+ranked\s+/i, '$1 is ranked '],
    [/^(Which [^,.;:]+?)\s+split by\s+/i, '$1 is split by '],
    [/^(Which [^,.;:]+?)\s+linked to\s+/i, '$1 is linked to '],
    [/^(Which [^,.;:]+?)\s+of\s+([A-Z][^.]+?)\s+classical dance/i, '$1 is associated with $2 classical dance'],
  ];

  for (const [pattern, replacement] of verbFixes) {
    if (pattern.test(text)) {
      text = text.replace(pattern, replacement);
      break;
    }
  }

  text = text.replace(/[.?!]+$/, '');
  if (/^Identify the\b/i.test(text)) {
    text = `${text}.`;
  } else if (!text.endsWith('?')) {
    text = `${text}?`;
  }

  return maskAnswerLeaks(text, answerName, regionId);
}

function getCandidatePool(q: MapQuestion, answer: string): string[] {
  if (q.regionId === 'india') {
    const promptLower = q.prompt.toLowerCase();
    const isUT = INDIA_UT_NAMES.has(answer);
    const mentionsUT =
      promptLower.includes('union territory') ||
      promptLower.includes('territory') ||
      promptLower.includes('archipelago');
    if (isUT || mentionsUT) {
      return [...INDIA_UTS_ONLY, 'Himachal Pradesh', 'Uttarakhand', 'Goa', 'Sikkim'];
    }
    return INDIA_STATES_ONLY;
  }

  if (q.regionId === 'world') {
    return WORLD_MAJOR_COUNTRIES;
  }

  return DISTRICT_DISTRACTORS[q.regionId] ?? [];
}

function pickDistractors(
  pool: string[],
  answer: string,
  seed: number,
  count: number,
): string[] {
  const answerNorm = answer.toLowerCase().trim();
  const eligible = Array.from(
    new Set(pool.filter((name) => name.toLowerCase().trim() !== answerNorm)),
  );
  const picked: string[] = [];
  if (eligible.length === 0) return picked;

  // Deterministic stride selection so every question gets diverse, repeatable options
  let idx = seed % eligible.length;
  const step = Math.max(3, ((seed >>> 5) % 11) | 1);
  let guard = 0;

  while (picked.length < count && guard < eligible.length * 3) {
    const candidate = eligible[idx % eligible.length];
    if (!picked.includes(candidate)) {
      picked.push(candidate);
    }
    idx += step;
    guard++;
  }

  // Safety fill if stride skipped any slots
  for (const candidate of eligible) {
    if (picked.length >= count) break;
    if (!picked.includes(candidate)) {
      picked.push(candidate);
    }
  }

  return picked;
}

/**
 * Converts a curated MapQuestion into a full 4-option MCQ question so students
 * can practice every single map-based geography, history, polity, and exam fact
 * in MCQ mode as well.
 */
export function convertMapQuestionToMcq(q: MapQuestion): McqQuestion {
  const answer = normalizeAnswerName(q);
  const seed = hashString(q.id);
  const pool = getCandidatePool(q, answer);
  const distractors = pickDistractors(pool, answer, seed, 3);

  const rawOptions = [answer, ...distractors];
  // Deterministic Fisher-Yates shuffle
  let s = seed ^ 0x9e3779b9;
  for (let i = rawOptions.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = rawOptions[i];
    rawOptions[i] = rawOptions[j];
    rawOptions[j] = tmp;
  }

  const keys = ['a', 'b', 'c', 'd'] as const;
  const options: McqOption[] = rawOptions.map((text, idx) => ({
    id: keys[idx],
    text,
  }));
  const correctIndex = rawOptions.indexOf(answer);
  const correctOptionId = keys[correctIndex >= 0 ? correctIndex : 0];

  const safePrompt = rewriteMapPromptToMcq(q.prompt, q.regionId, answer);
  const preserveHindi = Boolean(q.hindi) && (q.id.startsWith('ai-') || q.id.startsWith('gen-'));

  return {
    id: `mcq-map-${q.id}`,
    mode: 'mcq',
    regionId: q.regionId,
    subject: q.subject,
    topic: q.topic,
    classLevel: q.classLevel,
    prompt: safePrompt,
    hint: q.hint,
    options,
    correctOptionId,
    explanation: q.explanation,
    sourceKind: q.sourceKind,
    sourceLabel: q.sourceLabel,
    examTags: q.examTags,
    ...(preserveHindi && q.hindi
      ? {
          hindi: {
            prompt: q.hindi.prompt,
            hint: q.hindi.hint,
            explanation: q.hindi.explanation,
            topic: q.hindi.topic,
          },
        }
      : {}),
  };
}

/**
 * Converts an array of MapQuestions into MCQs, preserving exact metadata
 * and skipping any questions with fewer than 3 plausible distractors.
 */
export function convertMapPoolToMcqs(mapQuestions: MapQuestion[]): McqQuestion[] {
  return mapQuestions
    .map(convertMapQuestionToMcq)
    .filter((m) => m.options.length === 4);
}
