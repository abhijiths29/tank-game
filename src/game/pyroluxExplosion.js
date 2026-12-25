import * as THREE from "three";

// Procedural 3D noise + FBM + Pyrolux color ramp ported from pyrolux_lite_v1.2.0
// (orange.tres palette: cool ember red, hot orange, white-gold core, dark charcoal smoke).
const PYROLUX_COMMON_GLSL = /* glsl */ `
float px_hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float px_gnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(px_hash(i + vec3(0,0,0)), px_hash(i + vec3(1,0,0)), f.x),
        mix(px_hash(i + vec3(0,1,0)), px_hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(px_hash(i + vec3(0,0,1)), px_hash(i + vec3(1,0,1)), f.x),
        mix(px_hash(i + vec3(0,1,1)), px_hash(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}

float px_fbm(vec3 p, int oct) {
  float a = 0.5;
  float v = 0.0;
  for (int i = 0; i < 4; i++) {
    if (i >= oct) break;
    v += a * px_gnoise(p);
    p = p * 2.03 + vec3(17.1, 31.7, 11.3);
    a *= 0.5;
  }
  return v;
}

vec3 px_ramp(float t, vec3 coolCol, vec3 hotCol, vec3 coreCol) {
  t = clamp(t, 0.0, 1.0);
  if (t < 0.5) return mix(coolCol, hotCol, t * 2.0);
  return mix(hotCol, coreCol, (t - 0.5) * 2.0);
}
`;

const PALETTE = {
  cool: new THREE.Color(0.85, 0.16, 0.02),
  hot: new THREE.Color(1.0, 0.5, 0.08),
  core: new THREE.Color(1.0, 0.9, 0.55),
  smoke: new THREE.Color(0.22, 0.2, 0.19),
  light: new THREE.Color(1.0, 0.55, 0.2),
};

/**
 * Manages procedural Pyrolux-style tank destruction explosions:
 * 1. Rayed starburst flash disc (camera-facing)
 * 2. Wobbling expanding pressure shockwave ring (ground)
 * 3. Persistent charred ground scorch crater with cooling embers
 * 4. Rising fireball & billowing charcoal smoke puffs (heat-ramp shader)
 * 5. Dynamic blast point light flash
 */
export function createPyroluxSystem(scene, heightFn) {
  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const puffGeo = new THREE.IcosahedronGeometry(1, 2);
  const explosions = [];

  const makeRingMaterial = (kind, seed, radius, expand, duration, thickness, intensity) =>
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uAge: { value: 0 },
        uSeed: { value: seed },
        uKind: { value: kind },
        uRadius: { value: radius },
        uExpand: { value: expand },
        uDuration: { value: duration },
        uThickness: { value: thickness },
        uIntensity: { value: intensity },
        uColCool: { value: PALETTE.cool },
        uColHot: { value: PALETTE.hot },
        uColCore: { value: PALETTE.core },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        ${PYROLUX_COMMON_GLSL}
        uniform float uAge, uSeed, uKind, uRadius, uExpand, uDuration, uThickness, uIntensity;
        uniform vec3 uColCool, uColHot, uColCore;
        varying vec2 vUv;

        void main() {
          float vT = clamp(uAge / max(uDuration, 0.001), 0.0, 1.0);
          if (vT >= 1.0) discard;
          vec2 c = vUv * 2.0 - 1.0;
          float d = length(c);
          float ang = atan(c.y, c.x);
          float fade = 1.0 - smoothstep(0.0, 1.0, vT);

          if (uKind > 1.5) {
            // Pyrolux rayed starburst flash (never a plain white coin!)
            float ray = pow(clamp(px_gnoise(vec3(cos(ang) * 5.0, sin(ang) * 5.0, uSeed * 0.37)), 0.0, 1.0), 3.0);
            float disc = exp(-d * d * 5.8) + ray * exp(-d * 3.1) * 0.9;
            disc *= 1.0 - smoothstep(0.68, 1.0, d);
            vec3 rgb = mix(uColHot, uColCore, clamp(disc, 0.0, 1.0)) * disc * 2.4 * uIntensity * pow(fade, 1.6);
            float alpha = clamp(disc * fade, 0.0, 1.0);
            gl_FragColor = vec4(rgb, alpha);
          } else {
            // Expanding pressure shockwave ring with wobbling radius
            float targetR = mix(0.18, 0.84, 1.0 - exp(-uAge * uExpand));
            float wobble = (px_fbm(vec3(cos(ang) * 3.0, sin(ang) * 3.0, uSeed + vT * 2.0), 3) - 0.5) * 0.14;
            float band = abs(d - (targetR + wobble));
            float ring = 1.0 - smoothstep(0.0, uThickness, band);
            ring *= 1.0 - smoothstep(0.86, 1.0, d);
            float heat = pow(fade, 1.15);
            vec3 rgb = px_ramp(heat * 0.95, uColCool, uColHot, uColCore) * ring * 1.9 * uIntensity * pow(fade, 1.3);
            gl_FragColor = vec4(rgb, clamp(ring * fade, 0.0, 1.0));
          }
        }
      `,
    });

  const makeScorchMaterial = (seed, lifetime, fadeTime) =>
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      uniforms: {
        uAge: { value: 0 },
        uSeed: { value: seed },
        uLifetime: { value: lifetime },
        uFadeTime: { value: fadeTime },
        uColCool: { value: PALETTE.cool },
        uColHot: { value: PALETTE.hot },
        uColCore: { value: PALETTE.core },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        ${PYROLUX_COMMON_GLSL}
        uniform float uAge, uSeed, uLifetime, uFadeTime;
        uniform vec3 uColCool, uColHot, uColCore;
        varying vec2 vUv;

        void main() {
          vec2 q = vUv * 2.0 - 1.0;
          float d = length(q);
          float n = px_fbm(vec3(q * 2.5, uSeed), 4);
          float edge = d + (n - 0.5) * 0.52;
          float grow = smoothstep(0.0, 0.22, uAge);
          float mask = (1.0 - smoothstep(0.32 * grow, 0.94 * grow, edge)) * grow;
          float fade = 1.0 - smoothstep(uLifetime - uFadeTime, uLifetime, uAge);
          float a = mask * 0.84 * fade * (0.76 + 0.32 * n);
          if (a < 0.01) discard;

          float n2 = px_fbm(vec3(q * 8.5, uSeed + 3.0), 3);
          float spots = smoothstep(0.62, 0.8, n2) * (1.0 - smoothstep(0.18, 0.78, d));
          float heat = 0.72 * exp(-max(uAge, 0.0) / 3.8);
          vec3 glow = px_ramp(clamp(heat * spots * 1.3, 0.0, 1.0), uColCool, uColHot, uColCore) * 2.1 * spots;
          vec3 charcoal = vec3(0.03, 0.025, 0.022);
          gl_FragColor = vec4(charcoal + glow * fade, a);
        }
      `,
    });

  const makePuffMaterial = (seed) =>
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uAge: { value: 0 },
        uLife: { value: 1.5 },
        uSeed: { value: seed },
        uColCool: { value: PALETTE.cool },
        uColHot: { value: PALETTE.hot },
        uColCore: { value: PALETTE.core },
        uColSmoke: { value: PALETTE.smoke },
      },
      vertexShader: /* glsl */ `
        ${PYROLUX_COMMON_GLSL}
        uniform float uAge, uLife, uSeed;
        varying vec3 vN;
        varying float vDisp;
        void main() {
          float t = clamp(uAge / max(uLife, 0.01), 0.0, 1.0);
          float n = px_fbm(normal * 1.9 + vec3(uSeed, uAge * 0.85, uSeed * 0.4), 3);
          vec3 p = position + normal * (n - 0.35) * (0.35 + 0.3 * t);
          vN = normalize(normalMatrix * normal);
          vDisp = n;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        ${PYROLUX_COMMON_GLSL}
        uniform float uAge, uLife;
        uniform vec3 uColCool, uColHot, uColCore, uColSmoke;
        varying vec3 vN;
        varying float vDisp;

        void main() {
          float t = clamp(uAge / max(uLife, 0.01), 0.0, 1.0);
          float fade = 1.0 - smoothstep(0.45, 1.0, t);
          if (fade < 0.02) discard;

          // Hot fireball -> ember red -> billowing charcoal smoke (Pyrolux ramp!)
          float heat = clamp((1.0 - t * 1.65) + (vDisp - 0.5) * 0.45, 0.0, 1.0);
          vec3 fireCol = px_ramp(heat, uColCool, uColHot, uColCore) * (1.25 + 1.15 * heat);
          float smokeMix = smoothstep(0.18, 0.62, t);
          float shade = 0.58 + 0.42 * max(dot(normalize(vN), normalize(vec3(0.4, 0.85, 0.3))), 0.0);
          vec3 col = mix(fireCol, uColSmoke * shade * 1.35, smokeMix);
          gl_FragColor = vec4(col, fade * (smokeMix > 0.5 ? 0.78 : 0.94));
        }
      `,
    });

  const spawn = (origin, scale = 1.0) => {
    const gy = heightFn ? heightFn(origin.x, origin.z) : origin.y;
    const base = new THREE.Vector3(origin.x, Math.max(gy, origin.y), origin.z);
    const seed = Math.random() * 97;

    // 1. Starburst flash disc (camera-facing, snappy)
    const flashMat = makeRingMaterial(2, seed, 4.6 * scale, 6.2, 0.22, 0.22, 1.35);
    const flash = new THREE.Mesh(quadGeo, flashMat);
    flash.scale.setScalar(5.8 * scale);
    flash.position.set(base.x, base.y + 1.8 * scale, base.z);
    flash.renderOrder = 14;
    scene.add(flash);

    // 2. Expanding ground pressure shockwave ring (punchy)
    const ringMat = makeRingMaterial(0, seed + 13, 6.2 * scale, 5.4, 0.42, 0.16, 1.15);
    const ring = new THREE.Mesh(quadGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.scale.setScalar(7.6 * scale);
    ring.position.set(base.x, gy + 0.12, base.z);
    ring.renderOrder = 12;
    scene.add(ring);

    // 3. Charred ground scorch crater with cooling embers (shorter lifetime)
    const scorchLife = 5.5;
    const scorchMat = makeScorchMaterial(seed + 29, scorchLife, 1.6);
    const scorch = new THREE.Mesh(quadGeo, scorchMat);
    scorch.rotation.x = -Math.PI / 2;
    scorch.scale.setScalar(4.4 * scale);
    scorch.position.set(base.x, gy + 0.08, base.z);
    scorch.renderOrder = 4;
    scene.add(scorch);

    // 4. Rising fireball & billowing charcoal smoke puffs (snappier burst)
    const puffs = [];
    for (let i = 0; i < 9; i++) {
      const mat = makePuffMaterial(seed + i * 7.3);
      const isCore = i < 3;
      const life = isCore ? 0.5 + Math.random() * 0.25 : 0.85 + Math.random() * 0.45;
      mat.uniforms.uLife.value = life;
      const m = new THREE.Mesh(puffGeo, mat);
      const ang = (i / 9) * Math.PI * 2 + Math.random() * 0.6;
      const dist = isCore ? Math.random() * 0.65 * scale : (0.7 + Math.random() * 1.45) * scale;
      m.position.set(
        base.x + Math.cos(ang) * dist,
        base.y + (isCore ? 1.1 + Math.random() * 0.8 : 0.7 + Math.random() * 1.0) * scale,
        base.z + Math.sin(ang) * dist
      );
      const startS = (isCore ? 0.75 : 0.55) * scale;
      const endS = (isCore ? 2.55 : 2.95) * scale;
      m.scale.setScalar(startS);
      m.renderOrder = 13;
      scene.add(m);
      puffs.push({
        m,
        mat,
        life,
        delay: isCore ? 0 : 0.04 + Math.random() * 0.14,
        startS,
        endS,
        vx: Math.cos(ang) * (isCore ? 1.4 : 2.2) * scale,
        vy: (isCore ? 4.4 : 3.2 + Math.random() * 2.2) * scale,
        vz: Math.sin(ang) * (isCore ? 1.4 : 2.2) * scale,
      });
    }

    // 5. Dynamic blast flash point light illuminating ground, grass, trees & nearby tanks
    const light = new THREE.PointLight(PALETTE.light, 9.5 * scale, 28 * scale, 1.5);
    light.position.set(base.x, base.y + 2.6 * scale, base.z);
    scene.add(light);

    explosions.push({
      age: 0,
      maxLife: scorchLife,
      flash,
      flashMat,
      ring,
      ringMat,
      scorch,
      scorchMat,
      puffs,
      light,
      scale,
    });
  };

  const update = (dt, camera) => {
    for (let i = explosions.length - 1; i >= 0; i--) {
      const e = explosions[i];
      e.age += dt;

      if (e.flash) {
        e.flashMat.uniforms.uAge.value = e.age;
        if (camera) e.flash.quaternion.copy(camera.quaternion);
        if (e.age >= 0.24) {
          scene.remove(e.flash);
          e.flashMat.dispose();
          e.flash = null;
        }
      }

      if (e.ring) {
        e.ringMat.uniforms.uAge.value = e.age;
        if (e.age >= 0.44) {
          scene.remove(e.ring);
          e.ringMat.dispose();
          e.ring = null;
        }
      }

      if (e.light) {
        const lf = Math.max(0, 1 - e.age / 0.4);
        e.light.intensity = lf * lf * 9.5 * e.scale;
        if (lf <= 0) {
          scene.remove(e.light);
          e.light = null;
        }
      }

      for (let j = e.puffs.length - 1; j >= 0; j--) {
        const p = e.puffs[j];
        const age = e.age - p.delay;
        if (age < 0) {
          p.m.visible = false;
          continue;
        }
        p.m.visible = true;
        p.mat.uniforms.uAge.value = age;
        const t = Math.min(1, age / p.life);
        const ease = 1 - Math.pow(1 - t, 2.2);
        p.m.scale.setScalar(p.startS + (p.endS - p.startS) * ease);
        p.m.position.x += p.vx * dt * (1 - t * 0.7);
        p.m.position.y += p.vy * dt * (1 - t * 0.55);
        p.m.position.z += p.vz * dt * (1 - t * 0.7);
        if (age >= p.life) {
          scene.remove(p.m);
          p.mat.dispose();
          e.puffs.splice(j, 1);
        }
      }

      e.scorchMat.uniforms.uAge.value = e.age;

      if (e.age >= e.maxLife) {
        scene.remove(e.scorch);
        e.scorchMat.dispose();
        explosions.splice(i, 1);
      }
    }
  };

  const dispose = () => {
    for (const e of explosions) {
      if (e.flash) { scene.remove(e.flash); e.flashMat.dispose(); }
      if (e.ring) { scene.remove(e.ring); e.ringMat.dispose(); }
      if (e.scorch) { scene.remove(e.scorch); e.scorchMat.dispose(); }
      if (e.light) scene.remove(e.light);
      for (const p of e.puffs) { scene.remove(p.m); p.mat.dispose(); }
    }
    explosions.length = 0;
    quadGeo.dispose();
    puffGeo.dispose();
  };

  return { spawn, update, dispose };
}
