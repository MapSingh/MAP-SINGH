export interface MapUnit {
  id: string;
  name: string;
  d: string;
  cx: number;
  cy: number;
}

export interface RegionMapData {
  regionId: string;
  title: string;
  viewBox: string;
  width: number;
  height: number;
  unitLabel: string;
  units: MapUnit[];
  /** Optional faint non-clickable surrounding outline (states/continents) for spatial orientation. */
  backgroundD?: string;
}
