import * as THREE from "three";

export const DEFAULT_HULL_ID = "mk4-olive";
export const DEFAULT_WEAPON_INDEX = 0;

/**
 * 4 playable tanks: 1 original procedural MK-IV Woodland + 3 real Low Poly German FBX tanks
 * (Leichttraktor, Pz-III J, Pz-VI Tiger) with distinct speed, turn rate, and armor stats.
 */
export const TANK_HULLS = [
  {
    id: "mk4-olive",
    name: "MK-IV Woodland",
    tag: "BALANCED",
    role: "Original balanced olive armor.",
    fbx: null,
    targetLength: 4.6,
    turretScale: 1.0,
    defaultWeapon: 0,
    color: 0x59683a,
    swatch: "#59683a",
    trim: 0x454c38,
    stats: { maxHp: 105, weightTons: 26, speedMult: 1.0, turnMult: 1.0, accelMult: 1.0, brakeMult: 1.0 },
  },
  {
    id: "leichttraktor",
    name: "Leichttraktor",
    tag: "SCOUT",
    role: "Fast & nimble light scout tank.",
    fbx: "leichttraktor.fbx",
    targetLength: 5.35,
    turretScale: 0.9,
    defaultWeapon: 1,
    color: 0x47494a,
    swatch: "#47494a",
    trim: 0x353738,
    stats: { maxHp: 80, weightTons: 9, speedMult: 1.28, turnMult: 1.25, accelMult: 1.25, brakeMult: 1.15 },
  },
  {
    id: "pz3j",
    name: "Pz-III J",
    tag: "MEDIUM",
    role: "Agile medium panzer with steady armor.",
    fbx: "pz3j.fbx",
    targetLength: 4.95,
    turretScale: 0.96,
    defaultWeapon: 0,
    color: 0x47494a,
    swatch: "#47494a",
    trim: 0x353738,
    stats: { maxHp: 120, weightTons: 23, speedMult: 1.05, turnMult: 1.04, accelMult: 1.04, brakeMult: 1.02 },
  },
  {
    id: "tiger",
    name: "Pz-VI Tiger",
    tag: "HEAVY",
    role: "Heavy armored juggernaut, huge HP.",
    fbx: "tiger.fbx",
    targetLength: 5.55,
    turretScale: 1.12,
    defaultWeapon: 3,
    color: 0x47494a,
    swatch: "#47494a",
    trim: 0x353738,
    stats: { maxHp: 180, weightTons: 57, speedMult: 0.76, turnMult: 0.72, accelMult: 0.65, brakeMult: 0.85 },
  },
  {
    id: "gun-truck",
    name: "Jeep",
    tag: "FAST",
    role: "Light 4x4 Jeep with built-in Viper MG turret.",
    fbx: "truck.fbx",
    texture: "truck.png",
    isTruck: true,
    builtInTurret: true,
    turretGlb: "viper_turret.glb",
    targetLength: 5.85,
    turretScale: 1.0,
    defaultWeapon: 1,
    color: 0x5c6652,
    swatch: "#5c6652",
    trim: 0x3b4036,
    stats: { maxHp: 65, weightTons: 2, speedMult: 1.62, turnMult: 1.5, accelMult: 1.85, brakeMult: 1.55 },
  },
];

export const TURRET_DESIGNS = [
  {
    index: 0,
    name: "Cannon",
    designName: "MK-IV Heavy",
    glyph: "◎",
    role: "Original balanced armored turret with heavy shell.",
  },
  {
    index: 1,
    name: "Machine gun",
    designName: "Twin Autocannon",
    glyph: "▤",
    role: "Compact rapid-fire housing with twin vented barrels.",
  },
  {
    index: 2,
    name: "Missiles",
    designName: "MLRS Rocket Pod",
    glyph: "➤",
    role: "Wide launch turret with twin 4-tube rocket pods.",
  },
  {
    index: 3,
    name: "Railgun",
    designName: "EM Gauss Lance",
    glyph: "ϟ",
    role: "Sleek dual-rail electromagnetic sniper turret.",
  },
];

export function getHullById(id) {
  return TANK_HULLS.find((h) => h.id === id) || TANK_HULLS[0];
}

export function getTurretByIndex(index) {
  return TURRET_DESIGNS.find((t) => t.index === index) || TURRET_DESIGNS[0];
}

/**
 * Shared 3D turret builder used by BOTH the lobby hangar and the live battlefield.
 * weaponIndex === 0 preserves the EXACT original MK-IV Cannon turret design.
 */
export function buildTurretForWeapon(t, gun, hullColor, weaponIndex, { addBox, addCyl, makeMesh }) {
  t.children.slice().forEach((c) => {
    if (c !== gun) t.remove(c);
  });
  gun.clear();

  gun.position.set(0, 0.32, 2.3);
  gun.rotation.set(Math.PI / 2, 0, 0);
  if (gun.material) {
    gun.material.transparent = false;
    gun.material.opacity = 1;
    gun.material.visible = weaponIndex === 0;
  }

  const hullSpec = TANK_HULLS.find((h) => h.color === hullColor);
  const dark = 0x252822;
  const trim = hullSpec ? hullSpec.trim : 0x454c38;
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

  // 0: CANNON — Saved EXACT ORIGINAL MK-IV heavy armored turret design
  if (weaponIndex === 0) {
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
    return;
  }

  // 1: MACHINE GUN — Compact Twin Autocannon turret with ammo drums
  if (weaponIndex === 1) {
    slab([[-0.48, 0.92], [0.48, 0.92], [0.96, 0.25], [0.9, -0.78], [-0.9, -0.78], [-0.96, 0.25]], 0.38, hullColor, 0.1);
    slab([[-0.42, 0.58], [0.42, 0.58], [0.68, 0.15], [0.66, -0.62], [-0.66, -0.62], [-0.68, 0.15]], 0.16, trim, 0.52);
    addBox(1.18, 0.38, 0.56, trim, 0, 0.32, -1.04, t);
    for (const s of [-1, 1]) {
      addCyl(0.28, 0.28, 0.26, dark, s * 1.08, 0.36, -0.22, t, 14).rotation.z = Math.PI / 2;
      addCyl(0.18, 0.18, 0.29, 0x9b7a2c, s * 1.08, 0.36, -0.22, t, 10).rotation.z = Math.PI / 2;
      addBox(0.2, 0.14, 0.42, steel, s * 0.98, 0.34, 0.18, t);
    }
    addBox(0.32, 0.24, 0.32, dark, 0.34, 0.8, 0.18, t);
    addBox(0.18, 0.08, 0.02, 0xff5a36, 0.34, 0.82, 0.35, t);
    addCyl(0.24, 0.28, 0.1, hullColor, -0.34, 0.74, -0.22, t, 10);
    addCyl(0.015, 0.024, 1.35, dark, -0.65, 1.26, -1.08, t, 5);
    addBox(0.92, 0.34, 0.42, trim, 0, 0.32, 0.98, t);
    for (const s of [-0.26, 0.26]) {
      addBox(0.22, 0.56, 0.22, dark, s, -0.82, 0, gun);
      const barrel = addCyl(0.068, 0.075, 2.25, steel, s, 0.16, 0, gun, 10);
      barrel.userData.heatBarrel = true;
      const shroud = addCyl(0.095, 0.095, 0.52, dark, s, -0.45, 0, gun, 10);
      shroud.userData.heatBarrel = true;
      for (const y of [-0.62, -0.44, -0.26, 0.55, 1.05]) {
        addCyl(0.086, 0.086, 0.055, dark, s, y, 0, gun, 10);
      }
      const flashHider = addCyl(0.09, 0.07, 0.18, dark, s, 1.34, 0, gun, 8);
      flashHider.userData.heatBarrel = true;
    }
    addBox(0.68, 0.1, 0.14, trim, 0, 0.2, 0, gun);
    return;
  }

  // 2: MISSILES — Armored MLRS turret with twin 4-tube rocket pods
  if (weaponIndex === 2) {
    slab([[-0.76, 0.85], [0.76, 0.85], [1.02, -0.25], [0.94, -0.95], [-0.94, -0.95], [-1.02, -0.25]], 0.42, hullColor, 0.1);
    slab([[-0.56, 0.55], [0.56, 0.55], [0.72, -0.68], [-0.72, -0.68]], 0.18, trim, 0.55);
    addBox(1.52, 0.42, 0.62, trim, 0, 0.34, -1.16, t);
    for (let i = 0; i < 4; i++) {
      addBox(0.22, 0.06, 0.4, dark, -0.48 + i * 0.32, 0.56, -1.16, t);
    }
    addCyl(0.08, 0.12, 0.52, steel, 0, 0.96, -0.15, t, 8);
    addBox(0.86, 0.16, 0.14, dark, 0, 1.24, -0.15, t);
    addBox(0.18, 0.12, 0.04, 0xff9a36, 0, 1.24, -0.07, t);
    for (const s of [-1, 1]) {
      addBox(0.22, 0.42, 0.62, steel, s * 1.12, 0.44, -0.1, t);
    }
    for (const s of [-1.22, 1.22]) {
      addBox(0.72, 1.85, 0.72, trim, s, -1.42, -0.18, gun);
      addBox(0.78, 0.12, 0.78, dark, s, -0.52, -0.18, gun);
      addBox(0.78, 0.12, 0.78, dark, s, -2.32, -0.18, gun);
      for (const dx of [-0.17, 0.17]) {
        for (const dz of [-0.17, 0.17]) {
          addCyl(0.115, 0.115, 0.18, dark, s + dx, -0.44, -0.18 + dz, gun, 10);
          addCyl(0.01, 0.095, 0.18, 0xc83a2b, s + dx, -0.31, -0.18 + dz, gun, 10);
        }
      }
    }
    addBox(1.8, 0.14, 0.2, steel, 0, -1.35, -0.18, gun);
    return;
  }

  // 3: RAILGUN — Sleek dual-rail EM Gauss Lance with cyan energy coils
  slab([[-0.28, 1.55], [0.28, 1.55], [1.05, 0.45], [0.95, -1.15], [-0.95, -1.15], [-1.05, 0.45]], 0.36, hullColor, 0.1);
  slab([[-0.22, 1.15], [0.22, 1.15], [0.68, 0.35], [0.64, -0.95], [-0.64, -0.95], [-0.68, 0.35]], 0.15, trim, 0.5);
  addBox(1.36, 0.46, 0.72, dark, 0, 0.36, -1.38, t);
  for (const s of [-1, 1]) {
    addBox(0.14, 0.36, 0.58, 0x3ec8f2, s * 0.62, 0.36, -1.38, t);
    for (let i = 0; i < 4; i++) {
      addBox(0.24, 0.06, 0.58, steel, s * 0.36, 0.2 + i * 0.1, -1.38, t);
    }
    addCyl(0.014, 0.02, 1.4, dark, s * 0.78, 1.28, -1.18, t, 5);
  }
  addBox(0.32, 0.2, 0.42, dark, 0.38, 0.76, 0.12, t);
  addBox(0.2, 0.08, 0.02, 0x5ae0ff, 0.38, 0.76, 0.34, t);
  addBox(0.68, 0.36, 0.48, trim, 0, 0.32, 1.32, t);

  // Redesigned sleek tapered EM Gauss Cannon barrel (no blocky stepped slabs!)
  // Armored tapered breech housing
  addCyl(0.2, 0.28, 0.85, dark, 0, -0.58, 0, gun, 8);
  addBox(0.54, 0.62, 0.34, trim, 0, -0.62, 0, gun);
  // Side cooling vent fins along the breech
  for (const s of [-1, 1]) {
    for (const y of [-0.78, -0.58, -0.38]) {
      addBox(0.08, 0.06, 0.4, steel, s * 0.31, y, 0, gun);
    }
  }
  // Slender cylindrical plasma conduit core running straight down the center
  addCyl(0.055, 0.065, 2.75, 0x5ae0ff, 0, 0.65, 0, gun, 10);
  // Twin sculpted tapered magnetic accelerator rails (sleek parallel fins top & bottom/sides)
  for (const s of [-1, 1]) {
    // Upper/lower beveled steel blades framing the glowing plasma core
    addBox(0.09, 2.85, 0.14, dark, s * 0.15, 0.68, 0, gun);
    addBox(0.04, 2.65, 0.08, steel, s * 0.21, 0.62, 0, gun);
    // Subtle glowing inner rail strip facing the plasma channel
    addBox(0.025, 2.55, 0.06, 0x3ed9ff, s * 0.095, 0.66, 0, gun);
  }
  // Sleek hexagonal accelerator coil collars spaced smoothly along the barrel
  for (const y of [-0.08, 0.48, 1.04, 1.56]) {
    const r = 0.23 - (y + 0.08) * 0.02;
    addCyl(r, r + 0.015, 0.11, trim, 0, y, 0, gun, 6);
    addCyl(r + 0.008, r + 0.008, 0.045, 0x38d6ff, 0, y, 0, gun, 6);
  }
  // Forked slim muzzle emitter prongs with glowing tips
  for (const s of [-1, 1]) {
    addBox(0.055, 0.46, 0.12, dark, s * 0.135, 2.08, 0, gun);
    addBox(0.04, 0.16, 0.09, 0x6ae8ff, s * 0.135, 2.28, 0, gun);
  }
}
