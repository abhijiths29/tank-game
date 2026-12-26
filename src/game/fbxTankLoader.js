import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const loader = new FBXLoader();
const gltfLoader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();
const glbCache = new Map();

function loadNormalizedTurretGlb(glbFile, targetWidth = 1.65) {
  const promise = glbCache.has(glbFile)
    ? Promise.resolve(glbCache.get(glbFile))
    : gltfLoader.loadAsync(`./assets/tanks/${glbFile}`).then((gltf) => {
        glbCache.set(glbFile, gltf.scene);
        return gltf.scene;
      });
  return promise
    .then((rawScene) => {
      const clone = rawScene.clone(true);
      let baseNode = null;
      clone.traverse((n) => {
        if (!n.isMesh) return;
        n.castShadow = true;
        n.receiveShadow = true;
        n.frustumCulled = false;
        const nm = (n.name || "").toLowerCase();
        if (!baseNode && (nm.startsWith("base") || nm.startsWith("pivot"))) {
          baseNode = n;
        }
        // Preserve the EXACT original asset textures & colors from viper_turret.glb!
        // Only disable alphaMode:'BLEND' so nothing turns translucent after JPEG compression.
        const mats = Array.isArray(n.material) ? n.material : [n.material];
        const fixed = mats.map((m) => {
          if (!m) return m;
          const c = m.clone();
          c.transparent = false;
          c.opacity = 1;
          c.alphaTest = 0;
          c.depthWrite = true;
          c.side = THREE.DoubleSide;
          c.needsUpdate = true;
          return c;
        });
        n.material = Array.isArray(n.material) ? fixed : fixed[0];
      });
      clone.updateMatrixWorld(true);
      const b0 = computeVisibleBox(clone);
      const s0 = new THREE.Vector3();
      b0.getSize(s0);
      const horizMax = Math.max(s0.x, s0.z, 0.001);
      const scale = targetWidth / horizMax;
      clone.scale.setScalar(scale);
      clone.updateMatrixWorld(true);
      const b1 = computeVisibleBox(clone);
      // Center X/Z strictly on the Base/Pivot column so the turret sits DEAD-CENTER on the ring
      // instead of shifting backward because of the long barrel!
      const anchorBox = baseNode ? new THREE.Box3().setFromObject(baseNode) : b1;
      const anchorCenter = new THREE.Vector3();
      anchorBox.getCenter(anchorCenter);
      clone.position.x -= anchorCenter.x;
      clone.position.z -= anchorCenter.z;
      clone.position.y -= b1.min.y;
      const wrap = new THREE.Group();
      wrap.add(clone);
      return wrap;
    })
    .catch((err) => {
      console.warn("Failed to load turret GLB:", glbFile, err);
      return null;
    });
}

const texCache = new Map();

function getTankTexture(texFile = "colorAtlas.png") {
  if (!texCache.has(texFile)) {
    texCache.set(
      texFile,
      new Promise((resolve) => {
        texLoader.load(
          `./assets/tanks/${texFile}`,
          (t) => {
            if ("colorSpace" in t) t.colorSpace = "srgb";
            else if ("encoding" in t) t.encoding = 3001; // THREE.sRGBEncoding
            t.needsUpdate = true;
            resolve(t);
          },
          undefined,
          () => resolve(null)
        );
      })
    );
  }
  return texCache.get(texFile);
}

/**
 * Computes a Box3 strictly over visible Mesh descendants so hidden turrets/guns
 * never skew the hull's center on the garage tarp or battlefield pivot.
 */
function computeVisibleBox(obj) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const tmp = new THREE.Box3();
  let found = false;
  obj.traverse((node) => {
    if (!node.isMesh) return;
    let cur = node;
    while (cur) {
      if (!cur.visible) return;
      cur = cur.parent;
    }
    tmp.setFromObject(node);
    if (!found) {
      box.copy(tmp);
      found = true;
    } else {
      box.union(tmp);
    }
  });
  return found ? box : new THREE.Box3().setFromObject(obj);
}

/**
 * Loads and normalizes a Low Poly German Tank FBX model:
 * - Preserves the EXACT original FBX chain/track meshes & colorAtlas.png material (no added boxes, no flicker)
 * - Hides built-in FBX turret/gun FIRST so hull centers cleanly at (0, 0)
 * - Returns exact turretMount position for our matching-color custom turret
 * - Builds centered axle pivots for road wheels so they spin cleanly while driving
 */
const fbxCache = new Map();

export async function loadFbxTank(fileName, targetLength = 4.8, options = {}) {
  const texFile = options?.textureFile || "colorAtlas.png";
  const isTruck = !!options?.isTruck;
  const turretGlb = options?.turretGlb || null;
  const [atlas, raw, turretGlbModel] = await Promise.all([
    getTankTexture(texFile),
    fbxCache.has(fileName)
      ? Promise.resolve(fbxCache.get(fileName))
      : loader.loadAsync(`./assets/tanks/${fileName}`).then((obj) => {
          fbxCache.set(fileName, obj);
          return obj;
        }),
    turretGlb ? loadNormalizedTurretGlb(turretGlb, 1.65) : Promise.resolve(null),
  ]);

  const model = raw.clone(true);

  let rawTurret = null;
  let rawGun = null;
  model.traverse((node) => {
    const nm = node.name || "";
    if (!rawTurret && /^turret$/i.test(nm)) rawTurret = node;
    if (!rawGun && /^(gun|barrel)$/i.test(nm)) rawGun = node;
  });
  if (!rawTurret) {
    model.traverse((node) => {
      if (!rawTurret && /turret|tower|head/i.test(node.name || "")) rawTurret = node;
    });
  }

  const wheelNodes = [];
  const trackMeshes = [];
  model.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    const fullName = `${node.name || ""} ${node.parent?.name || ""}`;
    if (!isTruck && /track/i.test(fullName)) {
      // Exact original FBX track mesh (no added boxes, no UV dependency!)
      node.material = new THREE.MeshStandardMaterial({
        color: 0x47494a,
        roughness: 0.78,
        metalness: 0.14,
      });
      trackMeshes.push(node);
    } else {
      node.material = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: atlas || null,
        roughness: 0.72,
        metalness: 0.16,
      });
    }
    if (/wheel|tire/i.test(fullName)) {
      if (isTruck) {
        node.visible = false; // Replaced with real sculpted 3D off-road tire + alloy rim below!
      }
      wheelNodes.push(node);
    }
  });

  // Hide built-in turret & gun BEFORE measuring bounding box!
  if (rawTurret) rawTurret.visible = false;
  if (rawGun) rawGun.visible = false;

  const rawBox = computeVisibleBox(model);
  const size = new THREE.Vector3();
  rawBox.getSize(size);
  const maxHoriz = Math.max(size.x, size.z, 0.001);
  const scale = targetLength / maxHoriz;
  model.scale.setScalar(scale);

  if (size.x > size.z * 1.15) {
    model.rotation.y = Math.PI / 2;
  }

  const normBox = computeVisibleBox(model);
  const normCenter = new THREE.Vector3();
  normBox.getCenter(normCenter);
  model.position.x -= normCenter.x;
  model.position.z -= normCenter.z;
  model.position.y -= normBox.min.y;

  const root = new THREE.Group();
  root.add(model);
  root.updateMatrixWorld(true);

  let turretMount = { x: 0, y: Math.max(1.2, normBox.max.y - normBox.min.y - 0.12), z: 0 };
  if (isTruck) {
    // Low, sturdy military Technical flatbed gun-deck + ammo crates + braced turret ring
    // Anchors the Viper MG solidly inside the Jeep trunkbed instead of towering on a skinny post!
    const truckH = normBox.max.y - normBox.min.y;
    const truckW = Math.max(1.4, normBox.max.x - normBox.min.x);
    const truckL = Math.max(0.5, normBox.max.z - normBox.min.z);
    const bedY = Math.max(0.72, truckH * 0.40);
    const mountZ = -truckL * 0.22;
    const mountY = truckH * 0.90;
    const pedestalH = Math.max(0.32, mountY - bedY);

    const deckMat = new THREE.MeshStandardMaterial({ color: 0x3b4238, roughness: 0.76, metalness: 0.34 });
    const armorMat = new THREE.MeshStandardMaterial({ color: 0x2a2e28, roughness: 0.62, metalness: 0.52 });
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x5c6642, roughness: 0.85, metalness: 0.1 });
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x232520, roughness: 0.7, metalness: 0.35 });

    // Full-width armored flatbed mounting deck sitting snugly inside the trunkbed
    const deck = new THREE.Mesh(new THREE.BoxGeometry(truckW * 0.78, 0.16, truckL * 0.36), deckMat);
    deck.position.set(0, bedY + 0.08, mountZ);
    deck.castShadow = true;
    deck.receiveShadow = true;
    root.add(deck);

    // Wide beveled steel turret base plinth bolted onto the bed deck
    const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.88, 0.16, 8), armorMat);
    basePlate.position.set(0, bedY + 0.22, mountZ);
    basePlate.castShadow = true;
    basePlate.receiveShadow = true;
    root.add(basePlate);

    // Stubby reinforced armored gun-ring turret drum
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, pedestalH, 10), deckMat);
    column.position.set(0, bedY + 0.16 + pedestalH * 0.5, mountZ);
    column.castShadow = true;
    column.receiveShadow = true;
    root.add(column);

    // 4 low angled steel gusset braces locking the drum to the deck
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.11, pedestalH * 0.82, 0.18), armorMat);
      strut.position.set(Math.sin(ang) * 0.52, bedY + 0.16 + pedestalH * 0.34, mountZ + Math.cos(ang) * 0.52);
      strut.rotation.y = ang;
      strut.rotation.x = 0.48;
      strut.castShadow = true;
      root.add(strut);
    }

    // Upper rotating steel turret ring collar
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.56, 0.14, 12), armorMat);
    ring.position.set(0, mountY + 0.02, mountZ);
    ring.castShadow = true;
    ring.receiveShadow = true;
    root.add(ring);

    // Military olive ammo crate tucked neatly on the rear-left of the trunkbed
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.62), crateMat);
    crate.position.set(-truckW * 0.28, bedY + 0.29, mountZ - 0.52);
    crate.castShadow = true;
    root.add(crate);
    const crateStrap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.06, 0.64), strapMat);
    crateStrap.position.set(-truckW * 0.28, bedY + 0.39, mountZ - 0.52);
    root.add(crateStrap);

    turretMount = { x: 0, y: mountY + 0.08, z: mountZ };
  } else if (rawTurret) {
    rawTurret.visible = true;
    root.updateMatrixWorld(true);
    const tBox = new THREE.Box3().setFromObject(rawTurret);
    rawTurret.visible = false;
    const tCenter = new THREE.Vector3();
    tBox.getCenter(tCenter);
    root.worldToLocal(tCenter);
    const tMin = tBox.min.clone();
    root.worldToLocal(tMin);
    turretMount = {
      x: tCenter.x,
      y: Math.max(1.15, tMin.y - 0.05),
      z: tCenter.z,
    };
  }

  // Centered axle pivots for spinning road wheels (+ steering pivots for front Jeep tires!)
  const wheelPivots = [];
  for (const wMesh of wheelNodes) {
    root.updateMatrixWorld(true);
    const wBox = new THREE.Box3().setFromObject(wMesh);
    const wCenter = new THREE.Vector3();
    const wSize = new THREE.Vector3();
    wBox.getCenter(wCenter);
    wBox.getSize(wSize);
    root.worldToLocal(wCenter);

    const isFront = isTruck && wCenter.z > 0.25;
    let steerPivot = null;
    const pivot = new THREE.Group();
    if (isFront) {
      steerPivot = new THREE.Group();
      steerPivot.position.copy(wCenter);
      root.add(steerPivot);
      steerPivot.add(pivot);
    } else {
      pivot.position.copy(wCenter);
      root.add(pivot);
    }
    if (isTruck) {
      // Real sculpted 3D military 4x4 off-road tire + staggered tread lugs + steel alloy rim
      const rTire = Math.max(0.28, wSize.y * 0.49);
      const wTire = Math.max(0.24, Math.min(0.46, wSize.x * 0.96));
      const rubberMat = new THREE.MeshStandardMaterial({ color: 0x1d1f21, roughness: 0.92, metalness: 0.04 });
      const lugMat = new THREE.MeshStandardMaterial({ color: 0x2d3033, roughness: 0.88, metalness: 0.06 });
      const rimMat = new THREE.MeshStandardMaterial({ color: 0x62686c, roughness: 0.36, metalness: 0.72 });
      const hubMat = new THREE.MeshStandardMaterial({ color: 0x2b2e30, roughness: 0.55, metalness: 0.65 });

      const wheelGroup = new THREE.Group();
      // HOLLOW outer rubber tire tread band (openEnded=true so the rim inside is 100% visible!)
      const carcass = new THREE.Mesh(
        new THREE.CylinderGeometry(rTire * 0.94, rTire * 0.94, wTire, 24, 1, true).rotateZ(Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0x1d1f21, roughness: 0.92, metalness: 0.04, side: THREE.DoubleSide })
      );
      carcass.castShadow = true;
      carcass.receiveShadow = true;
      wheelGroup.add(carcass);

      // Annular rubber sidewalls (with a REAL open hole for the alloy wheel rim!)
      const swMat = new THREE.MeshStandardMaterial({ color: 0x202225, roughness: 0.9, metalness: 0.05, side: THREE.DoubleSide });
      const swRingGeo = new THREE.RingGeometry(rTire * 0.55, rTire * 0.94, 24).rotateY(Math.PI / 2);
      for (const sgn of [-1, 1]) {
        const swFace = new THREE.Mesh(swRingGeo, swMat);
        swFace.position.x = sgn * (wTire * 0.50);
        wheelGroup.add(swFace);
      }

      // 18 staggered chunky 3D off-road rubber tread grip blocks around the tire circumference
      const lugCount = 18;
      const lugGeo = new THREE.BoxGeometry(wTire * 0.46, rTire * 0.14, rTire * 0.22);
      for (let i = 0; i < lugCount; i++) {
        const ang = (i / lugCount) * Math.PI * 2;
        const sideShift = (i % 2 === 0 ? -1 : 1) * (wTire * 0.24);
        const lug = new THREE.Mesh(lugGeo, lugMat);
        lug.position.set(sideShift, Math.cos(ang) * rTire * 0.94, Math.sin(ang) * rTire * 0.94);
        lug.rotation.x = ang;
        lug.rotation.y = sideShift > 0 ? 0.22 : -0.22;
        lug.castShadow = true;
        wheelGroup.add(lug);
      }

      // Real deep-dish military 4x4 beadlock alloy rim (recessed barrel, stepped lip, twin spokes, brake rotor, bolts)
      const outerSign = wCenter.x >= 0 ? 1 : -1;
      const darkBarrelMat = new THREE.MeshStandardMaterial({ color: 0x151719, roughness: 0.78, metalness: 0.35 });
      const dishMat = new THREE.MeshStandardMaterial({ color: 0x8e959a, roughness: 0.28, metalness: 0.85 });
      const beadMat = new THREE.MeshStandardMaterial({ color: 0x262a2e, roughness: 0.48, metalness: 0.72 });
      const rotorMat = new THREE.MeshStandardMaterial({ color: 0x4b4e52, roughness: 0.52, metalness: 0.68 });
      const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc2c9ce, roughness: 0.22, metalness: 0.92 });

      // Deep recessed dark inner wheel barrel (gives real depth behind the spokes!)
      const innerBarrel = new THREE.Mesh(
        new THREE.CylinderGeometry(rTire * 0.56, rTire * 0.56, wTire * 0.80, 20).rotateZ(Math.PI / 2),
        darkBarrelMat
      );
      wheelGroup.add(innerBarrel);

      // Stepped inner disc brake rotor visible behind the spokes
      const rotor = new THREE.Mesh(
        new THREE.CylinderGeometry(rTire * 0.38, rTire * 0.38, 0.04, 18).rotateZ(Math.PI / 2),
        rotorMat
      );
      rotor.position.x = outerSign * (wTire * 0.26);
      wheelGroup.add(rotor);

      // Brushed alloy deep-dish outer rim flange
      const flangeGeo = new THREE.TorusGeometry(rTire * 0.54, rTire * 0.042, 8, 22).rotateY(Math.PI / 2);
      for (const sgn of [-1, 1]) {
        const flange = new THREE.Mesh(flangeGeo, dishMat);
        flange.position.x = sgn * (wTire * 0.41);
        wheelGroup.add(flange);
      }

      // Dark outer beadlock clamp ring + 10 chrome beadlock perimeter bolts
      const beadRing = new THREE.Mesh(
        new THREE.TorusGeometry(rTire * 0.51, rTire * 0.036, 6, 20).rotateY(Math.PI / 2),
        beadMat
      );
      beadRing.position.x = outerSign * (wTire * 0.435);
      wheelGroup.add(beadRing);

      const beadBoltGeo = new THREE.CylinderGeometry(rTire * 0.019, rTire * 0.019, 0.032, 6).rotateZ(Math.PI / 2);
      for (let k = 0; k < 10; k++) {
        const ka = (k / 10) * Math.PI * 2;
        const bb = new THREE.Mesh(beadBoltGeo, chromeMat);
        bb.position.set(
          outerSign * (wTire * 0.452),
          Math.cos(ka) * rTire * 0.51,
          Math.sin(ka) * rTire * 0.51
        );
        wheelGroup.add(bb);
      }

      // 5 sculpted twin-split alloy spokes angled inward for real deep-dish concavity
      const spokePairGeo = new THREE.BoxGeometry(0.038, rTire * 0.34, rTire * 0.072);
      for (let s = 0; s < 5; s++) {
        const sa = (s / 5) * Math.PI * 2;
        for (const side of [-1, 1]) {
          const sp = new THREE.Mesh(spokePairGeo, dishMat);
          const offA = sa + side * 0.13;
          sp.position.set(
            outerSign * (wTire * 0.385),
            Math.cos(offA) * rTire * 0.32,
            Math.sin(offA) * rTire * 0.32
          );
          sp.rotation.x = offA;
          // Angle spoke slightly inward from rim edge into recessed center bowl
          sp.rotation.z = outerSign * Math.cos(offA) * -0.18;
          sp.rotation.y = outerSign * Math.sin(offA) * 0.18;
          wheelGroup.add(sp);
        }
      }

      // Machined dark center hub bowl + raised axle cap + 5 chrome lug nuts
      const hubBowl = new THREE.Mesh(
        new THREE.CylinderGeometry(rTire * 0.21, rTire * 0.24, 0.09, 14).rotateZ(Math.PI / 2),
        beadMat
      );
      hubBowl.position.x = outerSign * (wTire * 0.36);
      wheelGroup.add(hubBowl);

      const hubCap = new THREE.Mesh(
        new THREE.CylinderGeometry(rTire * 0.11, rTire * 0.13, 0.11, 10).rotateZ(Math.PI / 2),
        chromeMat
      );
      hubCap.position.x = outerSign * (wTire * 0.40);
      wheelGroup.add(hubCap);

      const lugBoltGeo = new THREE.CylinderGeometry(rTire * 0.025, rTire * 0.025, 0.048, 6).rotateZ(Math.PI / 2);
      for (let b = 0; b < 5; b++) {
        const ba = (b / 5) * Math.PI * 2 + 0.31;
        const lb = new THREE.Mesh(lugBoltGeo, chromeMat);
        lb.position.set(
          outerSign * (wTire * 0.415),
          Math.cos(ba) * rTire * 0.165,
          Math.sin(ba) * rTire * 0.165
        );
        wheelGroup.add(lb);
      }

      pivot.add(wheelGroup);
    } else {
      pivot.attach(wMesh);
    }
    wheelPivots.push({
      pivot,
      steerPivot,
      radius: Math.max(0.2, wSize.y * 0.5),
    });
  }

  // Attach a zero-flicker local-space perimeter tread shader onto the EXACT original FBX track meshes
  // (ignores the broken 8x1 palette UVs, adds ZERO extra geometry, rolls smoothly forward & backward!).
  const trackUniforms = [];
  for (const tMesh of trackMeshes) {
    root.updateMatrixWorld(true);
    const tb = new THREE.Box3().setFromObject(tMesh);
    const tMin = tb.min.clone();
    const tMax = tb.max.clone();
    root.worldToLocal(tMin);
    root.worldToLocal(tMax);
    const cx = (tMin.x + tMax.x) * 0.5;
    const halfW = Math.max(0.12, (tMax.x - tMin.x) * 0.5);
    const cy = (tMin.y + tMax.y) * 0.5;
    const halfH = Math.max(0.18, (tMax.y - tMin.y) * 0.5);
    const zBack = tMin.z + halfH;
    const zFront = tMax.z - halfH;
    const straightLen = Math.max(0.1, zFront - zBack);
    const arcLen = Math.PI * halfH;
    const totalLen = 2 * straightLen + 2 * arcLen;

    const u = {
      uTrackPhase: { value: 0 },
      uCx: { value: cx },
      uHalfW: { value: halfW },
      uCy: { value: cy },
      uR: { value: halfH },
      uZBack: { value: zBack },
      uZFront: { value: zFront },
      uStraight: { value: straightLen },
      uArc: { value: arcLen },
      uTotal: { value: totalLen },
    };
    trackUniforms.push(u);

    // Precompute root-local matrix relative to this track mesh so vertex shader is invariant to tank movement/yaw
    const toRoot = new THREE.Matrix4().multiplyMatrices(
      new THREE.Matrix4().copy(root.matrixWorld).invert(),
      tMesh.matrixWorld
    );
    const mat = tMesh.material;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.uniforms.uToRoot = { value: toRoot };
      sh.vertexShader =
        "uniform mat4 uToRoot;\nvarying vec3 vTrkPos;\n" +
        sh.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvec4 _rp = uToRoot * vec4(transformed, 1.0);\nvTrkPos = _rp.xyz;"
        );
      sh.fragmentShader =
        "uniform float uTrackPhase,uCx,uHalfW,uCy,uR,uZBack,uZFront,uStraight,uArc,uTotal;\nvarying vec3 vTrkPos;\n" +
        sh.fragmentShader.replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          float _y = vTrkPos.y - uCy;
          float _z = vTrkPos.z;
          float _u = clamp((vTrkPos.x - uCx) / max(0.001, uHalfW), -1.0, 1.0);
          float _s = 0.0;
          if (_z > uZFront) {
            float _a = atan(_y, _z - uZFront);
            _s = uStraight + (1.5707963 - _a) * uR;
          } else if (_z < uZBack) {
            // Clockwise from bottom (-pi/2) -> rear (pi) -> top (+pi/2) matching top/front/bottom flow
            float _a = atan(_y, _z - uZBack);
            float _cw = -1.5707963 - _a;
            if (_cw < 0.0) _cw += 6.2831853;
            _s = 2.0 * uStraight + uArc + _cw * uR;
          } else if (_y >= 0.0) {
            _s = _z - uZBack;
          } else {
            _s = uStraight + uArc + (uZFront - _z);
          }
          // Interlocking chevron V-tread rubber/steel grip pattern (NO plain straight lines!)
          float _chevShift = abs(_u) * 0.24;
          float _sideStag = step(0.0, _u) * 0.5;
          float _p = fract((_s - uTrackPhase) * 3.8 - _chevShift + _sideStag * 0.22);
          // Raised chunky lug pad separated by deep recessed tread valleys
          float _lug = smoothstep(0.14, 0.24, _p) * (1.0 - smoothstep(0.62, 0.72, _p));
          // Center split spine groove (classic armored track / heavy off-road tire grip)
          float _centerGroove = smoothstep(0.03, 0.14, abs(_u));
          // Crisp side-edge shoulder bevels
          float _edgeMask = 1.0 - smoothstep(0.82, 0.98, abs(_u));
          // Secondary outer rubber grip shoulder teeth
          float _tooth = smoothstep(0.28, 0.36, fract((_s - uTrackPhase) * 3.8 + _sideStag * 0.5)) * (1.0 - smoothstep(0.68, 0.76, fract((_s - uTrackPhase) * 3.8 + _sideStag * 0.5)));
          float _grip = max(_lug * _centerGroove * _edgeMask, _tooth * smoothstep(0.68, 0.80, abs(_u)) * 0.85);
          // High-contrast recessed rubber trough vs raised steel grip cleat
          diffuseColor.rgb = mix(diffuseColor.rgb * 0.42, diffuseColor.rgb * 1.28, _grip);`
        );
    };
    mat.customProgramCacheKey = () => "fbx-rolling-grip-track-v2";
  }

  return {
    model: root,
    turretMesh: null,
    turretMount,
    turretGlbModel,
    wheelPivots,
    trackUniforms,
  };
}
