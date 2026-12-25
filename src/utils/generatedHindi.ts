import type { QuizQuestion } from '../data/questions';
import generatedFactHindi from '../data/generatedFactHindi.json';
import { REGION_NAMES_HI, SUBJECT_LABELS_HI } from '../i18n/translations';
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

function regionHi(regionId: string, fallback: string): string {
  return REGION_NAMES_HI[regionId] ?? fallback;
}

function unitWordHi(word: string): string {
  const cleaned = word.toLowerCase().replace(/\s+that$/i, '').trim();
  return UNIT_WORDS[cleaned] ?? UNIT_WORDS[word.toLowerCase()] ?? word;
}

const CUE_WORDS_HI: Record<string, string> = {
  tourism: 'पर्यटन',
  coffee: 'कॉफी',
  coal: 'कोयला',
  cement: 'सीमेंट',
  tea: 'चाय',
  rice: 'चावल',
  cotton: 'कपास',
  sugarcane: 'गन्ना',
};

function cueHi(cue: string): string {
  const cleaned = cue.replace(/\?+$/, '').trim();
  const stored = FACT_HINDI[cleaned] ?? FACT_HINDI[cue];
  if (stored && containsDevanagari(stored)) return stored;
  return CUE_WORDS_HI[cleaned.toLowerCase()] ?? cleaned;
}

function zoneHi(zone: string): string {
  return ZONES[zone.toLowerCase()] ?? zone;
}

function translateGeneratedText(text: string, regionId: string): string {
  let out = text;
  const regionName = regionHi(regionId, '');
  if (regionName) {
    out = out.replaceAll(new RegExp(`\\b${regionId.replace(/-/g, '[ -]')}\\b`, 'gi'), regionName);
  }

  const rules: Array<[RegExp, (...args: string[]) => string]> = [
    [/^Identify and click the (.+) whose capital is (.+)\.$/i, (_m, unit, capital) => `${unitWordHi(unit)} पर क्लिक करें जिसकी राजधानी ${capital} है।`],
    [/^Which (.+) has (.+) as its capital\?$/i, (_m, unit, capital) => `किस ${unitWordHi(unit)} की राजधानी ${capital} है?`],
    [/^Locate the (.+) known for (.+)\.$/i, (_m, unit, cue) => `${cueHi(cue)} के लिए प्रसिद्ध ${unitWordHi(unit)} खोजें।`],
    [/^Which (.+) in (.+) is known for (.+)\?$/i, (_m, unit, region, cue) => `${region} में कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} के लिए जाना जाता है?`],
    [/^Click the (.+) closely linked with (.+)\.$/i, (_m, unit, cue) => `${cueHi(cue)} से जुड़े ${unitWordHi(unit)} पर क्लिक करें।`],
    [/^Which (.+) in (.+) is closely linked with (.+)\?$/i, (_m, unit, region, cue) => `${region} में कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} से जुड़ा है?`],
    [/^Locate the (.+) associated with: (.+)\.$/i, (_m, unit, cue) => `${cueHi(cue)} से जुड़े ${unitWordHi(unit)} को खोजें।`],
    [/^Which (.+) in (.+) is associated with (.+)\?$/i, (_m, unit, region, cue) => `${region} में कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} से जुड़ा है?`],
    [/^Identify the (.+) famous for producing (.+)\.$/i, (_m, unit, cue) => `${cueHi(cue)} उत्पादन के लिए प्रसिद्ध ${unitWordHi(unit)} पहचानें।`],
    [/^Which (.+) in (.+) is famous for producing (.+)\?$/i, (_m, unit, region, cue) => `${region} में कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} उत्पादन के लिए प्रसिद्ध है?`],
    [/^Locate the (.+) that houses (.+)\.$/i, (_m, unit, cue) => `वह ${unitWordHi(unit)} खोजें जहाँ ${cueHi(cue)} स्थित है।`],
    [/^Which (.+) in (.+) houses (.+)\?$/i, (_m, unit, region, cue) => `${region} में कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} का घर है?`],
    [/^Click the (.+) containing (.+)\.$/i, (_m, unit, cue) => `${cueHi(cue)} वाले ${unitWordHi(unit)} पर क्लिक करें।`],
    [/^Which (.+) in (.+) contains (.+)\?$/i, (_m, unit, region, cue) => `${region} में किस ${unitWordHi(unit)} में ${cueHi(cue)} है?`],
    [/^Locate and click the (.+): (.+)\.$/i, (_m, unit, cue) => `${unitWordHi(unit)} खोजकर क्लिक करें: ${cueHi(cue)}।`],
    [/^Which (.+) in (.+) matches: (.+)\?$/i, (_m, unit, region, cue) => `${region} में कौन-सा ${unitWordHi(unit)} इससे मेल खाता है: ${cueHi(cue)}?`],
    [/^Locate and click (.+), the administrative capital district of (.+)\.$/i, (_m, unit, region) => `${region} की प्रशासनिक राजधानी ${unit} खोजकर क्लिक करें।`],
    [/^Locate and click (.+) on the (.+) map\.$/i, (_m, unit, region) => `${region} के मानचित्र पर ${unit} खोजकर क्लिक करें।`],
    [/^Locate and click (.+) \((.+)\) on the (.+) map\.$/i, (_m, unit, word, region) => `${region} के मानचित्र पर ${unit} (${unitWordHi(word)}) खोजकर क्लिक करें।`],
    [/^What is the official capital of (.+)\?$/i, (_m, region) => `${region} की आधिकारिक राजधानी क्या है?`],
    [/^What is the capital city of (.+)\?$/i, (_m, unit) => `${unit} की राजधानी क्या है?`],
    [/^In which geographic section of (.+) is (.+) situated\?$/i, (_m, region, unit) => `${unit}, ${region} के किस भौगोलिक भाग में स्थित है?`],
    [/^(.+) serves as the capital district of (.+)\.$/i, (_m, unit, region) => `${unit}, ${region} की राजधानी वाला ज़िला है।`],
    [/^(.+) lies in the (.+) area of the (.+) map\.$/i, (_m, unit, zone, region) => `${unit}, ${region} मानचित्र के ${zoneHi(zone)} भाग में स्थित है।`],
    [/^(.+) is situated in the (.+) region of (.+)\.$/i, (_m, unit, zone, region) => `${unit}, ${region} के ${zoneHi(zone)} क्षेत्र में स्थित है।`],
    [/^(.+) lies in the (.+) part of (.+)\.$/i, (_m, unit, zone, region) => `${unit}, ${region} के ${zoneHi(zone)} भाग में स्थित है।`],
    [/^(.+) is the official capital of (.+)\.$/i, (_m, capital, region) => `${capital}, ${region} की आधिकारिक राजधानी है।`],
    [/^Look in the (.+) part of (.+), bordering (.+)\.$/i, (_m, zone, region, neighbors) => `${region} के ${zoneHi(zone)} भाग में देखें, जो ${neighbors} से लगा है।`],
    [/^Find it next to (.+) and (.+) in the (.+) area of (.+)\.$/i, (_m, a, b, zone, region) => `${region} के ${zoneHi(zone)} भाग में ${a} और ${b} के पास खोजें।`],
    [/^It lies adjacent to (.+) in the (.+) section of (.+)\.$/i, (_m, neighbor, zone, region) => `यह ${region} के ${zoneHi(zone)} भाग में ${neighbor} से सटा है।`],
    [/^(.+) occupies the main outline shown on this map\.$/i, (_m, region) => `${region} इस मानचित्र की मुख्य रूपरेखा में है।`],
    [/^Recall where its neighbors? (.+) sit on the (.+) map\.$/i, (_m, neighbors, region) => `याद करें कि ${neighbors}, ${region} के मानचित्र पर कहाँ हैं।`],
    [/^Compare its position against (.+)’s main borders\.$/i, (_m, region) => `${region} की मुख्य सीमाओं से इसकी स्थिति मिलाएँ।`],
    [/^Think of the key city serving as (.+)’s legislative and judicial hub\.$/i, (_m, region) => `${region} के विधायी और न्यायिक केंद्र वाले मुख्य शहर के बारे में सोचें।`],
    [/^Key relief clue: (.+)\. It lies in the (.+) section of (.+)\.$/i, (_m, clue, zone, region) => `मुख्य भू-आकृति संकेत: ${clue}। यह ${region} के ${zoneHi(zone)} भाग में स्थित है।`],
    [/^Which (.+) famous for produces (.+)\??$/i, (_m, unit, cue) => `कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} उत्पादन के लिए प्रसिद्ध है?`],
    [/^Which (.+) associated with: (.+)\??$/i, (_m, unit, cue) => `कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} से जुड़ा है?`],
    [/^Which (.+) closely linked with (.+)\??$/i, (_m, unit, cue) => `कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} से जुड़ा है?`],
    [/^Which (.+) that houses (.+)\??$/i, (_m, unit, cue) => `कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} वाला है?`],
    [/^Which (.+) contains (.+)\??$/i, (_m, unit, cue) => `किस ${unitWordHi(unit)} में ${cueHi(cue)} है?`],
    [/^Which (.+) houses (.+)\??$/i, (_m, unit, cue) => `कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} का घर है?`],
    [/^Which (.+) known for (.+)\??$/i, (_m, unit, cue) => `कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} के लिए जाना जाता है?`],
    [/^Which (.+) in (.+) houses (.+)\?$/i, (_m, unit, region, cue) => `${region} में कौन-सा ${unitWordHi(unit)} ${cueHi(cue)} का घर है?`],
  ];

  for (const [pattern, render] of rules) {
    const match = out.match(pattern);
    if (match) return render(...match);
  }
  const stored = FACT_HINDI[text] ?? FACT_HINDI[out];
  if (stored && containsDevanagari(stored)) return polishHindi(stored);
  return out;
}

function polishHindi(text: string): string {
  return text
    .replaceAll('state / ut', 'राज्य या केंद्र शासित प्रदेश')
    .replaceAll('state or union territory', 'राज्य या केंद्र शासित प्रदेश')
    .replaceAll('स्लेंडर ग्रीन स्ट्रिप', 'पतली हरी पट्टी')
    .replaceAll('दक्षिण-पश्चिमी टिप', 'दक्षिण-पश्चिमी छोर');
}

export function generatedQuestionHindi(q: QuizQuestion): TranslatedQuestionFields | null {
  if (!q.id.startsWith('gen-') && !q.id.startsWith('mcq-map-gen-') && !q.id.startsWith('mcq-map-ai-')) return null;
  const regionName = regionHi(q.regionId, '');
  const fields: TranslatedQuestionFields = {
    prompt: translateGeneratedText(q.prompt, q.regionId),
    hint: translateGeneratedText(q.hint, q.regionId),
    explanation: translateGeneratedText(q.explanation, q.regionId),
    topic: FACT_HINDI[q.topic] ?? TOPICS_HI[q.topic] ?? q.topic,
  };
  if (q.sourceLabel) fields.sourceLabel = q.sourceLabel;
  if (q.mode === 'map') {
    fields.targetName = q.targetName;
  } else {
    fields.options = q.options.map((opt) => ({
      id: opt.id,
      text: SUBJECT_LABELS_HI[opt.text] ?? translateGeneratedText(opt.text, q.regionId),
    }));
  }
  if (regionName) {
    fields.prompt = fields.prompt?.replaceAll(regionName, regionName);
  }
  return fields;
}
