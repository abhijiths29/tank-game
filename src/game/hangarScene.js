import * as THREE from "three";
import { createToonGrassField } from "@/game/toonGrass";
import { buildShowcaseTank } from "@/game/tankMesh";
import { loadFbxTank } from "@/game/fbxTankLoader";
import { getHullById } from "@/game/tankCatalog";

// Deterministic pseudo-random helper so the clearing layout feels handcrafted every visit.
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Exact same buffer decoder as rustyardEngine.js natureGeo()
function natureGeoFromJson(NATURE, name, k) {
  const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
  const [p, n, u] = NATURE[name].map(bytes);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(new Int16Array(p), (v) => (v / 20) * k), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(n), 3, true));
  g.setAttribute("uv", new THREE.BufferAttribute(Float32Array.from(new Int16Array(u), (v) => v / 4096), 2));
  return g;
}

function createGroundTexture() {
  const size = 512;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  const rng = makeRng(4207);

  ctx.fillStyle = "#547638";
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 8 + rng() * 34;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const pick = rng();
    if (pick < 0.45) g.addColorStop(0, "rgba(104, 140, 56, 0.25)");
    else if (pick < 0.8) g.addColorStop(0, "rgba(62, 92, 36, 0.24)");
    else g.addColorStop(0, "rgba(118, 104, 62, 0.16)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 2200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.fillStyle = rng() > 0.5 ? "rgba(136, 168, 76, 0.22)" : "rgba(42, 64, 24, 0.24)";
    ctx.fillRect(x, y, 2, 3);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = 4;
  return tex;
}

function createDirtPadTexture() {
  const size = 512;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  const cx = size / 2;
  const cy = size / 2;
  const rng = makeRng(1337);

  ctx.clearRect(0, 0, size, size);

  const base = ctx.createRadialGradient(cx, cy, 40, cx, cy, 240);
  base.addColorStop(0, "rgba(104, 86, 56, 0.92)");
  base.addColorStop(0.55, "rgba(92, 78, 50, 0.72)");
  base.addColorStop(0.82, "rgba(78, 72, 44, 0.28)");
  base.addColorStop(1, "rgba(78, 72, 44, 0)");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1200; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * 210;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    const s = 1 + rng() * 3.2;
    ctx.fillStyle = rng() > 0.5 ? "rgba(138, 120, 84, 0.35)" : "rgba(58, 46, 30, 0.35)";
    ctx.fillRect(x, y, s, s);
  }

  ctx.strokeStyle = "rgba(58, 46, 30, 0.24)";
  ctx.lineWidth = 10;
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  ctx.arc(cx, cy, 132, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function terrainHeight(x, z) {
  const dist = Math.hypot(x, z);
  const t = Math.max(0, Math.min(1, (dist - 16) / 34));
  const flatBlend = t * t * (3 - 2 * t);
  const hills =
    4.4 * Math.sin(x * 0.045) * Math.cos(z * 0.05) +
    2.6 * Math.sin((x + z) * 0.068 + 1.4) +
    0.45 * Math.sin(x * 0.25) * Math.sin(z * 0.22);
  const rim = Math.max(0, (dist - 48) * 0.12);
  const ridge =
    dist > 48
      ? (10 + 7 * Math.sin(Math.atan2(z, x) * 5 + 0.8)) * Math.min(1, (dist - 48) / 72)
      : 0;
  return flatBlend * (hills + rim) + ridge;
}

function createSkyDome() {
  const geo = new THREE.SphereGeometry(260, 32, 20);
  const pos = geo.attributes.position;
  const colors = [];
  const cTop = new THREE.Color(0x5f96c4);
  const cMid = new THREE.Color(0x9fc6df);
  const cHor = new THREE.Color(0xd2e1e8);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const ny = Math.max(0, pos.getY(i) / 260);
    if (ny < 0.22) tmp.copy(cHor).lerp(cMid, ny / 0.22);
    else tmp.copy(cMid).lerp(cTop, Math.min(1, (ny - 0.22) / 0.65));
    colors.push(tmp.r, tmp.g, tmp.b);
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })
  );
}

/**
 * Natural outdoor woodland clearing using the EXACT same tree, bush, rock,
 * and stylized grass assets from the main Rustyard Tanks game map.
 * Supports 360-degree drag-to-rotate with inertia and scroll-to-zoom.
 */
export function mountHangarScene(host, initialLoadout = {}) {
  host.replaceChildren();
  let disposed = false;
  const abortCtrl = new AbortController();
  let currentHullId = initialLoadout.hullId || "mk4-olive";
  let currentHullColor = typeof initialLoadout.hullColor === "number" ? initialLoadout.hullColor : getHullById(currentHullId).color;
  let currentWeaponIndex = typeof initialLoadout.weaponIndex === "number" ? initialLoadout.weaponIndex : 0;
  let swapSeq = 0;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.domElement.style.cssText =
    "position:fixed;inset:0;width:100%;height:100%;display:block;cursor:grab;";
  host.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xa9c4d4);
  scene.fog = new THREE.Fog(0xb8ccda, 38, 165);

  const cam = new THREE.PerspectiveCamera(44, 1, 0.5, 420);

  const resize = () => {
    const cap = Math.min(window.devicePixelRatio || 1, 1);
    renderer.setPixelRatio(cap);
    renderer.setSize(window.innerWidth, window.innerHeight);
    cam.aspect = window.innerWidth / window.innerHeight;
    cam.updateProjectionMatrix();
  };
  resize();
  window.addEventListener("resize", resize);

  // Natural bright daytime outdoor lighting matching the main map
  const hemi = new THREE.HemisphereLight(0xe8f4ff, 0x4a3c28, 0.85);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffe2b0, 1.38);
  sun.position.set(22, 28, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, {
    left: -24,
    right: 24,
    top: 24,
    bottom: -24,
    near: 2,
    far: 90,
  });
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  const rim = new THREE.DirectionalLight(0x9bc8ee, 0.42);
  rim.position.set(-18, 10, -20);
  scene.add(rim);

  // Sky dome + sun + shared-geometry low-poly clouds
  scene.add(createSkyDome());

  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(6.5, 20, 14),
    new THREE.MeshBasicMaterial({ color: 0xfff0c4, fog: false })
  );
  sunDisc.position.set(115, 92, 90);
  scene.add(sunDisc);

  const rng = makeRng(9021);
  const clouds = new THREE.Group();
  const cloudGeo = new THREE.DodecahedronGeometry(1, 1);
  const cloudMat = new THREE.MeshBasicMaterial({
    color: 0xf4f8fa,
    transparent: true,
    opacity: 0.72,
    fog: false,
  });
  for (let i = 0; i < 16; i++) {
    const cGroup = new THREE.Group();
    const puffs = 3 + Math.floor(rng() * 3);
    for (let j = 0; j < puffs; j++) {
      const s = 4.5 + rng() * 4.5;
      const m = new THREE.Mesh(cloudGeo, cloudMat);
      m.position.set((j - puffs / 2) * 5.2, (rng() - 0.5) * 1.6, (rng() - 0.5) * 3.5);
      m.scale.set(s * 1.5, s * 0.52, s * 1.1);
      cGroup.add(m);
    }
    const a = rng() * Math.PI * 2;
    const r = 55 + rng() * 95;
    cGroup.position.set(Math.cos(a) * r, 34 + rng() * 22, Math.sin(a) * r);
    clouds.add(cGroup);
  }
  scene.add(clouds);

  // Rolling hilly meadow terrain matching the main map
  const groundTex = createGroundTexture();
  const terrainGeo = new THREE.PlaneGeometry(240, 240, 88, 88);
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position;
  const tCols = [];
  const lowGrass = new THREE.Color(0x557738);
  const midGrass = new THREE.Color(0x668440);
  const highRock = new THREE.Color(0x6e7562);
  const snowCap = new THREE.Color(0xc8d2d6);
  const cTmp = new THREE.Color();

  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    const y = terrainHeight(x, z);
    tPos.setY(i, y);

    if (y < 5) cTmp.copy(lowGrass).lerp(midGrass, Math.max(0, y / 5));
    else if (y < 18) cTmp.copy(midGrass).lerp(highRock, (y - 5) / 13);
    else cTmp.copy(highRock).lerp(snowCap, Math.min(1, (y - 18) / 12));
    tCols.push(cTmp.r, cTmp.g, cTmp.b);
  }
  terrainGeo.setAttribute("color", new THREE.Float32BufferAttribute(tCols, 3));
  terrainGeo.computeVertexNormals();

  const terrain = new THREE.Mesh(
    terrainGeo,
    new THREE.MeshStandardMaterial({
      map: groundTex,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
    })
  );
  terrain.receiveShadow = true;
  scene.add(terrain);

  // Natural feathered dirt pad right beneath the tank
  const dirtTex = createDirtPadTexture();
  const dirtPad = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 18),
    new THREE.MeshStandardMaterial({
      map: dirtTex,
      transparent: true,
      roughness: 0.96,
      depthWrite: false,
    })
  );
  dirtPad.rotation.x = -Math.PI / 2;
  dirtPad.position.y = 0.03;
  dirtPad.receiveShadow = true;
  scene.add(dirtPad);

  // Exact game tank centered on the clearing
  const pivot = new THREE.Group();
  let tankObj = buildShowcaseTank(currentHullColor, currentWeaponIndex);
  tankObj.g.position.set(0, 0.04, 0);
  pivot.add(tankObj.g);
  scene.add(pivot);

  const applyHullMesh = async (hullId, hullColor, weaponIndex) => {
    const seq = ++swapSeq;
    const spec = getHullById(hullId);
    if (spec.fbx) {
      const fbxData = await loadFbxTank(spec.fbx, spec.targetLength, {
        textureFile: spec.texture,
        isTruck: spec.isTruck,
        turretGlb: spec.turretGlb,
      });
      if (disposed || seq !== swapSeq) return;
      const rotY = tankObj?.t?.rotation?.y || 0;
      pivot.remove(tankObj.g);
      // Build custom Rustyard turret in matching hull color (or mount Viper GLB turret for Technical 4x4)
      const custom = buildShowcaseTank(spec.color, weaponIndex);
      custom.g.children.slice().forEach((c) => {
        if (c !== custom.t) custom.g.remove(c);
      });
      custom.g.add(fbxData.model);
      if (fbxData.turretMount) {
        custom.t.position.set(fbxData.turretMount.x, fbxData.turretMount.y, fbxData.turretMount.z);
      }
      if (fbxData.turretGlbModel) {
        custom.t.children.forEach((c) => {
          c.visible = false;
        });
        custom.t.add(fbxData.turretGlbModel);
      }
      custom.t.scale.setScalar(spec.turretScale || 1);
      custom.g.position.set(0, 0.04, 0);
      custom.t.rotation.y = rotY;
      pivot.add(custom.g);
      tankObj = custom;
    } else {
      if (disposed || seq !== swapSeq) return;
      const rotY = tankObj?.t?.rotation?.y || 0;
      pivot.remove(tankObj.g);
      tankObj = buildShowcaseTank(hullColor, weaponIndex);
      tankObj.g.position.set(0, 0.04, 0);
      tankObj.t.rotation.y = rotY;
      pivot.add(tankObj.g);
    }
  };
  if (getHullById(currentHullId).fbx) {
    applyHullMesh(currentHullId, currentHullColor, currentWeaponIndex);
  }

  // Container for the real game nature & grass assets loaded asynchronously (fast, ~410 KB total)
  const natureGroup = new THREE.Group();
  scene.add(natureGroup);
  let lobbyGrass = null;
  const extraDisposables = [];

  const loadTex = (loader, url) =>
    new Promise((resolve, reject) => {
      loader.load(
        url,
        (t) => {
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.anisotropy = 1;
          t.minFilter = THREE.LinearMipmapLinearFilter;
          t.magFilter = THREE.LinearFilter;
          resolve(t);
        },
        undefined,
        reject
      );
    });

  (async () => {
    try {
      const texLoader = new THREE.TextureLoader();
      const [natureRes, atlas, barkTex, leafTex] = await Promise.all([
        fetch("./assets/nature.json", { signal: abortCtrl.signal }),
        loadTex(texLoader, "./assets/ntex-all.png"),
        loadTex(texLoader, "./assets/ntex-bark.jpg"),
        loadTex(texLoader, "./assets/ntex-leaf.png"),
      ]);
      if (disposed || !natureRes.ok) {
        atlas.dispose();
        barkTex.dispose();
        leafTex.dispose();
        return;
      }
      const NATURE = await natureRes.json();
      if (disposed) {
        atlas.dispose();
        barkTex.dispose();
        leafTex.dispose();
        return;
      }

      // Softly blur bark & leaf textures to match the main game map
      const soften = (tex, blurPx) => {
        const img = tex.image;
        if (!img || !img.width) return;
        const c = document.createElement("canvas");
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext("2d");
        if (!ctx) return;
        ctx.filter = `blur(${blurPx}px)`;
        ctx.drawImage(img, 0, 0, c.width, c.height);
        tex.image = c;
        tex.needsUpdate = true;
      };
      soften(barkTex, 1.2);
      soften(leafTex, 0.7);

      const dummy = new THREE.Object3D();
      const col = new THREE.Color();
      const prng = makeRng(2026);

      // 1. EXACT GAME TREES (bark + leaves from nature.json) with outward canopy normals & inner branch AO
      const barkGeo = natureGeoFromJson(NATURE, "bark", 0.0068);
      const leavesGeo = natureGeoFromJson(NATURE, "leaves", 0.0068);
      leavesGeo.computeBoundingBox();
      const lbb = leavesGeo.boundingBox;
      const lcx = (lbb.min.x + lbb.max.x) * 0.5;
      const lcy = (lbb.min.y + lbb.max.y) * 0.5;
      const lcz = (lbb.min.z + lbb.max.z) * 0.5;
      const lrad = Math.max(0.1, Math.hypot(lbb.max.x - lcx, lbb.max.y - lcy, lbb.max.z - lcz) * 0.65);
      const lpos = leavesGeo.attributes.position;
      const lnorms = new Float32Array(lpos.count * 3);
      const lcols = new Float32Array(lpos.count * 3);
      for (let i = 0; i < lpos.count; i++) {
        const dx = lpos.getX(i) - lcx;
        const dy = lpos.getY(i) - lcy;
        const dz = lpos.getZ(i) - lcz;
        const nx = dx, ny = dy + lrad * 0.55, nz = dz;
        const nl = Math.hypot(nx, ny, nz) || 1;
        lnorms[i * 3] = nx / nl; lnorms[i * 3 + 1] = ny / nl; lnorms[i * 3 + 2] = nz / nl;
        const distNorm = Math.min(1, Math.hypot(dx, dy, dz) / lrad);
        const heightNorm = Math.max(0, Math.min(1, (lpos.getY(i) - lbb.min.y) / Math.max(0.1, lbb.max.y - lbb.min.y)));
        const ao = 0.58 + 0.26 * distNorm + 0.16 * heightNorm;
        lcols[i * 3] = ao; lcols[i * 3 + 1] = ao; lcols[i * 3 + 2] = ao;
      }
      leavesGeo.setAttribute("normal", new THREE.BufferAttribute(lnorms, 3));
      leavesGeo.setAttribute("color", new THREE.BufferAttribute(lcols, 3));
      const barkMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: barkTex });
      const leafMat = new THREE.MeshLambertMaterial({
        color: 0x6fa23a,
        map: leafTex,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
        vertexColors: true,
      });
      // Keep outward spherical canopy normals from inverting on back-facing DoubleSide leaf cards
      // so both sides of a leaf receive consistent outside-sun lighting (matching rustyardEngine.js).
      leafMat.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace(
          "#include <normal_fragment_begin>",
          THREE.ShaderChunk.normal_fragment_begin.replace(
            "normal = normal * faceDirection;",
            "// Keep outward spherical canopy normal on both sides of leaf card"
          )
        );
      };
      leafMat.customProgramCacheKey = () => "lobby-leaf-noflip";
      const treeCount = 260;
      const barkMesh = new THREE.InstancedMesh(barkGeo, barkMat, treeCount);
      const leafMesh = new THREE.InstancedMesh(leavesGeo, leafMat, treeCount);
      barkMesh.castShadow = leafMesh.castShadow = false;
      barkMesh.receiveShadow = leafMesh.receiveShadow = true;

      for (let i = 0; i < treeCount; i++) {
        // Multi-ring lush forest: dense mid-ring + deep background hillside canopy all 360° around
        const ring = i < 72 ? 0 : i < 165 ? 1 : 2;
        const baseRadius = ring === 0 ? 23 + prng() * 14 : ring === 1 ? 37 + prng() * 26 : 62 + prng() * 42;
        const angle =
          ring === 0
            ? (i / 72) * Math.PI * 2 + (prng() - 0.5) * 0.28
            : prng() * Math.PI * 2;
        const tx = Math.cos(angle) * baseRadius;
        const tz = Math.sin(angle) * baseRadius;
        const s = ring === 2 ? 1.0 + prng() * 0.68 : 0.86 + prng() * 0.58;
        dummy.position.set(tx, terrainHeight(tx, tz) - 0.14, tz);
        dummy.rotation.set(0, prng() * Math.PI * 2, 0);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        barkMesh.setMatrixAt(i, dummy.matrix);
        leafMesh.setMatrixAt(i, dummy.matrix);
      }
      natureGroup.add(barkMesh, leafMesh);

      // 2. EXACT GAME BUSHES (nature.json 'bush' + ntex-all.png)
      const bushGeo = natureGeoFromJson(NATURE, "bush", 0.045);
      const bushMat = new THREE.MeshLambertMaterial({
        color: 0xffffff,
        map: atlas,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
      });
      const bushCount = 92;
      const bushMesh = new THREE.InstancedMesh(bushGeo, bushMat, bushCount);
      bushMesh.receiveShadow = true;
      for (let i = 0; i < bushCount; i++) {
        const angle = prng() * Math.PI * 2;
        const radius = 15 + prng() * 34;
        const bx = Math.cos(angle) * radius;
        const bz = Math.sin(angle) * radius;
        const s = 0.85 + prng() * 0.55;
        dummy.position.set(bx, terrainHeight(bx, bz), bz);
        dummy.rotation.set(0, prng() * Math.PI * 2, 0);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        bushMesh.setMatrixAt(i, dummy.matrix);
        bushMesh.setColorAt(i, col.set([0xffffff, 0xe4f2c0, 0xc8dca8][i % 3]));
      }
      natureGroup.add(bushMesh);

      // 3. EXACT GAME ROCKS (nature.json 'rock' + ntex-all.png)
      const rockGeo = natureGeoFromJson(NATURE, "rock", 0.055);
      const rockMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: atlas });
      const rockCount = 18;
      const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
      rockMesh.castShadow = true;
      rockMesh.receiveShadow = true;
      for (let i = 0; i < rockCount; i++) {
        const angle = prng() * Math.PI * 2;
        const radius = 13 + prng() * 30;
        const rx = Math.cos(angle) * radius;
        const rz = Math.sin(angle) * radius;
        const s = 0.55 + prng() * 0.7;
        dummy.position.set(rx, terrainHeight(rx, rz) - 0.08, rz);
        dummy.rotation.set(0, prng() * Math.PI * 2, 0);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        rockMesh.setMatrixAt(i, dummy.matrix);
      }
      natureGroup.add(rockMesh);

      // 4. EXACT GAME LOGS (nature.json 'log' + ntex-all.png)
      const logGeo = natureGeoFromJson(NATURE, "log", 0.035);
      const logCount = 10;
      const logMesh = new THREE.InstancedMesh(logGeo, rockMat, logCount);
      logMesh.receiveShadow = true;
      for (let i = 0; i < logCount; i++) {
        const angle = prng() * Math.PI * 2;
        const radius = 16 + prng() * 24;
        const lx = Math.cos(angle) * radius;
        const lz = Math.sin(angle) * radius;
        const s = 0.65 + prng() * 0.5;
        dummy.position.set(lx, terrainHeight(lx, lz) - 0.04, lz);
        dummy.rotation.set(0, prng() * Math.PI * 2, 0);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        logMesh.setMatrixAt(i, dummy.matrix);
      }
      natureGroup.add(logMesh);

      // 5. EXACT SAME TOON GRASS (free CC0 port) carpeting the lobby hills around the dirt clearing
      lobbyGrass = createToonGrassField({
        heightFn: terrainHeight,
        maskFn: (x, z) => (Math.hypot(x, z) < 5.4 ? 0 : 1),
        worldHalf: 70,
        fog: scene.fog,
        radius: 34,
        fadeWidth: 7,
        spacing: 0.45,
        segments: 3,
        taper: 0.7,
        bladeHeight: 0.85,
        bladeWidth: 0.25,
        density: 1.0,
        patchiness: 0.14,
        jitter: 1.0,
        enableTrail: false,
      });
      lobbyGrass.syncFog(scene.fog, 1.18, new THREE.Color(0xffffff), new THREE.Vector3(0.64, 0.61, 0.47).normalize());
      natureGroup.add(lobbyGrass.mesh);

      extraDisposables.push(
        atlas,
        barkTex,
        leafTex,
        barkGeo,
        leavesGeo,
        bushGeo,
        rockGeo,
        logGeo,
        barkMat,
        leafMat,
        bushMat,
        rockMat,
        lobbyGrass
      );
    } catch (err) {
      if (err?.name !== "AbortError") {
        console.warn("Lobby nature assets failed to load:", err);
      }
    }
  })();

  // Interactive turntable rotation & zoom state
  let yaw = 0.62;
  let yawVel = 0;
  let pitch = 0.14;
  let targetPitch = 0.14;
  let dist = 14.5;
  let targetDist = 14.5;
  let lastInteract = performance.now();
  let dragging = null;

  const el = renderer.domElement;
  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
    dragging = { id: e.pointerId, x: e.clientX, y: e.clientY };
    yawVel = 0;
    lastInteract = performance.now();
    el.style.cursor = "grabbing";
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };
  const onPointerMove = (e) => {
    if (!dragging || dragging.id !== e.pointerId) return;
    const dx = e.clientX - dragging.x;
    const dy = e.clientY - dragging.y;
    dragging.x = e.clientX;
    dragging.y = e.clientY;
    yaw += dx * 0.0085;
    yawVel = dx * 0.0085;
    targetPitch = Math.max(0.11, Math.min(0.56, targetPitch + dy * 0.004));
    lastInteract = performance.now();
  };
  const endDrag = (e) => {
    if (!dragging || (e && dragging.id !== e.pointerId)) return;
    dragging = null;
    el.style.cursor = "grab";
    lastInteract = performance.now();
  };
  const onWheel = (e) => {
    e.preventDefault();
    targetDist = Math.max(9.8, Math.min(22, targetDist + Math.sign(e.deltaY) * 0.85));
    lastInteract = performance.now();
  };

  el.addEventListener("pointerdown", onPointerDown);
  el.addEventListener("pointermove", onPointerMove);
  el.addEventListener("pointerup", endDrag);
  el.addEventListener("pointercancel", endDrag);
  el.addEventListener("lostpointercapture", endDrag);
  el.addEventListener("wheel", onWheel, { passive: false });

  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;

    if (!dragging) {
      if (Math.abs(yawVel) > 0.0002) {
        yaw += yawVel * (dt * 60);
        yawVel *= Math.pow(0.92, dt * 60);
      } else if (now - lastInteract > 2600) {
        yaw += dt * 0.14;
      }
    }

    pitch += (targetPitch - pitch) * Math.min(1, dt * 8);
    dist += (targetDist - dist) * Math.min(1, dt * 8);

    pivot.rotation.y = yaw;
    tankObj.t.rotation.y = Math.sin(now * 0.00032) * 0.25;
    clouds.rotation.y += dt * 0.008;
    if (lobbyGrass) lobbyGrass.update(dt, now / 1000, 0, 0);

    const k = cam.aspect < 1 ? 1.28 : 1;
    const d = dist * k;
    cam.position.set(0, Math.sin(pitch) * d + 1.45, Math.cos(pitch) * d);
    cam.lookAt(0, 1.85, 0);

    renderer.render(scene, cam);
  });

  return {
    setLoadout: ({ hullId, hullColor, weaponIndex }) => {
      const nextHullId = hullId || currentHullId;
      const nextColor = typeof hullColor === "number" ? hullColor : getHullById(nextHullId).color;
      const nextWeapon = typeof weaponIndex === "number" ? weaponIndex : currentWeaponIndex;
      if (nextHullId !== currentHullId || nextColor !== currentHullColor) {
        currentHullId = nextHullId;
        currentHullColor = nextColor;
        currentWeaponIndex = nextWeapon;
        applyHullMesh(currentHullId, currentHullColor, currentWeaponIndex);
      } else if (nextWeapon !== currentWeaponIndex) {
        currentWeaponIndex = nextWeapon;
        if (!tankObj.isFbx) tankObj.setTurret(currentWeaponIndex, currentHullColor);
      }
    },
    resetView: () => {
      yaw = 0.62;
      yawVel = 0;
      targetPitch = 0.14;
      targetDist = 14.5;
      lastInteract = performance.now();
    },
    destroy: () => {
      disposed = true;
      abortCtrl.abort();
      renderer.setAnimationLoop(null);
      window.removeEventListener("resize", resize);
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("pointermove", onPointerMove);
      el.removeEventListener("pointerup", endDrag);
      el.removeEventListener("pointercancel", endDrag);
      el.removeEventListener("lostpointercapture", endDrag);
      el.removeEventListener("wheel", onWheel);
      groundTex.dispose();
      dirtTex.dispose();
      extraDisposables.forEach((d) => d.dispose?.());
      const geos = new Set();
      const mats = new Set();
      scene.traverse((obj) => {
        if (obj.geometry) geos.add(obj.geometry);
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => mats.add(m));
          else mats.add(obj.material);
        }
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      renderer.dispose();
      if (el.parentNode === host) host.removeChild(el);
    },
  };
}
