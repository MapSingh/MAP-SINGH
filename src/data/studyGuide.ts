import {
  MAP_QUESTIONS,
  STANDALONE_MCQ_QUESTIONS,
  type MapQuestion,
  type QuizQuestion,
} from './questions';
import { INDIA_STATE_FACTS } from './facts/indiaStates';
import { COUNTRY_FACTS } from './facts/world';
import { INDIA_STATE_NAME } from './banks/helpers';
import type { UnitFact } from './facts/types';
import type { MapUnit } from './maps/types';

export type StudySubpageId =
  | 'map'
  | 'rivers'
  | 'mines'
  | 'crops'
  | 'industry'
  | 'parks'
  | 'history'
  | 'polity';

export interface StudySubpageDef {
  id: StudySubpageId;
  label: string;
  shortLabel: string;
  description: string;
  tablePrimaryLabel: string;
  tableSecondaryLabel: string;
  topics: string[];
  defaultSubject: string;
  defaultTopic: string;
}

export interface AtlasMatrixRow {
  id: string;
  name: string;
  capital?: string;
  primary: string;
  secondary?: string;
  examTip?: string;
  isCurrentFocus?: boolean;
}

export const REGION_ID_TO_INDIA_UNIT_ID: Record<string, string> = {
  'andhra-pradesh': 'ap',
  'arunachal-pradesh': 'ar',
  assam: 'as',
  bihar: 'br',
  chhattisgarh: 'ct',
  goa: 'ga',
  gujarat: 'gj',
  haryana: 'hr',
  'himachal-pradesh': 'hp',
  jharkhand: 'jh',
  karnataka: 'ka',
  kerala: 'kl',
  'madhya-pradesh': 'mp',
  maharashtra: 'mh',
  manipur: 'mn',
  meghalaya: 'ml',
  mizoram: 'mz',
  nagaland: 'nl',
  odisha: 'or',
  punjab: 'pb',
  rajasthan: 'rj',
  sikkim: 'sk',
  'tamil-nadu': 'tn',
  telangana: 'tg',
  tripura: 'tr',
  'uttar-pradesh': 'up',
  uttarakhand: 'ut',
  'west-bengal': 'wb',
  'andaman-and-nicobar-islands': 'an',
  chandigarh: 'ch',
  'dnh-and-dd': 'dd',
  delhi: 'dl',
  'jammu-and-kashmir': 'jk',
  ladakh: 'jk',
  lakshadweep: 'ld',
  puducherry: 'py',
};

const GLOBAL_REGIONS = new Set([
  'world',
  'asia',
  'europe',
  'africa',
  'north-america',
  'south-america',
  'oceania',
]);

export function isGlobalRegion(regionId: string): boolean {
  return GLOBAL_REGIONS.has(regionId);
}

export function getParentStateFact(regionId: string): {
  unitId: string;
  name: string;
  fact: UnitFact;
} | null {
  const unitId = REGION_ID_TO_INDIA_UNIT_ID[regionId];
  if (!unitId) return null;
  const fact = INDIA_STATE_FACTS[unitId];
  if (!fact) return null;
  return {
    unitId,
    name: INDIA_STATE_NAME[unitId] ?? regionId,
    fact,
  };
}

export const STUDY_SUBPAGES: StudySubpageDef[] = [
  {
    id: 'map',
    label: 'Map & Places',
    shortLabel: 'Map',
    description:
      'Click any state, district, or country to read its complete uncut exam dossier and jump directly into topic subpages.',
    tablePrimaryLabel: '',
    tableSecondaryLabel: '',
    topics: [],
    defaultSubject: 'all',
    defaultTopic: 'all',
  },
  {
    id: 'rivers',
    label: 'Rivers, Lakes & Dams',
    shortLabel: 'Rivers & Dams',
    description:
      'Every major and minor river, tributary, waterfall, glacier, Ramsar wetland, lagoon, and multi-purpose dam.',
    tablePrimaryLabel: 'Rivers, Lakes & Projects',
    tableSecondaryLabel: 'Basin / Relief Context',
    topics: ['Rivers & Lakes', 'Lakes & Ramsar Wetlands', 'Dams & Water Projects'],
    defaultSubject: 'Geography',
    defaultTopic: 'Rivers & Lakes',
  },
  {
    id: 'mines',
    label: 'Mines & Minerals',
    shortLabel: 'Mines',
    description:
      'Coal, lignite, iron ore, bauxite, copper, manganese, chromite, gold, diamond, uranium, thorium, lithium, mica, oil & gas.',
    tablePrimaryLabel: 'Mines, Mineral Belts & Fuels',
    tableSecondaryLabel: 'Linked Industry / Ports',
    topics: ['Mines & Minerals'],
    defaultSubject: 'Economy & Culture',
    defaultTopic: 'Mines & Minerals',
  },
  {
    id: 'crops',
    label: 'Crops & Soil',
    shortLabel: 'Crops & Soil',
    description:
      'Soil profiles (Regur, Alluvial, Laterite, Karewa, Chernozem), Kharif/Rabi/Zaid crops, plantation belts, GI produce & agriculture.',
    tablePrimaryLabel: 'Major Crops & GI Produce',
    tableSecondaryLabel: 'Physical / Soil Profile',
    topics: ['Agriculture & Soil'],
    defaultSubject: 'Economy & Culture',
    defaultTopic: 'Agriculture & Soil',
  },
  {
    id: 'industry',
    label: 'Industries, Ports & Energy',
    shortLabel: 'Ports & Power',
    description:
      'Steel plants, oil refineries, nuclear/solar/wind/geothermal stations, major ports, waterways, corridors & global trade hubs.',
    tablePrimaryLabel: 'Industries, Ports & Power',
    tableSecondaryLabel: 'Key Resource Inputs',
    topics: ['Industry & Trade Hubs', 'Ports, Waterways & Steel', 'Energy & Power Plants'],
    defaultSubject: 'Economy & Culture',
    defaultTopic: 'Ports, Waterways & Steel',
  },
  {
    id: 'parks',
    label: 'Parks & Physical Relief',
    shortLabel: 'Parks & Relief',
    description:
      'Biosphere Reserves, National Parks, Tiger Reserves, mountains, peaks, hills, plateaus, passes, deserts, straits & channels.',
    tablePrimaryLabel: 'Parks, Reserves & Wetlands',
    tableSecondaryLabel: 'Peaks, Passes & Relief',
    topics: [
      'National Parks & Sanctuaries',
      'Mountains, Passes & Plateaus',
      'Physical Features',
      'Borders, Straits & Coasts',
    ],
    defaultSubject: 'Geography',
    defaultTopic: 'National Parks & Sanctuaries',
  },
  {
    id: 'history',
    label: 'History & Heritage',
    shortLabel: 'History',
    description:
      'Ancient civilizations, Harappan/IVC sites, Ashokan edicts, UNESCO forts/temples, revolutions, 1857, INC sessions & freedom movements.',
    tablePrimaryLabel: 'Historical & Heritage Sites',
    tableSecondaryLabel: 'Polity / Cultural Context',
    topics: ['Ancient & Medieval Sites', 'Forts & Heritage', 'Freedom Movement'],
    defaultSubject: 'History',
    defaultTopic: 'all',
  },
  {
    id: 'polity',
    label: 'Polity, Capitals & Culture',
    shortLabel: 'Polity & Culture',
    description:
      'High Courts, Articles 371A–J, Schedules, international & scientific HQs, twin capitals, constitutional borrowings & culture.',
    tablePrimaryLabel: 'Polity, Governance & Institutions',
    tableSecondaryLabel: 'Capital & Key Facts',
    topics: [
      'Key Institutions',
      'Administrative Capitals',
      'States & Capitals',
      'Tribes, Art & Culture',
    ],
    defaultSubject: 'Civics',
    defaultTopic: 'all',
  },
];

export const STUDY_SUBPAGE_BY_ID: Record<StudySubpageId, StudySubpageDef> = Object.fromEntries(
  STUDY_SUBPAGES.map((s) => [s.id, s]),
) as Record<StudySubpageId, StudySubpageDef>;

export function getStudyEntriesForSubpage(
  subpageId: StudySubpageId,
  regionId: string,
  continentUnitIds?: Set<string>,
): QuizQuestion[] {
  const def = STUDY_SUBPAGE_BY_ID[subpageId];
  if (!def || def.topics.length === 0) return [];

  const topicSet = new Set(def.topics);
  const allUnique: QuizQuestion[] = [...MAP_QUESTIONS, ...STANDALONE_MCQ_QUESTIONS];
  const globalMode = isGlobalRegion(regionId);
  const scopedRegion = globalMode ? 'world' : 'india';

  const national = allUnique.filter(
    (q) => q.regionId === scopedRegion && topicSet.has(q.topic),
  );

  let prioritized: QuizQuestion[] = [];

  if (!globalMode && regionId !== 'india' && regionId !== 'union-territories') {
    const stateDirect = allUnique.filter(
      (q) => q.regionId === regionId && topicSet.has(q.topic),
    );
    const parentUnitId = REGION_ID_TO_INDIA_UNIT_ID[regionId];
    const nationalTargetingState = parentUnitId
      ? national.filter((q) => q.mode === 'map' && q.targetUnitId === parentUnitId)
      : [];
    prioritized = [...stateDirect, ...nationalTargetingState, ...national];
  } else if (globalMode && regionId !== 'world' && continentUnitIds && continentUnitIds.size > 0) {
    const localContinent = national.filter(
      (q) => q.mode === 'map' && continentUnitIds.has(q.targetUnitId),
    );
    prioritized = [...localContinent, ...national];
  } else {
    prioritized = national;
  }

  const seen = new Set<string>();
  return prioritized.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function extractMatrixFields(
  subpageId: StudySubpageId,
  fact: UnitFact,
): { primary: string; secondary?: string } | null {
  switch (subpageId) {
    case 'rivers': {
      const p = fact.rivers?.join(' · ') ?? '';
      if (!p) return null;
      return { primary: p, secondary: fact.physical };
    }
    case 'mines': {
      const p = fact.minerals?.join(' · ') ?? '';
      if (!p) return null;
      return { primary: p, secondary: fact.industries?.join(' · ') };
    }
    case 'crops': {
      const p = fact.crops?.join(' · ') ?? '';
      if (!p) return null;
      return { primary: p, secondary: fact.physical };
    }
    case 'industry': {
      const p = fact.industries?.join(' · ') ?? '';
      if (!p) return null;
      return { primary: p, secondary: fact.minerals?.join(' · ') };
    }
    case 'parks': {
      const p = fact.parks?.join(' · ') ?? fact.physical ?? '';
      if (!p) return null;
      return {
        primary: fact.parks?.join(' · ') || fact.physical || '',
        secondary: fact.parks?.length ? fact.physical : undefined,
      };
    }
    case 'history': {
      const p = fact.history?.join(' · ') ?? '';
      if (!p) return null;
      return { primary: p, secondary: fact.polity };
    }
    case 'polity': {
      const p = fact.polity || (fact.capital ? `Capital: ${fact.capital}` : '');
      if (!p) return null;
      return { primary: p, secondary: fact.clue };
    }
    default:
      return null;
  }
}

/**
 * Builds a complete scannable State-by-State or Country-by-Country reference table
 * straight from verified UnitFact dossiers for the selected Study Subpage.
 */
export function getAtlasMatrixForSubpage(
  subpageId: StudySubpageId,
  regionId: string,
  mapUnits: MapUnit[],
): AtlasMatrixRow[] {
  if (subpageId === 'map') return [];

  const rows: AtlasMatrixRow[] = [];

  if (isGlobalRegion(regionId)) {
    const allowedIds =
      regionId === 'world' ? null : new Set(mapUnits.map((u) => u.id));
    const nameById = new Map(mapUnits.map((u) => [u.id, u.name]));

    for (const [id, fact] of Object.entries(COUNTRY_FACTS)) {
      if (allowedIds && !allowedIds.has(id)) continue;
      const fields = extractMatrixFields(subpageId, fact);
      if (!fields) continue;
      rows.push({
        id,
        name: nameById.get(id) ?? id.toUpperCase(),
        capital: fact.capital,
        primary: fields.primary,
        secondary: fields.secondary,
        examTip: fact.examTip,
      });
    }
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  }

  const focusUnitId = REGION_ID_TO_INDIA_UNIT_ID[regionId];

  for (const [id, fact] of Object.entries(INDIA_STATE_FACTS)) {
    const fields = extractMatrixFields(subpageId, fact);
    if (!fields) continue;
    rows.push({
      id,
      name: INDIA_STATE_NAME[id] ?? id.toUpperCase(),
      capital: fact.capital,
      primary: fields.primary,
      secondary: fields.secondary,
      examTip: fact.examTip,
      isCurrentFocus: Boolean(focusUnitId && id === focusUnitId),
    });
  }

  return rows.sort((a, b) => {
    if (a.isCurrentFocus && !b.isCurrentFocus) return -1;
    if (!a.isCurrentFocus && b.isCurrentFocus) return 1;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Returns every curated question fact targeting a specific polygon (e.g. Rajasthan,
 * Odisha, Egypt) grouped by study subpage so clicking a place reveals its FULL encyclopedic profile.
 */
export function getUnitStudyEntries(
  regionId: string,
  unitId: string,
  unitName: string,
): Partial<Record<StudySubpageId, MapQuestion[]>> {
  const targetRegion = isGlobalRegion(regionId)
    ? 'world'
    : regionId === 'union-territories'
      ? 'india'
      : regionId;
  const normalizedName = unitName.toLowerCase();

  const matches = MAP_QUESTIONS.filter(
    (q) =>
      q.regionId === targetRegion &&
      (q.targetUnitId === unitId || q.targetName.toLowerCase() === normalizedName),
  );

  // When inspecting a district map with zero district-specific map items, pull parent state national notes
  const effectiveMatches =
    matches.length > 0
      ? matches
      : (() => {
          const parentId = REGION_ID_TO_INDIA_UNIT_ID[regionId];
          if (!parentId) return [];
          return MAP_QUESTIONS.filter(
            (q) => q.regionId === 'india' && q.targetUnitId === parentId,
          );
        })();

  const grouped: Partial<Record<StudySubpageId, MapQuestion[]>> = {};
  for (const sub of STUDY_SUBPAGES) {
    if (sub.id === 'map') continue;
    const topicSet = new Set(sub.topics);
    const items = effectiveMatches.filter((q) => topicSet.has(q.topic));
    if (items.length > 0) {
      grouped[sub.id] = items;
    }
  }
  return grouped;
}
