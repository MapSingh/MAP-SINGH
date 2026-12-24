import { DISTRICT_FACTS_BY_NAME } from './facts/districts';
import { INDIA_STATE_FACTS } from './facts/indiaStates';
import type { UnitFact } from './facts/types';
import { COUNTRY_FACTS } from './facts/world';

export type { FactSubject, UnitFact } from './facts/types';

/**
 * Alias lookup for historical/alternate spellings of Indian districts so
 * every map polygon connects cleanly to its rich educational study card.
 */
const DISTRICT_ALIASES: Record<string, string> = {
  kanniyakumari: 'kanyakumari',
  'chhatrapati sambhajinagar': 'aurangabad',
  'sambhajinagar': 'aurangabad',
  keonjhar: 'kendujhar',
  dantewada: 'dakshin bastar dantewada',
  bellary: 'ballari',
  belgaum: 'belagavi',
  mysore: 'mysuru',
  coorg: 'kodagu',
  'bangalore urban': 'bengaluru urban',
  bengaluru: 'bengaluru urban',
  allahabad: 'prayagraj',
  tuticorin: 'thoothukkudi',
  trichy: 'tiruchirappalli',
  cochin: 'ernakulam',
  trivandrum: 'thiruvananthapuram',
  vizag: 'visakhapatnam',
  'sri ganganagar': 'ganganagar',
  'kamrup metropolitan': 'kamrup',
  nellore: 'sri potti sriramulu nellore',
  warangal: 'warangal urban',
  'kutch / kachchh': 'kutch',
  kachchh: 'kutch',
  'sri sathya sai': 'anantapuramu',
};

const GLOBAL_REGION_IDS = new Set([
  'world',
  'asia',
  'europe',
  'africa',
  'north-america',
  'south-america',
  'oceania',
]);

/**
 * Looks up verified NCERT Class 10/12 & UPSC educational metadata
 * (capital, rivers, mines, crops, industries, parks, history, polity, hints)
 * for any map unit across all 45 regions.
 */
export function getUnitFact(
  regionId: string,
  unitId: string,
  unitName: string,
): UnitFact | null {
  if ((regionId === 'india' || regionId === 'union-territories') && INDIA_STATE_FACTS[unitId]) {
    return INDIA_STATE_FACTS[unitId];
  }

  if (GLOBAL_REGION_IDS.has(regionId) && COUNTRY_FACTS[unitId]) {
    return COUNTRY_FACTS[unitId];
  }

  const normalized = unitName
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (DISTRICT_FACTS_BY_NAME[normalized]) {
    return DISTRICT_FACTS_BY_NAME[normalized];
  }

  const aliasTarget = DISTRICT_ALIASES[normalized];
  if (aliasTarget && DISTRICT_FACTS_BY_NAME[aliasTarget]) {
    return DISTRICT_FACTS_BY_NAME[aliasTarget];
  }

  // Fallback for single-UT maps (e.g. Delhi, Chandigarh, Lakshadweep)
  if (regionId === 'delhi' && INDIA_STATE_FACTS.dl) return INDIA_STATE_FACTS.dl;
  if (regionId === 'chandigarh' && INDIA_STATE_FACTS.ch) return INDIA_STATE_FACTS.ch;
  if (regionId === 'lakshadweep' && INDIA_STATE_FACTS.ld) return INDIA_STATE_FACTS.ld;
  if (regionId === 'puducherry' && INDIA_STATE_FACTS.py) return INDIA_STATE_FACTS.py;
  if (regionId === 'andaman-and-nicobar-islands' && INDIA_STATE_FACTS.an) return INDIA_STATE_FACTS.an;
  if (regionId === 'dnh-and-dd' && INDIA_STATE_FACTS.dd) return INDIA_STATE_FACTS.dd;

  return null;
}

/**
 * Curated list of capital options for global MCQ distractor generation.
 */
export const WORLD_CAPITAL_DISTRACTORS = Array.from(
  new Set(
    Object.values(COUNTRY_FACTS)
      .map((f) => f.capital)
      .filter((c): c is string => Boolean(c) && !c!.includes('/')),
  ),
);

/**
 * Checks whether a country polygon in the World map is a tiny island/microstate
 * so beginner classes can optionally skip frustrating tiny click targets.
 */
export const TINY_WORLD_UNIT_IDS = new Set([
  'ad', 'ag', 'ai', 'as', 'aw', 'ax', 'bb', 'bh', 'bl', 'bm', 'bn', 'bq', 'bs',
  'bv', 'cc', 'ck', 'cv', 'cw', 'cx', 'cy', 'dj', 'dm', 'fm', 'fo', 'gd', 'gg',
  'gi', 'gm', 'gp', 'gu', 'hk', 'hm', 'im', 'io', 'je', 'ki', 'km', 'kn', 'ky',
  'lc', 'li', 'lu', 'mc', 'mf', 'mh', 'mo', 'mp', 'mq', 'ms', 'mt', 'mu', 'mv',
  'nc', 'nf', 'nr', 'nu', 'pf', 'pm', 'pn', 'pr', 'ps', 'pw', 're', 'sc', 'sg',
  'sh', 'sm', 'st', 'sx', 'tc', 'tf', 'tk', 'tl', 'to', 'tt', 'tv', 'um', 'va',
  'vc', 'vg', 'vi', 'vu', 'wf', 'ws', 'yt',
]);
