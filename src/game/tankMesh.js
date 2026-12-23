import * as THREE from "three";

const rnd = (a, b) => a + Math.random() * (b - a);

/**
 * Builds the detailed MK-IV player tank preview mesh for the lobby clearing.
 * Uses local geometry and material caches so all 144 track links, bolts, vents,
 * and wheel rims share just a handful of GPU buffers and materials.
 */
export function buildShowcaseTank(color = 0x59683a) {
  const matCache = new Map();
  const boxCache = new Map();
  const cylCache = new Map();

  const getMat = (hex) => {
    let m = matCache.get(hex);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.72, metalness: 0.18 });
      matCache.set(hex, m);
    }
    return m;
  };

  const makeMesh = (geo, hex, x, y, z, parent) => {
    const m = new THREE.Mesh(geo, getMat(hex));
    m.position.set(x, y, z);
    const p = geo.parameters;
    m.castShadow = p
      ? Math.max(p.width || 0, p.height || 0, p.depth || 0, p.radiusTop || 0, p.radiusBottom || 0) >= 0.7
      : true;
    m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
  };

  const addBox = (w, h, d, hex, x, y, z, parent) => {
    const key = `${w.toFixed(4)}:${h.toFixed(4)}:${d.toFixed(4)}`;
    let geo = boxCache.get(key);
    if (!geo) {
      geo = new THREE.BoxGeometry(w, h, d);
      boxCache.set(key, geo);
    }
    return makeMesh(geo, hex, x, y, z, parent);
  };

  const addCyl = (rt, rb, h, hex, x, y, z, parent, seg = 10) => {
    const key = `${rt.toFixed(4)}:${rb.toFixed(4)}:${h.toFixed(4)}:${seg}`;
    let geo = cylCache.get(key);
    if (!geo) {
      geo = new THREE.CylinderGeometry(rt, rb, h, seg);
      cylCache.set(key, geo);
    }
    return makeMesh(geo, hex, x, y, z, parent);
  };

  const addSide = (pts, width, hex, parent) => {
    const s = new THREE.Shape(pts.map((a) => new THREE.Vector2(...a)));
    const g = new THREE.ExtrudeGeometry(s, {
      depth: width,
      bevelEnabled: true,
      bevelSize: 0.08,
      bevelThickness: 0.08,
      bevelSegments: 1,
    });
    g.translate(0, 0, -width / 2);
    g.rotateY(-Math.PI / 2);
    return makeMesh(g, hex, 0, 0, 0, parent);
  };

  const buildPlayerTurret = (t, gun, hullColor) => {
    t.children.slice().forEach((c) => {
      if (c !== gun) t.remove(c);
    });
    gun.clear();
    const dark = 0x252822;
    const trim = 0x454c38;
    const steel = 0x6d705f;
    const slab = (pts, h, c, y) => {
      const sh = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
      const g = new THREE.ExtrudeGeometry(sh, {
        depth: h,
        bevelEnabled: true,
        bevelThickness: 0.07,
        bevelSize: 0.07,
        bevelSegments: 1,
      });
      g.rotateX(Math.PI / 2);
      g.translate(0, h, 0);
      return makeMesh(g, c, 0, y, 0, t);
    };
    addCyl(1, 1.05, 0.14, dark, 0, 0.03, -0.1, t, 16);
    slab([[-0.32, 1.4], [0.32, 1.4], [1.15, 0.45], [1.08, -0.85], [-1.08, -0.85], [-1.15, 0.45]], 0.4, hullColor, 0.1);
    slab([[-0.26, 0.95], [0.26, 0.95], [0.78, 0.3], [0.74, -0.75], [-0.74, -0.75], [-0.78, 0.3]], 0.16, trim, 0.54);
    slab([[-0.92, -0.9], [0.92, -0.9], [0.8, -1.65], [-0.8, -1.65]], 0.34, hullColor, 0.17);
    for (let i = 0; i < 6; i++) addBox(0.05, 0.26, 0.05, dark, -0.62 + i * 0.25, 0.34, -1.76, t);
    for (const s of [-1, 1]) {
      const cheek = addBox(0.12, 0.34, 1.05, trim, s * 0.78, 0.33, 0.86, t);
      cheek.rotation.y = -s * 0.72;
      addBox(0.34, 0.34, 0.95, dark, s * 1.32, 0.38, -0.3, t);
      for (const dx of [-0.08, 0.08]) {
        for (const dy of [-0.08, 0.08]) {
          addCyl(0.06, 0.06, 0.05, 0x8a2f22, s * 1.32 + dx, 0.38 + dy, 0.19, t, 8).rotation.x = Math.PI / 2;
        }
      }
      for (let i = 0; i < 3; i++) {
        const d = addCyl(0.055, 0.055, 0.22, steel, s * (0.86 + i * 0.02), 0.68, 0.05 - i * 0.18, t, 8);
        d.rotation.z = -s * 0.6;
      }
      addCyl(0.015, 0.025, 1.5, dark, s * 0.68, 1.35, -1.4, t, 5);
    }
    addCyl(0.3, 0.34, 0.14, hullColor, -0.36, 0.83, -0.35, t, 10);
    addCyl(0.2, 0.22, 0.05, dark, -0.36, 0.92, -0.35, t, 10);
    addBox(0.3, 0.26, 0.34, dark, 0.4, 0.87, 0.1, t);
    addBox(0.2, 0.11, 0.02, 0x4fd6e8, 0.4, 0.89, 0.28, t);
    addBox(0.56, 0.38, 0.42, trim, 0, 0.32, 1.45, t);
    addCyl(0.2, 0.2, 0.8, trim, 0, -0.45, 0, gun, 8);
    addCyl(0.25, 0.25, 0.5, hullColor, 0, 0.4, 0, gun, 10);
    for (const y of [-0.82, -0.06, 0.8]) addCyl(0.215, 0.215, 0.07, dark, 0, y, 0, gun, 10);
    addBox(0.42, 0.44, 0.34, dark, 0, 1.3, 0, gun);
    for (const s of [-1, 1]) {
      for (const y of [1.23, 1.37]) addBox(0.03, 0.07, 0.26, steel, s * 0.22, y, 0, gun);
    }
  };

  const g = new THREE.Group();
  const t = new THREE.Group();
  const dark = 0x22231f;

  addSide([[-2, 0.7], [1.6, 0.7], [2.3, 1.15], [1.4, 1.5], [-1.9, 1.5], [-2.1, 1.2]], 1.9, color, g);

  const rimGeo = new THREE.TorusGeometry(0.29, 0.055, 6, 16);
  for (const s of [-1.3, 1.3]) {
    for (let i = -2; i <= 2; i++) {
      const w = addCyl(0.38, 0.38, 0.64, 0x66695f, s, 0.45, i * 0.8, g);
      w.rotation.z = Math.PI / 2;
      addBox(0.66, 0.12, 0.5, 0x30342e, 0, 0, 0, w);
      const y = w.position.x < 0 ? 0.34 : -0.34;
      const rim = makeMesh(rimGeo, 0xb4b8ad, 0, y, 0, w);
      rim.rotation.x = Math.PI / 2;
      addCyl(0.11, 0.11, 0.08, 0x8d9186, 0, y, 0, w, 8);
      for (let b = 0; b < 6; b++) {
        const a = (b * Math.PI) / 3;
        addCyl(0.035, 0.035, 0.08, 0xd0d3c8, Math.cos(a) * 0.19, y, Math.sin(a) * 0.19, w, 5);
      }
    }

    const trackX = s;
    const trackCenterY = 0.45;
    const trackRadius = 0.4;
    const trackHalfLength = 1.6;
    const trackLinks = 72;
    const straight = 2 * trackHalfLength;
    const arc = Math.PI * trackRadius;
    const pathTotal = 2 * straight + 2 * arc;

    const stadiumAt = (d) => {
      d = ((d % pathTotal) + pathTotal) % pathTotal;
      if (d < straight) return { z: -trackHalfLength + d, y: trackCenterY + trackRadius };
      d -= straight;
      if (d < arc) {
        const a = Math.PI / 2 - d / trackRadius;
        return { z: trackHalfLength + trackRadius * Math.cos(a), y: trackCenterY + trackRadius * Math.sin(a) };
      }
      d -= arc;
      if (d < straight) return { z: trackHalfLength - d, y: trackCenterY - trackRadius };
      d -= straight;
      const a = -Math.PI / 2 - d / trackRadius;
      return { z: -trackHalfLength + trackRadius * Math.cos(a), y: trackCenterY + trackRadius * Math.sin(a) };
    };

    const path = [];
    for (let j = 0; j <= 720; j++) {
      const d = (j / 720) * pathTotal;
      path.push({ ...stadiumAt(d), d });
    }
    const sampleTrack = (distance) => {
      const d = ((distance % pathTotal) + pathTotal) % pathTotal;
      let lo = 0;
      let hi = path.length - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (path[mid].d < d) lo = mid;
        else hi = mid;
      }
      const a = path[lo];
      const b = path[hi];
      const f = (d - a.d) / Math.max(0.0001, b.d - a.d);
      return {
        z: a.z + (b.z - a.z) * f,
        y: a.y + (b.y - a.y) * f,
        angle: Math.atan2(-(b.y - a.y), b.z - a.z),
      };
    };

    const shoeLength = (pathTotal / trackLinks) * 0.94;
    for (let i = 0; i < trackLinks; i++) {
      const d = (i * pathTotal) / trackLinks;
      const p = sampleTrack(d);
      const shade = i % 4 === 0 ? 0x666b60 : 0x4b5048;
      addBox(0.6, 0.105, shoeLength, shade, trackX, p.y, p.z, g).rotation.x = p.angle;
      addBox(0.54, 0.045, shoeLength * 0.3, 0x858a7c, trackX, p.y + 0.073, p.z, g).rotation.x = p.angle;
      addBox(0.1, 0.09, 0.1, 0x343a33, trackX - s * 0.2, p.y - 0.005, p.z, g).rotation.x = p.angle;
    }

    addBox(0.75, 0.1, 4.3, color, s * 0.92, 1.12, 0, g);
    addBox(0.5, 0.25, 0.9, color, s * 0.92, 1.3, -1.2, g);
  }

  addCyl(0.18, 0.18, 0.5, dark, 0.5, 1.4, -2.2, g).rotation.x = Math.PI / 2;
  const gun = (t.userData.gun = addCyl(0.14, 0.17, 2.6, 0x3a3c34, 0, 0.32, 2.3, t));
  gun.rotation.x = Math.PI / 2;

  for (const s of [-1, 1]) {
    addBox(0.42, 0.42, 0.72, 0x4b5143, s * 1.48, 1.62, -1.12, g);
    addBox(0.08, 0.08, 0.42, 0x252923, s * 1.73, 1.62, -1.12, g);
    addCyl(0.055, 0.055, 0.32, 0x777568, s * 1.62, 0.92, 1.78, g, 8).rotation.x = Math.PI / 2;
  }

  addBox(1.35, 0.18, 1.05, 0x343a30, 0, 1.48, -1.58, g);
  for (let i = 0; i < 6; i++) addBox(1.12, 0.035, 0.055, 0x858573, 0, 1.59, -1.95 + i * 0.13, g);
  for (const s of [-1, 1]) {
    addCyl(0.14, 0.17, 0.34, 0x34352f, s * 0.67, 1.52, -2.05, g, 10).rotation.x = Math.PI / 2;
    addCyl(0.085, 0.085, 0.025, 0x171a17, s * 0.67, 1.52, -2.23, g, 10).rotation.x = Math.PI / 2;
  }

  for (const sideSign of [-1, 1]) {
    addCyl(0.07, 0.07, 0.08, 0xb7a66e, sideSign * 0.72, 1.12, 2.12, g, 8).rotation.x = Math.PI / 2;
    addCyl(0.12, 0.12, 0.08, 0xe6d495, sideSign * 0.58, 1.28, 2.02, g, 10).rotation.x = Math.PI / 2;
    addCyl(0.13, 0.13, 0.08, 0x282d27, sideSign * 0.58, 1.28, 2.08, g, 10).rotation.x = Math.PI / 2;
  }

  for (const sideSign of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const z = -1.35 + i * 0.82;
      addBox(0.1, 0.48, 0.68, i % 2 ? 0x59604d : 0x626653, sideSign * 1.72, 1.24, z, g).rotation.z = sideSign * 0.035;
      for (const yy of [1.08, 1.4]) {
        addCyl(0.045, 0.045, 0.035, 0xaaa18a, sideSign * 1.79, yy, z - 0.25, g, 8).rotation.z = Math.PI / 2;
      }
    }
    addCyl(0.22, 0.22, 0.78, 0x555b49, sideSign * 1.52, 1.68, -1.92, g, 12).rotation.x = Math.PI / 2;
    for (const z of [-2.18, -1.66]) {
      addCyl(0.235, 0.235, 0.055, 0x292f28, sideSign * 1.52, 1.68, z, g, 12).rotation.x = Math.PI / 2;
    }
    for (let i = 0; i < 5; i++) {
      addBox(0.12, 0.035, 0.56, 0x252a24, sideSign * (0.35 + i * 0.17), 1.57, -1.72, g).rotation.y = 0.08;
    }
  }

  for (let i = 0; i < 3; i++) {
    addBox(0.62, 0.055, 0.72, 0x555c4b, -0.55 + i * 0.55, 1.57, -1.35, g).rotation.y = (i - 1) * 0.08;
  }
  for (const sideSign of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      addBox(0.16, 0.12, 0.22, 0x77796a, sideSign * 0.92, 1.58, 1.35 - i * 0.22, g).rotation.x = 0.18;
    }
  }
  for (let i = 0; i < 4; i++) {
    addBox(0.035, 0.035, 0.72, 0x8a8977, -0.48 + i * 0.32, 1.59, -1.95, g).rotation.y = 0.04;
  }

  buildPlayerTurret(t, gun, color);
  for (let i = 0; i < 6; i++) {
    const px = rnd(-0.5, 0.5);
    const pz = rnd(-0.5, 0.5);
    addBox(rnd(0.08, 0.18), 0.012, rnd(0.08, 0.2), i % 2 ? 0x777766 : 0x3e4639, px, 0.72, pz, t).rotation.y = rnd(-0.7, 0.7);
  }

  t.position.y = 1.5;
  g.add(t);
  return { g, t, gun };
}
