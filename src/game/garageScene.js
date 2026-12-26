import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { buildShowcaseTank } from "@/game/tankMesh";
import { loadFbxTank } from "@/game/fbxTankLoader";
import { getHullById } from "@/game/tankCatalog";

// Corrugated cobalt-blue sheet-metal wall texture (matching reference photo vibe)
function createBlueWallTexture() {
  const size = 512;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "#0e3876";
  ctx.fillRect(0, 0, size, size);

  // Vertical corrugated ribs with soft highlight & shadow bands
  const ribW = 24;
  for (let x = 0; x < size; x += ribW) {
    const g = ctx.createLinearGradient(x, 0, x + ribW, 0);
    g.addColorStop(0, "rgba(3,12,32,0.58)");
    g.addColorStop(0.28, "rgba(42,112,212,0.34)");
    g.addColorStop(0.65, "rgba(12,50,110,0.16)");
    g.addColorStop(1, "rgba(3,12,32,0.62)");
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, ribW, size);
  }

  // Subtle grime & lower shadow gradient
  const vGrad = ctx.createLinearGradient(0, 0, 0, size);
  vGrad.addColorStop(0, "rgba(10,30,64,0.22)");
  vGrad.addColorStop(0.55, "rgba(0,0,0,0)");
  vGrad.addColorStop(1, "rgba(6,18,40,0.38)");
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, size, size);

  let s = 4421;
  const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = rng() > 0.5 ? "rgba(130,190,255,0.06)" : "rgba(4,12,28,0.10)";
    ctx.fillRect(rng() * size, rng() * size, 3, 5);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.anisotropy = 4;
  return tex;
}

// Chalkboard-style tactical list painted right on the cobalt-blue back wall
function createWallChalkTexture() {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext("2d");

  ctx.clearRect(0, 0, c.width, c.height);

  ctx.save();
  ctx.strokeStyle = "rgba(218, 240, 255, 0.85)";
  ctx.fillStyle = "rgba(225, 244, 255, 0.9)";
  ctx.shadowColor = "rgba(100, 195, 255, 0.65)";
  ctx.shadowBlur = 10;

  ctx.font = "900 36px 'Barlow Condensed', system-ui, sans-serif";
  const leftLines = [
    "1. MK-IV WOODLAND",
    "2. DESERT VIPER",
    "3. ARCTIC FOX",
    "4. NIGHT OPS",
    "5. BAY 04 READY",
  ];
  leftLines.forEach((line, i) => {
    ctx.fillText(line, 110, 130 + i * 54);
  });

  // Hand-drawn bracket / arrow notes
  ctx.font = "800 28px 'Barlow Condensed', system-ui, sans-serif";
  ctx.fillText("TURRET LOADOUT", 520, 140);
  ctx.beginPath();
  ctx.moveTo(518, 152);
  ctx.lineTo(725, 152);
  ctx.lineWidth = 3;
  ctx.stroke();

  const rightLines = [
    "• CANNON   [45 DMG]",
    "• M.GUN    [RAPID]",
    "• MISSILES [MLRS]",
    "• RAILGUN  [100 DMG]",
  ];
  ctx.font = "700 24px monospace";
  rightLines.forEach((line, i) => {
    ctx.fillText(line, 520, 200 + i * 42);
  });

  // Curved tactical arrow
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(435, 245);
  ctx.quadraticCurveTo(475, 245, 508, 215);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(494, 214);
  ctx.lineTo(510, 213);
  ctx.lineTo(504, 229);
  ctx.stroke();

  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

// High multi-pane industrial window with warm golden-green sunlit foliage outside
function createWindowTexture() {
  const w = 512;
  const h = 192;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");

  const sky = ctx.createLinearGradient(0, 0, w, h);
  sky.addColorStop(0, "#d9cf7e");
  sky.addColorStop(0.5, "#b7c46a");
  sky.addColorStop(1, "#7ea352");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Soft sunlit foliage blobs outside the frosted glass
  let s = 9001;
  const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 90; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 12 + rng() * 34;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const pick = rng();
    if (pick < 0.35) g.addColorStop(0, "rgba(255,246,178,0.55)");
    else if (pick < 0.7) g.addColorStop(0, "rgba(104,132,52,0.5)");
    else g.addColorStop(0, "rgba(62,84,32,0.48)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dark steel mullions (grid of panes)
  ctx.fillStyle = "#1d2836";
  ctx.fillRect(0, 0, w, 10);
  ctx.fillRect(0, h - 10, w, 10);
  for (let x = 0; x <= w; x += 64) ctx.fillRect(x - 4, 0, 8, h);
  for (let y = 64; y < h; y += 64) ctx.fillRect(0, y - 3, w, 6);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

// Warm-dusty concrete workshop floor with cool blue shadows & oil stains
function createWorkshopFloorTexture() {
  const size = 512;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "#2f333a";
  ctx.fillRect(0, 0, size, size);

  let s = 3319;
  const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);

  // Subtle dusty tan/warm patches contrasted against cool blue shadows
  for (let i = 0; i < 42; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 24 + rng() * 90;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const warm = rng() > 0.42;
    g.addColorStop(0, warm ? "rgba(118,86,62,0.28)" : "rgba(16,44,88,0.30)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 5000; i++) {
    ctx.fillStyle = rng() > 0.5 ? "rgba(155,145,130,0.12)" : "rgba(22,30,44,0.16)";
    ctx.fillRect(rng() * size, rng() * size, 2, 2);
  }

  ctx.strokeStyle = "rgba(20,26,36,0.42)";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.anisotropy = 4;
  return tex;
}

// Weathered tan canvas tarp/rug sitting underneath the tank in the center
function createTarpTexture() {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "#5c4330";
  ctx.fillRect(0, 0, size, size);

  let s = 8123;
  const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 36; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 14 + rng() * 54;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rng() > 0.5 ? "rgba(142,106,76,0.30)" : "rgba(34,24,16,0.32)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(42,30,22,0.45)";
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, size - 8, size - 8);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Full-screen cobalt-blue industrial workshop garage inspired by the user's
 * reference photo: corrugated blue steel walls, glowing high multi-pane windows
 * with warm sunlit foliage glow, chalked back wall, overhead wooden shelf,
 * dual cool-white fluorescent battens, warm-dusty concrete floor with blue bounce
 * shadows, and all 17 real Garage_LowPoly_Lite_v1 GLB props.
 */
export function mountGarageScene(host, initialLoadout = {}) {
  host.replaceChildren();
  let disposed = false;
  let currentHullId = initialLoadout.hullId || "mk4-olive";
  let currentHullColor = typeof initialLoadout.hullColor === "number" ? initialLoadout.hullColor : getHullById(currentHullId).color;
  let currentWeaponIndex = typeof initialLoadout.weaponIndex === "number" ? initialLoadout.weaponIndex : 0;
  let swapSeq = 0;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.86;
  renderer.domElement.style.cssText =
    "position:fixed;inset:0;width:100%;height:100%;display:block;cursor:grab;";
  host.prepend(renderer.domElement);

  // Rich deep cobalt-blue atmosphere matching the reference garage
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x091f42);
  scene.fog = new THREE.Fog(0x0b254d, 20, 52);

  const cam = new THREE.PerspectiveCamera(44, 1, 0.5, 140);

  const resize = () => {
    const cap = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(cap);
    renderer.setSize(window.innerWidth, window.innerHeight);
    cam.aspect = window.innerWidth / window.innerHeight;
    cam.updateProjectionMatrix();
  };
  resize();
  window.addEventListener("resize", resize);

  // SIGNATURE LIGHTING: moody electric-blue shadows contrasted with warm golden window light & crisp overhead tubes
  const hemi = new THREE.HemisphereLight(0x4a92ff, 0x2b1d14, 0.36);
  scene.add(hemi);

  // Warm golden sunlight streaming diagonally across the concrete floor from the high windows
  const sunShaft = new THREE.DirectionalLight(0xffb454, 1.25);
  sunShaft.position.set(-9, 12, 8);
  sunShaft.castShadow = true;
  sunShaft.shadow.mapSize.set(1024, 1024);
  Object.assign(sunShaft.shadow.camera, {
    left: -14,
    right: 14,
    top: 14,
    bottom: -14,
    near: 1,
    far: 44,
  });
  sunShaft.shadow.bias = -0.0003;
  sunShaft.shadow.normalBias = 0.03;
  scene.add(sunShaft);

  // Cool electric-blue bounce rim light from the right/rear blue steel walls
  const blueBounce = new THREE.DirectionalLight(0x165ce8, 0.9);
  blueBounce.position.set(12, 6, -12);
  scene.add(blueBounce);

  // Crisp cool-white overhead fluorescent shop light right above the tank
  const fluoroL = new THREE.PointLight(0xcce8ff, 1.15, 16, 1.5);
  fluoroL.position.set(-3.2, 7.2, 0.5);
  scene.add(fluoroL);

  const fluoroR = new THREE.PointLight(0xcce8ff, 1.15, 16, 1.5);
  fluoroR.position.set(3.2, 7.2, 0.5);
  scene.add(fluoroR);

  // Deep electric-blue wall glow accent behind the tank
  const backGlow = new THREE.PointLight(0x1466ff, 1.8, 18, 1.4);
  backGlow.position.set(0, 3.6, -7.8);
  scene.add(backGlow);

  // Warm amber bounce pool on the left workbench side (sunlight through side windows)
  const warmWindowPool = new THREE.PointLight(0xff9d38, 1.6, 15, 1.5);
  warmWindowPool.position.set(-7.6, 4.4, -1.5);
  scene.add(warmWindowPool);

  // Textures
  const blueWallTex = createBlueWallTexture();
  const chalkTex = createWallChalkTexture();
  const winTex = createWindowTexture();
  const floorTex = createWorkshopFloorTexture();
  const tarpTex = createTarpTexture();

  // Floor
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 36),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.88, metalness: 0.08 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Worn dusty tan canvas tarp right beneath the tank (matches reference photo floor!)
  const tarp = new THREE.Mesh(
    new THREE.PlaneGeometry(9.2, 6.8),
    new THREE.MeshStandardMaterial({
      map: tarpTex,
      roughness: 0.96,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  tarp.rotation.x = -Math.PI / 2;
  tarp.rotation.z = 0.04;
  tarp.position.set(0, 0.025, 0.2);
  tarp.receiveShadow = true;
  scene.add(tarp);

  // Dark rubber shop mats flanking the workbench side
  const matDark = new THREE.MeshStandardMaterial({ color: 0x222933, roughness: 0.95 });
  for (const [mx, mz, mw, md, mr] of [
    [-6.6, 1.6, 2.6, 1.1, 0.03],
    [-6.4, -2.1, 2.2, 0.95, -0.05],
    [6.3, 0.8, 1.9, 1.0, 0.02],
  ]) {
    const rm = new THREE.Mesh(new THREE.BoxGeometry(mw, 0.04, md), matDark);
    rm.position.set(mx, 0.02, mz);
    rm.rotation.y = mr;
    rm.receiveShadow = true;
    scene.add(rm);
  }

  // Corrugated Cobalt-Blue Garage Box (Back, Left, Right walls + high rafters ceiling)
  const wallMat = new THREE.MeshStandardMaterial({
    map: blueWallTex,
    roughness: 0.62,
    metalness: 0.35,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x16498f,
    roughness: 0.55,
    metalness: 0.42,
  });
  const beamMat = new THREE.MeshStandardMaterial({
    color: 0x11366b,
    roughness: 0.6,
    metalness: 0.48,
  });
  const shelfMat = new THREE.MeshStandardMaterial({
    color: 0x7c6142,
    roughness: 0.88,
    metalness: 0.05,
  });

  // Back wall
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(24, 11), wallMat);
  backWall.position.set(0, 5.5, -10.4);
  backWall.receiveShadow = true;
  scene.add(backWall);

  // Subtle painted tactical chalkboard text on the cobalt-blue back wall
  const chalkPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(11.2, 5.4),
    new THREE.MeshBasicMaterial({ map: chalkTex, transparent: true, opacity: 0.92, depthWrite: false })
  );
  chalkPlane.position.set(0, 3.05, -10.34);
  scene.add(chalkPlane);

  // Left & right corrugated blue walls
  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(24, 11), wallMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-11.2, 5.5, 0);
  leftWall.receiveShadow = true;
  scene.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(24, 11), wallMat);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.position.set(11.2, 5.5, 0);
  rightWall.receiveShadow = true;
  scene.add(rightWall);

  // High ceiling deck
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.MeshStandardMaterial({ color: 0x10315f, roughness: 0.78, metalness: 0.3 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, 10.6, 0);
  scene.add(ceiling);

  // Structural blue steel framing studs & ceiling rafters
  for (const x of [-10.8, -6.5, -2.2, 2.2, 6.5, 10.8]) {
    const stud = new THREE.Mesh(new THREE.BoxGeometry(0.28, 10.8, 0.32), frameMat);
    stud.position.set(x, 5.4, -10.22);
    scene.add(stud);
  }
  for (const z of [-8.8, -4.4, 0, 4.4, 8.8]) {
    const rafter = new THREE.Mesh(new THREE.BoxGeometry(22.6, 0.34, 0.32), beamMat);
    rafter.position.set(0, 9.4, z);
    scene.add(rafter);

    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 10.8, 0.32), frameMat);
      post.position.set(s * 11.02, 5.4, z);
      scene.add(post);
    }
  }

  // Horizontal blue rail across the back wall
  const wallRail = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.24, 0.36), frameMat);
  wallRail.position.set(0, 6.1, -10.22);
  scene.add(wallRail);

  // Long overhead wooden shelf on the back wall (matching reference!)
  const backShelf = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.22, 1.35), shelfMat);
  backShelf.position.set(0, 5.15, -9.65);
  backShelf.castShadow = true;
  backShelf.receiveShadow = true;
  scene.add(backShelf);
  for (const sx of [-6.4, -3.2, 0, 3.2, 6.4]) {
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.72, 1.2), beamMat);
    br.position.set(sx, 4.72, -9.7);
    scene.add(br);
  }

  // High glowing multi-pane industrial windows (warm golden-green foliage light!)
  const winMat = new THREE.MeshBasicMaterial({ map: winTex, fog: false });
  const backWin = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 2.35), winMat);
  backWin.position.set(-1.4, 7.6, -10.28);
  scene.add(backWin);

  const backWinRight = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.35), winMat);
  backWinRight.position.set(7.4, 7.6, -10.28);
  scene.add(backWinRight);

  // Side frosted windows on the left wall casting warm sunlight onto the workbenches
  for (const wz of [-4.2, 1.6]) {
    const sWin = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 3.1), winMat);
    sWin.rotation.y = Math.PI / 2;
    sWin.position.set(-11.08, 4.9, wz);
    scene.add(sWin);
  }

  // Real Garage_LowPoly_Lite_v1 GLB props
  const propGroup = new THREE.Group();
  scene.add(propGroup);
  const loader = new GLTFLoader();
  const glbCache = new Map();

  const loadModel = async (file) => {
    if (glbCache.has(file)) return glbCache.get(file).clone(true);
    const gltf = await loader.loadAsync(`./assets/garage/${file}`);
    const root = gltf.scene;
    root.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    glbCache.set(file, root);
    return root.clone(true);
  };

  const placeProp = async (file, x, y, z, scale = 1, ry = 0, rx = 0, rz = 0, autoGround = true) => {
    try {
      const m = await loadModel(file);
      if (disposed) return null;
      m.scale.setScalar(scale);
      m.rotation.set(rx, ry, rz);
      m.position.set(x, y, z);
      m.updateMatrixWorld(true);
      if (autoGround) {
        const box = new THREE.Box3().setFromObject(m);
        if (Number.isFinite(box.min.y)) {
          m.position.y += y - box.min.y;
        }
      }
      propGroup.add(m);
      return m;
    } catch (err) {
      if (!disposed) console.warn("Garage prop failed:", file, err);
      return null;
    }
  };

  Promise.allSettled([
    // Overhead cool-white glowing fluorescent battens (matching reference!)
    placeProp("fluorescent_batten_on.glb", -3.2, 8.75, -0.8, 2.8, Math.PI / 2, 0, 0, false),
    placeProp("fluorescent_batten_on.glb", 3.2, 8.75, -0.8, 2.8, Math.PI / 2, 0, 0, false),
    placeProp("fluorescent_batten_on.glb", 0, 8.85, -6.2, 2.6, 0, 0, 0, false),

    // Back overhead wooden shelf clutter
    placeProp("cardboard_box_m_used.glb", -5.2, 5.26, -9.55, 1.5, 0.08),
    placeProp("oil_bottle_5l.glb", -3.4, 5.26, -9.55, 1.45, 0.25),
    placeProp("paint_tins.glb", -2.1, 5.26, -9.5, 1.45, -0.2),
    placeProp("jerry_can_used.glb", -0.6, 5.26, -9.55, 1.55, 0.12),
    placeProp("cardboard_box_m_used.glb", 1.2, 5.26, -9.55, 1.45, -0.1),
    placeProp("bucket_metal_used.glb", 2.9, 5.26, -9.5, 1.4, 0.3),
    placeProp("oil_bottle_5l.glb", 4.3, 5.26, -9.55, 1.5, -0.35),
    placeProp("paint_tins.glb", 5.6, 5.26, -9.5, 1.45, 0.15),

    // Long left workshop bench line (like reference!)
    placeProp("workbench_1_8_used.glb", -9.3, 0, -4.4, 1.9, Math.PI / 2),
    placeProp("workbench_1_8_used.glb", -9.3, 0, -0.6, 1.9, Math.PI / 2),
    placeProp("pegboard_panel_1_2.glb", -10.95, 2.5, -4.4, 1.85, Math.PI / 2, 0, 0, false),
    placeProp("pegboard_panel_1_2.glb", -10.95, 2.5, -0.6, 1.85, Math.PI / 2, 0, 0, false),
    placeProp("paint_tins.glb", -9.0, 1.72, -5.1, 1.55, 0.35),
    placeProp("oil_bottle_5l.glb", -9.1, 1.72, -3.5, 1.5, -0.4),
    placeProp("cardboard_box_m_used.glb", -9.0, 1.72, -1.2, 1.25, 0.18),
    placeProp("tool_chest_used.glb", -9.4, 0, 2.8, 1.85, Math.PI / 2 + 0.06),
    placeProp("shop_stool_used.glb", -7.4, 0, -2.6, 1.7, 0.4),
    placeProp("oil_drum_used.glb", -8.3, 0, -7.8, 1.85, 0.25),
    placeProp("jerry_can_used.glb", -6.9, 0, -7.6, 1.85, 0.5),
    placeProp("bucket_metal_used.glb", -6.9, 0, -6.1, 1.7, 0.3),

    // Right corner tall tool chest, drums, door, spare wheels, floor jack & stands
    placeProp("tool_chest_used.glb", 8.6, 0, -8.5, 2.0, -0.1),
    placeProp("door_side_used.glb", 10.95, 0, -5.2, 1.85, -Math.PI / 2),
    placeProp("oil_drum_used.glb", 9.3, 0, -2.0, 1.85, 0.8),
    placeProp("oil_drum_used.glb", 8.2, 0, -1.1, 1.85, -0.4),
    placeProp("jerry_can_used.glb", 7.6, 0, -2.3, 1.8, -0.35),
    placeProp("car_wheel_used.glb", 9.2, 0, 1.2, 1.9, 0.1),
    placeProp("car_wheel_used.glb", 9.2, 0.52, 1.2, 1.9, 0.9),
    placeProp("cardboard_box_m_used.glb", 8.9, 0, 3.6, 1.85, -0.2),
    placeProp("trolley_jack_used.glb", 5.8, 0, 2.1, 1.85, -0.68),
    placeProp("axle_stand_used.glb", 6.2, 0, -0.5, 1.8, 0.25),
    placeProp("axle_stand_used.glb", 6.9, 0, -1.4, 1.8, -0.4),
    placeProp("oil_drain_pan.glb", 5.1, 0, -2.8, 1.85, 0.15),
    placeProp("bucket_metal_used.glb", 6.4, 0, 3.5, 1.75, 0.5),
    placeProp("broom_leaning.glb", 10.65, 0, -0.2, 1.8, -Math.PI / 2 - 0.15),
  ]);

  // Player's live 3D tank centered on the worn canvas tarp in the middle of the garage
  const pivot = new THREE.Group();
  let tankObj = buildShowcaseTank(currentHullColor, currentWeaponIndex);
  tankObj.g.position.set(0, 0.05, 0);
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
      custom.g.position.set(0, 0.05, 0);
      custom.t.rotation.y = rotY;
      pivot.add(custom.g);
      tankObj = custom;
    } else {
      if (disposed || seq !== swapSeq) return;
      const rotY = tankObj?.t?.rotation?.y || 0;
      pivot.remove(tankObj.g);
      tankObj = buildShowcaseTank(hullColor, weaponIndex);
      tankObj.g.position.set(0, 0.05, 0);
      tankObj.t.rotation.y = rotY;
      pivot.add(tankObj.g);
    }
  };
  if (getHullById(currentHullId).fbx) {
    applyHullMesh(currentHullId, currentHullColor, currentWeaponIndex);
  }

  // Interactive 360° drag-to-rotate & scroll-to-zoom
  let yaw = 0.68;
  let yawVel = 0;
  let pitch = 0.17;
  let targetPitch = 0.17;
  let dist = 11.4;
  let targetDist = 11.4;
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
    yaw += dx * 0.009;
    yawVel = dx * 0.009;
    targetPitch = Math.max(0.06, Math.min(0.54, targetPitch + dy * 0.004));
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
    targetDist = Math.max(7.6, Math.min(13.8, targetDist + Math.sign(e.deltaY) * 0.75));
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
      } else if (now - lastInteract > 2200) {
        yaw += dt * 0.14;
      }
    }

    pitch += (targetPitch - pitch) * Math.min(1, dt * 8);
    dist += (targetDist - dist) * Math.min(1, dt * 8);

    pivot.rotation.y = yaw;
    tankObj.t.rotation.y = Math.sin(now * 0.0004) * 0.16;

    const k = cam.aspect < 1 ? 1.15 : 1;
    const d = dist * k;
    cam.position.set(0, Math.sin(pitch) * d + 1.45, Math.cos(pitch) * d);
    cam.lookAt(0, 1.45, -1.2);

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
    destroy: () => {
      disposed = true;
      renderer.setAnimationLoop(null);
      window.removeEventListener("resize", resize);
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("pointermove", onPointerMove);
      el.removeEventListener("pointerup", endDrag);
      el.removeEventListener("pointercancel", endDrag);
      el.removeEventListener("lostpointercapture", endDrag);
      el.removeEventListener("wheel", onWheel);
      blueWallTex.dispose();
      chalkTex.dispose();
      winTex.dispose();
      floorTex.dispose();
      tarpTex.dispose();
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
