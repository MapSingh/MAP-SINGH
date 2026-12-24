import { MAP_META } from './maps/meta';
import { MAP_PREVIEWS, type MapPreview } from './maps/previews';

export type RegionCategory = 'national' | 'state' | 'ut' | 'global';

export type RegionId = string;

export interface RegionInfo {
  id: string;
  name: string;
  category: RegionCategory;
  subtitle: string;
  unitSummary: string;
  unitCount: number;
  unitLabel: string;
  capital: string;
  accentHex: string;
  featured?: boolean;
  preview: MapPreview;
}

interface RegionSeed {
  id: string;
  name: string;
  category: RegionCategory;
  subtitle: string;
  capital: string;
  accentHex: string;
  featured?: boolean;
}

const REGION_SEEDS: RegionSeed[] = [
  // National & Featured Indian States
  {
    id: 'india',
    name: 'India',
    category: 'national',
    subtitle: 'National atlas across states, rivers, heritage, and polity',
    capital: 'New Delhi',
    accentHex: '#0369a1',
    featured: true,
  },
  {
    id: 'world',
    name: 'World',
    category: 'global',
    subtitle: 'Interactive global map covering countries across every continent',
    capital: 'Global Atlas',
    accentHex: '#1e3a8a',
    featured: true,
  },
  {
    id: 'rajasthan',
    name: 'Rajasthan',
    category: 'state',
    subtitle: 'Desert frontier, Aravalli range, Rajput forts, and mineral belts',
    capital: 'Jaipur',
    accentHex: '#0f766e',
    featured: true,
  },
  {
    id: 'uttar-pradesh',
    name: 'Uttar Pradesh',
    category: 'state',
    subtitle: 'Gangetic plains, historic capitals, cultural centers, and industry',
    capital: 'Lucknow',
    accentHex: '#1d4ed8',
    featured: true,
  },
  {
    id: 'maharashtra',
    name: 'Maharashtra',
    category: 'state',
    subtitle: 'Konkan coast, Sahyadri forts, Deccan plateau, and trade corridors',
    capital: 'Mumbai',
    accentHex: '#0e7490',
    featured: true,
  },
  {
    id: 'madhya-pradesh',
    name: 'Madhya Pradesh',
    category: 'state',
    subtitle: 'Central highlands, Narmada basin, forests, and ancient stupas',
    capital: 'Bhopal',
    accentHex: '#047857',
    featured: true,
  },
  {
    id: 'gujarat',
    name: 'Gujarat',
    category: 'state',
    subtitle: 'Rann of Kutch, Kathiawar coast, Harappan sites, and port cities',
    capital: 'Gandhinagar',
    accentHex: '#334155',
    featured: true,
  },

  // Remaining 23 Indian States
  {
    id: 'andhra-pradesh',
    name: 'Andhra Pradesh',
    category: 'state',
    subtitle: 'Coromandel coastline, Krishna-Godavari delta, and Eastern Ghats',
    capital: 'Amaravati',
    accentHex: '#0369a1',
  },
  {
    id: 'arunachal-pradesh',
    name: 'Arunachal Pradesh',
    category: 'state',
    subtitle: 'Eastern Himalayan valleys, Tawang heights, and Siang basin',
    capital: 'Itanagar',
    accentHex: '#047857',
  },
  {
    id: 'assam',
    name: 'Assam',
    category: 'state',
    subtitle: 'Brahmaputra valley, tea estates, and Kaziranga wildlife plains',
    capital: 'Dispur',
    accentHex: '#0f766e',
  },
  {
    id: 'bihar',
    name: 'Bihar',
    category: 'state',
    subtitle: 'Ancient Magadha heartland, Nalanda, and middle Ganga plains',
    capital: 'Patna',
    accentHex: '#1d4ed8',
  },
  {
    id: 'chhattisgarh',
    name: 'Chhattisgarh',
    category: 'state',
    subtitle: 'Mahanadi rice bowl, Bastar plateau, and dense forest districts',
    capital: 'Raipur',
    accentHex: '#047857',
  },
  {
    id: 'goa',
    name: 'Goa',
    category: 'state',
    subtitle: 'Konkan beaches, Mandovi estuary, and Western Ghats foothills',
    capital: 'Panaji',
    accentHex: '#0e7490',
  },
  {
    id: 'haryana',
    name: 'Haryana',
    category: 'state',
    subtitle: 'Fertile Yamuna plains, Kurukshetra heritage, and NCR industrial belt',
    capital: 'Chandigarh',
    accentHex: '#334155',
  },
  {
    id: 'himachal-pradesh',
    name: 'Himachal Pradesh',
    category: 'state',
    subtitle: 'Western Himalayan valleys, Sutlej-Beas rivers, and mountain passes',
    capital: 'Shimla',
    accentHex: '#0369a1',
  },
  {
    id: 'jharkhand',
    name: 'Jharkhand',
    category: 'state',
    subtitle: 'Chota Nagpur plateau, mineral reserves, and steel-making districts',
    capital: 'Ranchi',
    accentHex: '#0f766e',
  },
  {
    id: 'karnataka',
    name: 'Karnataka',
    category: 'state',
    subtitle: 'Deccan plateau, Hampi ruins, Malnad hills, and Karavali coast',
    capital: 'Bengaluru',
    accentHex: '#1d4ed8',
  },
  {
    id: 'kerala',
    name: 'Kerala',
    category: 'state',
    subtitle: 'Malabar coastline, Vembanad backwaters, and spice-growing hills',
    capital: 'Thiruvananthapuram',
    accentHex: '#047857',
  },
  {
    id: 'manipur',
    name: 'Manipur',
    category: 'state',
    subtitle: 'Loktak Lake basin, Imphal valley, and Purvanchal hill ranges',
    capital: 'Imphal',
    accentHex: '#0e7490',
  },
  {
    id: 'meghalaya',
    name: 'Meghalaya',
    category: 'state',
    subtitle: 'Garo, Khasi, and Jaintia hills with high-rainfall plateaus',
    capital: 'Shillong',
    accentHex: '#0f766e',
  },
  {
    id: 'mizoram',
    name: 'Mizoram',
    category: 'state',
    subtitle: 'Rolling Lushai hills, bamboo forests, and eastern border districts',
    capital: 'Aizawl',
    accentHex: '#047857',
  },
  {
    id: 'nagaland',
    name: 'Nagaland',
    category: 'state',
    subtitle: 'Naga Hills ridges, cultural valleys, and Indo-Myanmar frontier',
    capital: 'Kohima',
    accentHex: '#334155',
  },
  {
    id: 'odisha',
    name: 'Odisha',
    category: 'state',
    subtitle: 'Chilika lagoon, Mahanadi delta, Konark coast, and tribal highlands',
    capital: 'Bhubaneswar',
    accentHex: '#0369a1',
  },
  {
    id: 'punjab',
    name: 'Punjab',
    category: 'state',
    subtitle: 'Alluvial doabs of Sutlej, Beas, and Ravi in northwest India',
    capital: 'Chandigarh',
    accentHex: '#1d4ed8',
  },
  {
    id: 'sikkim',
    name: 'Sikkim',
    category: 'state',
    subtitle: 'Teesta river valley beneath Kanchenjunga in the eastern Himalayas',
    capital: 'Gangtok',
    accentHex: '#0e7490',
  },
  {
    id: 'tamil-nadu',
    name: 'Tamil Nadu',
    category: 'state',
    subtitle: 'Kaveri delta, Sangam heritage towns, and Bay of Bengal ports',
    capital: 'Chennai',
    accentHex: '#0369a1',
  },
  {
    id: 'telangana',
    name: 'Telangana',
    category: 'state',
    subtitle: 'Deccan plateau, Godavari-Krishna basins, and Kakatiya heritage',
    capital: 'Hyderabad',
    accentHex: '#0f766e',
  },
  {
    id: 'tripura',
    name: 'Tripura',
    category: 'state',
    subtitle: 'Forested ridges and river valleys in northeastern India',
    capital: 'Agartala',
    accentHex: '#047857',
  },
  {
    id: 'uttarakhand',
    name: 'Uttarakhand',
    category: 'state',
    subtitle: 'Garhwal and Kumaon Himalayas, Ganga headwaters, and national parks',
    capital: 'Dehradun',
    accentHex: '#0369a1',
  },
  {
    id: 'west-bengal',
    name: 'West Bengal',
    category: 'state',
    subtitle: 'Darjeeling foothills, Hooghly plain, and Sundarbans delta',
    capital: 'Kolkata',
    accentHex: '#1d4ed8',
  },

  // Combined Union Territories Challenge + 8 Individual Union Territories
  {
    id: 'union-territories',
    name: 'All Union Territories',
    category: 'ut',
    subtitle: 'Combined challenge covering every Indian union territory on the India outline',
    capital: 'New Delhi (NCT)',
    accentHex: '#0e7490',
    featured: true,
  },
  {
    id: 'andaman-and-nicobar-islands',
    name: 'Andaman & Nicobar',
    category: 'ut',
    subtitle: 'Bay of Bengal archipelago stretching across coral and volcanic islands',
    capital: 'Port Blair',
    accentHex: '#0e7490',
  },
  {
    id: 'chandigarh',
    name: 'Chandigarh',
    category: 'ut',
    subtitle: 'Planned modernist capital serving Punjab and Haryana',
    capital: 'Chandigarh',
    accentHex: '#334155',
  },
  {
    id: 'dnh-and-dd',
    name: 'Dadra & Nagar Haveli and Daman & Diu',
    category: 'ut',
    subtitle: 'Western coastal enclaves bordering Gujarat and Maharashtra',
    capital: 'Daman',
    accentHex: '#0369a1',
  },
  {
    id: 'delhi',
    name: 'Delhi',
    category: 'ut',
    subtitle: 'National Capital Territory along the Yamuna River',
    capital: 'New Delhi',
    accentHex: '#1d4ed8',
  },
  {
    id: 'jammu-and-kashmir',
    name: 'Jammu & Kashmir',
    category: 'ut',
    subtitle: 'Kashmir Valley, Pir Panjal range, and Jammu plains',
    capital: 'Srinagar / Jammu',
    accentHex: '#0369a1',
  },
  {
    id: 'ladakh',
    name: 'Ladakh',
    category: 'ut',
    subtitle: 'High-altitude Indus valley, Pangong Tso, and Karakoram frontier',
    capital: 'Leh',
    accentHex: '#334155',
  },
  {
    id: 'lakshadweep',
    name: 'Lakshadweep',
    category: 'ut',
    subtitle: 'Coral atoll archipelago in the Arabian Sea off Kerala',
    capital: 'Kavaratti',
    accentHex: '#0e7490',
  },
  {
    id: 'puducherry',
    name: 'Puducherry',
    category: 'ut',
    subtitle: 'Coastal heritage union territory spanning four enclaves',
    capital: 'Puducherry',
    accentHex: '#0f766e',
  },

  // Global Continental Maps
  {
    id: 'asia',
    name: 'Asia',
    category: 'global',
    subtitle: 'World’s largest continent from the Middle East to East Asia',
    capital: '48 countries',
    accentHex: '#0369a1',
  },
  {
    id: 'europe',
    name: 'Europe',
    category: 'global',
    subtitle: 'Countries across Scandinavia, Western, Central, and Eastern Europe',
    capital: '38 countries',
    accentHex: '#1d4ed8',
  },
  {
    id: 'africa',
    name: 'Africa',
    category: 'global',
    subtitle: 'Sahara, Nile valley, East African Rift, and southern plateaus',
    capital: '54 countries',
    accentHex: '#0f766e',
  },
  {
    id: 'north-america',
    name: 'North America',
    category: 'global',
    subtitle: 'Canada, United States, Mexico, Central America, and Caribbean',
    capital: '16 countries',
    accentHex: '#0e7490',
  },
  {
    id: 'south-america',
    name: 'South America',
    category: 'global',
    subtitle: 'Andes range, Amazon basin, and Southern Cone nations',
    capital: '14 countries',
    accentHex: '#047857',
  },
  {
    id: 'oceania',
    name: 'Oceania',
    category: 'global',
    subtitle: 'Australia, New Zealand, Papua New Guinea, and Pacific islands',
    capital: '7 countries',
    accentHex: '#334155',
  },
];

function formatUnitSummary(unitCount: number, unitLabel: string): string {
  if (unitLabel === 'State / UT') return `${unitCount} states & UTs`;
  if (unitLabel === 'Union Territory') return `${unitCount} territories`;
  if (unitLabel === 'Country') return `${unitCount} countries`;
  if (unitCount === 1) return '1 territory';
  return `${unitCount} districts`;
}

export const REGIONS: RegionInfo[] = REGION_SEEDS.map((seed) => {
  const meta = MAP_META[seed.id] ?? { unitCount: 1, unitLabel: 'Region' };
  const preview =
    seed.id === 'union-territories'
      ? MAP_PREVIEWS.india
      : MAP_PREVIEWS[seed.id] ?? { viewBox: '0 0 100 100', d: '' };
  return {
    ...seed,
    unitCount: meta.unitCount,
    unitLabel: meta.unitLabel,
    unitSummary: formatUnitSummary(meta.unitCount, meta.unitLabel),
    preview,
  };
});

export const REGION_BY_ID: Record<string, RegionInfo> = REGIONS.reduce(
  (acc, region) => {
    acc[region.id] = region;
    return acc;
  },
  {} as Record<string, RegionInfo>,
);

export const SUBJECTS = [
  'Geography',
  'History',
  'Civics',
  'Economy & Culture',
] as const;

export type Subject = (typeof SUBJECTS)[number];

export const CLASS_LEVELS = [7, 8, 9, 10, 11, 12] as const;
export type ClassLevel = (typeof CLASS_LEVELS)[number];
