import * as THREE from 'three';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon, Position } from 'geojson';
import { resolveCountryDestination, resolveOceanName, type GlobeDestination } from '../data/globeDestinations';

export interface EarthTextureBundle {
  dayMap: THREE.Texture;
  elevMap: THREE.Texture;
  waterMap: THREE.Texture;
  nightMap: THREE.Texture;
  cloudsMap: THREE.Texture;
  moonMap: THREE.Texture;
  glowSpriteMap: THREE.CanvasTexture;
  lookupCountryAt: (lat: number, lon: number) => GlobeDestination;
  getCountryPolygons: (isoId: string) => Position[][][];
  dispose: () => void;
}

function makeGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255, 252, 240, 1.0)');
  grad.addColorStop(0.08, 'rgba(255, 236, 196, 0.72)');
  grad.addColorStop(0.24, 'rgba(136, 184, 255, 0.18)');
  grad.addColorStop(0.58, 'rgba(42, 92, 200, 0.03)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function loadTextureAsync(loader: THREE.TextureLoader, url: string): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (tex) => resolve(tex),
      undefined,
      (err) => reject(err ?? new Error(`Failed to load texture: ${url}`)),
    );
  });
}

function configureEquirect(
  tex: THREE.Texture,
  maxAnisotropy: number,
  isColor: boolean,
): THREE.Texture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

interface HitFeature {
  isoId: string;
  name: string;
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
  polys: Position[][][];
}

function pointInRing(lon: number, lat: number, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    if (Math.abs(xi - xj) > 180) continue;
    const intersect =
      yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

async function buildCountryLookup(): Promise<{
  lookupCountryAt: (lat: number, lon: number) => GlobeDestination;
  getCountryPolygons: (isoId: string) => Position[][][];
}> {
  const topoModule = await import('world-atlas/countries-50m.json');
  const topology = (topoModule.default ?? topoModule) as unknown as Topology<{
    countries: GeometryCollection<{ name?: string }>;
  }>;
  const countriesGeo = feature(
    topology,
    topology.objects.countries,
  ) as unknown as FeatureCollection<Geometry, { name?: string }>;

  const hitFeatures: HitFeature[] = [];
  for (const f of countriesGeo.features as Feature<Geometry, { name?: string }>[]) {
    if (!f.geometry) continue;
    const polys: Position[][][] =
      f.geometry.type === 'Polygon'
        ? [(f.geometry as Polygon).coordinates]
        : f.geometry.type === 'MultiPolygon'
          ? (f.geometry as MultiPolygon).coordinates
          : [];
    if (polys.length === 0) continue;

    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const poly of polys) {
      const outer = poly[0];
      if (!outer) continue;
      for (const [lon, lat] of outer) {
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
    }
    hitFeatures.push({
      isoId: String(f.id ?? ''),
      name: String(f.properties?.name ?? ''),
      minLon,
      maxLon,
      minLat,
      maxLat,
      polys,
    });
  }

  const byIso = new Map<string, Position[][][]>();
  for (const hf of hitFeatures) {
    byIso.set(hf.isoId.padStart(3, '0'), hf.polys);
  }

  const lookupCountryAt = (lat: number, lon: number): GlobeDestination => {
    for (const hf of hitFeatures) {
      if (lon < hf.minLon || lon > hf.maxLon || lat < hf.minLat || lat > hf.maxLat) continue;
      for (const poly of hf.polys) {
        if (!poly[0] || !pointInRing(lon, lat, poly[0])) continue;
        let inHole = false;
        for (let k = 1; k < poly.length; k++) {
          if (pointInRing(lon, lat, poly[k])) {
            inHole = true;
            break;
          }
        }
        if (!inHole) {
          return resolveCountryDestination(hf.isoId, hf.name, lat, lon);
        }
      }
    }
    return resolveOceanName(lat, lon);
  };

  const getCountryPolygons = (isoId: string): Position[][][] => {
    return byIso.get(String(isoId ?? '').padStart(3, '0')) ?? [];
  };

  return { lookupCountryAt, getCountryPolygons };
}

export async function buildEarthTextures(maxAnisotropy: number): Promise<EarthTextureBundle> {
  const loader = new THREE.TextureLoader();

  // Start textures immediately; parse heavy 50m country polygons in parallel without stalling first frame!
  let countryLookupReady: {
    lookupCountryAt: (lat: number, lon: number) => GlobeDestination;
    getCountryPolygons: (isoId: string) => Position[][][];
  } | null = null;
  let disposed = false;

  const [dayRaw, elevRaw, waterRaw, nightRaw, cloudsRaw, moonRaw] = await Promise.all([
    loadTextureAsync(loader, '/textures/earth/earth_day_2k.jpg'),
    loadTextureAsync(loader, '/textures/earth/earth_elev_2k.jpg'),
    loadTextureAsync(loader, '/textures/earth/earth_water_2k.png'),
    loadTextureAsync(loader, '/textures/earth/earth_night_2k.jpg'),
    loadTextureAsync(loader, '/textures/earth/earth_clouds_2k.jpg'),
    loadTextureAsync(loader, '/textures/earth/moon_1024.jpg'),
  ]);

  // Defer TopoJSON parsing to next macrotask so WebGL uploads textures and paints immediately
  setTimeout(() => {
    if (disposed) return;
    void buildCountryLookup().then((res) => {
      if (!disposed) countryLookupReady = res;
    });
  }, 0);

  const dayMap = configureEquirect(dayRaw, maxAnisotropy, true);
  const elevMap = configureEquirect(elevRaw, maxAnisotropy, false);
  const waterMap = configureEquirect(waterRaw, maxAnisotropy, false);
  const nightMap = configureEquirect(nightRaw, maxAnisotropy, true);
  const cloudsMap = configureEquirect(cloudsRaw, maxAnisotropy, false);
  const moonMap = configureEquirect(moonRaw, maxAnisotropy, true);
  const glowSpriteMap = makeGlowSpriteTexture();

  return {
    dayMap,
    elevMap,
    waterMap,
    nightMap,
    cloudsMap,
    moonMap,
    glowSpriteMap,
    lookupCountryAt: (lat, lon) =>
      countryLookupReady ? countryLookupReady.lookupCountryAt(lat, lon) : resolveOceanName(lat, lon),
    getCountryPolygons: (isoId) =>
      countryLookupReady ? countryLookupReady.getCountryPolygons(isoId) : [],
    dispose: () => {
      disposed = true;
      dayMap.dispose();
      elevMap.dispose();
      waterMap.dispose();
      nightMap.dispose();
      cloudsMap.dispose();
      moonMap.dispose();
      glowSpriteMap.dispose();
    },
  };
}
