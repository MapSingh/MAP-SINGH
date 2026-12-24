import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { GlideTarget, GlobeDestination } from '../data/globeDestinations';
import { buildEarthTextures, type EarthTextureBundle } from '../utils/earthTextures';

export interface GlobeHoverInfo {
  destination: GlobeDestination;
  screenX: number;
  screenY: number;
}

interface EarthGlobeProps {
  autoRotate: boolean;
  showOverlays: boolean;
  liveSun: boolean;
  glideRequest: { target: GlideTarget; seq: number } | null;
  selectedDestination: GlobeDestination | null;
  onHoverChange: (info: GlobeHoverInfo | null) => void;
  onSelectDestination: (destination: GlobeDestination) => void;
  onFlightChange: (flyingTo: GlobeDestination | null) => void;
  onReady?: () => void;
}

// Reusable module-scoped math objects (zero GC inside animation loop)
const _hitVec = new THREE.Vector3();
const _hitNorm = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3();
const _currentDir = new THREE.Vector3();
const _targetDir = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _pointerNdc = new THREE.Vector2();
const _camRight = new THREE.Vector3();
const _unitSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1);

// Exact match with Three.js SphereGeometry UV convention
export function latLonToVector3(lat: number, lon: number, radius: number, out = new THREE.Vector3()): THREE.Vector3 {
  const phi = (lon + 180) * (Math.PI / 180);
  const theta = (90 - lat) * (Math.PI / 180);
  const sinTheta = Math.sin(theta);
  return out.set(
    -sinTheta * Math.cos(phi) * radius,
    Math.cos(theta) * radius,
    sinTheta * Math.sin(phi) * radius,
  );
}

export function vector3ToLatLon(v: THREE.Vector3): { lat: number; lon: number } {
  const len = v.length() || 1;
  const ny = Math.max(-1, Math.min(1, v.y / len));
  const lat = Math.asin(ny) * (180 / Math.PI);
  let phi = Math.atan2(v.z / len, -v.x / len);
  if (phi < 0) phi += Math.PI * 2;
  const lon = (phi / (Math.PI * 2)) * 360 - 180;
  return { lat, lon };
}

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

function getLiveUtcSubsolar(): { lat: number; lon: number } {
  const now = new Date();
  const startOfYear = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const dayOfYear = Math.floor((now.getTime() - startOfYear.getTime()) / 86400000) + 1;
  const lat = 23.44 * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81));
  const utcHours = now.getUTCHours() + now.getUTCMinutes() / 60 + now.getUTCSeconds() / 3600;
  let lon = (12 - utcHours) * 15;
  if (lon > 180) lon -= 360;
  if (lon < -180) lon += 360;
  return { lat, lon };
}

export function EarthGlobe({
  autoRotate,
  showOverlays,
  liveSun,
  glideRequest,
  selectedDestination,
  onHoverChange,
  onSelectDestination,
  onFlightChange,
  onReady,
}: EarthGlobeProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);

  const autoRotateRef = useRef(autoRotate);
  const showOverlaysRef = useRef(showOverlays);
  const liveSunRef = useRef(liveSun);
  const selectedDestRef = useRef<GlobeDestination | null>(selectedDestination);
  const onHoverChangeRef = useRef(onHoverChange);
  const onSelectDestRef = useRef(onSelectDestination);
  const onFlightChangeRef = useRef(onFlightChange);
  const onReadyRef = useRef(onReady);
  const startGlideRef = useRef<((target: GlideTarget) => void) | null>(null);
  const zoomOutRef = useRef<(() => void) | null>(null);
  const highlightCountryRef = useRef<((dest: GlobeDestination | null, mode: 'hover' | 'select') => void) | null>(null);
  const applySunModeRef = useRef<((useLive: boolean) => void) | null>(null);
  const prevSelectedRef = useRef<GlobeDestination | null>(null);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);
  useEffect(() => {
    showOverlaysRef.current = showOverlays;
  }, [showOverlays]);
  useEffect(() => {
    liveSunRef.current = liveSun;
    applySunModeRef.current?.(liveSun);
  }, [liveSun]);
  useEffect(() => {
    selectedDestRef.current = selectedDestination;
    highlightCountryRef.current?.(selectedDestination, 'select');
    if (prevSelectedRef.current && !selectedDestination && zoomOutRef.current) {
      zoomOutRef.current();
    }
    prevSelectedRef.current = selectedDestination;
  }, [selectedDestination]);
  useEffect(() => {
    onHoverChangeRef.current = onHoverChange;
  }, [onHoverChange]);
  useEffect(() => {
    onSelectDestRef.current = onSelectDestination;
  }, [onSelectDestination]);
  useEffect(() => {
    onFlightChangeRef.current = onFlightChange;
  }, [onFlightChange]);
  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    if (glideRequest && startGlideRef.current) {
      startGlideRef.current(glideRequest.target);
    }
  }, [glideRequest]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let frameId = 0;
    let textures: EarthTextureBundle | null = null;
    const isSoftwareGl = detectSoftwareGl();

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
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = false;
    renderer.setClearColor(0x010207, 1);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('aria-label', 'Interactive 3D rotating Earth globe');
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x010207);

    const camera = new THREE.PerspectiveCamera(33, width / height, 0.1, 140);
    const getBaseDistance = () => {
      const w = container.clientWidth || window.innerWidth;
      return w < 640 ? 5.65 : 4.72;
    };
    // Start framed facing India, Arabian Sea, Bay of Bengal, Himalayas & East Africa
    const initialPos = latLonToVector3(19, 76, getBaseDistance());
    camera.position.copy(initialPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.rotateSpeed = 0.85;
    controls.zoomSpeed = 0.9;
    controls.minDistance = 1.62;
    controls.maxDistance = 6.6;
    controls.autoRotate = false;
    controls.target.set(0, 0, 0);

    // 1. Deep Obsidian Space Skybox with whisper-subtle Milky Way dust band
    const spaceSkyGeo = new THREE.SphereGeometry(62, 48, 32);
    const spaceSkyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {},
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
        void main() {
          vec3 d = normalize(vDir);
          vec3 mwAxis = normalize(vec3(0.46, 0.78, 0.42));
          float band = exp(-pow(dot(d, mwAxis) * 4.4, 2.0));
          float core = exp(-pow(length(d - normalize(vec3(0.62, -0.34, -0.71))) * 2.4, 2.0));
          float n1 = noise(d * 5.6);
          float n2 = noise(d * 15.0 + 3.1);
          float dustRift = smoothstep(0.46, 0.74, noise(d * 9.5 + 1.4));
          float dust = smoothstep(0.36, 0.84, n1 * 0.62 + n2 * 0.38) * (1.0 - dustRift * 0.38 * band);

          vec3 base = vec3(0.0018, 0.0036, 0.010);
          vec3 mwCool = vec3(0.022, 0.036, 0.072);
          vec3 mwWarm = vec3(0.044, 0.032, 0.052);
          vec3 col = base + mix(mwCool, mwWarm, clamp(core * 0.85 + n2 * 0.3, 0.0, 1.0)) * band * dust * (1.05 + core * 0.75);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    scene.add(new THREE.Mesh(spaceSkyGeo, spaceSkyMat));

    // 2. Crisp Pinpoint 3D Spectral Starfield (2,600 stars — fast & crisp)
    const starCount = 2600;
    const starPositions = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    const starSizes = new Float32Array(starCount);
    const starPhases = new Float32Array(starCount);

    let seed = 20261;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const starPalette = [
      new THREE.Color(0xc5ddff),
      new THREE.Color(0xf6f8ff),
      new THREE.Color(0xfff1d6),
      new THREE.Color(0xffd09a),
      new THREE.Color(0x9bc2ff),
    ];

    for (let i = 0; i < starCount; i++) {
      const u = rand() * Math.PI * 2;
      const cosTheta = rand() * 2 - 1;
      const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
      const r = 24 + rand() * 30;
      starPositions[i * 3] = r * sinTheta * Math.cos(u);
      starPositions[i * 3 + 1] = r * cosTheta;
      starPositions[i * 3 + 2] = r * sinTheta * Math.sin(u);

      const c = starPalette[Math.floor(rand() * starPalette.length)];
      const brightness = 0.42 + Math.pow(rand(), 1.85) * 0.58;
      starColors[i * 3] = Math.min(1, c.r * brightness);
      starColors[i * 3 + 1] = Math.min(1, c.g * brightness);
      starColors[i * 3 + 2] = Math.min(1, c.b * brightness);

      // Crisp pinpoint stars with natural magnitude variation (tighter profile avoids blocky points on dpr=1)
      starSizes[i] = 1.05 + Math.pow(rand(), 4.0) * 2.55;
      starPhases[i] = rand() * Math.PI * 2;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSizes, 1));
    starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhases, 1));

    const starMat = new THREE.ShaderMaterial({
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
          vTwinkle = 0.86 + 0.14 * sin(uTime * (0.7 + mod(aPhase, 1.1)) + aPhase);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float core = exp(-d * d * 24.0);
          float halo = pow(max(0.0, 1.0 - d * 2.0), 2.4) * 0.42;
          float alpha = (core + halo) * vTwinkle;
          gl_FragColor = vec4(vColor, alpha);
        }
      `,
    });
    scene.add(new THREE.Points(starGeo, starMat));

    // Heroic orbital 3/4 raking sunlight: sculpts Himalayas, Zagros & East Africa while curving Europe/Atlantic into golden dusk & real Black Marble night lights!
    const sunDirection = latLonToVector3(18, 118, 1).normalize();

    // Directional sun + physically-positioned blue Earthshine fill light from Earth's center (affects ONLY the Moon!)
    const moonSunLight = new THREE.DirectionalLight(0xfff4df, 3.0);
    moonSunLight.position.copy(sunDirection).multiplyScalar(18);
    scene.add(moonSunLight);
    const moonEarthshineLight = new THREE.PointLight(0x5b94e6, 0.95, 10, 1.1);
    moonEarthshineLight.position.set(0, 0, 0);
    scene.add(moonEarthshineLight);
    scene.add(new THREE.AmbientLight(0x101c34, 0.08));

    // Distant solar corona glow sprite
    const sunSpriteMat = new THREE.SpriteMaterial({
      color: 0xfff6e3,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.78,
    });
    const sunSprite = new THREE.Sprite(sunSpriteMat);
    sunSprite.position.copy(sunDirection).multiplyScalar(44);
    sunSprite.scale.set(8.6, 8.6, 1);
    scene.add(sunSprite);

    // Composite Earth Group with authentic axial obliquity
    const earthGroup = new THREE.Group();
    earthGroup.rotation.z = -0.21;
    scene.add(earthGroup);

    // Shared GLSL helpers (ACES Filmic curve + linear -> sRGB encoding)
    const COLOR_PIPELINE_GLSL = `
      vec3 acesFilm(vec3 x) {
        const float a = 2.51;
        const float b = 0.03;
        const float c = 2.43;
        const float d = 0.59;
        const float e = 0.14;
        return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
      }
      vec3 linearToSrgb(vec3 c) {
        return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
      }
    `;

    // 3. Photorealistic NASA 4K Earth Surface Shader
    // Fuses: 4K Blue Marble + bathymetry, per-pixel 4K SRTM/GEBCO DEM normal relief & curvature AO,
    //        razor-sharp 4K water mask, GGX orbital ocean sunglint, Fresnel sky reflection,
    //        exponential Rayleigh/Mie terminator scattering, and real 4K Black Marble city lights!
    const earthGeo = new THREE.SphereGeometry(1, 96, 72);
    const earthMat = new THREE.ShaderMaterial({
      uniforms: {
        uDayMap: { value: null },
        uElevMap: { value: null },
        uWaterMap: { value: null },
        uNightMap: { value: null },
        uSunDir: { value: sunDirection.clone() },
        uHasTextures: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec3 vWorldTangent;
        varying vec3 vWorldBitangent;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vec3 n = normalize(normal);
          // Exact Three.js SphereGeometry spherical basis: T = +u (East), B = +v (North)
          vec3 t = abs(n.y) > 0.995
            ? vec3(1.0, 0.0, 0.0)
            : normalize(cross(vec3(0.0, 1.0, 0.0), n));
          vec3 b = normalize(cross(n, t));
          mat3 rotMat = mat3(modelMatrix);
          vWorldNormal = normalize(rotMat * n);
          vWorldTangent = normalize(rotMat * t);
          vWorldBitangent = normalize(rotMat * b);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uDayMap;
        uniform sampler2D uElevMap;
        uniform sampler2D uWaterMap;
        uniform sampler2D uNightMap;
        uniform vec3 uSunDir;
        uniform float uHasTextures;
        uniform float uTime;

        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec3 vWorldTangent;
        varying vec3 vWorldBitangent;

        ${COLOR_PIPELINE_GLSL}

        void main() {
          vec3 geoN = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);

          // Pre-load deep sapphire globe while 4K textures stream in
          if (uHasTextures < 0.5) {
            float ndl0 = max(0.0, dot(geoN, L));
            float rim0 = pow(1.0 - max(0.0, dot(geoN, V)), 3.6);
            vec3 base0 = vec3(0.006, 0.025, 0.085) * (0.08 + ndl0 * 1.1)
                       + vec3(0.08, 0.28, 0.72) * rim0 * (0.12 + ndl0 * 0.85);
            gl_FragColor = vec4(linearToSrgb(acesFilm(base0)), 1.0);
            return;
          }

          // Linear-space satellite albedo & crisp 4K water/DEM maps
          vec3 rawAlbedo = texture2D(uDayMap, vUv).rgb;
          float waterMask = smoothstep(0.32, 0.74, texture2D(uWaterMap, vUv).r);
          float albedoLum = dot(rawAlbedo, vec3(0.2126, 0.7152, 0.0722));
          // Suppress ocean glint on white polar sea ice & cloud-like snow pixels
          float iceSup = 1.0 - smoothstep(0.26, 0.58, albedoLum);
          float ocean = waterMask * iceSup;

          // Photographic natural contrast & saturation enrichment (prevents pale washed-out deserts/land!)
          vec3 albedo = pow(max(rawAlbedo, vec3(0.0)), vec3(1.10));
          float luma = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
          albedo = clamp(mix(vec3(luma), albedo, 1.14), 0.0, 1.0);

          // Fast 3-tap per-pixel DEM normal mapping from 2048x1024 SRTM/GEBCO elevation map
          vec2 texel = vec2(1.0 / 2048.0, 1.0 / 1024.0);
          float hC = texture2D(uElevMap, vUv).r;
          float hE = texture2D(uElevMap, vUv + vec2(texel.x, 0.0)).r;
          float hN = texture2D(uElevMap, vUv + vec2(0.0, texel.y)).r;

          // Smooth plains stay silky photographic; high mountain chains pop with razor-sharp 3D relief!
          float mtnGain = mix(0.75, 1.42, smoothstep(0.08, 0.42, hC));
          float reliefScale = 14.5 * mtnGain * (1.0 - ocean * 0.95);
          float dhdu = (hE - hC) * reliefScale;
          float dhdv = (hN - hC) * reliefScale;
          vec3 T = normalize(vWorldTangent);
          vec3 B = normalize(vWorldBitangent);
          vec3 N = normalize(geoN - T * dhdu - B * dhdv);

          // Fast local curvature AO sculpts Himalayan valleys, Zagros folds & Andes ridges
          float avgH = (hE + hN) * 0.5;
          float cavity = clamp((hC - avgH) * 8.0, -0.15, 0.11) * (1.0 - ocean);

          float geoNdl = dot(geoN, L);
          float reliefNdl = dot(N, L);
          float viewCos = max(0.001, dot(geoN, V));

          // Rich orbital sapphire-cobalt ocean grading with preserved turquoise coastal reefs/shelves!
          float shelfCyan = smoothstep(0.08, 0.24, rawAlbedo.g * 0.65 + rawAlbedo.b * 0.35 - rawAlbedo.r * 0.55) * ocean;
          vec3 gradedAlbedo = albedo;
          gradedAlbedo.r *= mix(1.00, 0.82, ocean);
          gradedAlbedo.g *= mix(1.01, mix(0.96, 1.18, shelfCyan), ocean);
          gradedAlbedo.b *= mix(0.99, mix(1.28, 1.32, shelfCyan), ocean);
          gradedAlbedo *= 1.0 + cavity * 0.48;

          // Physical solar terminator (crisp twilight transition + warm golden-rose Mie scatter)
          float terminator = smoothstep(-0.14, 0.22, geoNdl);
          float dayDiffuse = max(0.0, reliefNdl);
          float lit = mix(max(0.0, geoNdl), dayDiffuse, 0.80) * terminator;

          // Balanced NASA Blue Marble solar irradiance (no chalky blown-out Sahara/Tibet!)
          float duskBand = exp(-pow((geoNdl - 0.03) / 0.11, 2.0)) * smoothstep(-0.12, 0.08, geoNdl);
          vec3 noonSun = vec3(1.23, 1.19, 1.12);
          vec3 duskSun = vec3(1.38, 0.58, 0.24);
          vec3 sunIrrad = mix(noonSun, duskSun, duskBand * 0.64);

          // Subtle velvet blue-slate nightside ambient so continental silhouettes remain softly legible
          vec3 nightAmbient = vec3(0.006, 0.012, 0.028) + vec3(0.008, 0.016, 0.030) * smoothstep(-0.25, 0.25, geoNdl);

          vec3 color = gradedAlbedo * (nightAmbient + sunIrrad * lit);

          // Physical GGX ocean sunglint with animated micro-wave shimmer + Schlick Fresnel sky reflection!
          if (ocean > 0.02 && geoNdl > -0.05) {
            float w1 = sin(vUv.x * 2200.0 + vUv.y * 1300.0 + uTime * 1.15);
            float w2 = cos(vUv.x * 1700.0 - vUv.y * 2000.0 - uTime * 0.85);
            vec3 waveN = normalize(geoN + (T * w1 + B * w2) * 0.020);

            vec3 H = normalize(L + V);
            float ndh = max(0.0, dot(waveN, H));
            float ndhGeo = max(0.0, dot(geoN, H));
            float ndlW = max(0.0, geoNdl);
            float vdh = max(0.0, dot(V, H));
            float alphaRough = 0.21;
            float a2 = alphaRough * alphaRough;
            float denom = ndh * ndh * (a2 - 1.0) + 1.0;
            float ggxD = a2 / max(3.14159265 * denom * denom, 0.0001);
            float fresnelSpec = 0.02 + 0.98 * pow(1.0 - vdh, 5.0);
            float glint = ggxD * fresnelSpec * 0.34 * ndlW;

            // Broad solar sheen halo + micro sparkle across sunlit ocean basins (signature Apollo/ISS cue!)
            float broadSheen = pow(ndhGeo, 14.0) * 0.11 * ndlW;
            float microSparkle = pow(ndh, 96.0) * 0.22 * ndlW;

            // Fresnel reflection of blue orbital sky along curved ocean horizon
            float skyFresnel = pow(1.0 - viewCos, 4.0) * 0.50 * smoothstep(-0.12, 0.35, geoNdl);
            vec3 skyReflCol = mix(vec3(0.08, 0.34, 0.82), vec3(0.82, 0.42, 0.22), duskBand * 0.40);

            vec3 glintCol = mix(vec3(1.0, 0.97, 0.90), vec3(1.0, 0.66, 0.36), duskBand * 0.55);
            color += (glintCol * (glint + broadSheen + microSparkle) + skyReflCol * skyFresnel) * ocean * terminator;
          }

          // Aerial perspective: exponential Rayleigh blue cushion thickening gracefully near Earth's limb
          float limb = pow(1.0 - viewCos, 3.5);
          float dayAtmo = smoothstep(-0.18, 0.36, geoNdl);
          vec3 rayleighDay = vec3(0.16, 0.45, 0.98);
          vec3 rayleighSunset = vec3(0.98, 0.42, 0.14);
          vec3 atmoTint = mix(rayleighDay, rayleighSunset, duskBand * 0.50 * limb * 1.45);
          color = mix(color, atmoTint * (0.24 + 0.90 * dayAtmo), limb * (0.12 + 0.62 * dayAtmo));

          // Delicate golden-amber sunset scattering ribbon along the twilight horizon
          color += vec3(0.36, 0.105, 0.026) * duskBand * limb * 0.95;

          // Real NASA 2K Black Marble city lights with lightweight 2-tap HDR metro bloom strictly on NIGHT side!
          float nightMask = smoothstep(0.04, -0.22, geoNdl);
          if (nightMask > 0.005) {
            vec3 lights = texture2D(uNightMap, vUv).rgb;
            vec2 glowStep = vec2(1.4 / 2048.0, 1.4 / 1024.0);
            vec3 lightsGlow = (
              texture2D(uNightMap, vUv + glowStep).rgb +
              texture2D(uNightMap, vUv - glowStep).rgb
            ) * 0.5;
            float lMag = max(lights.r, max(lights.g, lights.b));
            float gMag = max(lightsGlow.r, max(lightsGlow.g, lightsGlow.b));
            vec3 cleanCore = lights * smoothstep(0.012, 0.060, lMag);
            vec3 cleanHalo = lightsGlow * smoothstep(0.016, 0.088, gMag);
            vec3 warmCities = (cleanCore * 2.25 + cleanHalo * 0.88) * vec3(1.94, 1.40, 0.80);
            color += warmCities * nightMask;
          }

          gl_FragColor = vec4(linearToSrgb(acesFilm(color)), 1.0);
        }
      `,
    });
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    earthGroup.add(earthMesh);

    // 4. Physically Projected Cloud Drop Shadows (shifts accurately opposite the live sun vector!)
    const cloudShadowGeo = new THREE.SphereGeometry(1.0028, 64, 48);
    const cloudShadowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uCloudsMap: { value: null },
        uSunDir: { value: sunDirection.clone() },
        uHasTextures: { value: 0.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldTangent;
        varying vec3 vWorldBitangent;
        void main() {
          vUv = uv;
          vec3 n = normalize(normal);
          vec3 t = abs(n.y) > 0.995
            ? vec3(1.0, 0.0, 0.0)
            : normalize(cross(vec3(0.0, 1.0, 0.0), n));
          vec3 b = normalize(cross(n, t));
          mat3 rotMat = mat3(modelMatrix);
          vWorldNormal = normalize(rotMat * n);
          vWorldTangent = normalize(rotMat * t);
          vWorldBitangent = normalize(rotMat * b);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uCloudsMap;
        uniform vec3 uSunDir;
        uniform float uHasTextures;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldTangent;
        varying vec3 vWorldBitangent;
        void main() {
          if (uHasTextures < 0.5) discard;
          vec3 N = normalize(vWorldNormal);
          vec3 L = normalize(uSunDir);
          float ndl = dot(N, L);
          float dayMask = smoothstep(0.02, 0.28, ndl);
          if (dayMask < 0.01) discard;
          // Project sun direction onto local tangent plane so shadows fall accurately opposite the Sun
          vec3 T = normalize(vWorldTangent);
          vec3 B = normalize(vWorldBitangent);
          vec2 shadowUv = vUv + vec2(dot(T, L), dot(B, L)) * 0.0044;
          float c = texture2D(uCloudsMap, shadowUv).r;
          float alpha = smoothstep(0.14, 0.85, c) * 0.28 * dayMask;
          if (alpha < 0.006) discard;
          gl_FragColor = vec4(0.005, 0.010, 0.024, alpha);
        }
      `,
    });
    const cloudShadowMesh = new THREE.Mesh(cloudShadowGeo, cloudShadowMat);
    cloudShadowMesh.renderOrder = 1;
    earthGroup.add(cloudShadowMesh);

    // 5. Real 2K NASA MODIS Cloud Deck with Directional Self-Shadowing & Integrated High-Cirrus Depth!
    const cloudGeo = new THREE.SphereGeometry(1.0092, 72, 54);
    const cloudMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uCloudsMap: { value: null },
        uSunDir: { value: sunDirection.clone() },
        uHasTextures: { value: 0.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldTangent;
        varying vec3 vWorldBitangent;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vec3 n = normalize(normal);
          vec3 t = abs(n.y) > 0.995
            ? vec3(1.0, 0.0, 0.0)
            : normalize(cross(vec3(0.0, 1.0, 0.0), n));
          vec3 b = normalize(cross(n, t));
          mat3 rotMat = mat3(modelMatrix);
          vWorldNormal = normalize(rotMat * n);
          vWorldTangent = normalize(rotMat * t);
          vWorldBitangent = normalize(rotMat * b);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uCloudsMap;
        uniform vec3 uSunDir;
        uniform float uHasTextures;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldTangent;
        varying vec3 vWorldBitangent;
        varying vec3 vWorldPos;

        ${COLOR_PIPELINE_GLSL}

        void main() {
          if (uHasTextures < 0.5) discard;
          float raw = texture2D(uCloudsMap, vUv).r;
          // Preserve ultra-delicate lacy wisps while trimming tiny JPEG floor noise
          float density = smoothstep(0.06, 0.88, raw);
          if (density < 0.008) discard;

          vec3 N = normalize(vWorldNormal);
          vec3 L = normalize(uSunDir);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 T = normalize(vWorldTangent);
          vec3 B = normalize(vWorldBitangent);

          float ndl = dot(N, L);
          float viewCos = max(0.0, dot(N, V));

          // Directional self-shadow tap toward sun creates true 3D billowing storm tops!
          vec2 sunStep = vec2(dot(T, L), dot(B, L)) * 0.0024;
          float towardSun = smoothstep(0.06, 0.88, texture2D(uCloudsMap, vUv + sunStep).r);
          float selfShade = clamp(1.0 - max(0.0, towardSun - density) * 1.55, 0.38, 1.0);
          float billow = clamp(0.86 + (density - towardSun) * 0.62, 0.68, 1.24);

          float day = smoothstep(-0.14, 0.24, ndl);
          float dusk = exp(-pow((ndl - 0.02) / 0.12, 2.0)) * smoothstep(-0.14, 0.12, ndl);

          // Linear-space radiant silver-white sunlit cloud tops, cool indigo undersides, peach-gold dusk rims
          vec3 nightCol = vec3(0.012, 0.020, 0.044);
          vec3 dayCol = vec3(1.04, 1.07, 1.12) * selfShade * billow;
          vec3 duskCol = vec3(1.18, 0.54, 0.25);

          vec3 col = mix(nightCol, dayCol, day);
          col = mix(col, duskCol, dusk * 0.58);

          // Subtle Rayleigh blue scatter on thin wispy edges near horizon
          float limb = pow(1.0 - viewCos, 2.9);
          col = mix(col, vec3(0.24, 0.52, 0.98) * (0.18 + day * 0.82), limb * 0.36);

          float alpha = pow(density, 1.06) * 0.84 * (0.20 + 0.80 * day);
          // Soft fade right on extreme horizon silhouette so clouds don't pop harshly
          alpha *= smoothstep(0.0, 0.14, viewCos);

          gl_FragColor = vec4(linearToSrgb(acesFilm(col)), alpha);
        }
      `,
    });
    const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
    cloudMesh.renderOrder = 2;
    earthGroup.add(cloudMesh);

    // 6. Subtle Polar Aurora Ovals (emerald-cyan ribbons shimmering strictly on night poles)
    const auroraGeo = new THREE.SphereGeometry(1.016, 48, 32);
    const auroraMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uSunDir: { value: sunDirection.clone() },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vLocalDir;
        varying vec3 vWorldNormal;
        void main() {
          vLocalDir = normalize(position);
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform float uTime;
        varying vec3 vLocalDir;
        varying vec3 vWorldNormal;
        void main() {
          float absLat = abs(vLocalDir.y);
          float oval = exp(-pow((absLat - 0.932) / 0.026, 2.0));
          float ndl = dot(normalize(vWorldNormal), normalize(uSunDir));
          float nightMask = smoothstep(-0.02, -0.32, ndl);
          float angle = atan(vLocalDir.z, vLocalDir.x);
          float curtain = 0.5 + 0.5 * sin(angle * 7.0 + uTime * 0.42) * cos(angle * 13.0 - uTime * 0.28);
          float intensity = oval * nightMask * (0.25 + 0.75 * curtain) * 0.42;
          if (intensity < 0.01) discard;
          vec3 col = mix(vec3(0.06, 0.90, 0.58), vec3(0.18, 0.55, 0.96), smoothstep(0.91, 0.96, absLat));
          gl_FragColor = vec4(col * intensity, intensity);
        }
      `,
    });
    const auroraMesh = new THREE.Mesh(auroraGeo, auroraMat);
    auroraMesh.renderOrder = 3;
    earthGroup.add(auroraMesh);

    // 7a. Razor-Crisp Inner ISS Horizon Limb (thin sapphire-cyan cushion hugging Earth's exact edge!)
    const innerAtmoGeo = new THREE.SphereGeometry(1.0155, 64, 48);
    const innerAtmoMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uSunDir: { value: sunDirection.clone() },
      },
      vertexShader: `
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);
          float fresnel = pow(1.0 - max(0.0, dot(N, V)), 4.9);
          float ndl = dot(N, L);
          float sunSide = smoothstep(-0.20, 0.34, ndl);
          float dusk = exp(-pow((ndl + 0.01) / 0.15, 2.0));
          float forwardScatter = pow(max(0.0, dot(-V, L)), 5.5) * 0.45;
          // Subtle emerald-amber ISS 557.7nm oxygen airglow ribbon on the night horizon!
          float nightBand = smoothstep(-0.08, -0.34, ndl) * pow(1.0 - max(0.0, dot(N, V)), 6.2);
          vec3 col = mix(vec3(0.10, 0.44, 0.98), vec3(0.46, 0.80, 1.0), sunSide);
          col = mix(col, vec3(0.99, 0.47, 0.20), dusk * 0.38);
          float alpha = fresnel * (0.12 + 0.88 * sunSide + forwardScatter) * 0.76;
          vec3 airglow = vec3(0.18, 0.56, 0.42) * nightBand * 0.16;
          gl_FragColor = vec4(col * alpha + airglow, clamp(alpha + nightBand * 0.12, 0.0, 1.0));
        }
      `,
    });
    const innerAtmo = new THREE.Mesh(innerAtmoGeo, innerAtmoMat);
    innerAtmo.renderOrder = 4;
    earthGroup.add(innerAtmo);

    // 7b. Velvety Outer Rayleigh Atmosphere Halo (hugs tight & melts seamlessly into obsidian space!)
    const outerAtmoGeo = new THREE.SphereGeometry(1.12, 64, 48);
    const outerAtmoMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uSunDir: { value: sunDirection.clone() },
      },
      vertexShader: `
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          // Smooth optical falloff that reaches exact zero well before outer shell edge
          float radial = clamp(-dot(N, V) / 0.46, 0.0, 1.0);
          float glow = pow(radial, 4.9) * 1.18;
          float ndl = dot(N, normalize(uSunDir));
          float sunSide = smoothstep(-0.32, 0.40, ndl);
          float dusk = exp(-pow((ndl + 0.03) / 0.18, 2.0));
          float mieHalo = pow(max(0.0, dot(-V, normalize(uSunDir))), 5.0) * 0.35;
          vec3 col = mix(vec3(0.05, 0.22, 0.70), vec3(0.26, 0.64, 1.0), sunSide);
          col = mix(col, vec3(0.92, 0.40, 0.16), dusk * 0.30);
          gl_FragColor = vec4(col * glow * (0.06 + sunSide * 0.94 + mieHalo), clamp(glow, 0.0, 1.0));
        }
      `,
    });
    const outerAtmo = new THREE.Mesh(outerAtmoGeo, outerAtmoMat);
    outerAtmo.renderOrder = 5;
    earthGroup.add(outerAtmo);

    // 8. Delicate Hover Reticle (appears strictly while hovering a country, ZERO idle dots!)
    const reticleGeo = new THREE.RingGeometry(0.022, 0.027, 36);
    const reticleMat = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    const reticleMesh = new THREE.Mesh(reticleGeo, reticleMat);
    reticleMesh.visible = false;
    reticleMesh.renderOrder = 6;
    earthGroup.add(reticleMesh);

    // 9. Toggleable NCERT / UPSC Reference Overlays (Equator, Tropics, Prime & IST 82.5°E Meridians, Ocean Currents)
    const overlayGroup = new THREE.Group();
    overlayGroup.visible = showOverlaysRef.current;
    earthGroup.add(overlayGroup);

    const overlayMaterials: THREE.Material[] = [];
    const overlayGeos: THREE.BufferGeometry[] = [];

    const addLatCircle = (lat: number, color: number, opacity: number) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 128; i++) {
        const lon = -180 + (i / 128) * 360;
        pts.push(latLonToVector3(lat, lon, 1.016));
      }
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
      overlayGeos.push(g);
      overlayMaterials.push(m);
      overlayGroup.add(new THREE.Line(g, m));
    };

    const addMeridianArc = (lon: number, color: number, opacity: number, minLat = -82, maxLat = 82) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 96; i++) {
        const lat = minLat + (i / 96) * (maxLat - minLat);
        pts.push(latLonToVector3(lat, lon, 1.0165));
      }
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
      overlayGeos.push(g);
      overlayMaterials.push(m);
      overlayGroup.add(new THREE.Line(g, m));
    };

    addLatCircle(0, 0x38bdf8, 0.72);
    addLatCircle(23.44, 0xfbbf24, 0.68);
    addLatCircle(-23.44, 0xfbbf24, 0.54);
    addMeridianArc(0, 0x94a3b8, 0.55);
    addMeridianArc(82.5, 0x34d399, 0.85, -10, 42);

    const currentPaths: Array<Array<[number, number]>> = [
      [[-4, 52], [4, 60], [10, 68], [16, 72], [22, 75]],
      [[-2, 72], [5, 82], [12, 88], [20, 88], [25, 92]],
      [[25, -78], [34, -72], [44, -54], [54, -26], [62, 0]],
      [[18, 124], [28, 130], [36, 142], [42, 160]],
      [[-45, -75], [-30, -73], [-15, -77], [-4, -84]],
      [[-12, 43], [-24, 37], [-34, 26], [-38, 18]],
    ];
    const currentDotCount = currentPaths.length * 10;
    const currentDotPos = new Float32Array(currentDotCount * 3);
    const currentDotGeo = new THREE.BufferGeometry();
    currentDotGeo.setAttribute('position', new THREE.BufferAttribute(currentDotPos, 3));
    const currentDotMat = new THREE.PointsMaterial({
      color: 0x7dd3fc,
      size: 0.028,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    overlayGroup.add(new THREE.Points(currentDotGeo, currentDotMat));
    const currentCurves = currentPaths.map(
      (pts) => new THREE.CatmullRomCurve3(pts.map(([la, lo]) => latLonToVector3(la, lo, 1.019))),
    );
    for (const curve of currentCurves) {
      const g = new THREE.BufferGeometry().setFromPoints(curve.getPoints(36));
      const m = new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.42, depthWrite: false });
      overlayGeos.push(g);
      overlayMaterials.push(m);
      overlayGroup.add(new THREE.Line(g, m));
    }

    // 10. Dynamic Country Border Highlight (ONLY shown on hover or selection — keeps resting globe 100% pure!)
    const highlightGroup = new THREE.Group();
    earthGroup.add(highlightGroup);
    const selectHighlightMat = new THREE.LineBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const hoverHighlightMat = new THREE.LineBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    let activeHighlightKey = '';
    const clearHighlight = () => {
      activeHighlightKey = '';
      while (highlightGroup.children.length > 0) {
        const child = highlightGroup.children.pop() as THREE.LineSegments;
        child.geometry.dispose();
      }
    };
    highlightCountryRef.current = (dest: GlobeDestination | null, mode: 'hover' | 'select') => {
      if (!dest || dest.isOcean || !textures) {
        clearHighlight();
        return;
      }
      const isoKey = dest.id === 'india' ? '356' : dest.id;
      const cacheKey = `${mode}:${isoKey}`;
      if (cacheKey === activeHighlightKey) return;
      clearHighlight();
      activeHighlightKey = cacheKey;
      const polys = textures.getCountryPolygons(isoKey);
      const mat = mode === 'select' ? selectHighlightMat : hoverHighlightMat;
      for (const poly of polys) {
        for (const ring of poly) {
          if (ring.length < 2) continue;
          const segPts: THREE.Vector3[] = [];
          for (let i = 0; i < ring.length - 1; i++) {
            const [lo1, la1] = ring[i];
            const [lo2, la2] = ring[i + 1];
            if (Math.abs(lo1 - lo2) > 180) continue;
            segPts.push(latLonToVector3(la1, lo1, 1.0045));
            segPts.push(latLonToVector3(la2, lo2, 1.0045));
          }
          if (segPts.length >= 2) {
            const geo = new THREE.BufferGeometry().setFromPoints(segPts);
            highlightGroup.add(new THREE.LineSegments(geo, mat));
          }
        }
      }
    };

    // Dynamic sun mode switcher (Dramatic Studio 3/4 vs Real-Time UTC Live Sun!)
    applySunModeRef.current = (useLive: boolean) => {
      const target = useLive ? getLiveUtcSubsolar() : { lat: 18, lon: 118 };
      const nextDir = latLonToVector3(target.lat, target.lon, 1).normalize();
      sunDirection.copy(nextDir);
      moonSunLight.position.copy(nextDir).multiplyScalar(18);
      sunSprite.position.copy(nextDir).multiplyScalar(44);
      earthMat.uniforms.uSunDir.value.copy(nextDir);
      cloudShadowMat.uniforms.uSunDir.value.copy(nextDir);
      cloudMat.uniforms.uSunDir.value.copy(nextDir);
      auroraMat.uniforms.uSunDir.value.copy(nextDir);
      innerAtmoMat.uniforms.uSunDir.value.copy(nextDir);
      outerAtmoMat.uniforms.uSunDir.value.copy(nextDir);
    };
    if (liveSunRef.current) {
      applySunModeRef.current(true);
    }

    // 11. Distant Orbiting Real NASA LRO Textured Moon
    const moonGeo = new THREE.SphereGeometry(0.095, 32, 24);
    const moonMat = new THREE.MeshStandardMaterial({
      color: 0xd9d6ce,
      roughness: 0.96,
      metalness: 0.0,
    });
    const moonMesh = new THREE.Mesh(moonGeo, moonMat);
    scene.add(moonMesh);
    let moonAngle = 2.9;

    // Load genuine 4K NASA Blue Marble, SRTM DEM, Water Mask, Black Marble & MODIS Cloud textures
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
      earthMat.uniforms.uHasTextures.value = 1.0;

      cloudShadowMat.uniforms.uCloudsMap.value = bundle.cloudsMap;
      cloudShadowMat.uniforms.uHasTextures.value = 1.0;

      cloudMat.uniforms.uCloudsMap.value = bundle.cloudsMap;
      cloudMat.uniforms.uHasTextures.value = 1.0;

      moonMat.map = bundle.moonMap;
      moonMat.bumpMap = bundle.moonMap;
      moonMat.bumpScale = 0.018;
      moonMat.needsUpdate = true;

      sunSpriteMat.map = bundle.glowSpriteMap;
      sunSpriteMat.needsUpdate = true;

      if (selectedDestRef.current) {
        highlightCountryRef.current?.(selectedDestRef.current, 'select');
      }

      onReadyRef.current?.();
    });

    // Interaction & flight state
    const raycaster = new THREE.Raycaster();
    let isPointerDown = false;
    let pointerDownX = 0;
    let pointerDownY = 0;
    let isHoveringGlobe = false;
    let isDragging = false;
    let userPauseUntil = 0;
    let lastHoverRaycast = 0;
    let currentHoverDest: GlobeDestination | null = null;

    let flight: {
      active: boolean;
      targetDir: THREE.Vector3;
      targetDist: number;
      selectDest: GlobeDestination | null;
      elapsed: number;
      duration: number;
    } | null = null;

    const latLonToWorldDir = (lat: number, lon: number): THREE.Vector3 => {
      return latLonToVector3(lat, lon, 1).normalize().applyQuaternion(earthGroup.quaternion).normalize();
    };

    startGlideRef.current = (target: GlideTarget) => {
      flight = {
        active: true,
        targetDir: latLonToWorldDir(target.lat, target.lon),
        targetDist: target.distance,
        selectDest: null,
        elapsed: 0,
        duration: 1.0,
      };
      onFlightChangeRef.current(null);
    };

    zoomOutRef.current = () => {
      const currentWorldDir = camera.position.clone().normalize();
      flight = {
        active: true,
        targetDir: currentWorldDir,
        targetDist: getBaseDistance(),
        selectDest: null,
        elapsed: 0,
        duration: 0.75,
      };
    };

    const startFocusFlight = (dest: GlobeDestination) => {
      flight = {
        active: true,
        targetDir: latLonToWorldDir(dest.lat, dest.lon),
        targetDist: dest.isIndia ? 2.48 : 2.86,
        selectDest: dest,
        elapsed: 0,
        duration: 0.85,
      };
      onHoverChangeRef.current(null);
      onFlightChangeRef.current(dest);
      onSelectDestRef.current(dest);
    };

    const handleControlStart = () => {
      isDragging = true;
      userPauseUntil = performance.now() + 3800;
      if (flight && !flight.selectDest) {
        flight = null;
      }
    };
    const handleControlEnd = () => {
      isDragging = false;
      userPauseUntil = performance.now() + 3800;
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('end', handleControlEnd);

    // Analytical unit-sphere hit test: ~1000x faster than scanning thousands of triangles on mouse move
    const pickGlobe = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_pointerNdc, camera);
      const hitPt = raycaster.ray.intersectSphere(_unitSphere, _hitVec);
      if (!hitPt) return null;
      earthGroup.worldToLocal(_hitVec);
      const { lat, lon } = vector3ToLatLon(_hitVec);
      const destination = textures
        ? textures.lookupCountryAt(lat, lon)
        : {
            id: 'world',
            name: 'Earth',
            regionId: 'world',
            regionLabel: 'World Atlas',
            subtitle: 'Open World Atlas',
            lat,
            lon,
          };
      return { localPoint: _hitVec.clone(), destination };
    };

    const handlePointerDown = (e: PointerEvent) => {
      isPointerDown = true;
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    let lastHoverX = -999;
    let lastHoverY = -999;
    let lastHoverId = '';

    const handlePointerMove = (e: PointerEvent) => {
      if (isPointerDown || (flight && flight.selectDest)) {
        reticleMesh.visible = false;
        return;
      }
      const now = performance.now();
      if (now - lastHoverRaycast < 48) return;
      lastHoverRaycast = now;

      const hit = pickGlobe(e.clientX, e.clientY);
      if (!hit) {
        if (isHoveringGlobe || lastHoverId !== '') {
          isHoveringGlobe = false;
          currentHoverDest = null;
          lastHoverId = '';
          reticleMesh.visible = false;
          if (!selectedDestRef.current) clearHighlight();
          renderer.domElement.style.cursor = 'grab';
          onHoverChangeRef.current(null);
        }
        return;
      }

      isHoveringGlobe = true;
      currentHoverDest = hit.destination;
      renderer.domElement.style.cursor = 'pointer';
      _hitNorm.copy(hit.localPoint).normalize();
      reticleMesh.position.copy(_hitNorm).multiplyScalar(1.008);
      reticleMesh.quaternion.setFromUnitVectors(_zAxis, _hitNorm);
      reticleMesh.visible = true;
      if (!selectedDestRef.current) {
        highlightCountryRef.current?.(hit.destination, 'hover');
      }

      // Only trigger React tooltip update when country changes or pointer moved meaningfully
      if (
        hit.destination.id !== lastHoverId ||
        Math.hypot(e.clientX - lastHoverX, e.clientY - lastHoverY) >= 8
      ) {
        lastHoverId = hit.destination.id;
        lastHoverX = e.clientX;
        lastHoverY = e.clientY;
        onHoverChangeRef.current({
          destination: hit.destination,
          screenX: e.clientX,
          screenY: e.clientY,
        });
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (!isPointerDown) return;
      isPointerDown = false;
      const moveDist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      if (moveDist > 6 || (flight && flight.selectDest)) return;

      const hit = pickGlobe(e.clientX, e.clientY);
      if (hit) {
        startFocusFlight(hit.destination);
      }
    };

    const handlePointerLeave = () => {
      isPointerDown = false;
      isHoveringGlobe = false;
      currentHoverDest = null;
      reticleMesh.visible = false;
      if (!selectedDestRef.current) clearHighlight();
      onHoverChangeRef.current(null);
    };

    const dom = renderer.domElement;
    dom.style.cursor = 'grab';
    dom.addEventListener('pointerdown', handlePointerDown);
    dom.addEventListener('pointermove', handlePointerMove);
    dom.addEventListener('pointerup', handlePointerUp);
    dom.addEventListener('pointerleave', handlePointerLeave);

    const handleResize = () => {
      if (disposed) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      controls.minDistance = w < 640 ? 1.9 : 1.6;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      starMat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    };
    window.addEventListener('resize', handleResize);
    handleResize();

    const handleContextLost = (ev: Event) => {
      ev.preventDefault();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      setWebglError(true);
    };
    const handleContextRestored = () => {
      setWebglError(false);
    };
    dom.addEventListener('webglcontextlost', handleContextLost);
    dom.addEventListener('webglcontextrestored', handleContextRestored);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Offset Earth gently right on wide desktops and slightly down on phones so study copy sits over deep space
    const applyDesktopVisualOffset = () => {
      const w = container.clientWidth || window.innerWidth;
      if (w >= 1024) {
        const offsetX = -0.62;
        camera.getWorldDirection(_currentDir);
        _camRight.crossVectors(_currentDir, camera.up).normalize();
        controls.target.copy(_camRight).multiplyScalar(offsetX);
      } else if (w < 640) {
        controls.target.set(0, 0.42, 0);
      } else {
        controls.target.set(0, 0, 0);
      }
    };

    let lastTime = performance.now();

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

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const sec = now * 0.001;
      starMat.uniforms.uTime.value = sec;
      earthMat.uniforms.uTime.value = sec;
      auroraMat.uniforms.uTime.value = sec;
      overlayGroup.visible = showOverlaysRef.current;
      if (overlayGroup.visible) {
        let p = 0;
        for (let ci = 0; ci < currentCurves.length; ci++) {
          const curve = currentCurves[ci];
          for (let d = 0; d < 10; d++) {
            const t = (sec * 0.14 + d / 10 + ci * 0.17) % 1;
            const pt = curve.getPoint(t);
            currentDotPos[p++] = pt.x;
            currentDotPos[p++] = pt.y;
            currentDotPos[p++] = pt.z;
          }
        }
        currentDotGeo.attributes.position.needsUpdate = true;
      }

      // Gentle independent planetary cloud drift matching cloud drop shadows
      cloudMesh.rotation.y += dt * 0.009;
      cloudShadowMesh.rotation.y = cloudMesh.rotation.y;

      // Slowly orbit Moon in deep distance
      moonAngle += dt * 0.025;
      moonMesh.position.set(
        Math.cos(moonAngle) * 3.35,
        Math.sin(moonAngle * 0.7) * 0.42 + 0.74,
        Math.sin(moonAngle) * 3.35,
      );
      moonMesh.rotation.y += dt * 0.03;

      if (flight && flight.active) {
        flight.elapsed += dt;
        const speed = flight.selectDest ? 4.4 : 3.6;
        const dist = camera.position.length();
        const nextDist = THREE.MathUtils.damp(dist, flight.targetDist, speed, dt);

        _currentDir.copy(camera.position).normalize();
        _targetDir.copy(flight.targetDir);
        const blend = 1 - Math.exp(-speed * dt);
        _currentDir.lerp(_targetDir, blend).normalize();
        _targetCamPos.copy(_currentDir).multiplyScalar(nextDist);
        camera.position.copy(_targetCamPos);

        if (flight.selectDest) {
          applyDesktopVisualOffset();
        }

        const angleRem = _currentDir.angleTo(_targetDir);
        if (
          (angleRem < 0.025 && Math.abs(nextDist - flight.targetDist) < 0.06) ||
          flight.elapsed >= flight.duration + 0.45
        ) {
          const doneDest = flight.selectDest;
          flight = null;
          if (doneDest) {
            onFlightChangeRef.current(null);
            onSelectDestRef.current(doneDest);
          }
        }
      } else {
        const shouldSpin =
          autoRotateRef.current &&
          !isDragging &&
          !isHoveringGlobe &&
          !selectedDestRef.current &&
          now > userPauseUntil;

        if (shouldSpin) {
          const rot = dt * 0.145;
          const x = camera.position.x;
          const z = camera.position.z;
          const cosR = Math.cos(rot);
          const sinR = Math.sin(rot);
          camera.position.x = x * cosR + z * sinR;
          camera.position.z = -x * sinR + z * cosR;
        }
        applyDesktopVisualOffset();
      }

      controls.update();
      renderer.render(scene, camera);

      if (currentHoverDest && !isDragging) {
        dom.style.cursor = 'pointer';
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
      startGlideRef.current = null;
      zoomOutRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      dom.removeEventListener('pointerdown', handlePointerDown);
      dom.removeEventListener('pointermove', handlePointerMove);
      dom.removeEventListener('pointerup', handlePointerUp);
      dom.removeEventListener('pointerleave', handlePointerLeave);
      dom.removeEventListener('webglcontextlost', handleContextLost);
      dom.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('end', handleControlEnd);
      controls.dispose();
      textures?.dispose();
      spaceSkyGeo.dispose();
      spaceSkyMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      earthGeo.dispose();
      earthMat.dispose();
      cloudShadowGeo.dispose();
      cloudShadowMat.dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      auroraGeo.dispose();
      auroraMat.dispose();
      innerAtmoGeo.dispose();
      innerAtmoMat.dispose();
      outerAtmoGeo.dispose();
      outerAtmoMat.dispose();
      reticleGeo.dispose();
      reticleMat.dispose();
      clearHighlight();
      highlightCountryRef.current = null;
      applySunModeRef.current = null;
      selectHighlightMat.dispose();
      hoverHighlightMat.dispose();
      currentDotGeo.dispose();
      currentDotMat.dispose();
      overlayGeos.forEach((g) => g.dispose());
      overlayMaterials.forEach((m) => m.dispose());
      moonGeo.dispose();
      moonMat.dispose();
      sunSpriteMat.dispose();
      renderer.dispose();
    };
  }, []);

  if (webglError) {
    return (
      <div
        className="w-full h-full flex items-center justify-center bg-[#010309] text-slate-200 px-6 text-center"
        role="img"
        aria-label="Stylized Earth globe fallback"
      >
        <div className="space-y-4 max-w-sm">
          <div className="w-48 h-48 mx-auto rounded-full border border-sky-400/35 bg-gradient-to-br from-sky-900 via-sky-950 to-slate-950 shadow-[0_0_80px_rgba(56,189,248,0.22)] flex items-center justify-center">
            <span className="font-display text-lg text-sky-100">AtlasQuiz Earth</span>
          </div>
          <p className="text-xs text-slate-400">
            Interactive 3D Earth needs WebGL enabled. Use the region links below to land directly.
          </p>
        </div>
      </div>
    );
  }

  return <div ref={mountRef} className="w-full h-full relative" />;
}
