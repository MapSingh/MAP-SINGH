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
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = false;
    renderer.setClearColor(0x010208, 1);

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
    scene.background = new THREE.Color(0x010208);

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

    // 1. Photographic Deep-Space Milky Way Skybox (diagonal galactic band, dark dust rifts, warm core & subtle nebulae)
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
        float fbm(vec3 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p = p * 2.04 + vec3(1.7, 9.2, 4.3);
            a *= 0.5;
          }
          return v;
        }
        void main() {
          vec3 d = normalize(vDir);
          // Tilt galactic plane so it sweeps diagonally across the landing-page sky behind Earth
          vec3 mwAxis = normalize(vec3(-0.52, 0.78, 0.34));
          float planeDist = dot(d, mwAxis);
          float band = exp(-pow(planeDist * 3.1, 2.0));
          float tightBand = exp(-pow(planeDist * 7.2, 2.0));

          // Warm golden-amber galactic bulge positioned gracefully behind Earth's upper-left/mid void
          vec3 coreDir = normalize(vec3(-0.18, 0.08, 0.98));
          float core = exp(-pow(length(d - coreDir) * 1.9, 2.0));
          vec3 nebDirA = normalize(vec3(0.45, 0.38, 0.81));
          float nebA = exp(-pow(length(d - nebDirA) * 2.2, 2.0));
          vec3 nebDirB = normalize(vec3(-0.66, -0.35, 0.66));
          float nebB = exp(-pow(length(d - nebDirB) * 2.4, 2.0));

          float nLow = fbm(d * 3.6);
          float nMid = fbm(d * 8.4 + vec3(2.3, -1.7, 3.1));
          float nFine = noise(d * 20.0 + 4.2);

          // Great Rift dark absorption lane winding through the galactic center
          float riftMask = smoothstep(0.40, 0.70, fbm(d * 6.5 + vec3(0.8, 3.4, -1.2)));
          float dustCarve = 1.0 - riftMask * tightBand * 0.62;

          // Rich astronomical palette: deep sapphire-indigo void, luminous cerulean arms, champagne core, faint rose H-alpha
          vec3 base = vec3(0.0055, 0.0115, 0.030) + vec3(0.005, 0.011, 0.024) * (1.0 - abs(d.y));
          vec3 mwSapphire = vec3(0.070, 0.135, 0.285);
          vec3 mwCyan = vec3(0.082, 0.195, 0.340);
          vec3 mwAmber = vec3(0.245, 0.165, 0.115);
          vec3 mwRose = vec3(0.145, 0.072, 0.165);

          float cloudDensity = smoothstep(0.24, 0.80, nLow * 0.54 + nMid * 0.32 + nFine * 0.14);
          vec3 armCol = mix(mwSapphire, mwCyan, smoothstep(0.42, 0.80, nMid));
          vec3 coreCol = mix(armCol, mwAmber, clamp(core * 0.82 + nLow * 0.16, 0.0, 1.0));
          coreCol = mix(coreCol, mwRose, clamp((nebA * 0.45 + nebB * 0.38) * nMid, 0.0, 0.44));

          vec3 col = base;
          col += coreCol * band * cloudDensity * dustCarve * (1.35 + core * 0.85);
          // Delicate ionized background nebula clouds giving cosmic 3D depth across the dark void
          col += mwSapphire * nebA * nMid * 0.68;
          col += mwRose * nebB * smoothstep(0.38, 0.80, nLow) * 0.44;
          // Shimmering faint star-cloud glow along tight inner galactic plane
          col += vec3(0.105, 0.145, 0.235) * tightBand * smoothstep(0.36, 0.88, nFine) * dustCarve * 0.82;

          // Subtle sRGB lift so deep-space nebula dust reads cleanly on both standard and OLED displays
          gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(0.82)), 1.0);
        }
      `,
    });
    scene.add(new THREE.Mesh(spaceSkyGeo, spaceSkyMat));

    // 2a. Multi-Magnitude Spectral Starfield + Galactic Star-Cloud Band (4,200 crisp stars)
    const fieldStarCount = 3000;
    const mwStarCount = 1200;
    const starCount = fieldStarCount + mwStarCount;
    const starPositions = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    const starSizes = new Float32Array(starCount);
    const starPhases = new Float32Array(starCount);

    let seed = 20261;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // Orthonormal basis aligned with Milky Way skybox axis
    const _mwNormal = new THREE.Vector3(-0.52, 0.78, 0.34).normalize();
    const _mwU = new THREE.Vector3(0, 1, 0).cross(_mwNormal).normalize();
    if (_mwU.lengthSq() < 0.01) _mwU.set(1, 0, 0);
    const _mwV = new THREE.Vector3().crossVectors(_mwNormal, _mwU).normalize();

    const starPalette = [
      new THREE.Color(0x9ec5ff), // Blue O/B giant
      new THREE.Color(0xcfe2ff), // Ice-blue A star
      new THREE.Color(0xf8faff), // Pure white F star
      new THREE.Color(0xfff0d1), // Warm ivory G star
      new THREE.Color(0xffcfa0), // Golden-amber K star
    ];

    for (let i = 0; i < starCount; i++) {
      let sx: number;
      let sy: number;
      let sz: number;
      const isBandStar = i >= fieldStarCount;
      const r = 24 + rand() * 30;
      if (isBandStar) {
        const angle = rand() * Math.PI * 2;
        // Gaussian-like spread tightly hugged around the Milky Way galactic plane
        const spread = ((rand() + rand() + rand()) / 3 - 0.5) * 0.62;
        const cosS = Math.cos(spread);
        const sinS = Math.sin(spread);
        const ca = Math.cos(angle) * cosS;
        const sa = Math.sin(angle) * cosS;
        sx = (ca * _mwU.x + sa * _mwV.x + sinS * _mwNormal.x) * r;
        sy = (ca * _mwU.y + sa * _mwV.y + sinS * _mwNormal.y) * r;
        sz = (ca * _mwU.z + sa * _mwV.z + sinS * _mwNormal.z) * r;
      } else {
        const u = rand() * Math.PI * 2;
        const cosTheta = rand() * 2 - 1;
        const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
        sx = r * sinTheta * Math.cos(u);
        sy = r * cosTheta;
        sz = r * sinTheta * Math.sin(u);
      }
      starPositions[i * 3] = sx;
      starPositions[i * 3 + 1] = sy;
      starPositions[i * 3 + 2] = sz;

      const c = starPalette[Math.floor(rand() * starPalette.length)];
      const brightness = isBandStar
        ? 0.50 + Math.pow(rand(), 1.35) * 0.50
        : 0.62 + Math.pow(rand(), 1.35) * 0.38;
      starColors[i * 3] = Math.min(1, c.r * brightness * 1.12);
      starColors[i * 3 + 1] = Math.min(1, c.g * brightness * 1.12);
      starColors[i * 3 + 2] = Math.min(1, c.b * brightness * 1.12);

      starSizes[i] = isBandStar
        ? 1.25 + Math.pow(rand(), 2.8) * 2.5
        : 1.55 + Math.pow(rand(), 2.8) * 3.4;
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
          vTwinkle = 0.80 + 0.20 * sin(uTime * (0.65 + mod(aPhase, 1.3)) + aPhase);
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
          float core = exp(-d * d * 22.0);
          float halo = pow(max(0.0, 1.0 - d * 2.0), 2.3) * 0.50;
          float alpha = (core + halo) * vTwinkle;
          gl_FragColor = vec4(vColor, alpha);
        }
      `,
    });
    scene.add(new THREE.Points(starGeo, starMat));

    // 2b. Bright Hero Foreground Stars with delicate 4-point JWST/Hubble optical diffraction spikes
    const heroStarCount = 72;
    const heroPositions = new Float32Array(heroStarCount * 3);
    const heroColors = new Float32Array(heroStarCount * 3);
    const heroSizes = new Float32Array(heroStarCount);
    const heroPhases = new Float32Array(heroStarCount);
    for (let i = 0; i < heroStarCount; i++) {
      const u = rand() * Math.PI * 2;
      const cosTheta = rand() * 2 - 1;
      const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
      const r = 28 + rand() * 22;
      heroPositions[i * 3] = r * sinTheta * Math.cos(u);
      heroPositions[i * 3 + 1] = r * cosTheta;
      heroPositions[i * 3 + 2] = r * sinTheta * Math.sin(u);
      const c = starPalette[Math.floor(rand() * starPalette.length)];
      heroColors[i * 3] = Math.min(1, c.r * 1.15);
      heroColors[i * 3 + 1] = Math.min(1, c.g * 1.15);
      heroColors[i * 3 + 2] = Math.min(1, c.b * 1.15);
      heroSizes[i] = 9.0 + Math.pow(rand(), 2.2) * 11.0;
      heroPhases[i] = rand() * Math.PI * 2;
    }
    const heroStarGeo = new THREE.BufferGeometry();
    heroStarGeo.setAttribute('position', new THREE.BufferAttribute(heroPositions, 3));
    heroStarGeo.setAttribute('color', new THREE.BufferAttribute(heroColors, 3));
    heroStarGeo.setAttribute('aSize', new THREE.BufferAttribute(heroSizes, 1));
    heroStarGeo.setAttribute('aPhase', new THREE.BufferAttribute(heroPhases, 1));
    const heroStarMat = new THREE.ShaderMaterial({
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
          vTwinkle = 0.78 + 0.22 * sin(uTime * (0.9 + mod(aPhase, 1.4)) + aPhase);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float d = length(p);
          if (d > 0.5) discard;
          float core = exp(-d * d * 125.0);
          float halo = exp(-d * d * 15.0) * 0.38;
          // Crisp delicate 4-point diffraction cross
          float spikeH = exp(-abs(p.y) * 40.0) * exp(-abs(p.x) * 4.6);
          float spikeV = exp(-abs(p.x) * 40.0) * exp(-abs(p.y) * 4.6);
          float spikes = (spikeH + spikeV) * 0.68;
          float intensity = (core + halo + spikes) * vTwinkle;
          gl_FragColor = vec4(vColor, clamp(intensity, 0.0, 1.0));
        }
      `,
    });
    scene.add(new THREE.Points(heroStarGeo, heroStarMat));

    // Heroic orbital 3/4 raking sunlight: illuminates India, Himalayas & SE Asia brilliantly while curving Red Sea/Arabia/Africa/Europe into a golden dusk terminator & glowing Black Marble city lights!
    const sunDirection = latLonToVector3(16, 129, 1).normalize();

    // Directional sun + physically-positioned blue Earthshine fill light from Earth's center (affects ONLY the Moon!)
    const moonSunLight = new THREE.DirectionalLight(0xfff5e2, 3.25);
    moonSunLight.position.copy(sunDirection).multiplyScalar(18);
    scene.add(moonSunLight);
    const moonEarthshineLight = new THREE.PointLight(0x69a2f0, 1.15, 11, 1.05);
    moonEarthshineLight.position.set(0, 0, 0);
    scene.add(moonEarthshineLight);
    scene.add(new THREE.AmbientLight(0x13223e, 0.1));

    // Distant solar corona glow sprite
    const sunSpriteMat = new THREE.SpriteMaterial({
      color: 0xfff6e3,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.85,
    });
    const sunSprite = new THREE.Sprite(sunSpriteMat);
    sunSprite.position.copy(sunDirection).multiplyScalar(44);
    sunSprite.scale.set(9.6, 9.6, 1);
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

          // Photographic natural contrast & saturation enrichment (rich forests, warm deserts, crisp snow peaks)
          vec3 albedo = pow(max(rawAlbedo, vec3(0.0)), vec3(1.16));
          float luma = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
          albedo = clamp(mix(vec3(luma), albedo, 1.20), 0.0, 1.0);

          // Fast 3-tap per-pixel DEM normal mapping from 2048x1024 SRTM/GEBCO elevation map
          vec2 texel = vec2(1.0 / 2048.0, 1.0 / 1024.0);
          float hC = texture2D(uElevMap, vUv).r;
          float hE = texture2D(uElevMap, vUv + vec2(texel.x, 0.0)).r;
          float hN = texture2D(uElevMap, vUv + vec2(0.0, texel.y)).r;

          // Smooth plains stay silky photographic; high mountain chains pop with razor-sharp 3D relief!
          float mtnGain = mix(0.75, 1.56, smoothstep(0.08, 0.42, hC));
          float reliefScale = 16.0 * mtnGain * (1.0 - ocean * 0.95);
          float dhdu = (hE - hC) * reliefScale;
          float dhdv = (hN - hC) * reliefScale;
          vec3 T = normalize(vWorldTangent);
          vec3 B = normalize(vWorldBitangent);
          vec3 N = normalize(geoN - T * dhdu - B * dhdv);

          // Fast local curvature AO sculpts Himalayan valleys, Zagros folds & Andes ridges
          float avgH = (hE + hN) * 0.5;
          float cavity = clamp((hC - avgH) * 9.0, -0.18, 0.13) * (1.0 - ocean);

          float geoNdl = dot(geoN, L);
          float reliefNdl = dot(N, L);
          float viewCos = max(0.001, dot(geoN, V));

          // Jewel-like orbital sapphire-cobalt ocean grading with glowing turquoise coastal reefs & shelves
          float shelfCyan = smoothstep(0.07, 0.22, rawAlbedo.g * 0.65 + rawAlbedo.b * 0.35 - rawAlbedo.r * 0.55) * ocean;
          vec3 gradedAlbedo = albedo;
          gradedAlbedo.r *= mix(1.00, 0.72, ocean);
          gradedAlbedo.g *= mix(1.02, mix(0.96, 1.24, shelfCyan), ocean);
          gradedAlbedo.b *= mix(0.98, mix(1.34, 1.38, shelfCyan), ocean);
          gradedAlbedo *= 1.0 + cavity * 0.52;

          // Physical solar terminator (crisp twilight transition + warm golden-rose Mie scatter)
          float terminator = smoothstep(-0.13, 0.22, geoNdl);
          float dayDiffuse = max(0.0, reliefNdl);
          float lit = mix(max(0.0, geoNdl), dayDiffuse, 0.82) * terminator;

          // Balanced NASA Blue Marble solar irradiance (no chalky blown-out Sahara/Tibet)
          float duskBand = exp(-pow((geoNdl - 0.025) / 0.105, 2.0)) * smoothstep(-0.11, 0.08, geoNdl);
          vec3 noonSun = vec3(1.26, 1.21, 1.14);
          vec3 duskSun = vec3(1.42, 0.64, 0.26);
          vec3 sunIrrad = mix(noonSun, duskSun, duskBand * 0.58);

          // Velvet blue-slate nightside ambient so continental silhouettes remain softly legible
          vec3 nightAmbient = vec3(0.007, 0.015, 0.036) + vec3(0.009, 0.018, 0.035) * smoothstep(-0.25, 0.25, geoNdl);

          vec3 color = gradedAlbedo * (nightAmbient + sunIrrad * lit);

          // Silky aliasing-free GGX ocean sunglint + Fresnel orbital sky reflection (zero moire striping!)
          if (ocean > 0.02 && geoNdl > -0.05) {
            // Ultra-smooth broad harmonic ocean swell (never aliases into screen-space diagonal stripes)
            float s1 = sin(vWorldPos.x * 18.0 + vWorldPos.z * 14.0 + uTime * 0.55);
            float s2 = cos(vWorldPos.y * 16.0 - vWorldPos.x * 15.0 - uTime * 0.42);
            vec3 waveN = normalize(geoN + (T * s1 + B * s2) * 0.0045);

            vec3 H = normalize(L + V);
            float ndh = max(0.0, dot(waveN, H));
            float ndhGeo = max(0.0, dot(geoN, H));
            float ndlW = max(0.0, geoNdl);
            float vdh = max(0.0, dot(V, H));
            float alphaRough = 0.24;
            float a2 = alphaRough * alphaRough;
            float denom = ndh * ndh * (a2 - 1.0) + 1.0;
            float ggxD = a2 / max(3.14159265 * denom * denom, 0.0001);
            float fresnelSpec = 0.02 + 0.98 * pow(1.0 - vdh, 5.0);
            float glint = ggxD * fresnelSpec * 0.30 * ndlW;

            // Broad satin solar sheen across sunlit ocean basins (signature Apollo/ISS cue)
            float broadSheen = pow(ndhGeo, 10.0) * 0.13 * ndlW;
            float coreSheen = pow(ndh, 52.0) * 0.20 * ndlW;

            // Fresnel reflection of luminous blue orbital sky along curved ocean horizon
            float skyFresnel = pow(1.0 - viewCos, 3.8) * 0.54 * smoothstep(-0.12, 0.34, geoNdl);
            vec3 skyReflCol = mix(vec3(0.09, 0.40, 0.94), vec3(0.88, 0.48, 0.24), duskBand * 0.34);

            vec3 glintCol = mix(vec3(1.0, 0.97, 0.91), vec3(1.0, 0.68, 0.38), duskBand * 0.52);
            color += (glintCol * (glint + broadSheen + coreSheen) + skyReflCol * skyFresnel) * ocean * terminator;
          }

          // Aerial perspective: exponential Rayleigh sapphire cushion thickening gracefully near Earth's limb
          float limb = pow(1.0 - viewCos, 3.4);
          float dayAtmo = smoothstep(-0.18, 0.34, geoNdl);
          vec3 rayleighDay = vec3(0.16, 0.49, 1.0);
          vec3 rayleighSunset = vec3(0.99, 0.48, 0.18);
          vec3 atmoTint = mix(rayleighDay, rayleighSunset, duskBand * 0.42 * limb * 1.35);
          color = mix(color, atmoTint * (0.26 + 0.92 * dayAtmo), limb * (0.14 + 0.64 * dayAtmo));

          // Delicate golden-amber sunset scattering ribbon along the twilight horizon
          color += vec3(0.32, 0.11, 0.028) * duskBand * limb * 0.85;

          // Real NASA 2K Black Marble city lights with warm amber HDR bloom strictly on NIGHT & TWILIGHT side
          float nightMask = smoothstep(0.075, -0.20, geoNdl);
          if (nightMask > 0.005) {
            vec3 lights = texture2D(uNightMap, vUv).rgb;
            vec2 glowStep = vec2(1.4 / 2048.0, 1.4 / 1024.0);
            vec3 lightsGlow = (
              texture2D(uNightMap, vUv + glowStep).rgb +
              texture2D(uNightMap, vUv - glowStep).rgb
            ) * 0.5;
            float lMag = max(lights.r, max(lights.g, lights.b));
            float gMag = max(lightsGlow.r, max(lightsGlow.g, lightsGlow.b));
            vec3 cleanCore = lights * smoothstep(0.010, 0.056, lMag);
            vec3 cleanHalo = lightsGlow * smoothstep(0.014, 0.082, gMag);
            vec3 warmCities = (cleanCore * 2.55 + cleanHalo * 1.05) * vec3(1.98, 1.44, 0.82);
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

    // 5b. High-Altitude Wispy Cirrus Veil (creates two-strata orbital parallax depth with zero extra download)
    const cirrusGeo = new THREE.SphereGeometry(1.0132, 64, 48);
    const cirrusMat = new THREE.ShaderMaterial({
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
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uCloudsMap;
        uniform vec3 uSunDir;
        uniform float uHasTextures;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          if (uHasTextures < 0.5) discard;
          vec2 uvShift = vec2(vUv.x + 0.31, vUv.y);
          float raw = texture2D(uCloudsMap, uvShift).r;
          float wisp = smoothstep(0.32, 0.88, raw);
          if (wisp < 0.01) discard;
          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);
          float ndl = dot(N, L);
          float viewCos = max(0.0, dot(N, V));
          float day = smoothstep(-0.10, 0.30, ndl);
          float dusk = exp(-pow((ndl - 0.02) / 0.12, 2.0)) * smoothstep(-0.12, 0.12, ndl);
          vec3 col = mix(vec3(0.76, 0.86, 1.0), vec3(1.0, 0.68, 0.42), dusk * 0.62);
          float alpha = wisp * 0.18 * day * smoothstep(0.0, 0.22, viewCos);
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const cirrusMesh = new THREE.Mesh(cirrusGeo, cirrusMat);
    cirrusMesh.renderOrder = 2;
    earthGroup.add(cirrusMesh);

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

    // 7b. Velvety Outer Rayleigh Atmosphere Halo (wider seamless cerulean fade + warm sunlit Mie crescent)
    const outerAtmoGeo = new THREE.SphereGeometry(1.165, 64, 48);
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
          vec3 L = normalize(uSunDir);
          // Smooth optical falloff that reaches exact zero well before outer shell edge
          float radial = clamp(-dot(N, V) / 0.49, 0.0, 1.0);
          float glow = pow(radial, 5.2) * 1.42;
          float ndl = dot(N, L);
          float sunSide = smoothstep(-0.34, 0.42, ndl);
          float dusk = exp(-pow((ndl + 0.02) / 0.16, 2.0));
          float mieHalo = pow(max(0.0, dot(-V, L)), 4.6) * 0.46;
          vec3 col = mix(vec3(0.04, 0.24, 0.78), vec3(0.28, 0.68, 1.0), sunSide);
          col = mix(col, vec3(0.95, 0.46, 0.20), dusk * 0.24);
          gl_FragColor = vec4(col * glow * (0.08 + sunSide * 0.92 + mieHalo), clamp(glow, 0.0, 1.0));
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
      const target = useLive ? getLiveUtcSubsolar() : { lat: 16, lon: 129 };
      const nextDir = latLonToVector3(target.lat, target.lon, 1).normalize();
      sunDirection.copy(nextDir);
      moonSunLight.position.copy(nextDir).multiplyScalar(18);
      sunSprite.position.copy(nextDir).multiplyScalar(44);
      earthMat.uniforms.uSunDir.value.copy(nextDir);
      cloudShadowMat.uniforms.uSunDir.value.copy(nextDir);
      cloudMat.uniforms.uSunDir.value.copy(nextDir);
      cirrusMat.uniforms.uSunDir.value.copy(nextDir);
      auroraMat.uniforms.uSunDir.value.copy(nextDir);
      innerAtmoMat.uniforms.uSunDir.value.copy(nextDir);
      outerAtmoMat.uniforms.uSunDir.value.copy(nextDir);
    };
    if (liveSunRef.current) {
      applySunModeRef.current(true);
    }

    // 11. Distant Orbiting Real NASA LRO Textured Moon (framed gracefully in upper-right deep space!)
    const moonGeo = new THREE.SphereGeometry(0.125, 36, 28);
    const moonMat = new THREE.MeshStandardMaterial({
      color: 0xe6e1d5,
      roughness: 0.94,
      metalness: 0.0,
    });
    const moonMesh = new THREE.Mesh(moonGeo, moonMat);
    scene.add(moonMesh);
    let moonAngle = 2.18;
    moonMesh.position.set(
      Math.cos(moonAngle) * 3.45,
      Math.sin(moonAngle * 0.7) * 0.22 + 0.44,
      Math.sin(moonAngle) * 3.45,
    );

    // Load genuine NASA 2K Blue Marble, SRTM DEM, Water Mask, Black Marble & MODIS Cloud textures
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

      cirrusMat.uniforms.uCloudsMap.value = bundle.cloudsMap;
      cirrusMat.uniforms.uHasTextures.value = 1.0;

      moonMat.map = bundle.moonMap;
      moonMat.bumpMap = bundle.moonMap;
      moonMat.bumpScale = 0.024;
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
      const nextPr = renderer.getPixelRatio();
      starMat.uniforms.uPixelRatio.value = nextPr;
      heroStarMat.uniforms.uPixelRatio.value = nextPr;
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
      heroStarMat.uniforms.uTime.value = sec;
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

      // Gentle independent planetary cloud drift (high cirrus drifts subtly faster for parallax depth)
      cloudMesh.rotation.y += dt * 0.009;
      cloudShadowMesh.rotation.y = cloudMesh.rotation.y;
      cirrusMesh.rotation.y += dt * 0.0135;

      // Slowly orbit Moon in deep distance
      moonAngle += dt * 0.016;
      moonMesh.position.set(
        Math.cos(moonAngle) * 3.45,
        Math.sin(moonAngle * 0.7) * 0.22 + 0.44,
        Math.sin(moonAngle) * 3.45,
      );
      moonMesh.rotation.y += dt * 0.024;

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
      heroStarGeo.dispose();
      heroStarMat.dispose();
      earthGeo.dispose();
      earthMat.dispose();
      cloudShadowGeo.dispose();
      cloudShadowMat.dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      cirrusGeo.dispose();
      cirrusMat.dispose();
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
            <span className="font-display text-lg text-sky-100">MapSingh Earth</span>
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
