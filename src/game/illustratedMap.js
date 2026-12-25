/**
 * Generates an illustrated vintage teal / terracotta / cream storybook map straight from
 * Rustyard Tanks' REAL terrain heightfield, river, roads, mud, rice paddies,
 * snow peaks, trees, rocks, buildings, and landmarks.
 * Zero changes to the 3D battlefield world.
 */

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function mixRGB(a, b, t) {
  return [
    Math.round(lerp(a[0], b[0], t)),
    Math.round(lerp(a[1], b[1], t)),
    Math.round(lerp(a[2], b[2], t)),
  ];
}

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates both:
 * - `baseCanvas` (clean high-res illustrated map for the circular minimap)
 * - `labelCanvas` (same map with numbered green landmark badges for the full tactical map)
 */
export function buildIllustratedMapCanvases({
  HALF,
  H,
  riverDist,
  riverY,
  inMud,
  inRice,
  icy,
  road,
  offroad,
  trees,
  rocks,
  buildings,
  spurRoads = [],
  smallHills = [],
  size = 768,
}) {
  const baseCanvas = document.createElement("canvas");
  baseCanvas.width = baseCanvas.height = size;
  const ctx = baseCanvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Match the exact map orientation used in Rustyard Tanks:
  // North (+Z) at top (y=0), East (-X) at right (x=size)
  const worldSpan = HALF * 2;
  const toMapX = (wx) => ((HALF - wx) / worldSpan) * size;
  const toMapY = (wz) => ((HALF - wz) / worldSpan) * size;

  // Light direction from upper-left
  const lx = -0.62;
  const ly = 0.7;
  const lz = -0.45;
  const lLen = Math.hypot(lx, ly, lz);
  const Lx = lx / lLen;
  const Ly = ly / lLen;
  const Lz = lz / lLen;

  // Reference-inspired palette: rich emerald-teal water, warm terracotta/amber land,
  // olive-moss meadows, cream-beige roads, dark espresso accents
  const colTealDeep = [19, 98, 88];
  const colTealShallow = [54, 158, 138];
  const colLandWarm = [226, 134, 62];
  const colLandTerra = [206, 98, 48];
  const colLandAmber = [234, 158, 80];
  const colOliveLow = [108, 136, 56];
  const colOliveHigh = [148, 174, 72];
  const colMudDark = [98, 84, 66];
  const colMudLight = [132, 114, 90];
  const colRiceGold = [234, 194, 78];
  const colRiceDeep = [206, 158, 52];
  const colSnowLight = [242, 232, 208];
  const colSnowShade = [122, 116, 102];
  const colRoad = [242, 220, 178];
  const colOffroad = [226, 198, 150];

  const eps = 2.5;
  for (let py = 0; py < size; py++) {
    const wz = HALF - ((py + 0.5) / size) * worldSpan;
    for (let px = 0; px < size; px++) {
      const wx = HALF - ((px + 0.5) / size) * worldSpan;
      const h = H(wx, wz);

      const hx = (H(wx - eps, wz) - H(wx + eps, wz)) * 2.1;
      const hz = (H(wx, wz - eps) - H(wx, wz + eps)) * 2.1;
      const nx = hx;
      const ny = eps * 2.0;
      const nz = hz;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      const dot = clamp01(((nx * Lx + ny * Ly + nz * Lz) / nLen) * 0.65 + 0.5);
      const slope = 1 - ny / nLen;
      const shade = 0.8 + dot * 0.34;

      const rd = riverDist(wx, wz);
      const ry = riverY(wx);
      const waterDepth = ry - h;

      // Soft warm biome patch noise for the storybook terracotta vs amber vs olive look
      const patch = Math.sin(wx * 0.018 + 0.7) * Math.cos(wz * 0.017 - 0.5) * 0.5 + 0.5;
      const grain = (Math.sin(wx * 1.9 + wz * 2.7) * Math.cos(wx * 3.1 - wz * 1.4)) * 5;

      let rgb;
      if (waterDepth > 0.02 && rd < 14) {
        // Rich teal-emerald river with bright aqua shoreline band
        const dNorm = clamp01(waterDepth / 1.25);
        rgb = mixRGB(colTealShallow, colTealDeep, dNorm);
        if (dNorm < 0.28 && Math.sin(wx * 0.4 + wz * 0.35) > 0.68) {
          rgb = mixRGB(rgb, [118, 202, 182], 0.4);
        }
      } else if (rd < 16.5 && waterDepth > -1.2) {
        // Soft teal-to-amber shoreline halo
        const bankT = clamp01((rd - 10) / 6.5);
        const shoreBase = mixRGB(colLandAmber, colLandWarm, patch);
        rgb = mixRGB([48, 138, 118], shoreBase, Math.pow(bankT, 0.7));
        rgb = rgb.map((c) => Math.min(255, Math.round(c * shade)));
      } else if (icy(wx, wz) || h > 8.5) {
        // Northern peaks in stylized warm stone + olive + cream snow caps
        const snowAmt = clamp01((h - 7.4) / 3.8 - slope * 1.2);
        const rockCol = mixRGB([96, 86, 62], colOliveLow, clamp01(dot * 1.2));
        const snowCol = mixRGB(colSnowShade, colSnowLight, dot);
        rgb = mixRGB(rockCol, snowCol, snowAmt);
      } else if (inMud(wx, wz)) {
        const ripple = Math.sin(wx * 0.55) * Math.cos(wz * 0.5) * 0.5 + 0.5;
        rgb = mixRGB(colMudDark, colMudLight, ripple).map((c) => Math.round(c * (0.9 + dot * 0.18)));
      } else if (inRice(wx, wz)) {
        // Warm golden terraced rice fields like the reference crop patch
        const terrace = Math.sin(wz * 0.95) > 0.15 ? 0 : 1;
        rgb = mixRGB(colRiceGold, colRiceDeep, terrace).map((c) => Math.round(c * shade));
      } else if (road(wx, wz)) {
        rgb = colRoad;
      } else if (offroad(wx, wz)) {
        rgb = colOffroad;
      } else {
        // Storybook blend of warm terracotta-orange, amber, and olive-moss hills
        const isOliveZone = patch > 0.64 || h > 3.6;
        if (isOliveZone) {
          const ot = clamp01((h + 2) / 9);
          rgb = mixRGB(colOliveLow, colOliveHigh, ot);
        } else {
          rgb = mixRGB(colLandTerra, patch < 0.3 ? colLandTerra : colLandAmber, clamp01(patch * 1.4));
          rgb = mixRGB(rgb, colLandWarm, 0.35);
        }
        rgb = rgb.map((c) => Math.min(255, Math.max(0, Math.round(c * shade + grain))));
      }

      const idx = (py * size + px) * 4;
      data[idx] = rgb[0];
      data[idx + 1] = rgb[1];
      data[idx + 2] = rgb[2];
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle dark-teal edge vignette so the map feels printed on illustrated paper
  const vig = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.34, size * 0.5, size * 0.5, size * 0.72);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(12,54,48,0.28)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, size, size);

  // Smooth cream-beige illustrated roads with soft espresso ink outline
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const strokePath = (pts, width, color, dash = []) => {
    ctx.save();
    ctx.setLineDash(dash);
    ctx.beginPath();
    pts.forEach(([x, z], i) => {
      const mx = toMapX(x);
      const my = toMapY(z);
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.restore();
  };

  const mainRoad = [];
  for (let z = -HALF; z <= HALF; z += 6) mainRoad.push([18 * Math.sin(z * 0.035), z]);
  strokePath(mainRoad, size * 0.016, "rgba(62, 42, 24, 0.52)");
  strokePath(mainRoad, size * 0.0115, "#f4deb4");

  const crossRoads = [
    Array.from({ length: 151 }, (_, i) => {
      const x = -HALF + i * 6;
      return [x, -55 + 25 * Math.sin(x * 0.03)];
    }),
    Array.from({ length: 151 }, (_, i) => {
      const z = -HALF + i * 6;
      return [90 + 20 * Math.sin(z * 0.05), z];
    }),
    Array.from({ length: 151 }, (_, i) => {
      const z = -HALF + i * 6;
      return [-100 - 30 * Math.sin(z * 0.025), z];
    }),
  ];
  for (const path of crossRoads) {
    strokePath(path, size * 0.012, "rgba(62, 42, 24, 0.45)");
    strokePath(path, size * 0.0082, "#ebd2a2");
  }
  for (const s of spurRoads) {
    const pts = [[s.x0, s.z0], [s.x1, s.z1]];
    strokePath(pts, size * 0.0085, "rgba(62, 42, 24, 0.4)");
    strokePath(pts, size * 0.0056, "#e8cf9d");
  }

  // Stylized two-tone storybook hill/mountain cones on real smallHills locations
  for (const [hx, hz, hr, hAmp] of smallHills) {
    const mx = toMapX(hx);
    const my = toMapY(hz);
    const w = Math.max(14, (hr / worldSpan) * size * 0.9);
    const hh = Math.max(12, Math.min(28, 10 + (hAmp || 3) * 3.2));
    ctx.save();
    // Sunlit left slope (warm olive or ochre)
    ctx.beginPath();
    ctx.moveTo(mx - w * 0.52, my + hh * 0.35);
    ctx.quadraticCurveTo(mx - w * 0.14, my - hh * 0.72, mx, my - hh * 0.65);
    ctx.lineTo(mx, my + hh * 0.35);
    ctx.closePath();
    ctx.fillStyle = hAmp >= 4 ? "#8ea84b" : "#c97c38";
    ctx.fill();
    // Shaded right slope (deep espresso-olive)
    ctx.beginPath();
    ctx.moveTo(mx, my - hh * 0.65);
    ctx.quadraticCurveTo(mx + w * 0.14, my - hh * 0.72, mx + w * 0.52, my + hh * 0.35);
    ctx.lineTo(mx, my + hh * 0.35);
    ctx.closePath();
    ctx.fillStyle = "#33281d";
    ctx.fill();
    ctx.strokeStyle = "rgba(38,28,18,0.65)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(mx - w * 0.52, my + hh * 0.35);
    ctx.quadraticCurveTo(mx, my - hh * 1.05, mx + w * 0.52, my + hh * 0.35);
    ctx.stroke();
    ctx.restore();
  }

  // Stylized teardrop autumn / olive storybook trees from the REAL trees array
  const rng = makeRng(31415);
  const treePalette = [
    ["#e07b2e", "#5b3216"],
    ["#eb9f36", "#643a18"],
    ["#cf4d2c", "#542214"],
    ["#6e8c3a", "#2e3d1a"],
    ["#4b7236", "#1e3116"],
  ];
  const step = Math.max(1, Math.floor(trees.length / 560));
  for (let i = 0; i < trees.length; i += step) {
    const t = trees[i];
    const mx = toMapX(t.x);
    const my = toMapY(t.z);
    const sz = 4.2 + (t.s || 1) * 2.6;
    const [fill, stem] = treePalette[Math.floor(rng() * treePalette.length)];
    // Tiny dark stem
    ctx.strokeStyle = stem;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(mx, my + sz * 0.15);
    ctx.lineTo(mx, my + sz * 0.72);
    ctx.stroke();
    // Rounded teardrop foliage crown
    ctx.fillStyle = fill;
    ctx.strokeStyle = "rgba(36, 22, 14, 0.55)";
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.ellipse(mx, my - sz * 0.12, sz * 0.52, sz * 0.68, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Subtle light vein highlight
    ctx.fillStyle = "rgba(255, 240, 200, 0.28)";
    ctx.beginPath();
    ctx.ellipse(mx - sz * 0.14, my - sz * 0.28, sz * 0.18, sz * 0.26, -0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stylized miniature dark pebbles
  for (let i = 0; i < rocks.length; i += 3) {
    const r = rocks[i];
    const rx = toMapX(r.x);
    const ry = toMapY(r.z);
    ctx.fillStyle = "#4d4034";
    ctx.beginPath();
    ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp white-and-espresso illustrated storybook buildings (houses, warehouses, church)
  const drawBuilding = (wx, wz, w, h, roofCol, isChurch = false) => {
    const mx = toMapX(wx);
    const my = toMapY(wz);
    ctx.save();
    ctx.translate(mx, my);
    // Soft ground shadow
    ctx.fillStyle = "rgba(32, 22, 14, 0.38)";
    ctx.fillRect(-w * 0.5 + 2, -h * 0.3 + 2.5, w, h);
    // White storybook wall
    ctx.fillStyle = "#f7f1e3";
    ctx.strokeStyle = "#2b1f16";
    ctx.lineWidth = 1.5;
    ctx.fillRect(-w * 0.5, -h * 0.3, w, h * 0.8);
    ctx.strokeRect(-w * 0.5, -h * 0.3, w, h * 0.8);
    // Pitched dark-espresso / terracotta roof
    ctx.fillStyle = roofCol;
    ctx.beginPath();
    ctx.moveTo(-w * 0.62, -h * 0.25);
    ctx.lineTo(0, isChurch ? -h * 1.15 : -h * 0.85);
    ctx.lineTo(w * 0.62, -h * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Tiny dark windows
    ctx.fillStyle = "#2b1f16";
    ctx.fillRect(-w * 0.28, -h * 0.08, 2.4, 3);
    ctx.fillRect(w * 0.08, -h * 0.08, 2.4, 3);
    ctx.restore();
  };
  for (const b of buildings) {
    if (b.kind === "warehouse") {
      drawBuilding(b.x, b.z, 15, 11, "#3b4c54", false);
    } else {
      drawBuilding(b.x, b.z, 11, 9, "#8c3b28", false);
    }
  }
  drawBuilding(-158, -112, 13, 12, "#2f241c", true);

  // Subtle dashed border around the river bends for extra storybook charm
  const riverPts = [];
  for (let x = -HALF; x <= HALF; x += 6) riverPts.push([x, -125 + 18 * Math.sin(x * 0.02)]);
  strokePath(riverPts, size * 0.0028, "rgba(182, 240, 224, 0.32)", [8, 16]);

  // Clone clean base map for minimap, then paint green numbered badges onto labelCanvas
  const labelCanvas = document.createElement("canvas");
  labelCanvas.width = labelCanvas.height = size;
  const lc = labelCanvas.getContext("2d");
  lc.drawImage(baseCanvas, 0, 0);

  const labels = [
    { num: "1", text: "NORTHERN PEAKS", x: 0, z: 285 },
    { num: "2", text: "RICE FIELDS", x: 55, z: 86 },
    { num: "3", text: "OUTPOST", x: -128, z: 68 },
    { num: "4", text: "MUD FLATS", x: -45, z: 8 },
    { num: "5", text: "CROSSROADS", x: 96, z: -58 },
    { num: "6", text: "OLD CHURCH", x: -158, z: -84 },
    { num: "7", text: "RIVER VALLEY", x: 10, z: -156 },
  ];

  lc.font = "900 14px 'Barlow Condensed', Impact, sans-serif";
  lc.textAlign = "center";
  lc.textBaseline = "middle";
  for (const lbl of labels) {
    const mx = toMapX(lbl.x);
    const my = toMapY(lbl.z);
    // Green numbered circular badge matching reference artwork
    lc.save();
    lc.translate(mx, my);
    lc.fillStyle = "rgba(16, 36, 28, 0.38)";
    lc.beginPath();
    lc.arc(1.5, 2, 13, 0, Math.PI * 2);
    lc.fill();
    lc.fillStyle = "#52ba68";
    lc.strokeStyle = "#1d3824";
    lc.lineWidth = 2;
    lc.beginPath();
    lc.arc(0, 0, 12.5, 0, Math.PI * 2);
    lc.fill();
    lc.stroke();
    lc.fillStyle = "#142618";
    lc.fillText(lbl.num, 0, 0.8);
    // Compact crisp label pill below badge
    const tw = lc.measureText(lbl.text).width;
    const pw = tw + 12;
    lc.font = "800 10px 'Barlow Condensed', Inter, sans-serif";
    lc.fillStyle = "rgba(247, 240, 222, 0.94)";
    lc.strokeStyle = "#2b1f16";
    lc.lineWidth = 1.2;
    lc.beginPath();
    lc.roundRect(-pw / 2, 15, pw, 15, 4);
    lc.fill();
    lc.stroke();
    lc.fillStyle = "#241b13";
    lc.fillText(lbl.text, 0, 22.8);
    lc.font = "900 14px 'Barlow Condensed', Impact, sans-serif";
    lc.restore();
  }

  // Deep teal & warm cream vintage frame border
  lc.strokeStyle = "#145950";
  lc.lineWidth = 10;
  lc.strokeRect(5, 5, size - 10, size - 10);
  lc.strokeStyle = "#e8d2a2";
  lc.lineWidth = 2.5;
  lc.strokeRect(5, 5, size - 10, size - 10);

  return { baseCanvas, labelCanvas, size, toMapX, toMapY, labels };
}
