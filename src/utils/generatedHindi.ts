import type { QuizQuestion } from '../data/questions';
import generatedFactHindi from '../data/generatedFactHindi.json';
import { REGION_NAMES_HI, SUBJECT_LABELS_HI } from '../i18n/translations';
import { lookupPlaceHindi, transliteratePlaceName } from './hindiPlaceNames';
import { isUsableHindi, polishStoredHindi, usableHindiOrUndefined } from './hindiQuality';
import { containsDevanagari, type TranslatedQuestionFields } from './questionTranslation';

const FACT_HINDI = generatedFactHindi as Record<string, string>;

const UNIT_WORDS: Record<string, string> = {
  country: 'देश',
  'state / ut': 'राज्य या केंद्र शासित प्रदेश',
  'state or ut': 'राज्य या केंद्र शासित प्रदेश',
  'state or union territory': 'राज्य या केंद्र शासित प्रदेश',
  'state or union territory that': 'राज्य या केंद्र शासित प्रदेश',
  'union territory': 'केंद्र शासित प्रदेश',
  state: 'राज्य',
  district: 'ज़िला',
  province: 'प्रांत',
  region: 'क्षेत्र',
  island: 'द्वीप',
  territory: 'क्षेत्र',
};

const ZONES: Record<string, string> = {
  northern: 'उत्तरी',
  southern: 'दक्षिणी',
  eastern: 'पूर्वी',
  western: 'पश्चिमी',
  northeastern: 'उत्तर-पूर्वी',
  northwestern: 'उत्तर-पश्चिमी',
  southeastern: 'दक्षिण-पूर्वी',
  southwestern: 'दक्षिण-पश्चिमी',
  central: 'मध्य',
  north: 'उत्तर',
  south: 'दक्षिण',
  east: 'पूर्व',
  west: 'पश्चिम',
};

const TOPICS_HI: Record<string, string> = {
  'Countries & Capitals': 'देश और राजधानियाँ',
  'States & Capitals': 'राज्य और राजधानियाँ',
  'Administrative Capitals': 'प्रशासनिक राजधानियाँ',
  'District Locations': 'ज़िलों की स्थिति',
  'States & Districts': 'राज्य और ज़िले',
  'Industry & Trade Hubs': 'उद्योग और व्यापार केंद्र',
  'Rivers & Lakes': 'नदियाँ और झीलें',
  'Freedom Movement': 'स्वतंत्रता आंदोलन',
  'Ancient & Medieval Sites': 'प्राचीन और मध्यकालीन स्थल',
  'Agriculture & Soil': 'कृषि और मिट्टी',
  'National Parks & Sanctuaries': 'राष्ट्रीय उद्यान और अभयारण्य',
  'Physical Features': 'भौतिक स्वरूप',
};

const TERMS_HI: Record<string, string> = {
  rice: 'चावल',
  wheat: 'गेहूँ',
  cotton: 'कपास',
  tea: 'चाय',
  coffee: 'कॉफी',
  coal: 'कोयला',
  gold: 'सोना',
  copper: 'तांबा',
  iron: 'लोहा',
  'iron ore': 'लौह अयस्क',
  cement: 'सीमेंट',
  tourism: 'पर्यटन',
  river: 'नदी',
  lake: 'झील',
  dam: 'बाँध',
  park: 'उद्यान',
  'national park': 'राष्ट्रीय उद्यान',
  sanctuary: 'अभयारण्य',
  capital: 'राजधानी',
  'this region': 'यह क्षेत्र',
};

function regionHi(regionId: string, fallback: string): string {
  return REGION_NAMES_HI[regionId] ?? fallback;
}

function unitWordHi(word: string): string {
  const cleaned = word.toLowerCase().replace(/\s+that$/i, '').trim();
  return UNIT_WORDS[cleaned] ?? UNIT_WORDS[word.toLowerCase()] ?? 'क्षेत्र';
}

function looksLikePlaceName(english: string, hindi: string): boolean {
  if (!hindi || !containsDevanagari(hindi)) return false;
  if (/कहा जाता|जगह|स्थान|नामक|बुलाया/.test(hindi)) return false;
  if (english.split(/\s+/).length === 1 && hindi.split(/\s+/).length >= 3) return false;
  if (hindi.length > Math.max(24, english.length * 3)) return false;
  return true;
}

export function placeHi(name: string): string {
  const trimmed = name.trim().replace(/[’‘]/g, "'");
  if (!trimmed) return trimmed;
  const override = lookupPlaceHindi(trimmed) ?? lookupPlaceHindi(name.trim());
  if (override) return override;
  const stored = usableHindiOrUndefined(FACT_HINDI[trimmed] ?? FACT_HINDI[name.trim()], trimmed);
  if (stored && looksLikePlaceName(trimmed, stored)) return stored;
  if (containsDevanagari(trimmed)) return trimmed;
  if (/^\p{L}[\p{L} .'-]*$/u.test(trimmed) && trimmed.length <= 40) {
    const transliterated = transliteratePlaceName(trimmed);
    if (containsDevanagari(transliterated) && looksLikePlaceName(trimmed, transliterated)) return transliterated;
  }
  return trimmed;
}

function replaceKnownPlaces(text: string): string {
  let out = text;
  const names = Object.keys(PLACE_NAME_INDEX).sort((a, b) => b.length - a.length);
  for (const name of names) {
    const pattern = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g');
    out = out.replace(pattern, PLACE_NAME_INDEX[name]);
  }
  return out;
}

const PLACE_NAME_INDEX: Record<string, string> = {};

function rememberPlaces(): void {
  if (Object.keys(PLACE_NAME_INDEX).length > 0) return;
  for (const [english, hindi] of Object.entries(FACT_HINDI)) {
    if (!/^[A-Z][A-Za-zÀ-ÿ .'-]{1,40}$/.test(english)) continue;
    const usable = usableHindiOrUndefined(hindi, english) ?? lookupPlaceHindi(english);
    if (usable) PLACE_NAME_INDEX[english] = usable;
  }
  for (const [english, hindi] of Object.entries(
    // local overrides win
    Object.fromEntries(
      Object.entries(FACT_HINDI)
        .filter(([key]) => lookupPlaceHindi(key))
        .map(([key]) => [key, lookupPlaceHindi(key)!]),
    ),
  )) {
    PLACE_NAME_INDEX[english] = hindi;
  }
}

function cueHi(cue: string): string {
  rememberPlaces();
  const cleaned = cue.replace(/\?+$/, '').replace(/\bthis region\b/gi, 'यह क्षेत्र').trim();
  const stored = usableHindiOrUndefined(FACT_HINDI[cleaned] ?? FACT_HINDI[cue], cleaned);
  if (stored) return replaceKnownPlaces(stored);
  const term = TERMS_HI[cleaned.toLowerCase()];
  if (term) return term;
  const rewritten = rewriteLooseEnglish(cleaned);
  if (isUsableHindi(rewritten, cleaned)) return rewritten;
  return replaceKnownPlaces(cleaned);
}

function zoneHi(zone: string): string {
  return ZONES[zone.toLowerCase()] ?? zone;
}

function rewriteLooseEnglish(text: string): string {
  rememberPlaces();
  let out = text
    .replace(/\bthis region\b/gi, 'यह क्षेत्र')
    .replace(/\bstate or union territory\b/gi, 'राज्य या केंद्र शासित प्रदेश')
    .replace(/\bstate or ut\b/gi, 'राज्य या केंद्र शासित प्रदेश')
    .replace(/\bunion territory\b/gi, 'केंद्र शासित प्रदेश')
    .replace(/\bdistrict\b/gi, 'ज़िला')
    .replace(/\bcountry\b/gi, 'देश')
    .replace(/\bstate\b/gi, 'राज्य');
  out = replaceKnownPlaces(out);
  for (const [english, hindi] of Object.entries(TERMS_HI)) {
    out = out.replace(new RegExp(`\\b${english}\\b`, 'gi'), hindi);
  }
  return polishStoredHindi(out);
}

function storedFactHi(text: string): string | undefined {
  const stored = usableHindiOrUndefined(FACT_HINDI[text], text);
  if (!stored) return undefined;
  return polishGeneratedHindi(replaceKnownPlaces(stored));
}

function translateGeneratedText(text: string, regionId: string): string {
  rememberPlaces();
  let out = text;
  const regionName = regionHi(regionId, '');
  if (regionName) {
    out = out.replaceAll(new RegExp(`\\b${regionId.replace(/-/g, '[ -]')}\\b`, 'gi'), regionName);
  }

  const rules: Array<[RegExp, (...args: string[]) => string]> = [
    [/^Identify and click the (.+) whose capital is (.+)\.$/i, (_m, unit, capital) => `${unitWordHi(unit)} पर क्लिक करें जिसकी राजधानी ${placeHi(capital)} है।`],
    [/^Which (.+) has (.+) as its capital\?$/i, (_m, unit, capital) => `किस ${unitWordHi(unit)} की राजधानी ${placeHi(capital)} है?`],
    [/^Locate the (.+) known for (.+)\.$/i, (_m, unit, cue) => `${cueHi(cue)} के लिए प्रसिद्ध ${unitWordHi(unit)} खोजें।`],
    [/^Which (.+) in (.+) is known for (.+)\?$/i, (_m, unit, region, cue) => `${placeHi(region)} में कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} के लिए जाना जाता है?`],
    [/^Which (.+) is known for (.+)\?$/i, (_m, unit, cue) => `कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} के लिए जाना जाता है?`],
    [/^Click the (.+) closely linked with (.+)\.$/i, (_m, unit, cue) => `${cueHi(cue)} से जुड़े ${unitWordHi(unit)} पर क्लिक करें।`],
    [/^Which (.+) in (.+) is closely linked with (.+)\?$/i, (_m, unit, region, cue) => `${placeHi(region)} में कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} से जुड़ा है?`],
    [/^Locate the (.+) associated with: (.+)\.$/i, (_m, unit, cue) => `${cueHi(cue)} से जुड़े ${unitWordHi(unit)} को खोजें।`],
    [/^Which (.+) in (.+) is associated with (.+)\?$/i, (_m, unit, region, cue) => `${placeHi(region)} में कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} से जुड़ा है?`],
    [/^Identify the (.+) famous for producing (.+)\.$/i, (_m, unit, cue) => `${cueHi(cue)} उत्पादन के लिए प्रसिद्ध ${unitWordHi(unit)} पहचानें।`],
    [/^Which (.+) in (.+) is famous for producing (.+)\?$/i, (_m, unit, region, cue) => `${placeHi(region)} में कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} उत्पादन के लिए प्रसिद्ध है?`],
    [/^Locate the (.+) that houses (.+)\.$/i, (_m, unit, cue) => `वह ${unitWordHi(unit)} खोजें जहाँ ${cueHi(cue)} स्थित है।`],
    [/^Which (.+) in (.+) houses (.+)\?$/i, (_m, unit, region, cue) => `${placeHi(region)} में कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} का घर है?`],
    [/^Click the (.+) containing (.+)\.$/i, (_m, unit, cue) => `${cueHi(cue)} वाले ${unitWordHi(unit)} पर क्लिक करें।`],
    [/^Which (.+) in (.+) contains (.+)\?$/i, (_m, unit, region, cue) => `${placeHi(region)} में किस ${unitWordHi(unit)} में ${cueHi(cue)} है?`],
    [/^Locate and click the (.+): (.+)\.$/i, (_m, unit, cue) => `${unitWordHi(unit)} खोजकर क्लिक करें: ${cueHi(cue)}।`],
    [/^Which (.+) in (.+) matches: (.+)\?$/i, (_m, unit, region, cue) => `${placeHi(region)} में कौन-सा ${unitWordHi(unit)} इससे मेल खाता है: ${cueHi(cue)}?`],
    [/^Which (.+) matches: (.+)\?$/i, (_m, unit, cue) => `कौन-सा ${unitWordHi(unit)} इससे मेल खाता है: ${cueHi(cue)}?`],
    [/^Locate and click (.+), the administrative capital district of (.+)\.$/i, (_m, unit, region) => `${placeHi(region)} की प्रशासनिक राजधानी ${placeHi(unit)} खोजकर क्लिक करें।`],
    [/^Locate and click (.+) on the (.+) map\.$/i, (_m, unit, region) => `${placeHi(region)} के मानचित्र पर ${placeHi(unit)} खोजकर क्लिक करें।`],
    [/^Locate and click (.+) \((.+)\) on the (.+) map\.$/i, (_m, unit, word, region) => `${placeHi(region)} के मानचित्र पर ${placeHi(unit)} (${unitWordHi(word)}) खोजकर क्लिक करें।`],
    [/^What is the official capital of (.+)\?$/i, (_m, region) => `${placeHi(region)} की आधिकारिक राजधानी क्या है?`],
    [/^What is the capital city of (.+)\?$/i, (_m, unit) => `${placeHi(unit)} की राजधानी क्या है?`],
    [/^In which geographic section of (.+) is (.+) situated\?$/i, (_m, region, unit) => `${placeHi(unit)}, ${placeHi(region)} के किस भौगोलिक भाग में स्थित है?`],
    [/^(.+) serves as the capital district of (.+)\.$/i, (_m, unit, region) => `${placeHi(unit)}, ${placeHi(region)} की राजधानी वाला ज़िला है।`],
    [/^(.+) lies in the (.+) area of the (.+) map\.$/i, (_m, unit, zone, region) => `${placeHi(unit)}, ${placeHi(region)} मानचित्र के ${zoneHi(zone)} भाग में स्थित है।`],
    [/^(.+) is situated in the (.+) region of (.+)\.$/i, (_m, unit, zone, region) => `${placeHi(unit)}, ${placeHi(region)} के ${zoneHi(zone)} क्षेत्र में स्थित है।`],
    [/^(.+) lies in the (.+) part of (.+)\.$/i, (_m, unit, zone, region) => `${placeHi(unit)}, ${placeHi(region)} के ${zoneHi(zone)} भाग में स्थित है।`],
    [/^(.+) is the official capital of (.+)\.$/i, (_m, capital, region) => `${placeHi(capital)}, ${placeHi(region)} की आधिकारिक राजधानी है।`],
    [/^Look in the (.+) part of (.+), bordering (.+)\.$/i, (_m, zone, region, neighbors) => `${placeHi(region)} के ${zoneHi(zone)} भाग में देखें, जो ${neighbors.split(/, | and /).map(placeHi).join(', ')} से लगा है।`],
    [/^Find it next to (.+) and (.+) in the (.+) area of (.+)\.$/i, (_m, a, b, zone, region) => `${placeHi(region)} के ${zoneHi(zone)} भाग में ${placeHi(a)} और ${placeHi(b)} के पास खोजें।`],
    [/^It lies adjacent to (.+) in the (.+) section of (.+)\.$/i, (_m, neighbor, zone, region) => `यह ${placeHi(region)} के ${zoneHi(zone)} भाग में ${placeHi(neighbor)} से सटा है।`],
    [/^(.+) occupies the main outline shown on this map\.$/i, (_m, region) => `${placeHi(region)} इस मानचित्र की मुख्य रूपरेखा में है।`],
    [/^Recall where its neighbors? (.+) sit on the (.+) map\.$/i, (_m, neighbors, region) => `याद करें कि ${neighbors.split(/, | and /).map(placeHi).join(' और ')}, ${placeHi(region)} के मानचित्र पर कहाँ हैं।`],
    [/^Compare its position against (.+)’s main borders\.$/i, (_m, region) => `${placeHi(region)} की मुख्य सीमाओं से इसकी स्थिति मिलाएँ।`],
    [/^Think of the key city serving as (.+)’s legislative and judicial hub\.$/i, (_m, region) => `${placeHi(region)} के विधायी और न्यायिक केंद्र वाले मुख्य शहर के बारे में सोचें।`],
    [/^Key relief clue: (.+)\. It lies in the (.+) section of (.+)\.$/i, (_m, clue, zone, region) => `मुख्य भू-आकृति संकेत: ${cueHi(clue)}। यह ${placeHi(region)} के ${zoneHi(zone)} भाग में स्थित है।`],
    [/^Which (.+) famous for produces (.+)\??$/i, (_m, unit, cue) => `कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} उत्पादन के लिए प्रसिद्ध है?`],
    [/^Which (.+) associated with: (.+)\??$/i, (_m, unit, cue) => `कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} से जुड़ा है?`],
    [/^Which (.+) closely linked with (.+)\??$/i, (_m, unit, cue) => `कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} से जुड़ा है?`],
    [/^Which (.+) that houses (.+)\??$/i, (_m, unit, cue) => `कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} वाला है?`],
    [/^Which (.+) contains (.+)\??$/i, (_m, unit, cue) => `किस ${unitWordHi(unit)} में ${cueHi(cue)} है?`],
    [/^Which (.+) houses (.+)\??$/i, (_m, unit, cue) => `कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} का घर है?`],
    [/^Which (.+) known for (.+)\??$/i, (_m, unit, cue) => `कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} के लिए जाना जाता है?`],
    [/^(.+) key crops: (.+)\. (.+)$/i, (_m, unit, crops, fact) => `${placeHi(unit)} की प्रमुख फसलें: ${cueHi(crops)}। ${cueHi(fact)}`],
    [/^(.+) river system includes (.+)\. (.+)$/i, (_m, unit, rivers, fact) => `${placeHi(unit)} की नदी प्रणाली में ${cueHi(rivers)} शामिल हैं। ${cueHi(fact)}`],
    [/^(.+) industrial profile: (.+)\. ?(.*)$/i, (_m, unit, industries, extra) => `${placeHi(unit)} का औद्योगिक स्वरूप: ${cueHi(industries)}। ${extra ? cueHi(extra) : ''}`.trim()],
    [/^(.+) protected areas: (.+)\. (.+)$/i, (_m, unit, parks, fact) => `${placeHi(unit)} के संरक्षित क्षेत्र: ${cueHi(parks)}। ${cueHi(fact)}`],
    [/^(.+): (.+)\. (.+)$/i, (_m, unit, detail, fact) => `${placeHi(unit)}: ${cueHi(detail)}। ${cueHi(fact)}`],
    [/^(.+) — (.+)\. ?(.*)$/i, (_m, unit, detail, extra) => `${placeHi(unit)} — ${cueHi(detail)}। ${extra ? cueHi(extra) : ''}`.trim()],
  ];

  for (const [pattern, render] of rules) {
    const match = out.match(pattern);
    if (match) {
      const rendered = polishGeneratedHindi(render(...match));
      if (isUsableHindi(rendered, text)) return rendered;
    }
  }

  const stored = storedFactHi(text) ?? storedFactHi(out);
  if (stored && isUsableHindi(stored, text)) return stored;

  const rewritten = polishGeneratedHindi(rewriteLooseEnglish(stored ? `${stored} ${out}` : out));
  if (isUsableHindi(rewritten, text)) return rewritten;

  const cleanedStored = stored ? polishGeneratedHindi(rewriteLooseEnglish(stored)) : '';
  if (cleanedStored && containsDevanagari(cleanedStored) && !/<blank>|this region|state or union territory/i.test(cleanedStored)) {
    return cleanedStored;
  }

  return polishGeneratedHindi(rewriteLooseEnglish(out));
}

function polishGeneratedHindi(text: string): string {
  return polishStoredHindi(text)
    .replaceAll('state / ut', 'राज्य या केंद्र शासित प्रदेश')
    .replaceAll('state or union territory', 'राज्य या केंद्र शासित प्रदेश')
    .replaceAll('this region', 'यह क्षेत्र')
    .replaceAll('स्लेंडर ग्रीन स्ट्रिप', 'पतली हरी पट्टी')
    .replaceAll('दक्षिण-पश्चिमी टिप', 'दक्षिण-पश्चिमी छोर');
}

function ensureField(text: string, regionId: string, kind: 'prompt' | 'hint' | 'explanation'): string {
  const translated = translateGeneratedText(text, regionId);
  if (isUsableHindi(translated, text)) return translated;
  const rewritten = polishGeneratedHindi(rewriteLooseEnglish(text));
  if (isUsableHindi(rewritten, text)) return rewritten;
  if (kind === 'prompt') return 'दिए गए संकेत के आधार पर सही स्थान चुनें।';
  if (kind === 'hint') return 'मानचित्र पर स्थिति और पड़ोसी क्षेत्रों से पहचान करें।';
  return 'सही उत्तर दिए गए भौगोलिक या ऐतिहासिक संकेत से मेल खाता है।';
}

export function generatedQuestionHindi(q: QuizQuestion): TranslatedQuestionFields | null {
  if (!q.id.startsWith('gen-') && !q.id.startsWith('mcq-map-gen-') && !q.id.startsWith('mcq-map-ai-')) return null;
  const fields: TranslatedQuestionFields = {
    prompt: ensureField(q.prompt, q.regionId, 'prompt'),
    hint: ensureField(q.hint, q.regionId, 'hint'),
    explanation: ensureField(q.explanation, q.regionId, 'explanation'),
    topic: usableHindiOrUndefined(FACT_HINDI[q.topic], q.topic) ?? TOPICS_HI[q.topic] ?? 'अभ्यास',
  };
  if (q.sourceLabel) fields.sourceLabel = q.sourceLabel;
  if (q.mode === 'map') {
    fields.targetName = placeHi(q.targetName);
  } else {
    fields.options = q.options.map((opt) => ({
      id: opt.id,
      text: SUBJECT_LABELS_HI[opt.text] ?? placeHi(opt.text),
    }));
  }
  return fields;
}

export function mergeQuestionHindi(
  q: QuizQuestion,
  primary: TranslatedQuestionFields | undefined,
  fallback: TranslatedQuestionFields | null | undefined,
): TranslatedQuestionFields | undefined {
  const merged: TranslatedQuestionFields = {
    prompt: usableHindiOrUndefined(primary?.prompt, q.prompt) ?? usableHindiOrUndefined(fallback?.prompt, q.prompt),
    hint: usableHindiOrUndefined(primary?.hint, q.hint) ?? usableHindiOrUndefined(fallback?.hint, q.hint),
    explanation:
      usableHindiOrUndefined(primary?.explanation, q.explanation) ??
      usableHindiOrUndefined(fallback?.explanation, q.explanation),
    topic: usableHindiOrUndefined(primary?.topic, q.topic) ?? usableHindiOrUndefined(fallback?.topic, q.topic),
  };
  if (q.mode === 'map') {
    merged.targetName =
      usableHindiOrUndefined(primary?.targetName, q.targetName) ??
      usableHindiOrUndefined(fallback?.targetName, q.targetName) ??
      placeHi(q.targetName);
  } else {
    merged.options = q.options.map((opt) => {
      const primaryText = primary?.options?.find((item) => item.id === opt.id)?.text;
      const fallbackText = fallback?.options?.find((item) => item.id === opt.id)?.text;
      return {
        id: opt.id,
        text:
          usableHindiOrUndefined(primaryText, opt.text) ??
          usableHindiOrUndefined(fallbackText, opt.text) ??
          placeHi(opt.text),
      };
    });
  }
  if (!merged.prompt || !merged.hint || !merged.explanation) return fallback ?? primary;
  return merged;
}
