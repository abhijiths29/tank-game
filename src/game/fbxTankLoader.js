import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";

const loader = new FBXLoader();
const texLoader = new THREE.TextureLoader();

let atlasPromise = null;
const fbxCache = new Map();

function getColorAtlas() {
  if (!atlasPromise) {
    atlasPromise = new Promise((resolve) => {
      texLoader.load(
        "./assets/tanks/colorAtlas.png",
        (t) => {
          if ("colorSpace" in t) t.colorSpace = "srgb";
          else if ("encoding" in t) t.encoding = 3001; // THREE.sRGBEncoding
          t.needsUpdate = true;
          resolve(t);
        },
        undefined,
        () => resolve(null)
      );
    });
  }
  return atlasPromise;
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
export async function loadFbxTank(fileName, targetLength = 4.8) {
  const [atlas, raw] = await Promise.all([
    getColorAtlas(),
    fbxCache.has(fileName)
      ? Promise.resolve(fbxCache.get(fileName))
      : loader.loadAsync(`./assets/tanks/${fileName}`).then((obj) => {
          fbxCache.set(fileName, obj);
          return obj;
        }),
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
    if (/track/i.test(fullName)) {
      // Exact original FBX track mesh (no added boxes, no UV dependency!)
      node.material = new THREE.MeshStandardMaterial({
        color: 0x47494a,
        roughness: 0.72,
        metalness: 0.16,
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
    if (/wheel/i.test(fullName)) {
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
  if (rawTurret) {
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

  // Centered axle pivots for spinning road wheels
  const wheelPivots = [];
  for (const wMesh of wheelNodes) {
    root.updateMatrixWorld(true);
    const wBox = new THREE.Box3().setFromObject(wMesh);
    const wCenter = new THREE.Vector3();
    const wSize = new THREE.Vector3();
    wBox.getCenter(wCenter);
    wBox.getSize(wSize);
    root.worldToLocal(wCenter);

    const pivot = new THREE.Group();
    pivot.position.copy(wCenter);
    root.add(pivot);
    pivot.attach(wMesh);
    wheelPivots.push({ pivot, radius: Math.max(0.2, wSize.y * 0.5) });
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
    const cy = (tMin.y + tMax.y) * 0.5;
    const halfH = Math.max(0.18, (tMax.y - tMin.y) * 0.5);
    const zBack = tMin.z + halfH;
    const zFront = tMax.z - halfH;
    const straightLen = Math.max(0.1, zFront - zBack);
    const arcLen = Math.PI * halfH;
    const totalLen = 2 * straightLen + 2 * arcLen;

    const u = {
      uTrackPhase: { value: 0 },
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
        "uniform mat4 uToRoot;\nvarying vec2 vTrkYZ;\n" +
        sh.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvec4 _rp = uToRoot * vec4(transformed, 1.0);\nvTrkYZ = _rp.yz;"
        );
      sh.fragmentShader =
        "uniform float uTrackPhase,uCy,uR,uZBack,uZFront,uStraight,uArc,uTotal;\nvarying vec2 vTrkYZ;\n" +
        sh.fragmentShader.replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          float _y = vTrkYZ.x - uCy;
          float _z = vTrkYZ.y;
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
          // Smooth, flicker-free rolling steel link bands matching #47494a turret tone
          float _p = fract((_s - uTrackPhase) * 4.2);
          float _link = smoothstep(0.06, 0.16, _p) * (1.0 - smoothstep(0.76, 0.86, _p));
          diffuseColor.rgb = mix(diffuseColor.rgb * 0.56, diffuseColor.rgb * 1.24, _link);`
        );
    };
    mat.customProgramCacheKey = () => "fbx-rolling-track";
  }

  return {
    model: root,
    turretMesh: null,
    turretMount,
    wheelPivots,
    trackUniforms,
  };
}
