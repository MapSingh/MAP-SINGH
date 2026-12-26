import * as THREE from 'three';

/**
 * Generates a soft radial glow texture suitable for coronas, stars, and nebula cores.
 */
export function makeRadialGlowTexture(
  innerColor: string,
  midColor: string,
  outerColor: string,
  size = 256,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0.0, innerColor);
  g.addColorStop(0.14, midColor);
  g.addColorStop(0.46, outerColor);
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a subtle cinema-grade anamorphic lens flare + 6-ray star diffraction sprite.
 */
export function makeLensFlareTexture(
  coreHex: string,
  streakHex: string,
  size = 512,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  // Soft wide atmospheric halo
  const base = ctx.createRadialGradient(c, c, 0, c, c, c);
  base.addColorStop(0.0, coreHex);
  base.addColorStop(0.1, streakHex);
  base.addColorStop(0.35, 'rgba(255,255,255,0.03)');
  base.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal anamorphic streak
  ctx.save();
  ctx.translate(c, c);
  ctx.scale(1.0, 0.045);
  const streak = ctx.createRadialGradient(0, 0, 0, 0, 0, c * 0.98);
  streak.addColorStop(0.0, 'rgba(255,255,255,0.85)');
  streak.addColorStop(0.22, streakHex);
  streak.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = streak;
  ctx.beginPath();
  ctx.arc(0, 0, c * 0.98, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Delicate 6-point aperture diffraction spikes
  ctx.save();
  ctx.translate(c, c);
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3 + 0.12);
    ctx.scale(1.0, 0.018);
    const spike = ctx.createRadialGradient(0, 0, 0, 0, 0, c * (i % 2 === 0 ? 0.62 : 0.42));
    spike.addColorStop(0.0, 'rgba(255,255,255,0.42)');
    spike.addColorStop(0.35, streakHex);
    spike.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = spike;
    ctx.beginPath();
    ctx.arc(0, 0, c * 0.65, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an organic multi-lobe cloud puff texture for volumetric JWST-style nebulae
 * and distant spiral galaxy dust cores.
 */
export function makeNebulaPuffTexture(seedStart = 42, size = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;

  let s = seedStart;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };

  ctx.clearRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'lighter';

  // Soft cloudy sub-puffs layered radially to avoid artificial circular sprite outlines
  for (let i = 0; i < 24; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.pow(rand(), 0.72) * half * 0.44;
    const px = half + Math.cos(a) * d;
    const py = half + Math.sin(a) * d;
    const r = half * (0.24 + rand() * 0.36);
    const alpha = 0.045 + rand() * 0.065;
    const g = ctx.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0.0, `rgba(255,255,255,${alpha.toFixed(3)})`);
    g.addColorStop(0.45, `rgba(230,235,255,${(alpha * 0.48).toFixed(3)})`);
    g.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a radial Saturn-style planetary ring texture with realistic Cassini divisions.
 */
export function makePlanetaryRingTexture(
  palette: [string, string, string],
  width = 512,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = 8;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(width, 8);
  const c0 = new THREE.Color(palette[0]);
  const c1 = new THREE.Color(palette[1]);
  const c2 = new THREE.Color(palette[2]);
  const tmp = new THREE.Color();

  for (let x = 0; x < width; x++) {
    const t = x / (width - 1);
    const edgeFade = Math.min(1, t / 0.08) * Math.min(1, (1 - t) / 0.08);
    // Realistic concentric ringlet banding + Cassini gap
    const cassini = t > 0.56 && t < 0.62 ? 0.14 : 1.0;
    const encke = t > 0.81 && t < 0.835 ? 0.25 : 1.0;
    const ringlets =
      0.62 +
      0.22 * Math.sin(t * 78.0) +
      0.14 * Math.cos(t * 164.0 + 1.2) +
      0.08 * Math.sin(t * 310.0);
    const alpha = Math.max(0, Math.min(1, edgeFade * cassini * encke * ringlets * 0.78));

    if (t < 0.5) tmp.copy(c0).lerp(c1, t * 2);
    else tmp.copy(c1).lerp(c2, (t - 0.5) * 2);

    const br = 0.78 + 0.22 * Math.sin(t * 46.0);
    for (let y = 0; y < 8; y++) {
      const idx = (y * width + x) * 4;
      img.data[idx] = Math.round(Math.min(1, tmp.r * br) * 255);
      img.data[idx + 1] = Math.round(Math.min(1, tmp.g * br) * 255);
      img.data[idx + 2] = Math.round(Math.min(1, tmp.b * br) * 255);
      img.data[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

const NOISE_GLSL = `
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
      p = p * 2.07 + vec3(1.1, 2.3, -1.7);
      a *= 0.5;
    }
    return v;
  }
`;

/**
 * Photorealistic boiling solar photosphere with domain-warped convective granulation,
 * cooler dark magnetic sunspots, bright faculae filaments, and Eddington limb darkening.
 */
export function createPhotosphereStarMaterial(
  coreHex: string,
  midHex: string,
  edgeHex: string,
  deepHex: string,
  turbulence = 1.0,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCore: { value: new THREE.Color(coreHex) },
      uMid: { value: new THREE.Color(midHex) },
      uEdge: { value: new THREE.Color(edgeHex) },
      uDeep: { value: new THREE.Color(deepHex) },
      uTurb: { value: turbulence },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vLocalDir;
      varying vec3 vWorldPos;
      void main() {
        vLocalDir = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uCore;
      uniform vec3 uMid;
      uniform vec3 uEdge;
      uniform vec3 uDeep;
      uniform float uTurb;
      varying vec3 vNormal;
      varying vec3 vLocalDir;
      varying vec3 vWorldPos;
      ${NOISE_GLSL}
      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float mu = max(0.0, dot(N, V));

        float t = uTime * 0.055;
        vec3 p = vLocalDir * (3.8 * uTurb);
        // Domain warp for authentic boiling solar plasma cells
        vec3 warp = vec3(
          fbm(p + vec3(t, 0.0, -t * 0.7)),
          fbm(p + vec3(2.4, -t * 0.8, 1.7)),
          fbm(p + vec3(-1.3, 1.9, t * 0.6))
        );
        float granules = fbm(p * 1.95 + warp * 1.65 - vec3(0.0, t * 0.8, 0.0));
        float fineCells = abs(noise(p * 5.6 + warp * 1.9 + t * 1.1) * 2.0 - 1.0);
        float ridges = pow(clamp(1.0 - fineCells, 0.0, 1.0), 1.9) * 0.45;

        // Occasional subtle cooler equatorial sunspot clusters
        float spotMask = smoothstep(0.71, 0.86, fbm(vLocalDir * 4.2 + vec3(t * 0.14, 0.0, 0.0)));
        float eqBand = exp(-pow(vLocalDir.y * 3.4, 2.0));
        float sunspot = spotMask * eqBand * 0.34;

        float heat = clamp(granules * 0.82 + ridges + 0.10 - sunspot, 0.0, 1.0);

        // Realistic blackbody temperature ramp
        vec3 col = mix(uDeep, uEdge, smoothstep(0.08, 0.34, heat));
        col = mix(col, uMid, smoothstep(0.28, 0.62, heat));
        col = mix(col, uCore, smoothstep(0.54, 0.88, heat) * 0.92 + pow(mu, 2.2) * 0.38);

        // Smooth Eddington limb darkening + incandescent chromosphere rim
        float limbDark = mix(0.52, 1.0, pow(mu, 0.52));
        float chromo = pow(1.0 - mu, 3.8);
        col = col * limbDark * 1.24 + uEdge * chromo * 0.85;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Swirling volumetric plasma corona / solar prominence shell (BackSide additive GLSL).
 */
export function createCoronaWispMaterial(
  colorHex: number,
  intensity = 1.4,
  scale = 3.2,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uIntensity: { value: intensity },
      uScale: { value: scale },
    },
    vertexShader: `
      varying vec3 vN;
      varying vec3 vWp;
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWp = wp.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uScale;
      varying vec3 vN;
      varying vec3 vWp;
      varying vec3 vLocalDir;
      ${NOISE_GLSL}
      void main() {
        vec3 V = normalize(cameraPosition - vWp);
        float d = clamp(-dot(normalize(vN), V), 0.0, 1.0);
        float falloff = pow(d, 3.15);
        float streamer = fbm(vLocalDir * uScale + vec3(uTime * 0.08, -uTime * 0.06, uTime * 0.05));
        float rays = 0.72 + 0.56 * smoothstep(0.28, 0.78, streamer);
        float glow = falloff * rays * uIntensity;
        gl_FragColor = vec4(uColor * glow, clamp(glow, 0.0, 1.0));
      }
    `,
  });
}

/**
 * High-realism orbital Earth shader:
 * - Finite-difference topographic mountain relief normals from uElevMap
 * - Ocean bathymetry & smooth GGX solar glint
 * - Warm sunset Rayleigh/Mie terminator scatter
 * - Soft cloud shadow projection from uCloudsMap
 * - Golden Black Marble city lights on the night hemisphere
 */
export function createRealisticEarthMaterial(sunDir: THREE.Vector3): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uDayMap: { value: null },
      uElevMap: { value: null },
      uWaterMap: { value: null },
      uNightMap: { value: null },
      uCloudsMap: { value: null },
      uSunDir: { value: sunDir.clone().normalize() },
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
      uniform sampler2D uDayMap;
      uniform sampler2D uElevMap;
      uniform sampler2D uWaterMap;
      uniform sampler2D uNightMap;
      uniform sampler2D uCloudsMap;
      uniform vec3 uSunDir;
      uniform float uHasTextures;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        float viewCos = max(0.001, dot(N, V));

        if (uHasTextures < 0.5) {
          float ndlFallback = dot(N, L);
          float rimFallback = pow(1.0 - viewCos, 3.0);
          gl_FragColor = vec4(vec3(0.04, 0.20, 0.52) * (0.25 + max(0.0, ndlFallback)) + vec3(0.22, 0.62, 1.0) * rimFallback, 1.0);
          return;
        }

        // Sample core NASA maps
        vec3 dayCol = pow(max(texture2D(uDayMap, vUv).rgb, vec3(0.0)), vec3(1.14));
        float water = smoothstep(0.32, 0.72, texture2D(uWaterMap, vUv).r);
        float land = 1.0 - water;

        // Topographic normal perturbation for crisp sunlit mountain chains (Himalayas, Andes, Alps)
        float eps = 1.0 / 1024.0;
        float hC = texture2D(uElevMap, vUv).r;
        float hR = texture2D(uElevMap, vUv + vec2(eps, 0.0)).r;
        float hU = texture2D(uElevMap, vUv + vec2(0.0, eps)).r;
        vec3 upRef = abs(N.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vec3 T = normalize(cross(upRef, N));
        vec3 B = normalize(cross(N, T));
        float bumpScale = 12.0 * land;
        vec3 Np = normalize(N + T * ((hC - hR) * bumpScale) + B * ((hC - hU) * bumpScale));

        // Enrich ocean color depth (deeper cobalt oceans, vibrant natural landmasses)
        dayCol.r *= mix(1.04, 0.66, water);
        dayCol.g *= mix(1.03, 0.92, water);
        dayCol.b *= mix(0.96, 1.38, water);

        float ndlGeom = dot(N, L);
        float ndl = dot(Np, L);
        float dayMask = smoothstep(-0.14, 0.24, ndlGeom);

        // Soft cloud shadow projected slightly opposite sun vector
        float cloudShadowSample = texture2D(uCloudsMap, vUv + vec2(0.0022, -0.0014)).r;
        float cloudShadow = 1.0 - smoothstep(0.28, 0.90, cloudShadowSample) * 0.34 * dayMask;

        // Sunlit warm-white irradiance + deep space blue ambient fill
        vec3 sunLight = vec3(1.30, 1.24, 1.14) * max(0.0, ndl) * dayMask * cloudShadow;
        vec3 twilightWarm = vec3(0.95, 0.38, 0.14) * exp(-pow((ndlGeom + 0.01) * 8.5, 2.0)) * 0.34;
        vec3 lit = dayCol * (vec3(0.032, 0.058, 0.115) + sunLight) + dayCol * twilightWarm;

        // Satin GGX-like solar glint over open water (zero banding/moiré)
        if (water > 0.05 && ndlGeom > -0.02) {
          vec3 H = normalize(L + V);
          float spec = pow(max(0.0, dot(N, H)), 34.0) * 0.48 * max(0.0, ndlGeom);
          lit += vec3(1.0, 0.94, 0.82) * spec * water * cloudShadow;
        }

        // Crisp Rayleigh horizon scatter fading smoothly toward the night limb
        float limb = pow(1.0 - viewCos, 3.3);
        vec3 scatterCol = mix(vec3(0.16, 0.44, 0.92), vec3(0.28, 0.68, 1.0), dayMask);
        lit = mix(lit, scatterCol * (0.28 + 0.82 * dayMask), limb * 0.68);

        // Golden Black Marble city lights on the night hemisphere
        float nightMask = smoothstep(0.05, -0.22, ndlGeom);
        if (nightMask > 0.01) {
          vec3 nl = texture2D(uNightMap, vUv).rgb;
          lit += nl * vec3(2.5, 1.68, 0.82) * nightMask * 1.65 * (0.65 + 0.35 * land);
        }

        gl_FragColor = vec4(pow(clamp(lit, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
      }
    `,
  });
}

/**
 * Dual-response atmospheric cloud deck with crisp sunlight shading and amber twilight edge.
 */
export function createDualCloudMaterial(sunDir: THREE.Vector3): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uCloudsMap: { value: null },
      uSunDir: { value: sunDir.clone().normalize() },
      uHasTextures: { value: 0.0 },
      uOpacity: { value: 0.78 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform sampler2D uCloudsMap;
      uniform vec3 uSunDir;
      uniform float uHasTextures;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      void main() {
        if (uHasTextures < 0.5) discard;
        float c = smoothstep(0.14, 0.86, texture2D(uCloudsMap, vUv).r);
        if (c < 0.01) discard;
        vec3 N = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        float ndl = dot(N, L);
        float day = smoothstep(-0.18, 0.32, ndl);
        float twilight = exp(-pow((ndl + 0.02) * 8.0, 2.0));
        vec3 cloudCol = mix(vec3(0.06, 0.10, 0.22), vec3(0.98, 0.98, 1.0), day);
        cloudCol = mix(cloudCol, vec3(1.0, 0.62, 0.38), twilight * 0.42);
        float rimFade = smoothstep(0.0, 0.22, max(0.0, dot(N, V)));
        gl_FragColor = vec4(cloudCol, c * uOpacity * (0.28 + 0.72 * day) * rimFade);
      }
    `,
  });
}

/**
 * Procedural cratered Moon shader with sharp sunlit terminator and delicate blue Earthshine.
 */
export function createMoonShaderMaterial(sunDir: THREE.Vector3): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMoonMap: { value: null },
      uSunDir: { value: sunDir.clone().normalize() },
      uHasTextures: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMoonMap;
      uniform vec3 uSunDir;
      uniform float uHasTextures;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 N = normalize(vNormal);
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 albedo = uHasTextures > 0.5
          ? pow(max(texture2D(uMoonMap, vUv).rgb, vec3(0.0)), vec3(1.12))
          : vec3(0.68, 0.66, 0.62);
        float ndl = max(0.0, dot(N, L));
        float earthshine = 0.055 * (0.5 + 0.5 * dot(N, V));
        vec3 col = albedo * (vec3(1.22, 1.18, 1.10) * pow(ndl, 0.85) + vec3(0.45, 0.62, 0.95) * earthshine);
        gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
      }
    `,
  });
}

/**
 * Animated banded Gas Giant / Exoplanet shader with zonal eddies, polar darkening,
 * and glowing atmospheric limb scattering.
 */
export function createGasGiantMaterial(
  bandA: string,
  bandB: string,
  bandC: string,
  rimHex: string,
  sunDir: THREE.Vector3,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBandA: { value: new THREE.Color(bandA) },
      uBandB: { value: new THREE.Color(bandB) },
      uBandC: { value: new THREE.Color(bandC) },
      uRim: { value: new THREE.Color(rimHex) },
      uSunDir: { value: sunDir.clone().normalize() },
    },
    vertexShader: `
      varying vec3 vLocalDir;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vLocalDir = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uBandA;
      uniform vec3 uBandB;
      uniform vec3 uBandC;
      uniform vec3 uRim;
      uniform vec3 uSunDir;
      varying vec3 vLocalDir;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      ${NOISE_GLSL}
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        float ndl = dot(N, L);
        float day = smoothstep(-0.22, 0.35, ndl);

        // Zonal jet streams warped by gentle turbulence
        float swirl = fbm(vec3(vLocalDir.x * 3.5 + uTime * 0.04, vLocalDir.y * 8.0, vLocalDir.z * 3.5));
        float lat = vLocalDir.y + (swirl - 0.5) * 0.22;
        float b1 = 0.5 + 0.5 * sin(lat * 18.0 + swirl * 2.2);
        float b2 = 0.5 + 0.5 * cos(lat * 31.0 - swirl * 1.4);
        vec3 col = mix(uBandA, uBandB, smoothstep(0.2, 0.85, b1));
        col = mix(col, uBandC, smoothstep(0.55, 0.95, b2) * 0.55);

        // Polar darkening
        float polar = smoothstep(0.55, 0.98, abs(vLocalDir.y));
        col *= mix(1.0, 0.58, polar);

        vec3 lit = col * (vec3(0.05, 0.09, 0.16) + vec3(1.18, 1.14, 1.06) * max(0.0, ndl) * day);
        float fresnel = pow(1.0 - max(0.0, dot(N, V)), 3.2);
        lit += uRim * fresnel * (0.28 + 0.72 * day);

        gl_FragColor = vec4(pow(clamp(lit, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
      }
    `,
  });
}

/**
 * Translucent gradient-glowing orbital progress pillar material for InstancedMesh
 * with a continuously travelling pulse sweep around the Exam Orbit ring.
 */
export function createOrbitalPillarMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPulseAngle: { value: 0 },
    },
    vertexShader: `
      attribute float aAngle;
      varying float vHeight;
      varying float vAngle;
      varying vec3 vColor;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      void main() {
        vHeight = clamp(position.y + 0.5, 0.0, 1.0);
        vAngle = aAngle;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(0.95, 0.97, 1.0);
        #endif
        vec4 localPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          localPos = instanceMatrix * localPos;
        #endif
        vec4 wp = modelMatrix * localPos;
        vWorldPos = wp.xyz;
        mat3 nMat = mat3(modelMatrix);
        #ifdef USE_INSTANCING
          nMat = nMat * mat3(instanceMatrix);
        #endif
        vNormal = normalize(nMat * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uPulseAngle;
      varying float vHeight;
      varying float vAngle;
      varying vec3 vColor;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 N = normalize(vNormal);
        float edge = pow(1.0 - abs(dot(N, V)), 1.6);

        // Travelling orbital telemetry wave pulse (circular angle distance)
        float diff = mod(vAngle - uPulseAngle + 6.2831853, 6.2831853);
        diff = min(diff, 6.2831853 - diff);
        float sweep = exp(-diff * diff * 5.2);
        float shimmer = 0.90 + 0.14 * sin(uTime * 3.0 + vAngle * 6.0);

        float body = smoothstep(0.0, 0.14, vHeight) * (0.42 + 0.58 * pow(vHeight, 1.35));
        float cap = smoothstep(0.82, 1.0, vHeight) * (0.95 + sweep * 0.65);

        vec3 sweepTint = mix(vColor, vec3(1.0, 0.92, 0.62), sweep * 0.65);
        vec3 col = mix(sweepTint * 0.78, vec3(1.0, 0.98, 0.92), cap * 0.74 + edge * 0.22);
        float alpha = clamp((body * 0.86 + cap * 0.48 + edge * 0.24) * shimmer + sweep * 0.18, 0.0, 1.0);
        gl_FragColor = vec4(col * (1.02 + cap * 0.62 + sweep * 0.45), alpha);
      }
    `,
  });
}

/**
 * Luminous celestial orbital lane shader featuring a crisp baseline track
 * and a bright comet-wake trail sweeping continuously behind the orbiting body.
 */
export function createCelestialLaneMaterial(
  baseHex: number,
  wakeHex: number,
  baseOpacity = 0.28,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uBaseColor: { value: new THREE.Color(baseHex) },
      uWakeColor: { value: new THREE.Color(wakeHex) },
      uHeadAngle: { value: 0 },
      uBaseOpacity: { value: baseOpacity },
    },
    vertexShader: `
      attribute float aAngle;
      varying float vAngle;
      void main() {
        vAngle = aAngle;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uBaseColor;
      uniform vec3 uWakeColor;
      uniform float uHeadAngle;
      uniform float uBaseOpacity;
      varying float vAngle;
      void main() {
        // Distance trailing behind uHeadAngle along positive angular motion
        float behind = mod(uHeadAngle - vAngle + 6.2831853, 6.2831853);
        float wake = exp(-behind * 1.95) * step(behind, 3.6);
        float head = exp(-behind * behind * 40.0);
        vec3 col = mix(uBaseColor, uWakeColor, clamp(wake * 1.2 + head, 0.0, 1.0));
        float alpha = clamp(uBaseOpacity + wake * 0.68 + head * 0.45, 0.0, 1.0);
        gl_FragColor = vec4(col * (1.0 + wake * 0.65), alpha);
      }
    `,
  });
}

/**
 * Delicate animated magnetic solar prominence arc shader (plasma loops on star limbs).
 */
export function createSolarProminenceMaterial(colorHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float along = sin(vUv.x * 3.1415926);
        float flow = 0.6 + 0.4 * sin(vUv.x * 16.0 - uTime * 3.4);
        float core = exp(-pow((vUv.y - 0.5) * 4.2, 2.0));
        float alpha = pow(along, 1.4) * core * flow * 0.72;
        vec3 col = mix(uColor, vec3(1.0, 0.96, 0.85), core * 0.45);
        gl_FragColor = vec4(col * 1.35, alpha);
      }
    `,
  });
}

