import * as THREE from "three";

// Exact SphereX Stylized Water "Lake" preset (water_lake.tres + water_core.gdshaderinc)
// MIT license — ported directly from Godot 4 to Three.js GLSL.
export const LAKE_CONFIG = {
  waveScale: 0.3,
  waveSpeed: 1.0,
  waves: [
    new THREE.Vector4(1.0, 0.35, 0.22, 14.0),  // wave_a
    new THREE.Vector4(-0.4, 1.0, 0.18, 9.0),   // wave_b
    new THREE.Vector4(0.7, -0.8, 0.12, 5.5),   // wave_c
    new THREE.Vector4(-0.9, -0.3, 0.08, 3.2),  // wave_d
  ],
  shallowColor: new THREE.Color(0.3, 0.64, 0.5),
  deepColor: new THREE.Color(0.01, 0.09, 0.13),
  rimColor: new THREE.Color(0.85, 0.95, 0.9),
  depthFade: 3.0,
  clarity: 0.6,
  rimStrength: 0.3,
  foamDistance: 0.7,
  causticStrength: 0.9,
  reflection: 0.65,
};

/**
 * Exact CPU mirror of gerstner() from water_core.gdshaderinc / WaterBody.sample_wave()
 * so floating or wading tanks sample the exact same surface height & motion.
 */
export function sampleLakeWaveHeight(wx, wz, timeSec) {
  const t = timeSec * LAKE_CONFIG.waveSpeed;
  let y = 0;
  for (const w of LAKE_CONFIG.waves) {
    const len = Math.hypot(w.x, w.y) || 1;
    const dx = w.x / len;
    const dz = w.y / len;
    const steep = w.z;
    const wl = Math.max(w.w, 0.01);
    const k = (Math.PI * 2) / wl;
    const c = Math.sqrt(9.8 / k);
    const f = k * (dx * wx + dz * wz - c * t);
    const a = (steep / k) * LAKE_CONFIG.waveScale;
    y += a * Math.sin(f);
  }
  return y;
}

/**
 * Creates the SphereX Lake low-poly Gerstner water ShaderMaterial for the river mesh.
 * Keeps tank ripple rings (`rip[32]`) and dynamic weather lighting (`uSunDir`, `uSunColor`, `uSkyColor`).
 */
export function createSphereXLakeMaterial(ripArray) {
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uWaveScale: { value: LAKE_CONFIG.waveScale },
      uWaveSpeed: { value: LAKE_CONFIG.waveSpeed },
      uWaveA: { value: LAKE_CONFIG.waves[0] },
      uWaveB: { value: LAKE_CONFIG.waves[1] },
      uWaveC: { value: LAKE_CONFIG.waves[2] },
      uWaveD: { value: LAKE_CONFIG.waves[3] },
      uShallowColor: { value: LAKE_CONFIG.shallowColor.clone() },
      uDeepColor: { value: LAKE_CONFIG.deepColor.clone() },
      uRimColor: { value: LAKE_CONFIG.rimColor.clone() },
      uSunDir: { value: new THREE.Vector3(0.64, 0.61, 0.47).normalize() },
      uSunColor: { value: new THREE.Color(1.0, 0.92, 0.76) },
      uSkyColor: { value: new THREE.Color(0.62, 0.78, 0.93) },
      rip: { value: ripArray },
    },
  ]);

  return new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    transparent: true,
    side: THREE.DoubleSide,
    extensions: { derivatives: true },
    vertexShader: /* glsl */ `
      uniform float uTime, uWaveScale, uWaveSpeed;
      uniform vec4 uWaveA, uWaveB, uWaveC, uWaveD;
      attribute float depth;
      varying float vD;
      varying vec3 vW;
      varying vec3 vN;
      varying float vCrest;
      #include <fog_pars_vertex>

      void gerstner(vec4 w, vec2 pos, float t, inout vec3 disp, inout vec3 tangent, inout vec3 binormal) {
        float steep = w.z;
        float wl = max(w.w, 0.01);
        vec2 d = normalize(w.xy + vec2(1e-5, 0.0));
        float k = 6.28318 / wl;
        float c = sqrt(9.8 / k);
        float f = k * (dot(d, pos) - c * t);
        float a = steep / k * uWaveScale;
        float s = sin(f);
        float co = cos(f);
        float sk = steep * uWaveScale;
        disp += vec3(d.x * a * co, a * s, d.y * a * co);
        tangent += vec3(-d.x * d.x * sk * s, d.x * sk * co, -d.x * d.y * sk * s);
        binormal += vec3(-d.x * d.y * sk * s, d.y * sk * co, -d.y * d.y * sk * s);
      }

      void main() {
        vD = depth;
        vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
        float bankFade = smoothstep(0.0, 0.65, depth);
        float t = uTime * uWaveSpeed;

        vec3 disp = vec3(0.0);
        vec3 tangent = vec3(1.0, 0.0, 0.0);
        vec3 binormal = vec3(0.0, 1.0, 0.0);
        // Correct binormal base for XZ plane
        binormal = vec3(0.0, 0.0, 1.0);
        gerstner(uWaveA, wp.xz, t, disp, tangent, binormal);
        gerstner(uWaveB, wp.xz, t, disp, tangent, binormal);
        gerstner(uWaveC, wp.xz, t, disp, tangent, binormal);
        gerstner(uWaveD, wp.xz, t, disp, tangent, binormal);

        wp += disp * bankFade;
        vW = wp;
        vN = normalize(cross(binormal, tangent));
        vCrest = disp.y * bankFade;

        vec4 mvPosition = viewMatrix * vec4(vW, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime, uWaveSpeed;
      uniform vec3 uShallowColor, uDeepColor, uRimColor, uSunDir, uSunColor, uSkyColor;
      uniform vec4 rip[32];
      varying float vD;
      varying vec3 vW;
      varying vec3 vN;
      varying float vCrest;
      #include <fog_pars_fragment>

      vec2 wh_hash2(vec2 p) {
        p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
        return fract(sin(p) * 43758.5453);
      }

      float wh_voronoi_edge(vec2 p, float t) {
        vec2 n = floor(p);
        vec2 f = fract(p);
        float f1 = 8.0;
        float f2 = 8.0;
        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = wh_hash2(n + g);
            o = 0.5 + 0.42 * sin(t + 6.2831 * o);
            vec2 r = g + o - f;
            float d = dot(r, r);
            if (d < f1) { f2 = f1; f1 = d; }
            else if (d < f2) { f2 = d; }
          }
        }
        return sqrt(f2) - sqrt(f1);
      }

      float wh_caustics(vec2 p, float t) {
        float a = wh_voronoi_edge(p, t);
        float b = wh_voronoi_edge(p * 1.37 + vec2(3.1, 7.7), -t * 0.8 + 1.7);
        float la = 1.0 - smoothstep(0.0, 0.16, a);
        float lb = 1.0 - smoothstep(0.0, 0.2, b);
        return la * 0.65 + lb * 0.45 + la * lb * 0.9;
      }

      void main() {
        if (vD <= 0.0) discard;
        float t = uTime * uWaveSpeed;

        // Crisp faceted low-poly normal matching flat_shading = true in water_lake.tres
        vec3 flatN = normalize(cross(dFdx(vW), dFdy(vW)));
        if (flatN.y < 0.0) flatN = -flatN;
        vec3 n = normalize(mix(normalize(vN), flatN, 0.72));

        // Tank wake ripples (rip = x, z, start time, strength)
        vec2 slope = vec2(0.0);
        float crest = 0.0;
        for (int i = 0; i < 32; i++) {
          float age = uTime - rip[i].z;
          if (rip[i].w <= 0.0 || age < 0.0 || age > 2.6) continue;
          vec2 d = vW.xz - rip[i].xy;
          float r = length(d);
          float off = r - (1.6 + age * 3.2);
          if (abs(off) > 1.3) continue;
          float fade = (1.0 - age / 2.6) * rip[i].w * (1.0 - smoothstep(0.5, 1.3, abs(off)));
          float w = sin(off * 6.5) * fade;
          slope += d / max(r, 0.001) * w;
          crest += max(w, 0.0);
        }
        n = normalize(n + vec3(slope.x * 0.55, 0.0, slope.y * 0.55));

        vec3 v = normalize(cameraPosition - vW);
        vec3 l = normalize(uSunDir);

        // Lake depth absorption gradient (water_lake.tres: depth_fade = 3.0)
        float deep = clamp(1.0 - exp(-vD * 0.88), 0.0, 1.0);
        vec3 col = mix(uShallowColor, uDeepColor, deep);

        // Exact SphereX Voronoi caustics dancing in shallow lake water (skip on deep water for FPS)
        if (deep < 0.85) {
          float c = wh_caustics(vW.xz * 0.42 + vec2(t * 0.08, -t * 0.05), t * 0.85);
          col += uRimColor * c * (1.0 - deep) * 0.38 * uSunColor;
        }

        // Fresnel sky reflection (reflection = 0.65)
        float ndv = max(dot(n, v), 0.0);
        float fres = pow(1.0 - ndv, 3.4);
        col = mix(col, uSkyColor, clamp(fres * 0.65, 0.0, 0.72));

        // Soft stylized rim highlight (rim_strength = 0.3)
        col += uRimColor * pow(1.0 - ndv, 2.6) * 0.3 * 0.45;

        // Crisp faceted specular sun glint on Gerstner wave faces
        vec3 h = normalize(l + v);
        float spec = pow(max(dot(n, h), 0.0), 110.0);
        col += uSunColor * spec * 1.45;

        // Shoreline lapping foam band (foam_distance = 0.7, foam_bands = 1.0)
        float lap = sin(t * 2.1 + vW.x * 0.42 + vW.z * 0.25) * 0.08;
        float foam = (1.0 - smoothstep(0.0, 0.7, vD - lap));
        foam = smoothstep(0.28, 0.75, foam + 0.12 * sin(vD * 9.0 - t * 2.6));
        col = mix(col, uRimColor, clamp(foam * 0.72, 0.0, 0.85));

        // Subtle tank-wake crest foam
        col += uRimColor * min(crest, 1.0) * 0.45;

        // Clarity = 0.6 (see riverbed gently in shallows, rich opaque deep lake teal)
        float alpha = mix(0.54, 0.94, deep);
        alpha = max(alpha, max(foam * 0.85, min(crest, 0.9)));
        gl_FragColor = vec4(col, alpha * smoothstep(0.0, 0.06, vD));
        #include <fog_fragment>
      }
    `,
  });
}
