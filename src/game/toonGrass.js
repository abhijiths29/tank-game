import * as THREE from "three";

/**
 * Three.js port of Toon Grass (Free) by Francisco Cidade | fcidade.itch.io (CC0).
 * Extended with:
 * - Baked 16-bit terrain height + meadow exclusion DataTexture (works on all WebGL devices)
 * - Real-time persistent tank bending & flattening trail map (~4.5s recovery)
 * - Exact visibility parameters from toon_grass.gd (radius, fadeWidth, spacing, segments, taper)
 * - Exact colors & look from looks/meadow_grass.tres
 */

const HEIGHT_MIN = -12;
const HEIGHT_MAX = 48;
const HEIGHT_SPAN = HEIGHT_MAX - HEIGHT_MIN;

function bladeWidthAt(t, taper) {
  return Math.pow(Math.max(0, Math.min(1 - t, 1)), Math.max(taper, 0.01));
}

/**
 * Builds a compact 3-blade upright grass tuft cluster (3× denser visual carpet per instance!)
 * with crisp pointed tips matching the user's reference meadow look.
 */
function createBladeGeometry(segments = 2, taper = 0.85) {
  const seg = Math.max(1, segments);
  const verts = [];
  const uvs = [];
  const normals = [];
  const indices = [];

  // 3 blades fanned naturally inside one small tuft (center tall upright, two flanking angled slightly)
  const tuftBlades = [
    { ox: 0.0, oz: 0.0, rot: 0.0, hScale: 1.0, wScale: 1.0, tilt: 0.04 },
    { ox: -0.13, oz: 0.08, rot: 1.15, hScale: 0.86, wScale: 0.92, tilt: 0.12 },
    { ox: 0.12, oz: -0.09, rot: 2.3, hScale: 0.92, wScale: 0.92, tilt: 0.1 },
  ];

  let baseVert = 0;
  for (const b of tuftBlades) {
    const cr = Math.cos(b.rot);
    const sr = Math.sin(b.rot);
    for (let i = 0; i < seg; i++) {
      const t = i / seg;
      const w = bladeWidthAt(t, taper) * 0.5 * b.wScale;
      const y = t * b.hScale;
      const lean = t * t * b.tilt;
      // Left and right vertex rotated around Y in local tuft space
      const lx = -w;
      const rx = w;
      verts.push(
        b.ox + lx * cr - lean * sr, y, b.oz + lx * sr + lean * cr,
        b.ox + rx * cr - lean * sr, y, b.oz + rx * sr + lean * cr
      );
      uvs.push(0, t, 1, t);
      normals.push(-sr, 0.25, cr, -sr, 0.25, cr);
    }
    // Sharp tip vertex
    const tipLean = b.tilt;
    verts.push(b.ox - tipLean * sr, b.hScale, b.oz + tipLean * cr);
    uvs.push(0.5, 1);
    normals.push(-sr, 0.25, cr);

    for (let i = 0; i < seg - 1; i++) {
      const a = baseVert + i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const last = baseVert + (seg - 1) * 2;
    indices.push(last, last + 2, last + 1);
    baseVert += seg * 2 + 1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Exact port of GrassMath.disc_roots(radius, spacing).
 */
function createDiscRoots(radius, spacing) {
  const roots = [];
  const n = Math.ceil(radius / spacing);
  const r2 = radius * radius;
  for (let i = -n; i <= n; i++) {
    for (let j = -n; j <= n; j++) {
      const x = i * spacing;
      const z = j * spacing;
      if (x * x + z * z <= r2) roots.push(x, z);
    }
  }
  return new Float32Array(roots);
}

/**
 * Bakes terrain height H(x, z) and meadow density mask (0..1) into a single
 * RGBA UnsignedByteType DataTexture covering [-halfExtent, +halfExtent].
 */
function createTerrainHeightMaskTexture(heightFn, maskFn, halfExtent, size = 512) {
  const data = new Uint8Array(size * size * 4);
  const span = halfExtent * 2;
  for (let iz = 0; iz < size; iz++) {
    const z = (iz / (size - 1)) * span - halfExtent;
    for (let ix = 0; ix < size; ix++) {
      const x = (ix / (size - 1)) * span - halfExtent;
      const h = heightFn(x, z);
      const norm = Math.max(0, Math.min(1, (h - HEIGHT_MIN) / HEIGHT_SPAN));
      const h16 = Math.round(norm * 65535);
      const hi = (h16 >> 8) & 255;
      const lo = h16 & 255;
      const mask = Math.max(0, Math.min(1, maskFn(x, z)));
      const idx = (iz * size + ix) * 4;
      data[idx] = hi;
      data[idx + 1] = lo;
      data[idx + 2] = Math.round(mask * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a GPU-powered Toon Grass field following a target smoothly in whole grid cells,
 * with persistent tank bending & flattening trails that stay pressed for several seconds.
 */
export function createToonGrassField({
  heightFn,
  maskFn,
  worldHalf = 450,
  fog,
  // Visibility & layout parameters (matching toon_grass.gd)
  radius = 36,
  innerRadius = 0,
  innerFadeWidth = 14,
  fadeWidth = 8,
  spacing = 0.42,
  segments = 3,
  taper = 0.7,
  // Blade & field look (tuned for full, dense meadow carpet matching meadow_grass.tres)
  bladeHeight = 0.92,
  heightVariation = 0.42,
  bladeWidth = 0.25,
  bladeCurve = 0.35,
  faceCamera = 0.52,
  density = 1.0,
  patchiness = 0.14,
  patchScale = 0.08,
  jitter = 1.0,
  // Persistence / trail parameters
  trailSize = 128,
  trailWorldSpan = 72,
  recoverySeconds = 4.5,
  enableTrail = true,
}) {
  const heightTex = createTerrainHeightMaskTexture(
    heightFn,
    maskFn,
    worldHalf,
    worldHalf > 200 ? 768 : 256
  );
  // NearestFilter keeps the 16-bit hi/lo bytes uncorrupted across slopes;
  // the vertex shader performs exact bilinear interpolation after decoding.
  heightTex.minFilter = THREE.NearestFilter;
  heightTex.magFilter = THREE.NearestFilter;

  // Trail map buffer: R,G = bend direction (128 = 0), B = flatten strength (0..255)
  const trailBuf = new Float32Array(trailSize * trailSize * 3); // float state for smooth decay
  const trailBytes = new Uint8Array(trailSize * trailSize * 4);
  for (let i = 0; i < trailSize * trailSize; i++) {
    trailBytes[i * 4] = 128;
    trailBytes[i * 4 + 1] = 128;
    trailBytes[i * 4 + 2] = 0;
    trailBytes[i * 4 + 3] = 255;
  }
  const trailTex = new THREE.DataTexture(trailBytes, trailSize, trailSize, THREE.RGBAFormat);
  trailTex.wrapS = trailTex.wrapT = THREE.ClampToEdgeWrapping;
  trailTex.minFilter = THREE.LinearFilter;
  trailTex.magFilter = THREE.LinearFilter;
  trailTex.needsUpdate = true;

  let trailCenterX = 0;
  let trailCenterZ = 0;
  let trailDirty = false;
  let trailHasActive = false;

  // One blade strip InstancedBufferGeometry + instanced root offsets (1 single draw call!)
  const baseBlade = createBladeGeometry(segments, taper);
  const bladeGeo = new THREE.InstancedBufferGeometry();
  bladeGeo.setAttribute("position", baseBlade.getAttribute("position"));
  bladeGeo.setAttribute("normal", baseBlade.getAttribute("normal"));
  bladeGeo.setAttribute("uv", baseBlade.getAttribute("uv"));
  bladeGeo.setIndex(baseBlade.getIndex());
  const roots = createDiscRoots(radius + spacing, spacing);
  const count = roots.length / 2;
  bladeGeo.setAttribute("aRoot", new THREE.InstancedBufferAttribute(roots, 2));
  bladeGeo.instanceCount = count;
  baseBlade.dispose();

  // Large bounding sphere so Three.js never prematurely frustum-culls the dynamic field
  bladeGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 8, 0), radius + 30);

  const uniforms = {
    uTime: { value: 0 },
    uFieldCenter: { value: new THREE.Vector2(0, 0) },
    uGridOrigin: { value: new THREE.Vector2(0, 0) },
    uGridCell: { value: new THREE.Vector2(0, 0) },
    uSpacing: { value: spacing },
    uRadiusOuter: { value: radius },
    uInnerRadius: { value: innerRadius },
    uInnerFadeWidth: { value: innerFadeWidth },
    uFadeWidth: { value: fadeWidth },
    // Terrain height + mask texture
    uHeightMap: { value: heightTex },
    uHeightMapSize: { value: worldHalf > 200 ? 768.0 : 256.0 },
    uWorldHalf: { value: worldHalf },
    uHeightMin: { value: HEIGHT_MIN },
    uHeightSpan: { value: HEIGHT_SPAN },
    // Interactive bending trail texture
    uTrailMap: { value: trailTex },
    uTrailCenter: { value: new THREE.Vector2(0, 0) },
    uTrailSpan: { value: trailWorldSpan },
    // Blade & field uniforms (exact names/defaults from toon_grass.gdshader)
    uBladeHeight: { value: bladeHeight },
    uHeightVariation: { value: heightVariation },
    uBladeWidth: { value: bladeWidth },
    uBladeCurve: { value: bladeCurve },
    uFaceCamera: { value: faceCamera },
    uDensity: { value: density },
    uPatchiness: { value: patchiness },
    uPatchScale: { value: patchScale },
    uJitter: { value: jitter },
    // Colors matched to the bright upright sunny meadow reference image
    uBaseColor: { value: new THREE.Color(0.2, 0.42, 0.19) },
    uTipColor: { value: new THREE.Color(0.7, 0.88, 0.37) },
    uPatchColor: { value: new THREE.Color(0.84, 0.92, 0.46) },
    uPatchColorAlpha: { value: 0.4 },
    uPatchColorScale: { value: 0.045 },
    uShadowColor: { value: new THREE.Color(0.5, 0.65, 0.72) },
    uGustColor: { value: new THREE.Color(0.88, 0.96, 0.58) },
    uGradientPower: { value: 1.05 },
    uRootShade: { value: 0.42 },
    uColorVariation: { value: 0.28 },
    // Smooth, flicker-free painted toon shading (all blades shade cohesively as one meadow surface)
    uBands: { value: 2.0 },
    uBandSoftness: { value: 0.85 },
    uLightWrap: { value: 0.5 },
    uNormalUp: { value: 0.94 },
    uTranslucency: { value: 0.3 },
    uTranslucencyColor: { value: new THREE.Color(1.0, 0.96, 0.58) },
    uTipHighlight: { value: 0.16 },
    uSunDir: { value: new THREE.Vector3(0.64, 0.61, 0.47).normalize() },
    uLightColor: { value: new THREE.Color(1.0, 1.0, 1.0) },
    uLightIntensity: { value: 1.18 },
    // Gentle upright wind sway so blades stand tall and spiky like the reference
    uWindDir: { value: new THREE.Vector2(Math.cos(30 * Math.PI / 180), Math.sin(30 * Math.PI / 180)) },
    uWindStrength: { value: 0.08 },
    uGustStrength: { value: 0.22 },
    uGustScale: { value: 0.06 },
    uGustSpeed: { value: 3.6 },
    uGustTint: { value: 0.38 },
    uSway: { value: 0.045 },
    uSwaySpeed: { value: 1.1 },
    // Fog
    uFogColor: { value: fog ? fog.color.clone() : new THREE.Color(0xb8ccda) },
    uFogNear: { value: fog ? fog.near : 150 },
    uFogFar: { value: fog ? fog.far : 520 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: `
      precision highp float;
      attribute vec2 aRoot;

      uniform float uTime;
      uniform vec2 uFieldCenter;
      uniform vec2 uGridOrigin;
      uniform vec2 uGridCell;
      uniform float uSpacing;
      uniform float uRadiusOuter;
      uniform float uInnerRadius;
      uniform float uInnerFadeWidth;
      uniform float uFadeWidth;

      uniform sampler2D uHeightMap;
      uniform float uHeightMapSize;
      uniform float uWorldHalf;
      uniform float uHeightMin;
      uniform float uHeightSpan;

      uniform sampler2D uTrailMap;
      uniform vec2 uTrailCenter;
      uniform float uTrailSpan;

      uniform float uBladeHeight;
      uniform float uHeightVariation;
      uniform float uBladeWidth;
      uniform float uBladeCurve;
      uniform float uFaceCamera;
      uniform float uDensity;
      uniform float uPatchiness;
      uniform float uPatchScale;
      uniform float uJitter;

      uniform vec3 uBaseColor;
      uniform vec3 uTipColor;
      uniform vec3 uPatchColor;
      uniform float uPatchColorAlpha;
      uniform float uPatchColorScale;
      uniform vec3 uGustColor;
      uniform float uGradientPower;
      uniform float uRootShade;
      uniform float uColorVariation;
      uniform float uNormalUp;

      uniform vec2 uWindDir;
      uniform float uWindStrength;
      uniform float uGustStrength;
      uniform float uGustScale;
      uniform float uGustSpeed;
      uniform float uGustTint;
      uniform float uSway;
      uniform float uSwaySpeed;

      varying vec3 vColor;
      varying vec3 vNormalDir;
      varying float vTip;
      varying float vFogDepth;
      varying vec3 vWorldPos;

      const float TAU = 6.28318530718;

      // Exact helpers from toon_lib.gdshaderinc (CC0)
      float tg_hash12(vec2 p) {
        vec3 q = fract(vec3(p.xyx + vec3(37.13, 91.71, 37.13)) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }

      float tg_noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = tg_hash12(i);
        float b = tg_hash12(i + vec2(1.0, 0.0));
        float c = tg_hash12(i + vec2(0.0, 1.0));
        float d = tg_hash12(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float appear(float x, float r) {
        return clamp((x - r * 0.88) / 0.12, 0.0, 1.0);
      }

      void main() {
        float t = uv.y;
        // Exact integer cell index (uGridCell + local offset) eliminates float-boundary hash flicker while driving
        vec2 originXZ = uGridOrigin + aRoot;
        vec2 cell = uGridCell + floor(aRoot / max(uSpacing, 0.001) + 0.5);

        float h1 = tg_hash12(cell + 0.37);
        float h2 = tg_hash12(cell + 11.31);
        float h3 = tg_hash12(cell + 23.17);
        float h4 = tg_hash12(cell + 41.73);
        float h5 = tg_hash12(cell + 57.11);
        float h6 = tg_hash12(cell + 73.97);

        vec2 root = originXZ + (vec2(h1, h2) - 0.5) * uSpacing * uJitter;

        // Sample baked 16-bit terrain height + meadow mask with exact bilinear decode
        // so grass blades sit flush on every small hill slope with zero byte-wrap dips.
        vec2 hmUv = (root + uWorldHalf) / (uWorldHalf * 2.0);
        float insideMap = step(0.002, hmUv.x) * step(hmUv.x, 0.998) * step(0.002, hmUv.y) * step(hmUv.y, 0.998);
        vec2 cuv = clamp(hmUv, 0.0, 1.0);
        float invS = 1.0 / uHeightMapSize;
        vec2 fc = cuv * (uHeightMapSize - 1.0);
        vec2 i0 = floor(fc);
        vec2 ff = fc - i0;
        vec2 uv00 = (i0 + 0.5) * invS;
        vec2 uv10 = uv00 + vec2(invS, 0.0);
        vec2 uv01 = uv00 + vec2(0.0, invS);
        vec2 uv11 = uv00 + vec2(invS, invS);
        vec4 t00 = texture2D(uHeightMap, clamp(uv00, 0.0, 1.0));
        vec4 t10 = texture2D(uHeightMap, clamp(uv10, 0.0, 1.0));
        vec4 t01 = texture2D(uHeightMap, clamp(uv01, 0.0, 1.0));
        vec4 t11 = texture2D(uHeightMap, clamp(uv11, 0.0, 1.0));
        float h00 = (t00.r * 255.0 * 256.0 + t00.g * 255.0) / 65535.0;
        float h10 = (t10.r * 255.0 * 256.0 + t10.g * 255.0) / 65535.0;
        float h01 = (t01.r * 255.0 * 256.0 + t01.g * 255.0) / 65535.0;
        float h11 = (t11.r * 255.0 * 256.0 + t11.g * 255.0) / 65535.0;
        float hNorm = mix(mix(h00, h10, ff.x), mix(h01, h11, ff.x), ff.y);
        float ground = uHeightMin + hNorm * uHeightSpan;
        float mask = mix(mix(t00.b, t10.b, ff.x), mix(t01.b, t11.b, ff.x), ff.y) * insideMap;

        float keep = uDensity * mask * mix(1.0, smoothstep(0.3, 0.7, tg_noise(root * uPatchScale)), uPatchiness);
        float dist = length(root - uFieldCenter);
        float edge = 1.0 - smoothstep(uRadiusOuter - uFadeWidth, uRadiusOuter, dist);
        float innerEdge = uInnerRadius > 0.0
          ? smoothstep(uInnerRadius, uInnerRadius + uInnerFadeWidth, dist)
          : 1.0;
        float grow = appear(keep, h3) * appear(edge, h6) * appear(innerEdge, h6);

        if (grow <= 0.001) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        // Sample interactive bending/flattening trail map
        vec2 tUv = (root - uTrailCenter) / uTrailSpan + 0.5;
        float inTrail = step(0.0, tUv.x) * step(tUv.x, 1.0) * step(0.0, tUv.y) * step(tUv.y, 1.0);
        vec4 tr = texture2D(uTrailMap, clamp(tUv, 0.0, 1.0));
        float flatten = tr.b * inTrail;
        vec2 trailDir = (tr.rg * 2.0 - 1.0);
        float trailLen = length(trailDir);
        trailDir = trailLen > 0.01 ? trailDir / trailLen : vec2(0.0);

        // Keep blades noticeably shorter and hug the soil tightly when driven over
        float height = uBladeHeight * mix(1.0 - uHeightVariation, 1.0 + uHeightVariation, h4) * grow * mix(1.0, 0.58, flatten);
        float width = uBladeWidth * mix(0.75, 1.25, h5) * grow;

        float turn = h1 * TAU + h2 * 3.0;
        vec2 side = vec2(cos(turn), sin(turn));
        vec2 toCam = normalize(cameraPosition.xz - root + vec2(0.0001));
        vec2 camSide = vec2(-toCam.y, toCam.x);
        camSide *= dot(camSide, side) < 0.0 ? -1.0 : 1.0;
        side = normalize(mix(side, camSide, uFaceCamera) + vec2(0.0001));
        vec2 facing = vec2(side.y, -side.x) * (h6 < 0.5 ? 1.0 : -1.0);

        float gust = smoothstep(0.35, 0.85, tg_noise((root - uWindDir * uTime * uGustSpeed) * uGustScale));
        float wave = sin(uTime * uSwaySpeed * TAU + h5 * TAU + dot(root, uWindDir) * 0.7);
        vec2 curve = facing * uBladeCurve * mix(0.6, 1.4, h2);
        vec2 blow = uWindDir * (uWindStrength + gust * uGustStrength);
        vec2 swayVec = (uWindDir * 0.6 + side * 0.4) * uSway * wave * (1.0 - flatten * 0.85);
        vec2 pressVec = trailDir * flatten * 1.65;
        vec2 lean = mix(curve + blow + swayVec, pressVec, flatten * 0.82) + pressVec * 0.35;

        // Constant-length arc bending from toon_grass.gdshader (flattened grass bends right to the ground!)
        float angle = min(length(lean), mix(1.42, 1.54, flatten));
        vec2 dir = angle > 0.0001 ? lean / length(lean) : facing;
        float a = angle * t;
        float along = angle > 0.001 ? height * (1.0 - cos(a)) / angle : 0.0;
        float up = angle > 0.001 ? height * sin(a) / angle : height * t;
        // Slight vertical push-down under tank treads so pressed grass hugs the soil cleanly
        up *= mix(1.0, 0.14, flatten);

        vec3 side3 = vec3(side.x, 0.0, side.y);
        vec3 fwd3 = vec3(-side.y, 0.0, side.x);
        float tuftScale = max(width, 0.001) * 1.55;
        vec3 world = vec3(root.x, ground - 0.03, root.y) + vec3(dir.x, 0.0, dir.y) * along;
        world += vec3(0.0, up, 0.0) + side3 * (position.x * tuftScale) + fwd3 * (position.z * tuftScale);

        // Safe world-up-biased normal (guards against zero-length cross product NaN flicker when blades bend flat)
        vec3 tangent = vec3(dir.x * sin(a), cos(a), dir.y * sin(a));
        vec3 rawN = cross(side3, tangent);
        float rawLen = length(rawN);
        vec3 bladeN = rawLen > 0.001 ? rawN / rawLen : vec3(0.0, 1.0, 0.0);
        bladeN.y = abs(bladeN.y);
        vNormalDir = normalize(mix(bladeN, vec3(0.0, 1.0, 0.0), uNormalUp));

        float tint = smoothstep(0.35, 0.75, tg_noise(root * uPatchColorScale + 7.0)) * uPatchColorAlpha;
        vec3 tipCol = mix(uTipColor, uPatchColor, tint);
        vec3 c = mix(uBaseColor, tipCol, pow(t, uGradientPower));
        c *= 1.0 + (h4 - 0.5) * uColorVariation;
        c = mix(c, uGustColor, gust * uGustTint * t * (1.0 - flatten * 0.6));
        c *= mix(1.0 - uRootShade, 1.0, smoothstep(0.0, 0.45, t));
        // Slightly darken trampled grass in the tank track path
        c *= mix(1.0, 0.76, flatten * (1.0 - 0.35 * t));

        vColor = c;
        vTip = t;
        vWorldPos = world;

        vec4 mvPosition = viewMatrix * vec4(world, 1.0);
        vFogDepth = -mvPosition.z;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      precision highp float;

      uniform vec3 uShadowColor;
      uniform float uBands;
      uniform float uBandSoftness;
      uniform float uLightWrap;
      uniform float uTranslucency;
      uniform vec3 uTranslucencyColor;
      uniform float uTipHighlight;
      uniform vec3 uSunDir;
      uniform vec3 uLightColor;
      uniform float uLightIntensity;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;

      varying vec3 vColor;
      varying vec3 vNormalDir;
      varying float vTip;
      varying float vFogDepth;
      varying vec3 vWorldPos;

      float tg_bands(float d, float n, float soft) {
        float f = d * n;
        return clamp((floor(f) + smoothstep(0.0, max(soft, 0.001), fract(f))) / n, 0.0, 1.0);
      }

      void main() {
        vec3 N = normalize(vNormalDir);
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Smooth wrap + soft bands eliminate hard lighting-edge flicker while driving or swaying
        float facing = (dot(N, L) + uLightWrap) / (1.0 + uLightWrap);
        float d = clamp(facing, 0.0, 1.0);
        float band = mix(d, tg_bands(d, uBands, uBandSoftness), 0.35);

        vec3 shade = vColor * uShadowColor;
        vec3 lit = vColor * mix(uShadowColor, vec3(1.0), band);
        vec3 lightTint = mix(vec3(1.0), uLightColor, 0.78);
        vec3 col = mix(shade, lit, 0.92) * lightTint * max(0.32, uLightIntensity * 0.92);

        // Replace hard step(0.5, d) with smoothstep to stop tip highlight strobing
        col += uTipHighlight * vTip * vTip * smoothstep(0.32, 0.82, d) * vColor * lightTint * 0.52;
        float behind = pow(clamp(dot(-V, L), 0.0, 1.0), 3.0);
        col += uTranslucencyColor * uLightColor * behind * uTranslucency * vTip * 0.45;

        float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
        col = mix(col, uFogColor, fogFactor);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(bladeGeo, material);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;

  // Stamp a soft circular outward-bend depression into the trail buffer
  const stampCircle = (wx, wz, stampRadius, strength = 1.0, dirBiasX = 0, dirBiasZ = 0) => {
    const cellSize = trailWorldSpan / trailSize;
    const fx = ((wx - trailCenterX) / trailWorldSpan + 0.5) * trailSize;
    const fz = ((wz - trailCenterZ) / trailWorldSpan + 0.5) * trailSize;
    const rCells = Math.ceil(stampRadius / cellSize);
    const iMin = Math.max(0, Math.floor(fx - rCells));
    const iMax = Math.min(trailSize - 1, Math.ceil(fx + rCells));
    const jMin = Math.max(0, Math.floor(fz - rCells));
    const jMax = Math.min(trailSize - 1, Math.ceil(fz + rCells));

    for (let j = jMin; j <= jMax; j++) {
      for (let i = iMin; i <= iMax; i++) {
        const dx = (i + 0.5 - fx) * cellSize;
        const dz = (j + 0.5 - fz) * cellSize;
        const d = Math.hypot(dx, dz);
        if (d >= stampRadius) continue;
        const falloff = 1 - d / stampRadius;
        const amt = Math.min(1, falloff * falloff * 1.45) * strength;
        const idx = (j * trailSize + i) * 3;
        if (amt <= trailBuf[idx + 2] && amt < 0.15) continue;

        let bx = d > 0.05 ? dx / d : dirBiasX;
        let bz = d > 0.05 ? dz / d : dirBiasZ;
        if (dirBiasX || dirBiasZ) {
          bx = bx * 0.65 + dirBiasX * 0.35;
          bz = bz * 0.65 + dirBiasZ * 0.35;
          const bl = Math.hypot(bx, bz) || 1;
          bx /= bl;
          bz /= bl;
        }
        trailBuf[idx] = bx;
        trailBuf[idx + 1] = bz;
        trailBuf[idx + 2] = Math.max(trailBuf[idx + 2], Math.min(1, amt));
        trailDirty = true;
        trailHasActive = true;
      }
    }
  };

  // Shift the world-anchored trail buffer when the player moves so pressed tracks stay put on the ground
  const recenterTrail = (targetX, targetZ) => {
    const cellSize = trailWorldSpan / trailSize;
    const shiftX = Math.round((targetX - trailCenterX) / cellSize);
    const shiftZ = Math.round((targetZ - trailCenterZ) / cellSize);
    if (Math.abs(shiftX) < 1 && Math.abs(shiftZ) < 1) return;

    trailCenterX += shiftX * cellSize;
    trailCenterZ += shiftZ * cellSize;
    uniforms.uTrailCenter.value.set(trailCenterX, trailCenterZ);

    if (!trailHasActive) return;

    const next = new Float32Array(trailBuf.length);
    for (let j = 0; j < trailSize; j++) {
      const sj = j + shiftZ;
      if (sj < 0 || sj >= trailSize) continue;
      for (let i = 0; i < trailSize; i++) {
        const si = i + shiftX;
        if (si < 0 || si >= trailSize) continue;
        const src = (sj * trailSize + si) * 3;
        const dst = (j * trailSize + i) * 3;
        next[dst] = trailBuf[src];
        next[dst + 1] = trailBuf[src + 1];
        next[dst + 2] = trailBuf[src + 2];
      }
    }
    trailBuf.set(next);
    trailDirty = true;
  };

  const update = (dt, timeSec, focusX, focusZ, crushers = []) => {
    uniforms.uTime.value = timeSec;
    // Snap grid origin precisely to integer cell steps
    const cellX = Math.round(focusX / spacing);
    const cellZ = Math.round(focusZ / spacing);
    uniforms.uGridCell.value.set(cellX, cellZ);
    uniforms.uGridOrigin.value.set(cellX * spacing, cellZ * spacing);
    uniforms.uFieldCenter.value.set(focusX, focusZ);

    if (!enableTrail) return;

    recenterTrail(focusX, focusZ);

    // Smooth recovery: stays pressed down for ~4–5 seconds then gently springs back up
    if (trailHasActive && dt > 0) {
      const decay = Math.exp(-dt / recoverySeconds);
      let anyLeft = false;
      for (let k = 0; k < trailSize * trailSize; k++) {
        const idx = k * 3;
        if (trailBuf[idx + 2] > 0.008) {
          const nv = trailBuf[idx + 2] * decay;
          trailBuf[idx + 2] = nv > 0.01 ? nv : 0;
          if (trailBuf[idx + 2] > 0) anyLeft = true;
          trailDirty = true;
        }
      }
      trailHasActive = anyLeft;
    }

    // Stamp player & nearby enemy tanks (hull + twin tracks)
    for (const c of crushers) {
      if (!c) continue;
      const sx = Math.sin(c.a || 0);
      const cz = Math.cos(c.a || 0);
      const rx = cz;
      const rz = -sx;
      // Scale grass-folding footprint strictly to THIS tank's real measured width (hx) & length (hz)
      const hx = c.hx || 1.7;
      const hz = c.hz || 2.2;
      const bellyR = Math.max(0.55, hx * 0.56);
      const trackSide = hx * 0.72;
      const trackR = Math.max(0.42, hx * 0.36);
      const trackFore = hz * 0.48;
      stampCircle(c.x, c.z, bellyR, 1.0, sx * 0.25, cz * 0.25);
      // Left & right tread tracks strictly beneath THIS tank's actual treads
      stampCircle(c.x + rx * trackSide + sx * trackFore, c.z + rz * trackSide + cz * trackFore, trackR, 1.0, rx, rz);
      stampCircle(c.x - rx * trackSide + sx * trackFore, c.z - rz * trackSide + cz * trackFore, trackR, 1.0, -rx, -rz);
      stampCircle(c.x + rx * trackSide - sx * trackFore, c.z + rz * trackSide - cz * trackFore, trackR, 1.0, rx, rz);
      stampCircle(c.x - rx * trackSide - sx * trackFore, c.z - rz * trackSide - cz * trackFore, trackR, 1.0, -rx, -rz);
    }

    if (trailDirty) {
      for (let k = 0; k < trailSize * trailSize; k++) {
        const s = k * 3;
        const d = k * 4;
        trailBytes[d] = Math.max(0, Math.min(255, Math.round(128 + trailBuf[s] * 127)));
        trailBytes[d + 1] = Math.max(0, Math.min(255, Math.round(128 + trailBuf[s + 1] * 127)));
        trailBytes[d + 2] = Math.max(0, Math.min(255, Math.round(trailBuf[s + 2] * 255)));
      }
      trailTex.needsUpdate = true;
      trailDirty = false;
    }
  };

  const syncFog = (currentFog, lightIntensity = 1.15, lightColor = null, sunDir = null) => {
    uniforms.uFogColor.value.copy(currentFog.color);
    uniforms.uFogNear.value = currentFog.near;
    uniforms.uFogFar.value = currentFog.far;
    uniforms.uLightIntensity.value = lightIntensity;
    if (lightColor) uniforms.uLightColor.value.copy(lightColor);
    if (sunDir) uniforms.uSunDir.value.copy(sunDir);
  };

  const dispose = () => {
    bladeGeo.dispose();
    material.dispose();
    heightTex.dispose();
    trailTex.dispose();
  };

  return { mesh, uniforms, bladeCount: count, update, syncFog, dispose };
}
