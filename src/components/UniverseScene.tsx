import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  buildOrbitalBars,
  GALAXY_CENTERS,
  UNIVERSE_STOPS,
  type UniverseStopId,
} from '../data/universeStops';
import { buildEarthTextures, type EarthTextureBundle } from '../utils/earthTextures';
import {
  createCelestialLaneMaterial,
  createCoronaWispMaterial,
  createDualCloudMaterial,
  createGasGiantMaterial,
  createMoonShaderMaterial,
  createOrbitalPillarMaterial,
  createPhotosphereStarMaterial,
  createRealisticEarthMaterial,
  createSolarProminenceMaterial,
  makeLensFlareTexture,
  makeNebulaPuffTexture,
  makePlanetaryRingTexture,
  makeRadialGlowTexture,
} from '../utils/universeMaterials';

export interface GalaxyAnchorPosition {
  id: 'earth' | 'continents' | 'mastery';
  x: number;
  y: number;
  visible: boolean;
}

export type PlanetAnchorId =
  | 'india-map'
  | 'states-map'
  | 'rivers-passes'
  | 'moon-relief'
  | 'world-map'
  | 'ncert-bank'
  | 'ai-coach'
  | 'pyq-tracker';

export interface PlanetAnchorPosition {
  id: PlanetAnchorId;
  x: number;
  y: number;
  visible: boolean;
  below?: boolean;
}

interface UniverseSceneProps {
  activeStop: UniverseStopId;
  attemptTimestamps?: number[];
  onSelectStop: (stopId: UniverseStopId) => void;
  onAnchorsUpdate?: (anchors: GalaxyAnchorPosition[]) => void;
  onPlanetAnchorsUpdate?: (anchors: PlanetAnchorPosition[]) => void;
  onReady?: () => void;
}

// Reusable module-scoped math helpers (zero GC inside animation loop)
const _tmpVec = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _targetCam = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _pointerNdc = new THREE.Vector2();
const _barDummy = new THREE.Object3D();
const _goldCol = new THREE.Color(0xffc947);
const _silverCol = new THREE.Color(0x9cb4d4);

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function makeCelestialLane(
  radiusX: number,
  radiusZ: number,
  baseHex: number,
  wakeHex: number,
  baseOpacity: number,
  segments = 160,
) {
  const positions = new Float32Array((segments + 1) * 3);
  const angles = new Float32Array(segments + 1);
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    positions[i * 3] = Math.cos(a) * radiusX;
    positions[i * 3 + 1] = 0;
    positions[i * 3 + 2] = Math.sin(a) * radiusZ;
    angles[i] = a;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aAngle', new THREE.BufferAttribute(angles, 1));
  const mat = createCelestialLaneMaterial(baseHex, wakeHex, baseOpacity);
  return { line: new THREE.Line(geo, mat), geo, mat };
}

function makeSolarProminenceLoop(starRadius: number, angleLon: number, angleLat: number, height: number, colorHex: number) {
  const dir = new THREE.Vector3(
    Math.cos(angleLat) * Math.cos(angleLon),
    Math.sin(angleLat),
    Math.cos(angleLat) * Math.sin(angleLon),
  ).normalize();
  const upRef = Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const tan = new THREE.Vector3().crossVectors(upRef, dir).normalize();
  const p0 = dir.clone().multiplyScalar(starRadius * 0.96).addScaledVector(tan, -starRadius * 0.24);
  const p1 = dir.clone().multiplyScalar(starRadius + height).addScaledVector(tan, -starRadius * 0.14);
  const p2 = dir.clone().multiplyScalar(starRadius + height * 1.12).addScaledVector(tan, starRadius * 0.14);
  const p3 = dir.clone().multiplyScalar(starRadius * 0.96).addScaledVector(tan, starRadius * 0.24);
  const curve = new THREE.CubicBezierCurve3(p0, p1, p2, p3);
  const geo = new THREE.TubeGeometry(curve, 24, starRadius * 0.045, 6, false);
  const mat = createSolarProminenceMaterial(colorHex);
  return { mesh: new THREE.Mesh(geo, mat), geo, mat };
}

function makeOrbitRing(radiusX: number, radiusZ: number, color: number, opacity: number, segments = 128) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radiusX, 0, Math.sin(a) * radiusZ));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  return { line: new THREE.Line(geo, mat), geo, mat };
}

function makeGeodesicArc(
  radius: number,
  latA: number,
  lonA: number,
  latB: number,
  lonB: number,
  color: number,
  opacity: number,
) {
  const toVec = (lat: number, lon: number, r: number) =>
    new THREE.Vector3(
      r * Math.cos(lat) * Math.cos(lon),
      r * Math.sin(lat),
      r * Math.cos(lat) * Math.sin(lon),
    );
  const p0 = toVec(latA, lonA, radius);
  const p2 = toVec(latB, lonB, radius);
  const mid = new THREE.Vector3().addVectors(p0, p2).multiplyScalar(0.5).normalize().multiplyScalar(radius * 1.48);
  const curve = new THREE.QuadraticBezierCurve3(p0, mid, p2);
  const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(32));
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return { line: new THREE.Line(geo, mat), geo, mat };
}

function makeDeepFieldSpiralGalaxy(
  pointCount: number,
  radius: number,
  arms: number,
  innerHex: number,
  outerHex: number,
  dustHex: number,
  seedStart: number,
  dotMap: THREE.Texture,
  nebTex: THREE.Texture,
  coreGlowTex: THREE.Texture,
) {
  const group = new THREE.Group();
  let s = seedStart;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const pos = new Float32Array(pointCount * 3);
  const col = new Float32Array(pointCount * 3);
  const inner = new THREE.Color(innerHex);
  const outer = new THREE.Color(outerHex);
  const tmp = new THREE.Color();

  for (let i = 0; i < pointCount; i++) {
    const r = Math.pow(rand(), 1.65) * radius;
    const arm = i % arms;
    const baseAngle = (arm / arms) * Math.PI * 2;
    const spin = r * 1.45;
    const scatter = (rand() - 0.5) * (0.38 + r * 0.36);
    const angle = baseAngle + spin + scatter;
    const y = (rand() - 0.5) * 0.35 * (1 - r / (radius * 1.25));
    pos[i * 3] = Math.cos(angle) * r;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = Math.sin(angle) * r;
    tmp.copy(inner).lerp(outer, Math.min(1, r / radius));
    const bright = 0.28 + Math.pow(1 - r / radius, 1.3) * 0.72;
    col[i * 3] = tmp.r * bright;
    col[i * 3 + 1] = tmp.g * bright;
    col[i * 3 + 2] = tmp.b * bright;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.42,
    map: dotMap,
    transparent: true,
    opacity: 0.55,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, mat);
  group.add(points);

  // Soft glowing galactic bulge core
  const bulgeMat = new THREE.SpriteMaterial({
    map: coreGlowTex,
    color: innerHex,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const bulge = new THREE.Sprite(bulgeMat);
  bulge.scale.set(radius * 0.95, radius * 0.62, 1);
  group.add(bulge);

  // Subtle dusty disk nebula haze along the spiral plane
  const dustMat = new THREE.SpriteMaterial({
    map: nebTex,
    color: dustHex,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const dust = new THREE.Sprite(dustMat);
  dust.scale.set(radius * 2.1, radius * 1.45, 1);
  group.add(dust);

  return { group, points, geo, mat, bulgeMat, dustMat };
}

export function UniverseScene({
  activeStop,
  attemptTimestamps,
  onSelectStop,
  onAnchorsUpdate,
  onPlanetAnchorsUpdate,
  onReady,
}: UniverseSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);

  const activeStopRef = useRef<UniverseStopId>(activeStop);
  const onSelectStopRef = useRef(onSelectStop);
  const onAnchorsUpdateRef = useRef(onAnchorsUpdate);
  const onPlanetAnchorsUpdateRef = useRef(onPlanetAnchorsUpdate);
  const onReadyRef = useRef(onReady);
  const attemptTimestampsRef = useRef(attemptTimestamps);
  const rebuildBarsRef = useRef<((ts?: number[]) => void) | null>(null);

  useEffect(() => {
    activeStopRef.current = activeStop;
  }, [activeStop]);
  useEffect(() => {
    onSelectStopRef.current = onSelectStop;
  }, [onSelectStop]);
  useEffect(() => {
    onAnchorsUpdateRef.current = onAnchorsUpdate;
  }, [onAnchorsUpdate]);
  useEffect(() => {
    onPlanetAnchorsUpdateRef.current = onPlanetAnchorsUpdate;
  }, [onPlanetAnchorsUpdate]);
  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);
  useEffect(() => {
    attemptTimestampsRef.current = attemptTimestamps;
    rebuildBarsRef.current?.(attemptTimestamps);
  }, [attemptTimestamps]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let frameId = 0;
    let textures: EarthTextureBundle | null = null;
    const isSoftwareGl = detectSoftwareGl();
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x010308, 1);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute(
      'aria-label',
      'Interactive 3D MapSingh Universe with orbiting galaxies',
    );
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x010308);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 240);
    const overviewMeta = UNIVERSE_STOPS[0];
    const isMobileViewport = width < 640;
    const initMobileScale = isMobileViewport ? 1.82 : 1.0;
    const initLookY = overviewMeta.lookAt[1] - (isMobileViewport ? 3.2 : 0);
    const warpStart = !prefersReducedMotion && !isSoftwareGl;
    camera.position.set(
      overviewMeta.lookAt[0] + (overviewMeta.cameraPos[0] - overviewMeta.lookAt[0]) * initMobileScale,
      initLookY + (overviewMeta.cameraPos[1] - overviewMeta.lookAt[1]) * initMobileScale + (warpStart ? 2.4 : 0),
      overviewMeta.lookAt[2] + (overviewMeta.cameraPos[2] - overviewMeta.lookAt[2]) * initMobileScale + (warpStart ? 26 : 0),
    );

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.rotateSpeed = 0.65;
    controls.zoomSpeed = 0.85;
    controls.minDistance = 2.6;
    controls.maxDistance = 48;
    controls.target.set(overviewMeta.lookAt[0], initLookY, overviewMeta.lookAt[2]);

    // Warm/cool cosmic lighting rig (only for non-shader accents)
    scene.add(new THREE.AmbientLight(0x28406e, 0.45));
    const earthSunLight = new THREE.PointLight(0xfff1d4, 5.5, 32, 1.0);
    earthSunLight.position.set(
      GALAXY_CENTERS.earth[0] - 3.25,
      GALAXY_CENTERS.earth[1] + 0.4,
      GALAXY_CENTERS.earth[2] + 0.6,
    );
    scene.add(earthSunLight);
    const continentsKeyLight = new THREE.PointLight(0x89c4ff, 4.8, 26, 1.1);
    continentsKeyLight.position.set(...GALAXY_CENTERS.continents);
    scene.add(continentsKeyLight);
    const masterySunLight = new THREE.PointLight(0xffcb6b, 5.4, 24, 1.0);
    masterySunLight.position.set(...GALAXY_CENTERS.mastery);
    scene.add(masterySunLight);

    const disposables: { geos: THREE.BufferGeometry[]; mats: THREE.Material[]; texs: THREE.Texture[] } = {
      geos: [],
      mats: [],
      texs: [],
    };
    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      disposables.geos.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      disposables.mats.push(m);
      return m;
    };
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      disposables.texs.push(t);
      return t;
    };

    const goldGlowTex = trackTex(
      makeRadialGlowTexture('rgba(255,250,224,1)', 'rgba(255,186,70,0.48)', 'rgba(255,96,18,0.06)'),
    );
    const blueGlowTex = trackTex(
      makeRadialGlowTexture('rgba(235,249,255,1)', 'rgba(80,170,255,0.52)', 'rgba(22,68,200,0.08)'),
    );
    const amberGlowTex = trackTex(
      makeRadialGlowTexture('rgba(255,246,210,1)', 'rgba(255,148,38,0.50)', 'rgba(190,56,12,0.07)'),
    );
    const softStarTex = trackTex(
      makeRadialGlowTexture('rgba(255,255,255,1)', 'rgba(205,228,255,0.52)', 'rgba(120,170,255,0.0)'),
    );
    const goldFlareTex = trackTex(makeLensFlareTexture('rgba(255,252,232,0.9)', 'rgba(255,190,90,0.28)'));
    const blueFlareTex = trackTex(makeLensFlareTexture('rgba(235,248,255,0.9)', 'rgba(92,184,255,0.32)'));
    const nebPuffTex1 = trackTex(makeNebulaPuffTexture(42));
    const nebPuffTex2 = trackTex(makeNebulaPuffTexture(137));
    const jadeRingTex = trackTex(makePlanetaryRingTexture(['#52b788', '#a7f3d0', '#38bdf8']));

    // 1. Deep-Space Milky Way Skybox (diagonal river of sapphire, violet & champagne dust)
    const skyGeo = trackGeo(new THREE.SphereGeometry(140, 48, 32));
    const skyMat = trackMat(
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec3 vDir;
          float hash(vec3 p) {
            p = fract(p * 0.3183099 + 0.1);
            p *= 17.0;
            return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
          }
          float noise(vec3 x) {
            vec3 i = floor(x);
            vec3 f = fract(x);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
                  mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
              mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                  mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
          }
          float fbm(vec3 p) {
            float v = 0.0;
            float a = 0.5;
            for (int i = 0; i < 4; i++) {
              v += a * noise(p);
              p = p * 2.06 + vec3(1.7, 9.2, 4.3);
              a *= 0.5;
            }
            return v;
          }
          void main() {
            vec3 d = normalize(vDir);
            vec3 mwAxis = normalize(vec3(0.14, 0.94, -0.30));
            float band = exp(-pow(dot(d, mwAxis) * 3.6, 2.0));
            float tight = exp(-pow(dot(d, mwAxis) * 9.2, 2.0));
            float n1 = fbm(d * 4.4);
            float n2 = fbm(d * 10.5 + vec3(1.2, -2.1, 3.0));
            float rift = 1.0 - smoothstep(0.40, 0.72, fbm(d * 7.8 + 1.5)) * tight * 0.64;
            vec3 base = vec3(0.003, 0.007, 0.018);
            vec3 cool = vec3(0.036, 0.074, 0.165);
            vec3 warm = vec3(0.185, 0.120, 0.078);
            vec3 rose = vec3(0.105, 0.038, 0.135);
            float density = smoothstep(0.24, 0.80, n1 * 0.56 + n2 * 0.44);
            vec3 neb = mix(cool, warm, smoothstep(0.30, 0.76, n1));
            neb = mix(neb, rose, smoothstep(0.52, 0.90, n2) * 0.42);
            vec3 col = base + neb * band * density * rift * 1.25;
            col += vec3(0.080, 0.105, 0.175) * tight * density * rift * 0.78;
            // Delicate faint deep-space background dust far off the galactic plane
            col += vec3(0.012, 0.020, 0.044) * smoothstep(0.45, 0.85, n1);
            gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(0.84)), 1.0);
          }
        `,
      }),
    );
    scene.add(new THREE.Mesh(skyGeo, skyMat));

    // 2. Dense Milky Way + Spectral Starfield (5,000 stars)
    let seed = 90210;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const palette = [
      new THREE.Color(0x9bc7ff),
      new THREE.Color(0xd5e6ff),
      new THREE.Color(0xffffff),
      new THREE.Color(0xfff0cc),
      new THREE.Color(0xffc992),
    ];

    const starCount = 5000;
    const starPos = new Float32Array(starCount * 3);
    const starCol = new Float32Array(starCount * 3);
    const starSize = new Float32Array(starCount);
    const starPhase = new Float32Array(starCount);
    const bandN = new THREE.Vector3(0.14, 0.94, -0.30).normalize();
    const bandU = new THREE.Vector3(1, 0, 0).cross(bandN).normalize();
    const bandV = new THREE.Vector3().crossVectors(bandN, bandU).normalize();

    for (let i = 0; i < starCount; i++) {
      const inBand = i >= 2700;
      const r = 40 + rand() * 78;
      if (inBand) {
        const a = rand() * Math.PI * 2;
        const spread = ((rand() + rand() + rand()) / 3 - 0.5) * 0.44;
        const cs = Math.cos(spread);
        const sn = Math.sin(spread);
        const ca = Math.cos(a) * cs;
        const sa = Math.sin(a) * cs;
        starPos[i * 3] = (ca * bandU.x + sa * bandV.x + sn * bandN.x) * r;
        starPos[i * 3 + 1] = (ca * bandU.y + sa * bandV.y + sn * bandN.y) * r;
        starPos[i * 3 + 2] = (ca * bandU.z + sa * bandV.z + sn * bandN.z) * r;
      } else {
        const u = rand() * Math.PI * 2;
        const ct = rand() * 2 - 1;
        const st = Math.sqrt(Math.max(0, 1 - ct * ct));
        starPos[i * 3] = r * st * Math.cos(u);
        starPos[i * 3 + 1] = r * ct;
        starPos[i * 3 + 2] = r * st * Math.sin(u);
      }
      const c = palette[Math.floor(rand() * palette.length)];
      const br = inBand ? 0.5 + Math.pow(rand(), 1.45) * 0.5 : 0.42 + Math.pow(rand(), 1.55) * 0.58;
      starCol[i * 3] = c.r * br;
      starCol[i * 3 + 1] = c.g * br;
      starCol[i * 3 + 2] = c.b * br;
      starSize[i] = inBand ? 1.1 + Math.pow(rand(), 2.9) * 2.4 : 1.3 + Math.pow(rand(), 2.9) * 3.4;
      starPhase[i] = rand() * Math.PI * 2;
    }

    const starGeo = trackGeo(new THREE.BufferGeometry());
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1));
    starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhase, 1));
    const starMat = trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexColors: true,
        uniforms: {
          uPixelRatio: { value: renderer.getPixelRatio() },
          uTime: { value: 0 },
        },
        vertexShader: `
          attribute float aSize;
          attribute float aPhase;
          varying vec3 vColor;
          varying float vTwinkle;
          uniform float uPixelRatio;
          uniform float uTime;
          void main() {
            vColor = color;
            vTwinkle = 0.78 + 0.22 * sin(uTime * (0.7 + mod(aPhase, 1.3)) + aPhase);
            gl_PointSize = aSize * uPixelRatio;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          varying float vTwinkle;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            float core = exp(-d * d * 24.0);
            float halo = pow(max(0.0, 1.0 - d * 2.0), 2.4) * 0.45;
            gl_FragColor = vec4(vColor, (core + halo) * vTwinkle);
          }
        `,
      }),
    );
    scene.add(new THREE.Points(starGeo, starMat));

    // 72 JWST-style 4-point diffraction hero stars
    const heroCount = 72;
    const hPos = new Float32Array(heroCount * 3);
    const hCol = new Float32Array(heroCount * 3);
    const hSize = new Float32Array(heroCount);
    for (let i = 0; i < heroCount; i++) {
      const r = 46 + rand() * 52;
      const u = rand() * Math.PI * 2;
      const ct = rand() * 2 - 1;
      const st = Math.sqrt(Math.max(0, 1 - ct * ct));
      hPos[i * 3] = r * st * Math.cos(u);
      hPos[i * 3 + 1] = r * ct;
      hPos[i * 3 + 2] = r * st * Math.sin(u);
      const c = palette[Math.floor(rand() * palette.length)];
      hCol[i * 3] = c.r;
      hCol[i * 3 + 1] = c.g;
      hCol[i * 3 + 2] = c.b;
      hSize[i] = 10 + rand() * 14;
    }
    const heroGeo = trackGeo(new THREE.BufferGeometry());
    heroGeo.setAttribute('position', new THREE.BufferAttribute(hPos, 3));
    heroGeo.setAttribute('color', new THREE.BufferAttribute(hCol, 3));
    heroGeo.setAttribute('aSize', new THREE.BufferAttribute(hSize, 1));
    const heroMat = trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexColors: true,
        uniforms: { uPixelRatio: { value: renderer.getPixelRatio() } },
        vertexShader: `
          attribute float aSize;
          varying vec3 vColor;
          uniform float uPixelRatio;
          void main() {
            vColor = color;
            gl_PointSize = aSize * uPixelRatio;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          void main() {
            vec2 p = gl_PointCoord - 0.5;
            float d = length(p);
            if (d > 0.5) discard;
            float core = exp(-d * d * 85.0);
            float h = exp(-abs(p.y) * 52.0) * exp(-abs(p.x) * 4.5);
            float v = exp(-abs(p.x) * 52.0) * exp(-abs(p.y) * 4.5);
            float alpha = clamp(core + (h + v) * 0.55, 0.0, 1.0);
            gl_FragColor = vec4(mix(vColor, vec3(1.0), core * 0.6), alpha * 0.85);
          }
        `,
      }),
    );
    scene.add(new THREE.Points(heroGeo, heroMat));

    // Subtle floating foreground parallax cosmic dust motes
    const dustCount = 180;
    const dPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dPos[i * 3] = (rand() - 0.5) * 38;
      dPos[i * 3 + 1] = (rand() - 0.5) * 20;
      dPos[i * 3 + 2] = (rand() - 0.5) * 34;
    }
    const dGeo = trackGeo(new THREE.BufferGeometry());
    dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    const dMat = trackMat(
      new THREE.PointsMaterial({
        size: 0.14,
        map: softStarTex,
        color: 0xaad4ff,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const spaceDust = new THREE.Points(dGeo, dMat);
    scene.add(spaceDust);

    // 3 Distant Hubble-style Spiral Galaxies with glowing bulges & dust disks
    const bgGal1 = makeDeepFieldSpiralGalaxy(
      1100,
      4.4,
      3,
      0xffe0b2,
      0x8b72ff,
      0x58429e,
      101,
      softStarTex,
      nebPuffTex1,
      goldGlowTex,
    );
    trackGeo(bgGal1.geo);
    trackMat(bgGal1.mat);
    trackMat(bgGal1.bulgeMat);
    trackMat(bgGal1.dustMat);
    bgGal1.group.position.set(-2.4, 5.6, -32);
    bgGal1.group.rotation.set(0.75, 0.22, -0.28);
    scene.add(bgGal1.group);

    const bgGal2 = makeDeepFieldSpiralGalaxy(
      880,
      3.4,
      2,
      0xbfe3ff,
      0xc05cf2,
      0x4e2d8c,
      303,
      softStarTex,
      nebPuffTex2,
      blueGlowTex,
    );
    trackGeo(bgGal2.geo);
    trackMat(bgGal2.mat);
    trackMat(bgGal2.bulgeMat);
    trackMat(bgGal2.dustMat);
    bgGal2.group.position.set(-20.0, 6.4, -36);
    bgGal2.group.rotation.set(0.95, -0.45, 0.32);
    scene.add(bgGal2.group);

    const bgGal3 = makeDeepFieldSpiralGalaxy(
      820,
      3.2,
      3,
      0xffe8ba,
      0x4db5ff,
      0x274d8e,
      707,
      softStarTex,
      nebPuffTex1,
      amberGlowTex,
    );
    trackGeo(bgGal3.geo);
    trackMat(bgGal3.mat);
    trackMat(bgGal3.bulgeMat);
    trackMat(bgGal3.dustMat);
    bgGal3.group.position.set(17.8, -6.2, -35);
    bgGal3.group.rotation.set(0.55, 0.55, 0.25);
    scene.add(bgGal3.group);

    // Quick warp-in radial grid tunnel (GPU users)
    const warpGroup = new THREE.Group();
    const warpRings: THREE.Mesh[] = [];
    const warpMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: warpStart ? 0.42 : 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const warpGeo = trackGeo(new THREE.RingGeometry(0.95, 1.0, 48));
    if (warpStart) {
      for (let i = 0; i < 14; i++) {
        const ring = new THREE.Mesh(warpGeo, warpMat);
        ring.position.set(0.4, 4.0, 12 + i * 2.5);
        const s = 1.6 + i * 0.65;
        ring.scale.set(s, s, 1);
        warpGroup.add(ring);
        warpRings.push(ring);
      }
      scene.add(warpGroup);
    }

    // Invisible click hit proxies
    const hitTargets: Array<{ mesh: THREE.Mesh; stopId: UniverseStopId }> = [];
    const proxyMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));
    const registerHit = (parent: THREE.Object3D, radius: number, stopId: UniverseStopId) => {
      const m = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(radius, 12, 10)), proxyMat);
      parent.add(m);
      hitTargets.push({ mesh: m, stopId });
    };

    // =========================================================================
    // GALAXY 1: ATLASQUIZ EARTH & INDIA SYSTEM (Boiling Sun + Photoreal Earth!)
    // =========================================================================
    const earthSys = new THREE.Group();
    earthSys.position.set(...GALAXY_CENTERS.earth);
    earthSys.rotation.x = 0.14;
    earthSys.rotation.z = -0.06;
    scene.add(earthSys);
    registerHit(earthSys, 4.8, 'earth');

    const g1SunMat = trackMat(
      createPhotosphereStarMaterial('#fffdf0', '#ffb933', '#f26a11', '#420a00', 1.05),
    );
    const g1Sun = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1.14, 48, 36)), g1SunMat);
    g1Sun.position.set(-3.25, 0.28, -0.4);
    earthSys.add(g1Sun);

    const g1HaloMat = trackMat(createCoronaWispMaterial(0xff9f2e, 1.55, 3.8));
    const g1Halo = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(2.65, 40, 30)), g1HaloMat);
    g1Sun.add(g1Halo);

    const g1Flare = new THREE.Sprite(
      trackMat(
        new THREE.SpriteMaterial({
          map: goldFlareTex,
          color: 0xffe4ad,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    g1Flare.scale.set(7.4, 7.4, 1);
    g1Sun.add(g1Flare);

    // Magnetic solar prominence loops erupting off the limbs of the Sun
    const sunProm1 = makeSolarProminenceLoop(1.14, 0.4, 0.35, 0.42, 0xff7b1a);
    const sunProm2 = makeSolarProminenceLoop(1.14, 2.5, -0.2, 0.36, 0xffa633);
    trackGeo(sunProm1.geo);
    trackMat(sunProm1.mat);
    trackGeo(sunProm2.geo);
    trackMat(sunProm2.mat);
    g1Sun.add(sunProm1.mesh, sunProm2.mesh);

    // Volumetric asteroid dust belt
    const beltCount = 1200;
    const beltPos = new Float32Array(beltCount * 3);
    const beltCol = new Float32Array(beltCount * 3);
    for (let i = 0; i < beltCount; i++) {
      const a = rand() * Math.PI * 2;
      const rad = 3.78 + (rand() - 0.5) * 0.56;
      beltPos[i * 3] = Math.cos(a) * rad;
      beltPos[i * 3 + 1] = (rand() - 0.5) * 0.16;
      beltPos[i * 3 + 2] = Math.sin(a) * rad;
      const b = 0.45 + rand() * 0.55;
      beltCol[i * 3] = 0.85 * b;
      beltCol[i * 3 + 1] = 0.90 * b;
      beltCol[i * 3 + 2] = 1.0 * b;
    }
    const beltGeo = trackGeo(new THREE.BufferGeometry());
    beltGeo.setAttribute('position', new THREE.BufferAttribute(beltPos, 3));
    beltGeo.setAttribute('color', new THREE.BufferAttribute(beltCol, 3));
    const beltMat = trackMat(
      new THREE.PointsMaterial({
        size: 0.088,
        map: softStarTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const beltPoints = new THREE.Points(beltGeo, beltMat);
    beltPoints.position.set(-3.25, 0.28, -0.4);
    earthSys.add(beltPoints);

    // Luminous Celestial Lanes with comet-wake trails for every planet in Galaxy 1
    const g1Orbit1 = makeCelestialLane(3.1, 3.1, 0x34d399, 0xa7f3d0, 0.24);
    g1Orbit1.line.position.set(-3.25, 0.28, -0.4);
    trackGeo(g1Orbit1.geo);
    trackMat(g1Orbit1.mat);
    earthSys.add(g1Orbit1.line);

    const g1EarthRadius = Math.hypot(0.85 + 3.25, 0.55 + 0.4);
    const g1EarthLaneAngle = Math.atan2(0.55 + 0.4, 0.85 + 3.25);
    const g1EarthLane = makeCelestialLane(g1EarthRadius, g1EarthRadius, 0x38bdf8, 0xbae6fd, 0.26);
    g1EarthLane.line.position.set(-3.25, 0.28, -0.4);
    g1EarthLane.mat.uniforms.uHeadAngle.value = g1EarthLaneAngle;
    trackGeo(g1EarthLane.geo);
    trackMat(g1EarthLane.mat);
    earthSys.add(g1EarthLane.line);

    const g1Orbit2 = makeCelestialLane(4.8, 4.8, 0x60a5fa, 0x7dd3fc, 0.20);
    g1Orbit2.line.position.set(-3.25, 0.28, -0.4);
    trackGeo(g1Orbit2.geo);
    trackMat(g1Orbit2.mat);
    earthSys.add(g1Orbit2.line);

    // Photorealistic Hero Earth (topographic relief + sunset terminator + cloud shadows!)
    const heroEarthGroup = new THREE.Group();
    heroEarthGroup.position.set(0.85, 0.02, 0.55);
    heroEarthGroup.rotation.z = -0.18;
    heroEarthGroup.rotation.y = -2.65;
    earthSys.add(heroEarthGroup);

    // Dedicated lunar celestial lane around Hero Earth
    const moonLane = makeCelestialLane(2.55, 2.55, 0x94a3b8, 0xe2e8f0, 0.20, 128);
    moonLane.line.position.set(heroEarthGroup.position.x, heroEarthGroup.position.y + 1.25, heroEarthGroup.position.z);
    trackGeo(moonLane.geo);
    trackMat(moonLane.mat);
    earthSys.add(moonLane.line);

    const sunDirLocal = new THREE.Vector3(-0.78, 0.24, 0.58).normalize();
    const earthMat = trackMat(createRealisticEarthMaterial(sunDirLocal));
    const heroEarthMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1.48, 72, 54)), earthMat);
    heroEarthGroup.add(heroEarthMesh);

    const cloudMat = trackMat(createDualCloudMaterial(sunDirLocal));
    const heroCloudMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1.506, 56, 42)), cloudMat);
    heroEarthGroup.add(heroCloudMesh);

    // Delicate second high-altitude cirrus cloud layer
    const cirrusMat = trackMat(createDualCloudMaterial(sunDirLocal));
    cirrusMat.uniforms.uOpacity.value = 0.26;
    const heroCirrusMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1.522, 48, 36)), cirrusMat);
    heroCirrusMesh.rotation.y = 1.4;
    heroEarthGroup.add(heroCirrusMesh);

    // Outer Rayleigh atmosphere halo
    const earthHalo = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(1.74, 48, 36)),
      trackMat(
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexShader: `
            varying vec3 vN;
            varying vec3 vWp;
            void main() {
              vec4 wp = modelMatrix * vec4(position, 1.0);
              vWp = wp.xyz;
              vN = normalize(mat3(modelMatrix) * normal);
              gl_Position = projectionMatrix * viewMatrix * wp;
            }
          `,
          fragmentShader: `
            varying vec3 vN;
            varying vec3 vWp;
            void main() {
              vec3 V = normalize(cameraPosition - vWp);
              float r = clamp(-dot(normalize(vN), V) / 0.52, 0.0, 1.0);
              float glow = pow(r, 4.2) * 1.18;
              gl_FragColor = vec4(vec3(0.20, 0.60, 1.0) * glow, clamp(glow, 0.0, 1.0));
            }
          `,
        }),
      ),
    );
    heroEarthGroup.add(earthHalo);

    // NASA LRO Moon with crisp cratered terminator & Earthshine
    const moonMat = trackMat(createMoonShaderMaterial(sunDirLocal));
    const moonMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.19, 36, 28)), moonMat);
    earthSys.add(moonMesh);

    // Banded Emerald-Jade Gas Giant with realistic multi-band Cassini dust rings
    const satWorld1Mat = trackMat(
      createGasGiantMaterial('#0f4c5c', '#2ec4b6', '#cbf3f0', '#6ee7b7', sunDirLocal),
    );
    const satWorld1 = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.32, 32, 24)), satWorld1Mat);
    const ringGeo = trackGeo(new THREE.RingGeometry(0.42, 0.72, 64));
    // Remap RingGeometry UVs radially (inner edge u=0, outer edge u=1) for concentric Cassini bands
    const rPos = ringGeo.attributes.position;
    const rUv = ringGeo.attributes.uv;
    for (let i = 0; i < rPos.count; i++) {
      const vx = rPos.getX(i);
      const vy = rPos.getY(i);
      const rad = Math.hypot(vx, vy);
      rUv.setXY(i, (rad - 0.42) / 0.30, 0.5);
    }
    const satWorld1Ring = new THREE.Mesh(
      ringGeo,
      trackMat(
        new THREE.MeshBasicMaterial({
          map: jadeRingTex,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        }),
      ),
    );
    satWorld1Ring.rotation.x = Math.PI * 0.44;
    satWorld1.add(satWorld1Ring);
    earthSys.add(satWorld1);

    // Banded Deep-Cobalt Icy Sub-Neptune
    const satWorld2Mat = trackMat(
      createGasGiantMaterial('#1e3a8a', '#3b82f6', '#bae6fd', '#7dd3fc', sunDirLocal),
    );
    const satWorld2 = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 28, 22)), satWorld2Mat);
    earthSys.add(satWorld2);

    // =========================================================================
    // GALAXY 2: WORLD CONTINENTS & AI CLUSTER (Sapphire Star + JWST Nebula!)
    // =========================================================================
    const contSys = new THREE.Group();
    contSys.position.set(...GALAXY_CENTERS.continents);
    contSys.rotation.x = 0.22;
    contSys.rotation.z = 0.08;
    scene.add(contSys);
    registerHit(contSys, 4.4, 'continents');

    const g2StarMat = trackMat(
      createPhotosphereStarMaterial('#ffffff', '#8ad8ff', '#2a7bff', '#1238a8', 0.82),
    );
    const g2Star = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1.12, 44, 34)), g2StarMat);
    contSys.add(g2Star);

    const g2HaloMat = trackMat(createCoronaWispMaterial(0x3b9eff, 1.55, 3.6));
    const g2Halo = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(2.58, 36, 28)), g2HaloMat);
    g2Star.add(g2Halo);

    const g2Flare = new THREE.Sprite(
      trackMat(
        new THREE.SpriteMaterial({
          map: blueFlareTex,
          color: 0x8fd2ff,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    g2Flare.scale.set(7.2, 7.2, 1);
    g2Star.add(g2Flare);

    // Luminous Celestial Lanes for Galaxy 2 (World Map, NCERT Bank, AI Coach)
    const g2Orbit1 = makeCelestialLane(2.45, 2.45, 0x38bdf8, 0xbae6fd, 0.28);
    const g2Orbit2 = makeCelestialLane(3.65, 3.65, 0xa855f7, 0xf0abfc, 0.22);
    const g2AiLane = makeCelestialLane(3.65, 3.65, 0xf472b6, 0x67e8f9, 0.20);
    g2AiLane.line.rotation.set(0.26, 0, -0.18);
    trackGeo(g2Orbit1.geo);
    trackMat(g2Orbit1.mat);
    trackGeo(g2Orbit2.geo);
    trackMat(g2Orbit2.mat);
    trackGeo(g2AiLane.geo);
    trackMat(g2AiLane.mat);
    contSys.add(g2Orbit1.line, g2Orbit2.line, g2AiLane.line);

    // Particle World A: Real Network Earth Globe with glowing geodesic arcs & beacon lattice
    const beaconGroup = new THREE.Group();
    const netGlobeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b82f6,
        roughness: 0.5,
        metalness: 0.1,
        emissive: 0x1d4ed8,
        emissiveIntensity: 0.95,
      }),
    );
    beaconGroup.add(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.55, 32, 24)), netGlobeMat));
    // Subtle cyan Fresnel rim shell around the Network Globe
    beaconGroup.add(
      new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.585, 28, 22)),
        trackMat(createCoronaWispMaterial(0x38bdf8, 1.1, 2.2)),
      ),
    );
    const bCount = 650;
    const bPos = new Float32Array(bCount * 3);
    const bCol = new Float32Array(bCount * 3);
    const bPalette = [0xfef08a, 0x38bdf8, 0xf472b6, 0x4ade80, 0xfb923c];
    for (let i = 0; i < bCount; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / bCount);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const rad = 0.60 + (rand() - 0.5) * 0.03;
      bPos[i * 3] = rad * Math.sin(phi) * Math.cos(theta);
      bPos[i * 3 + 1] = rad * Math.cos(phi);
      bPos[i * 3 + 2] = rad * Math.sin(phi) * Math.sin(theta);
      const c = new THREE.Color(bPalette[i % bPalette.length]);
      bCol[i * 3] = c.r;
      bCol[i * 3 + 1] = c.g;
      bCol[i * 3 + 2] = c.b;
    }
    const bGeo = trackGeo(new THREE.BufferGeometry());
    bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
    bGeo.setAttribute('color', new THREE.BufferAttribute(bCol, 3));
    const bMat = trackMat(
      new THREE.PointsMaterial({
        size: 0.125,
        map: softStarTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    beaconGroup.add(new THREE.Points(bGeo, bMat));
    // Glowing geodesic flight/knowledge arcs bridging continents
    const arcSpecs: Array<[number, number, number, number, number]> = [
      [0.35, 1.35, 0.72, 0.15, 0x38bdf8],
      [0.35, 1.35, 0.6, 2.5, 0xfef08a],
      [-0.25, 0.4, 0.45, -1.6, 0xc084fc],
      [0.15, -1.8, -0.5, 2.4, 0x34d399],
    ];
    for (const [la, oa, lb, ob, col] of arcSpecs) {
      const arc = makeGeodesicArc(0.56, la, oa, lb, ob, col, 0.72);
      trackGeo(arc.geo);
      trackMat(arc.mat);
      beaconGroup.add(arc.line);
    }
    const beaconHaloMat = trackMat(createCoronaWispMaterial(0x38bdf8, 1.05, 3.0));
    beaconGroup.add(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.78, 28, 22)), beaconHaloMat));
    contSys.add(beaconGroup);

    // Particle World B: Volumetric JWST-Style Emission Nebula & Star Cluster
    const nebGroup = new THREE.Group();
    const puffConfigs: Array<[number, number, number, number, number, number, THREE.Texture]> = [
      [0, 0, 0, 2.6, 1.9, 0x7c3aed, nebPuffTex1],
      [-0.35, 0.18, 0.15, 1.85, 1.45, 0x06b6d4, nebPuffTex2],
      [0.42, -0.14, -0.1, 1.95, 1.4, 0xf43f5e, nebPuffTex1],
      [0.05, 0.25, -0.2, 1.65, 1.25, 0xfbbf24, nebPuffTex2],
    ];
    for (const [px, py, pz, sx, sy, hex, tex] of puffConfigs) {
      const sm = trackMat(
        new THREE.SpriteMaterial({
          map: tex,
          color: hex,
          transparent: true,
          opacity: 0.48,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const sp = new THREE.Sprite(sm);
      sp.position.set(px, py, pz);
      sp.scale.set(sx, sy, 1);
      nebGroup.add(sp);
    }
    const nCount = 1200;
    const nPos = new Float32Array(nCount * 3);
    const nCol = new Float32Array(nCount * 3);
    const nPal = [0x67e8f9, 0xfef08a, 0xf472b6, 0xc084fc, 0xffffff];
    for (let i = 0; i < nCount; i++) {
      const a = rand() * Math.PI * 2;
      const b = (rand() - 0.5) * Math.PI;
      const rr = Math.pow(rand(), 1.15) * 0.92;
      nPos[i * 3] = Math.cos(a) * Math.cos(b) * rr * 1.2;
      nPos[i * 3 + 1] = Math.sin(b) * rr * 0.72;
      nPos[i * 3 + 2] = Math.sin(a) * Math.cos(b) * rr;
      const c = new THREE.Color(nPal[Math.floor(rand() * nPal.length)]);
      const br = 0.5 + (1 - rr / 0.95) * 0.5;
      nCol[i * 3] = c.r * br;
      nCol[i * 3 + 1] = c.g * br;
      nCol[i * 3 + 2] = c.b * br;
    }
    const nGeo = trackGeo(new THREE.BufferGeometry());
    nGeo.setAttribute('position', new THREE.BufferAttribute(nPos, 3));
    nGeo.setAttribute('color', new THREE.BufferAttribute(nCol, 3));
    const nMat = trackMat(
      new THREE.PointsMaterial({
        size: 0.135,
        map: softStarTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    nebGroup.add(new THREE.Points(nGeo, nMat));
    contSys.add(nebGroup);

    // Particle World C: Boiling Plasma AI Coach Core with orbital energy rings
    const aiGroup = new THREE.Group();
    const aiCoreMat = trackMat(
      createPhotosphereStarMaterial('#fff5fb', '#f472b6', '#9333ea', '#2e0854', 1.3),
    );
    aiGroup.add(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.32, 32, 24)), aiCoreMat));
    const aiCoronaMat = trackMat(createCoronaWispMaterial(0xe879f9, 1.35, 3.4));
    aiGroup.add(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.68, 28, 22)), aiCoronaMat));
    const aiFlare = new THREE.Sprite(
      trackMat(
        new THREE.SpriteMaterial({
          map: blueFlareTex,
          color: 0xf0abfc,
          transparent: true,
          opacity: 0.56,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    aiFlare.scale.set(2.1, 2.1, 1);
    aiGroup.add(aiFlare);
    const aiRing1 = makeOrbitRing(0.58, 0.58, 0x22d3ee, 0.80, 64);
    aiRing1.line.rotation.set(0.7, 0.3, 0.2);
    trackGeo(aiRing1.geo);
    trackMat(aiRing1.mat);
    aiGroup.add(aiRing1.line);
    const aiRing2 = makeOrbitRing(0.72, 0.72, 0xc084fc, 0.65, 64);
    aiRing2.line.rotation.set(-0.5, 0.6, 0.4);
    trackGeo(aiRing2.geo);
    trackMat(aiRing2.mat);
    aiGroup.add(aiRing2.line);
    const aiSparkGeo = trackGeo(new THREE.SphereGeometry(0.044, 10, 8));
    const aiSpark1 = new THREE.Mesh(aiSparkGeo, trackMat(new THREE.MeshBasicMaterial({ color: 0xfef08a })));
    aiSpark1.position.set(0.58, 0, 0);
    aiRing1.line.add(aiSpark1);
    const aiSpark2 = new THREE.Mesh(aiSparkGeo, trackMat(new THREE.MeshBasicMaterial({ color: 0x67e8f9 })));
    aiSpark2.position.set(-0.72, 0, 0);
    aiRing2.line.add(aiSpark2);
    contSys.add(aiGroup);

    // =========================================================================
    // GALAXY 3: EXAM ORBIT (Amber Photosphere Sun + Glowing Telemetry Pillars!)
    // =========================================================================
    const masterySys = new THREE.Group();
    masterySys.position.set(...GALAXY_CENTERS.mastery);
    masterySys.rotation.x = 0.28;
    masterySys.rotation.z = -0.1;
    scene.add(masterySys);
    registerHit(masterySys, 4.2, 'mastery');

    const g3SunMat = trackMat(
      createPhotosphereStarMaterial('#fff9db', '#ffaa28', '#e64c0d', '#3e0900', 1.1),
    );
    const g3Sun = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.96, 44, 34)), g3SunMat);
    masterySys.add(g3Sun);
    const g3HaloMat = trackMat(createCoronaWispMaterial(0xff9224, 1.55, 3.8));
    const g3Halo = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(2.3, 36, 28)), g3HaloMat);
    g3Sun.add(g3Halo);
    const g3Flare = new THREE.Sprite(
      trackMat(
        new THREE.SpriteMaterial({
          map: goldFlareTex,
          color: 0xffc66e,
          transparent: true,
          opacity: 0.68,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    g3Flare.scale.set(6.2, 6.2, 1);
    g3Sun.add(g3Flare);

    // Magnetic solar prominence arcs on the Amber Star
    const g3Prom1 = makeSolarProminenceLoop(0.96, 1.1, 0.28, 0.36, 0xff7718);
    const g3Prom2 = makeSolarProminenceLoop(0.96, -1.9, -0.22, 0.32, 0xffb347);
    trackGeo(g3Prom1.geo);
    trackMat(g3Prom1.mat);
    trackGeo(g3Prom2.geo);
    trackMat(g3Prom2.mat);
    g3Sun.add(g3Prom1.mesh, g3Prom2.mesh);

    const trackRadiusX = 3.2;
    const trackRadiusZ = 2.65;
    const g3Orbit = makeCelestialLane(trackRadiusX, trackRadiusZ, 0xfbbf24, 0xfff3c4, 0.34);
    trackGeo(g3Orbit.geo);
    trackMat(g3Orbit.mat);
    masterySys.add(g3Orbit.line);

    // Subtle secondary ecliptic reference rings anchoring the telemetry pillars
    const g3InnerOrbit = makeOrbitRing(trackRadiusX - 0.16, trackRadiusZ - 0.13, 0xffd580, 0.20);
    const g3OuterOrbit = makeOrbitRing(trackRadiusX + 0.16, trackRadiusZ + 0.13, 0x7dd3fc, 0.18);
    trackGeo(g3InnerOrbit.geo);
    trackMat(g3InnerOrbit.mat);
    trackGeo(g3OuterOrbit.geo);
    trackMat(g3OuterOrbit.mat);
    masterySys.add(g3InnerOrbit.line, g3OuterOrbit.line);

    // Rotating astronomical degree-reticle tick ring below the amber sun
    const tickSegs = 60;
    const tickPos = new Float32Array(tickSegs * 2 * 3);
    for (let i = 0; i < tickSegs; i++) {
      const a = (i / tickSegs) * Math.PI * 2;
      const major = i % 5 === 0;
      const rIn = major ? 2.52 : 2.62;
      const rOut = 2.74;
      const idx = i * 6;
      tickPos[idx] = Math.cos(a) * rIn;
      tickPos[idx + 1] = -0.02;
      tickPos[idx + 2] = Math.sin(a) * (rIn * (trackRadiusZ / trackRadiusX));
      tickPos[idx + 3] = Math.cos(a) * rOut;
      tickPos[idx + 4] = -0.02;
      tickPos[idx + 5] = Math.sin(a) * (rOut * (trackRadiusZ / trackRadiusX));
    }
    const tickGeo = trackGeo(new THREE.BufferGeometry());
    tickGeo.setAttribute('position', new THREE.BufferAttribute(tickPos, 3));
    const tickMat = trackMat(
      new THREE.LineBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.26, depthWrite: false }),
    );
    const g3Reticle = new THREE.LineSegments(tickGeo, tickMat);
    masterySys.add(g3Reticle);

    // Subtle glowing amber orbital dust ring on the ecliptic plane
    const g3PlaneGeo = trackGeo(new THREE.RingGeometry(1.45, 3.35, 96));
    const g3PlaneMat = trackMat(
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          varying vec2 vPos;
          void main() {
            vPos = position.xy;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec2 vPos;
          void main() {
            float r = length(vPos);
            float innerFade = smoothstep(1.45, 1.95, r);
            float outerFade = 1.0 - smoothstep(2.6, 3.35, r);
            float alpha = innerFade * outerFade * 0.14;
            vec3 col = mix(vec3(1.0, 0.65, 0.25), vec3(0.45, 0.72, 1.0), smoothstep(1.8, 3.2, r));
            gl_FragColor = vec4(col, alpha);
          }
        `,
      }),
    );
    const g3Plane = new THREE.Mesh(g3PlaneGeo, g3PlaneMat);
    g3Plane.rotation.x = Math.PI / 2;
    g3Plane.scale.set(1.0, trackRadiusZ / trackRadiusX, 1.0);
    masterySys.add(g3Plane);

    // 48 Continuously Moving Gradient-Glowing 3D Telemetry Pillars
    const barCount = 48;
    const barGeo = trackGeo(new THREE.BoxGeometry(0.088, 1.0, 0.088));
    const barMat = trackMat(createOrbitalPillarMaterial());
    const barMesh = new THREE.InstancedMesh(barGeo, barMat, barCount);
    barMesh.frustumCulled = false;

    const barAngles = new Float32Array(barCount);
    for (let i = 0; i < barCount; i++) {
      barAngles[i] = (i / barCount) * Math.PI * 2;
    }
    barGeo.setAttribute('aAngle', new THREE.InstancedBufferAttribute(barAngles, 1));
    masterySys.add(barMesh);

    let barBaseHeights = new Float32Array(barCount);
    const updateBarMatrices = (sec: number) => {
      for (let i = 0; i < barCount; i++) {
        const a = barAngles[i];
        const x = Math.cos(a) * trackRadiusX;
        const z = Math.sin(a) * trackRadiusZ;
        // Travelling smooth multi-harmonic wave keeping real attempt peaks prominently tall
        const wave =
          0.82 +
          0.22 * Math.sin(a * 3.0 - sec * 1.45) +
          0.14 * Math.cos(a * 5.0 + sec * 0.95);
        const h = Math.max(0.10, barBaseHeights[i] * wave);
        _barDummy.position.set(x, h * 0.5, z);
        _barDummy.scale.set(1, h, 1);
        _barDummy.rotation.set(0, -a, 0);
        _barDummy.updateMatrix();
        barMesh.setMatrixAt(i, _barDummy.matrix);
      }
      barMesh.instanceMatrix.needsUpdate = true;
    };

    const applyBars = (timestamps?: number[]) => {
      const data = buildOrbitalBars(timestamps, barCount);
      for (let i = 0; i < barCount; i++) {
        barBaseHeights[i] = data[i].height;
        barMesh.setColorAt(i, data[i].highlighted ? _goldCol : _silverCol);
      }
      if (barMesh.instanceColor) barMesh.instanceColor.needsUpdate = true;
      updateBarMatrices(0);
    };
    rebuildBarsRef.current = applyBars;
    applyBars(attemptTimestampsRef.current);

    // Dual Continuously Moving 3D Holographic Graph Line Ribbons around Exam Orbit
    const ribbonSegs = 144;
    const goldRibbonPos = new Float32Array((ribbonSegs + 1) * 3);
    const cyanRibbonPos = new Float32Array((ribbonSegs + 1) * 3);
    const goldRibbonGeo = trackGeo(new THREE.BufferGeometry());
    goldRibbonGeo.setAttribute('position', new THREE.BufferAttribute(goldRibbonPos, 3));
    const goldRibbonMat = trackMat(
      new THREE.LineBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    masterySys.add(new THREE.Line(goldRibbonGeo, goldRibbonMat));

    const cyanRibbonGeo = trackGeo(new THREE.BufferGeometry());
    cyanRibbonGeo.setAttribute('position', new THREE.BufferAttribute(cyanRibbonPos, 3));
    const cyanRibbonMat = trackMat(
      new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.84,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    masterySys.add(new THREE.Line(cyanRibbonGeo, cyanRibbonMat));

    const updateGraphRibbons = (sec: number) => {
      for (let i = 0; i <= ribbonSegs; i++) {
        const a = (i / ribbonSegs) * Math.PI * 2;
        const gY =
          0.52 +
          0.26 * Math.sin(a * 3.0 - sec * 1.65) +
          0.16 * Math.cos(a * 6.0 + sec * 1.05);
        const cY =
          0.34 +
          0.22 * Math.cos(a * 4.0 + sec * 1.35) +
          0.12 * Math.sin(a * 7.0 - sec * 0.9);
        const idx = i * 3;
        goldRibbonPos[idx] = Math.cos(a) * (trackRadiusX + 0.09);
        goldRibbonPos[idx + 1] = Math.max(0.08, gY);
        goldRibbonPos[idx + 2] = Math.sin(a) * (trackRadiusZ + 0.09);
        cyanRibbonPos[idx] = Math.cos(a) * (trackRadiusX - 0.11);
        cyanRibbonPos[idx + 1] = Math.max(0.06, cY);
        cyanRibbonPos[idx + 2] = Math.sin(a) * (trackRadiusZ - 0.11);
      }
      goldRibbonGeo.attributes.position.needsUpdate = true;
      cyanRibbonGeo.attributes.position.needsUpdate = true;
    };
    updateGraphRibbons(0);

    // Miniature Shaded Earth orbiting Galaxy 3's progress track
    const g3EarthSunDir = new THREE.Vector3(-0.7, 0.35, 0.6).normalize();
    const g3EarthMat = trackMat(createRealisticEarthMaterial(g3EarthSunDir));
    const g3Earth = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.32, 32, 24)), g3EarthMat);
    masterySys.add(g3Earth);
    const g3EarthHalo = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.38, 24, 18)),
      trackMat(createCoronaWispMaterial(0x38bdf8, 1.05, 2.0)),
    );
    g3Earth.add(g3EarthHalo);

    // Load real NASA 2K textures asynchronously without stalling first paint
    void buildEarthTextures(renderer.capabilities.getMaxAnisotropy()).then((bundle) => {
      if (disposed) {
        bundle.dispose();
        return;
      }
      textures = bundle;
      earthMat.uniforms.uDayMap.value = bundle.dayMap;
      earthMat.uniforms.uElevMap.value = bundle.elevMap;
      earthMat.uniforms.uWaterMap.value = bundle.waterMap;
      earthMat.uniforms.uNightMap.value = bundle.nightMap;
      earthMat.uniforms.uCloudsMap.value = bundle.cloudsMap;
      earthMat.uniforms.uHasTextures.value = 1.0;

      cloudMat.uniforms.uCloudsMap.value = bundle.cloudsMap;
      cloudMat.uniforms.uHasTextures.value = 1.0;

      cirrusMat.uniforms.uCloudsMap.value = bundle.cloudsMap;
      cirrusMat.uniforms.uHasTextures.value = 1.0;

      moonMat.uniforms.uMoonMap.value = bundle.moonMap;
      moonMat.uniforms.uHasTextures.value = 1.0;

      netGlobeMat.map = bundle.dayMap;
      netGlobeMat.emissiveMap = bundle.nightMap;
      netGlobeMat.emissive.setHex(0xffd27a);
      netGlobeMat.emissiveIntensity = 1.65;
      netGlobeMat.color.setHex(0x5fa8ff);
      netGlobeMat.needsUpdate = true;

      g3EarthMat.uniforms.uDayMap.value = bundle.dayMap;
      g3EarthMat.uniforms.uElevMap.value = bundle.elevMap;
      g3EarthMat.uniforms.uWaterMap.value = bundle.waterMap;
      g3EarthMat.uniforms.uNightMap.value = bundle.nightMap;
      g3EarthMat.uniforms.uCloudsMap.value = bundle.cloudsMap;
      g3EarthMat.uniforms.uHasTextures.value = 1.0;

      onReadyRef.current?.();
    });

    // Camera transition state
    let lastStop = activeStopRef.current;
    let transitioning = warpStart;
    let userDragging = false;
    const warpDuration = 1.15;
    let warpElapsed = 0;

    const raycaster = new THREE.Raycaster();
    let downX = 0;
    let downY = 0;

    const handleControlStart = () => {
      userDragging = true;
      transitioning = false;
    };
    const handleControlEnd = () => {
      userDragging = false;
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('end', handleControlEnd);

    const pickGalaxy = (cx: number, cy: number): UniverseStopId | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointerNdc.x = ((cx - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((cy - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_pointerNdc, camera);
      const hits = raycaster.intersectObjects(
        hitTargets.map((t) => t.mesh),
        false,
      );
      if (hits.length === 0) return null;
      const found = hitTargets.find((t) => t.mesh === hits[0].object);
      return found ? found.stopId : null;
    };

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const picked = pickGalaxy(e.clientX, e.clientY);
      if (picked) {
        onSelectStopRef.current(picked);
      }
    };
    const handlePointerMove = (e: PointerEvent) => {
      const picked = pickGalaxy(e.clientX, e.clientY);
      renderer.domElement.style.cursor = picked ? 'pointer' : 'grab';
    };

    const dom = renderer.domElement;
    dom.style.cursor = 'grab';
    dom.addEventListener('pointerdown', handlePointerDown);
    dom.addEventListener('pointerup', handlePointerUp);
    dom.addEventListener('pointermove', handlePointerMove);

    const handleResize = () => {
      if (disposed) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      const dpr = renderer.getPixelRatio();
      starMat.uniforms.uPixelRatio.value = dpr;
      heroMat.uniforms.uPixelRatio.value = dpr;
      if (!userDragging) {
        transitioning = true;
      }
    };
    window.addEventListener('resize', handleResize);

    const handleContextLost = (ev: Event) => {
      ev.preventDefault();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      setWebglError(true);
    };
    dom.addEventListener('webglcontextlost', handleContextLost);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let lastTime = performance.now();
    let lastAnchorEmit = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        frameId = window.setTimeout(cb, 33);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 8);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 33);
        }
      };
      frameId = window.setTimeout(poll, 8);
    }

    const projectAnchor = (
      id: 'earth' | 'continents' | 'mastery',
      worldOffset: [number, number, number],
    ): GalaxyAnchorPosition => {
      const base = GALAXY_CENTERS[id];
      _projVec.set(base[0] + worldOffset[0], base[1] + worldOffset[1], base[2] + worldOffset[2]);
      _projVec.project(camera);
      const w = container?.clientWidth || window.innerWidth;
      const h = container?.clientHeight || window.innerHeight;
      const visible =
        _projVec.z < 1 &&
        _projVec.x > -0.95 &&
        _projVec.x < 0.95 &&
        _projVec.y > -0.9 &&
        _projVec.y < 0.9;
      return {
        id,
        x: (_projVec.x * 0.5 + 0.5) * w,
        y: (-_projVec.y * 0.5 + 0.5) * h,
        visible,
      };
    };

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const sec = now * 0.001;

      starMat.uniforms.uTime.value = sec;
      g1SunMat.uniforms.uTime.value = sec;
      g1HaloMat.uniforms.uTime.value = sec;
      g2StarMat.uniforms.uTime.value = sec;
      g2HaloMat.uniforms.uTime.value = sec;
      g3SunMat.uniforms.uTime.value = sec;
      g3HaloMat.uniforms.uTime.value = sec;
      aiCoreMat.uniforms.uTime.value = sec;
      aiCoronaMat.uniforms.uTime.value = sec;
      beaconHaloMat.uniforms.uTime.value = sec;
      satWorld1Mat.uniforms.uTime.value = sec;
      satWorld2Mat.uniforms.uTime.value = sec;
      sunProm1.mat.uniforms.uTime.value = sec;
      sunProm2.mat.uniforms.uTime.value = sec;
      g3Prom1.mat.uniforms.uTime.value = sec;
      g3Prom2.mat.uniforms.uTime.value = sec;

      // Living orbital motion across all 3 galaxies
      heroEarthMesh.rotation.y += dt * 0.14;
      heroCloudMesh.rotation.y += dt * 0.17;
      heroCirrusMesh.rotation.y += dt * 0.21;
      beltPoints.rotation.y += dt * 0.032;
      spaceDust.rotation.y += dt * 0.008;

      const moonAngle = sec * 0.22 + 2.15;
      moonMesh.position.set(
        heroEarthGroup.position.x + Math.cos(moonAngle) * 2.55,
        heroEarthGroup.position.y + Math.sin(sec * 0.32 + 1.1) * 0.12 + 1.25,
        heroEarthGroup.position.z + Math.sin(moonAngle) * 2.55,
      );
      moonMesh.rotation.y += dt * 0.18;
      moonLane.mat.uniforms.uHeadAngle.value = moonAngle;

      const sat1Angle = sec * 0.28 + 3.85;
      satWorld1.position.set(
        -3.25 + Math.cos(sat1Angle) * 3.1,
        0.28,
        -0.4 + Math.sin(sat1Angle) * 3.1,
      );
      satWorld1.rotation.y += dt * 0.3;
      g1Orbit1.mat.uniforms.uHeadAngle.value = sat1Angle;

      const sat2Angle = sec * 0.19 + 4.8;
      satWorld2.position.set(
        -3.25 + Math.cos(sat2Angle) * 4.8,
        0.28,
        -0.4 + Math.sin(sat2Angle) * 4.8,
      );
      g1Orbit2.mat.uniforms.uHeadAngle.value = sat2Angle;

      // Galaxy 2 particle-cloud worlds orbiting sapphire star + sweeping celestial lanes
      const bAngle = sec * 0.26;
      beaconGroup.position.set(
        Math.cos(bAngle) * 2.45,
        Math.sin(sec * 0.4) * 0.12,
        Math.sin(bAngle) * 2.45,
      );
      beaconGroup.rotation.y += dt * 0.36;
      g2Orbit1.mat.uniforms.uHeadAngle.value = bAngle;

      const nAngle = sec * 0.18 + 2.1;
      nebGroup.position.set(
        Math.cos(nAngle) * 3.65,
        Math.cos(sec * 0.3) * 0.18,
        Math.sin(nAngle) * 3.65,
      );
      nebGroup.rotation.y -= dt * 0.22;
      g2Orbit2.mat.uniforms.uHeadAngle.value = nAngle;

      const aiAngle = sec * 0.22 + 4.3;
      // Place AI Coach directly along its tilted 3D celestial lane
      _tmpVec.set(Math.cos(aiAngle) * 3.65, 0, Math.sin(aiAngle) * 3.65).applyEuler(g2AiLane.line.rotation);
      aiGroup.position.copy(_tmpVec);
      g2AiLane.mat.uniforms.uHeadAngle.value = aiAngle;
      aiRing1.line.rotation.z += dt * 0.65;
      aiRing2.line.rotation.x += dt * 0.52;

      // Galaxy 3 continuously moving telemetry graph pillars, holographic ribbons & mini-Earth
      updateBarMatrices(sec);
      updateGraphRibbons(sec);
      barMat.uniforms.uTime.value = sec;
      barMat.uniforms.uPulseAngle.value = (sec * 1.05) % (Math.PI * 2);
      g3Reticle.rotation.y += dt * 0.04;

      const g3Angle = sec * 0.24 + 0.35;
      g3Earth.position.set(
        Math.cos(g3Angle) * trackRadiusX,
        0.24,
        Math.sin(g3Angle) * trackRadiusZ,
      );
      g3Earth.rotation.y += dt * 0.45;
      g3Orbit.mat.uniforms.uHeadAngle.value = g3Angle;
      g3EarthSunDir.set(-g3Earth.position.x, -g3Earth.position.y, -g3Earth.position.z).normalize();
      g3EarthMat.uniforms.uSunDir.value.copy(g3EarthSunDir);

      // Distant spiral galaxies rotating serenely
      bgGal1.points.rotation.y += dt * 0.015;
      bgGal2.points.rotation.y -= dt * 0.012;
      bgGal3.points.rotation.y += dt * 0.018;

      if (warpStart && warpElapsed < warpDuration) {
        warpElapsed += dt;
        const p = Math.min(1, warpElapsed / warpDuration);
        warpMat.opacity = (1 - p) * 0.42;
        for (let i = 0; i < warpRings.length; i++) {
          warpRings[i].position.z += dt * 28;
        }
        if (p >= 1) {
          warpGroup.visible = false;
        }
      }

      const currentStop = activeStopRef.current;
      if (currentStop !== lastStop) {
        lastStop = currentStop;
        transitioning = true;
      }

      const targetMeta =
        UNIVERSE_STOPS.find((s) => s.id === currentStop) ?? UNIVERSE_STOPS[0];
      if (transitioning && !userDragging) {
        const w = container?.clientWidth || window.innerWidth;
        const isMob = w < 640;
        const mobileScale = isMob ? (currentStop === 'overview' ? 1.82 : 1.55) : 1.0;
        const mobileLookOffsetY = isMob ? (currentStop === 'overview' ? -3.2 : -1.8) : 0;
        _targetLook.set(
          targetMeta.lookAt[0],
          targetMeta.lookAt[1] + mobileLookOffsetY,
          targetMeta.lookAt[2],
        );
        _targetCam.set(
          _targetLook.x + (targetMeta.cameraPos[0] - targetMeta.lookAt[0]) * mobileScale,
          _targetLook.y + (targetMeta.cameraPos[1] - targetMeta.lookAt[1]) * mobileScale,
          _targetLook.z + (targetMeta.cameraPos[2] - targetMeta.lookAt[2]) * mobileScale,
        );
        const k = prefersReducedMotion ? 20 : 2.8;
        const alpha = 1 - Math.exp(-k * dt);
        camera.position.lerp(_targetCam, alpha);
        controls.target.lerp(_targetLook, alpha);
        if (
          camera.position.distanceTo(_targetCam) < 0.08 &&
          controls.target.distanceTo(_targetLook) < 0.05 &&
          warpElapsed >= warpDuration * 0.8
        ) {
          transitioning = false;
        }
      } else if (!userDragging && currentStop === 'overview' && !prefersReducedMotion) {
        _tmpVec.subVectors(camera.position, controls.target);
        const sway = Math.sin(sec * 0.14) * dt * 0.036;
        const cs = Math.cos(sway);
        const sn = Math.sin(sway);
        const nx = _tmpVec.x * cs + _tmpVec.z * sn;
        const nz = -_tmpVec.x * sn + _tmpVec.z * cs;
        _tmpVec.x = nx;
        _tmpVec.z = nz;
        camera.position.copy(controls.target).add(_tmpVec);
      }

      controls.update();
      renderer.render(scene, camera);

      if ((onAnchorsUpdateRef.current || onPlanetAnchorsUpdateRef.current) && now - lastAnchorEmit > 68) {
        lastAnchorEmit = now;
        if (onAnchorsUpdateRef.current) {
          onAnchorsUpdateRef.current([
            projectAnchor('earth', [-1.0, 2.85, 0.2]),
            projectAnchor('continents', [0, 2.65, 0]),
            projectAnchor('mastery', [0, 2.95, 0]),
          ]);
        }
        if (onPlanetAnchorsUpdateRef.current) {
          const w = container?.clientWidth || window.innerWidth;
          const h = container?.clientHeight || window.innerHeight;
          const projectPt = (obj: THREE.Object3D, yOffset: number) => {
            obj.getWorldPosition(_projVec);
            _projVec.y += yOffset;
            _projVec.project(camera);
            return {
              x: (_projVec.x * 0.5 + 0.5) * w,
              y: (-_projVec.y * 0.5 + 0.5) * h,
              inView:
                _projVec.z < 1 &&
                _projVec.x > -0.92 &&
                _projVec.x < 0.92 &&
                _projVec.y > -0.84 &&
                _projVec.y < 0.86,
            };
          };
          const g1SunScr = projectPt(g1Sun, 0);
          const earthScr = projectPt(heroEarthGroup, 0);
          const g3SunScr = projectPt(g3Sun, 0);
          const isOverBody = (px: number, py: number, body: { x: number; y: number }, r: number) =>
            Math.hypot(px - body.x, py - body.y) < r;

          const makeAnchor = (
            id: PlanetAnchorId,
            obj: THREE.Object3D,
            yOffset: number,
            opts?: { below?: boolean; avoidBodies?: Array<{ x: number; y: number; r: number }> },
          ): PlanetAnchorPosition => {
            const p = projectPt(obj, yOffset);
            let visible = p.inView;
            if (visible && opts?.avoidBodies) {
              for (const b of opts.avoidBodies) {
                if (isOverBody(p.x, p.y, b, b.r)) {
                  visible = false;
                  break;
                }
              }
            }
            return { id, x: p.x, y: p.y, visible, below: opts?.below };
          };

          const isOverview = activeStopRef.current === 'overview';
          const avoidG1 = [
            { x: earthScr.x, y: earthScr.y, r: isOverview ? 98 : 175 },
            { x: g1SunScr.x, y: g1SunScr.y, r: isOverview ? 76 : 138 },
          ];
          const avoidG3 = [{ x: g3SunScr.x, y: g3SunScr.y, r: isOverview ? 78 : 128 }];

          onPlanetAnchorsUpdateRef.current([
            makeAnchor('india-map', heroEarthGroup, 1.85),
            makeAnchor('states-map', satWorld1, 0.58, { avoidBodies: avoidG1 }),
            makeAnchor('rivers-passes', satWorld2, 0.45, { avoidBodies: avoidG1 }),
            makeAnchor('moon-relief', moonMesh, 0.36, { avoidBodies: avoidG1 }),
            makeAnchor('world-map', beaconGroup, 0.92),
            makeAnchor('ncert-bank', nebGroup, 1.05),
            makeAnchor('ai-coach', aiGroup, 0.78),
            makeAnchor('pyq-tracker', g3Earth, -0.44, { below: true, avoidBodies: avoidG3 }),
          ]);
        }
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      rebuildBarsRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      dom.removeEventListener('pointerdown', handlePointerDown);
      dom.removeEventListener('pointerup', handlePointerUp);
      dom.removeEventListener('pointermove', handlePointerMove);
      dom.removeEventListener('webglcontextlost', handleContextLost);
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('end', handleControlEnd);
      controls.dispose();
      textures?.dispose();
      disposables.geos.forEach((g) => g.dispose());
      disposables.mats.forEach((m) => m.dispose());
      disposables.texs.forEach((t) => t.dispose());
      renderer.dispose();
    };
  }, []);

  if (webglError) {
    return (
      <div
        className="w-full h-full flex items-center justify-center bg-[#010308] text-slate-200 px-6 text-center"
        role="img"
        aria-label="MapSingh Universe backdrop"
      >
        <div className="space-y-3 max-w-sm">
          <div className="w-40 h-40 mx-auto rounded-full border border-sky-400/35 bg-gradient-to-br from-sky-900 via-indigo-950 to-slate-950 shadow-[0_0_80px_rgba(56,189,248,0.28)] flex items-center justify-center">
            <span className="font-display text-lg text-sky-100">MapSingh</span>
          </div>
          <p className="text-xs text-slate-400">
            Interactive 3D Universe requires WebGL. Use the navigation above to start studying.
          </p>
        </div>
      </div>
    );
  }

  return <div ref={mountRef} className="w-full h-full relative" />;
}
