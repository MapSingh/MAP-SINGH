import { MAP_PREVIEWS } from './maps/previews';
import type { RegionMapData } from './maps/types';

type MapImporter = () => Promise<RegionMapData>;

const CONTINENT_IDS = new Set([
  'asia',
  'europe',
  'africa',
  'north-america',
  'south-america',
  'oceania',
]);

const MAP_IMPORTERS: Record<string, MapImporter> = {
  // Existing bundled national & featured state maps
  india: () => import('./maps/india').then((m) => m.indiaMap),
  'union-territories': () =>
    import('./maps/generated/union-territories').then((m) => m.default),
  rajasthan: () => import('./maps/rajasthan').then((m) => m.rajasthanMap),
  'uttar-pradesh': () => import('./maps/uttarPradesh').then((m) => m.uttarPradeshMap),
  maharashtra: () => import('./maps/maharashtra').then((m) => m.maharashtraMap),
  'madhya-pradesh': () => import('./maps/madhyaPradesh').then((m) => m.madhyaPradeshMap),
  gujarat: () => import('./maps/gujarat').then((m) => m.gujaratMap),

  // Remaining 23 Indian States
  'andhra-pradesh': () => import('./maps/generated/andhra-pradesh').then((m) => m.default),
  'arunachal-pradesh': () => import('./maps/generated/arunachal-pradesh').then((m) => m.default),
  assam: () => import('./maps/generated/assam').then((m) => m.default),
  bihar: () => import('./maps/generated/bihar').then((m) => m.default),
  chhattisgarh: () => import('./maps/generated/chhattisgarh').then((m) => m.default),
  goa: () => import('./maps/generated/goa').then((m) => m.default),
  haryana: () => import('./maps/generated/haryana').then((m) => m.default),
  'himachal-pradesh': () => import('./maps/generated/himachal-pradesh').then((m) => m.default),
  jharkhand: () => import('./maps/generated/jharkhand').then((m) => m.default),
  karnataka: () => import('./maps/generated/karnataka').then((m) => m.default),
  kerala: () => import('./maps/generated/kerala').then((m) => m.default),
  manipur: () => import('./maps/generated/manipur').then((m) => m.default),
  meghalaya: () => import('./maps/generated/meghalaya').then((m) => m.default),
  mizoram: () => import('./maps/generated/mizoram').then((m) => m.default),
  nagaland: () => import('./maps/generated/nagaland').then((m) => m.default),
  odisha: () => import('./maps/generated/odisha').then((m) => m.default),
  punjab: () => import('./maps/generated/punjab').then((m) => m.default),
  sikkim: () => import('./maps/generated/sikkim').then((m) => m.default),
  'tamil-nadu': () => import('./maps/generated/tamil-nadu').then((m) => m.default),
  telangana: () => import('./maps/generated/telangana').then((m) => m.default),
  tripura: () => import('./maps/generated/tripura').then((m) => m.default),
  uttarakhand: () => import('./maps/generated/uttarakhand').then((m) => m.default),
  'west-bengal': () => import('./maps/generated/west-bengal').then((m) => m.default),

  // 8 Union Territories
  'andaman-and-nicobar-islands': () =>
    import('./maps/generated/andaman-and-nicobar-islands').then((m) => m.default),
  chandigarh: () => import('./maps/generated/chandigarh').then((m) => m.default),
  'dnh-and-dd': () => import('./maps/generated/dnh-and-dd').then((m) => m.default),
  delhi: () => import('./maps/generated/delhi').then((m) => m.default),
  'jammu-and-kashmir': () => import('./maps/generated/jammu-and-kashmir').then((m) => m.default),
  ladakh: () => import('./maps/generated/ladakh').then((m) => m.default),
  lakshadweep: () => import('./maps/generated/lakshadweep').then((m) => m.default),
  puducherry: () => import('./maps/generated/puducherry').then((m) => m.default),

  // Global & Continent Maps
  world: () => import('./maps/generated/world').then((m) => m.default),
  asia: () => import('./maps/generated/asia').then((m) => m.default),
  europe: () => import('./maps/generated/europe').then((m) => m.default),
  africa: () => import('./maps/generated/africa').then((m) => m.default),
  'north-america': () => import('./maps/generated/north-america').then((m) => m.default),
  'south-america': () => import('./maps/generated/south-america').then((m) => m.default),
  oceania: () => import('./maps/generated/oceania').then((m) => m.default),
};

const cache = new Map<string, RegionMapData>();

export async function loadRegionMapData(regionId: string): Promise<RegionMapData> {
  const cached = cache.get(regionId);
  if (cached) return cached;

  const importer = MAP_IMPORTERS[regionId];
  if (!importer) {
    throw new Error(`No SVG map found for region "${regionId}"`);
  }

  const raw = await importer();
  const data: RegionMapData =
    regionId === 'union-territories' && MAP_PREVIEWS.india?.d
      ? { ...raw, backgroundD: MAP_PREVIEWS.india.d }
      : CONTINENT_IDS.has(regionId) && !raw.backgroundD && MAP_PREVIEWS.world?.d
        ? { ...raw, backgroundD: MAP_PREVIEWS.world.d }
        : raw;
  cache.set(regionId, data);
  return data;
}
