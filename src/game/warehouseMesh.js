import * as THREE from "three";

/**
 * Builds a clean right-angle WedgePart geometry matching Roblox's WedgePart orientation:
 * tall vertical face on +Z, sloped roof facing -Z, width along X, height along Y, depth along Z.
 */
function createWedgeGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-0.5, -0.5);
  s.lineTo(0.5, -0.5);
  s.lineTo(0.5, 0.5);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  geo.translate(0, 0, -0.5);
  // Rotate so the slope matches Roblox WedgePart (+Z high, -Z low)
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a reusable factory that stamps out Warehouse.rbxm models using shared
 * geometries and materials (fast across multiple warehouse compounds!).
 */
export function createWarehouseFactory(data) {
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const wedgeGeo = createWedgeGeometry();
  const matCache = new Map();

  const getMat = (colorHex, trans) => {
    const key = `${colorHex}:${trans}`;
    let m = matCache.get(key);
    if (!m) {
      const transparent = trans > 0.05;
      m = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: transparent ? 0.25 : 0.82,
        metalness: transparent ? 0.15 : 0.14,
        transparent,
        opacity: transparent ? Math.max(0.2, 1 - trans) : 1,
      });
      matCache.set(key, m);
    }
    return m;
  };

  const parts = data.parts || [];
  const rotMat = new THREE.Matrix4();

  const spawn = (x, y, z, rotation = 0, scale = 1.0) => {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = rotation;
    group.scale.setScalar(scale);

    for (let i = 0; i < parts.length; i++) {
      const pt = parts[i];
      const geo = pt.k === "wedge" ? wedgeGeo : boxGeo;
      const mat = getMat(pt.c, pt.t || 0);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(pt.p[0], pt.p[1], pt.p[2]);
      mesh.scale.set(pt.s[0], pt.s[1], pt.s[2]);
      const r = pt.r;
      rotMat.set(
        r[0], r[1], r[2], 0,
        r[3], r[4], r[5], 0,
        r[6], r[7], r[8], 0,
        0, 0, 0, 1
      );
      mesh.quaternion.setFromRotationMatrix(rotMat);
      mesh.castShadow = (pt.t || 0) < 0.2;
      mesh.receiveShadow = true;
      group.add(mesh);
    }

    return group;
  };

  const dispose = () => {
    boxGeo.dispose();
    wedgeGeo.dispose();
    matCache.forEach((m) => m.dispose());
    matCache.clear();
  };

  return {
    width: data.width || 17,
    height: data.height || 9.6,
    depth: data.depth || 20,
    spawn,
    dispose,
  };
}
