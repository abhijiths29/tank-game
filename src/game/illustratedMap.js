/**
 * Generates a high-resolution illustrated 3D-relief topographic map straight from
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
 * - `baseCanvas` (clean high-res 3D-relief map for the minimap)
 * - `labelCanvas` (same map with crisp parchment place labels for the full tactical map)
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

  // Light direction from upper-left (classic cartographic hillshade)
  const lx = -0.6;
  const ly = 0.72;
  const lz = -0.45;
  const lLen = Math.hypot(lx, ly, lz);
  const Lx = lx / lLen;
  const Ly = ly / lLen;
  const Lz = lz / lLen;

  // Palette closely matching the illustrated relief map reference photo
  const colGrassLow = [122, 168, 86];
  const colGrassMid = [158, 200, 102];
  const colGrassHigh = [138, 174, 96];
  const colCliff = [166, 134, 96];
  const colRock = [148, 128, 108];
  const colSnowSun = [248, 250, 252];
  const colSnowShade = [160, 186, 212];
  const colSand = [219, 188, 126];
  const colRiverShallow = [110, 194, 224];
  const colRiverDeep = [68, 152, 198];
  const colMudEdge = [170, 134, 88];
  const colMudCore = [124, 90, 56];
  const colRiceA = [132, 162, 82];
  const colRiceB = [104, 136, 66];
  const colRoad = [224, 190, 132];
  const colOffroad = [204, 168, 114];

  const eps = 2.5;
  for (let py = 0; py < size; py++) {
    const wz = HALF - ((py + 0.5) / size) * worldSpan;
    for (let px = 0; px < size; px++) {
      const wx = HALF - ((px + 0.5) / size) * worldSpan;
      const h = H(wx, wz);

      // Central-difference terrain normal with boosted relief so small hills read clearly on both maps
      const hx = (H(wx - eps, wz) - H(wx + eps, wz)) * 2.2;
      const hz = (H(wx, wz - eps) - H(wx, wz + eps)) * 2.2;
      const nx = hx;
      const ny = eps * 2.0;
      const nz = hz;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      const dot = clamp01(((nx * Lx + ny * Ly + nz * Lz) / nLen) * 0.68 + 0.48);
      const slope = 1 - ny / nLen;

      // Stronger cartographic relief shading multiplier so small hills have clear sunlit & shaded slopes
      const shade = 0.68 + dot * 0.52;
      const rd = riverDist(wx, wz);
      const ry = riverY(wx);
      const waterDepth = ry - h;

      let rgb;
      if (waterDepth > 0.02 && rd < 14) {
        // Crystal sky-blue winding river with lighter shoreline shallows
        const dNorm = clamp01(waterDepth / 1.3);
        rgb = mixRGB(colRiverShallow, colRiverDeep, dNorm);
        // Subtle sunlit water sparkle on shallow banks
        if (dNorm < 0.25 && Math.sin(wx * 0.5 + wz * 0.4) > 0.75) {
          rgb = mixRGB(rgb, [238, 248, 252], 0.45);
        }
      } else if (rd < 16.5 && waterDepth > -1.2) {
        // Warm sandy shoreline ribbon hugging the river
        const bankT = clamp01((rd - 10) / 6.5);
        const base = mixRGB(colGrassLow, colGrassMid, clamp01((h + 4) / 10));
        rgb = mixRGB(colSand, base, bankT * bankT);
        rgb = rgb.map((c) => Math.min(255, Math.round(c * shade)));
      } else if (icy(wx, wz) || h > 8.5) {
        // Sculpted alpine mountain peaks: tan rocky cliffs & bright snow with cool blue shadows
        const snowAmt = clamp01((h - 7.0) / 4.2 - slope * 1.45);
        const rockCol = mixRGB(colCliff, colRock, clamp01(slope * 2.2));
        const snowCol = mixRGB(colSnowShade, colSnowSun, dot);
        rgb = mixRGB(rockCol.map((c) => Math.round(c * shade)), snowCol, snowAmt);
      } else if (inMud(wx, wz)) {
        const ripple = Math.sin(wx * 0.65) * Math.cos(wz * 0.55) * 0.5 + 0.5;
        rgb = mixRGB(colMudCore, colMudEdge, ripple).map((c) => Math.round(c * (0.86 + dot * 0.26)));
      } else if (inRice(wx, wz)) {
        const terrace = Math.sin(wz * 1.15) > 0.2 ? 0 : 1;
        rgb = mixRGB(colRiceA, colRiceB, terrace).map((c) => Math.round(c * shade));
      } else if (road(wx, wz)) {
        rgb = colRoad.map((c) => Math.min(255, Math.round(c * (0.9 + dot * 0.16))));
      } else if (offroad(wx, wz)) {
        rgb = colOffroad.map((c) => Math.min(255, Math.round(c * (0.88 + dot * 0.18))));
      } else {
        // Layered lush illustrated meadow greens — highlight small hill crests slightly warmer
        const hT = clamp01((h + 3.5) / 10);
        rgb = mixRGB(colGrassLow, h > 3.2 ? [174, 206, 108] : colGrassMid, hT);
        if (slope > 0.28) rgb = mixRGB(rgb, colCliff, clamp01((slope - 0.28) * 1.1));
        rgb = rgb.map((c) => Math.min(255, Math.round(c * shade)));
        // Crisp topographic contour lines every 1.8 m so small hills show clearly on both minimap & full map
        const cont = Math.abs(((h + 20) % 1.8) - 0.9);
        if (cont < 0.065 && h > -1.5 && h < 12) {
          rgb = rgb.map((c) => Math.max(0, c - 18));
        }
      }

      const idx = (py * size + px) * 4;
      data[idx] = rgb[0];
      data[idx + 1] = rgb[1];
      data[idx + 2] = rgb[2];
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Smooth illustrated sandy roads with subtle darker ink edges & center dashed trails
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
  strokePath(mainRoad, size * 0.013, "rgba(88, 66, 38, 0.55)");
  strokePath(mainRoad, size * 0.0095, "#e8cc92");
  strokePath(mainRoad, size * 0.0022, "rgba(130, 98, 56, 0.45)", [6, 8]);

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
    strokePath(path, size * 0.0095, "rgba(92, 68, 40, 0.48)");
    strokePath(path, size * 0.0066, "#dcc088");
  }
  // Connecting dirt spur paths leading straight to every house, warehouse, and the Old Church!
  for (const s of spurRoads) {
    const pts = [[s.x0, s.z0], [s.x1, s.z1]];
    strokePath(pts, size * 0.0078, "rgba(92, 68, 40, 0.44)");
    strokePath(pts, size * 0.0052, "#d8bd86");
  }

  // Faint shoreline glint along river edges
  const riverPts = [];
  for (let x = -HALF; x <= HALF; x += 6) riverPts.push([x, -125 + 18 * Math.sin(x * 0.02)]);
  strokePath(riverPts, size * 0.003, "rgba(235, 248, 255, 0.35)", [10, 18]);

  // Illustrated miniature rocks
  ctx.fillStyle = "#8a8a7e";
  for (let i = 0; i < rocks.length; i += 2) {
    const r = rocks[i];
    const rx = toMapX(r.x);
    const ry = toMapY(r.z);
    ctx.beginPath();
    ctx.arc(rx + 1, ry + 1, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(32, 42, 24, 0.35)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(rx, ry, 2.0, 0, Math.PI * 2);
    ctx.fillStyle = "#969487";
    ctx.fill();
  }

  // Illustrated miniature tree clusters from the REAL trees array (painterly shaded canopies!)
  const rng = makeRng(31415);
  const canopyPalette = [
    ["#2f6231", "#5d9946"],
    ["#26532c", "#4b853f"],
    ["#3e6d30", "#76aa48"],
    ["#56742d", "#9eb84c"],
    ["#7b7428", "#d2be46"], // occasional golden tree just like the reference photo!
  ];
  const step = Math.max(1, Math.floor(trees.length / 720));
  // Ground shadows first
  ctx.fillStyle = "rgba(28, 42, 24, 0.28)";
  for (let i = 0; i < trees.length; i += step) {
    const t = trees[i];
    const mx = toMapX(t.x);
    const my = toMapY(t.z);
    const rad = 2.6 + (t.s || 1) * 1.9;
    ctx.beginPath();
    ctx.arc(mx + 2.2, my + 2.4, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  // Layered shaded canopy + sunlit top highlight
  for (let i = 0; i < trees.length; i += step) {
    const t = trees[i];
    const mx = toMapX(t.x);
    const my = toMapY(t.z);
    const rad = 2.5 + (t.s || 1) * 1.85;
    const pIdx = rng() < 0.08 ? 4 : Math.floor(rng() * 4);
    const [dark, bright] = canopyPalette[pIdx];
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(mx, my, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = bright;
    ctx.beginPath();
    ctx.arc(mx - rad * 0.22, my - rad * 0.24, rad * 0.68, 0, Math.PI * 2);
    ctx.fill();
  }

  // Illustrated buildings & ruined church roofs
  const drawRoof = (wx, wz, w, h, roofCol) => {
    const mx = toMapX(wx);
    const my = toMapY(wz);
    ctx.save();
    ctx.translate(mx, my);
    ctx.fillStyle = "rgba(22, 28, 18, 0.42)";
    ctx.fillRect(-w / 2 + 2.5, -h / 2 + 3, w, h);
    ctx.fillStyle = roofCol;
    ctx.strokeStyle = "#2b241c";
    ctx.lineWidth = 1.6;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    // Ridge highlight
    ctx.fillStyle = "rgba(255, 244, 218, 0.28)";
    ctx.fillRect(-w / 2 + 1, -h / 2 + 1, w - 2, h * 0.45);
    ctx.restore();
  };
  for (const b of buildings) {
    if (b.kind === "warehouse") {
      drawRoof(b.x, b.z, 15, 11, "#52687c"); // Distinct industrial slate-blue warehouse roof
    } else {
      drawRoof(b.x, b.z, 11, 8, "#c26c48"); // Classic terracotta house roof
    }
  }
  drawRoof(-158, -112, 13, 10, "#b8a894"); // Ruined church

  // Subtle hill crest contour rings on baseCanvas so every small hill is unmistakably readable on both minimap & full map
  for (const [hx, hz, hr, hAmp] of smallHills) {
    const mx = toMapX(hx);
    const my = toMapY(hz);
    const rPx = (hr / worldSpan) * size;
    ctx.save();
    ctx.strokeStyle = "rgba(62, 86, 40, 0.34)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(mx, my, rPx * 0.72, rPx * 0.66, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(232, 240, 178, 0.32)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(mx - 1, my - 1, rPx * 0.38, rPx * 0.34, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Subtle sunlit ridge highlight
    if (hAmp >= 4) {
      ctx.fillStyle = "rgba(238, 246, 186, 0.16)";
      ctx.beginPath();
      ctx.ellipse(mx - rPx * 0.16, my - rPx * 0.16, rPx * 0.32, rPx * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Clone clean base map for minimap, then paint crisp cream-parchment labels onto labelCanvas
  const labelCanvas = document.createElement("canvas");
  labelCanvas.width = labelCanvas.height = size;
  const lc = labelCanvas.getContext("2d");
  lc.drawImage(baseCanvas, 0, 0);

  const labels = [
    { text: "NORTHERN PEAKS", x: 0, z: 285 },
    { text: "OLD CHURCH", x: -158, z: -84 },
    { text: "RIVER VALLEY", x: 10, z: -156 },
    { text: "RICE FIELDS", x: 55, z: 86 },
    { text: "MUD FLATS", x: -45, z: 8 },
    { text: "CROSSROADS", x: 96, z: -58 },
    { text: "OUTPOST", x: -128, z: 68 },
  ];

  lc.font = "800 13px 'Barlow Condensed', Inter, sans-serif";
  lc.textAlign = "center";
  lc.textBaseline = "middle";
  for (const lbl of labels) {
    const mx = toMapX(lbl.x);
    const my = toMapY(lbl.z);
    const tw = lc.measureText(lbl.text).width;
    const pw = tw + 16;
    const ph = 20;
    lc.save();
    lc.translate(mx, my);
    lc.fillStyle = "rgba(28, 24, 18, 0.35)";
    lc.fillRect(-pw / 2 + 2, -ph / 2 + 2.5, pw, ph);
    lc.fillStyle = "#f4eed6";
    lc.strokeStyle = "#3a3226";
    lc.lineWidth = 1.6;
    lc.beginPath();
    lc.roundRect(-pw / 2, -ph / 2, pw, ph, 3);
    lc.fill();
    lc.stroke();
    lc.fillStyle = "#262018";
    lc.fillText(lbl.text, 0, 0.5);
    lc.restore();
  }

  // Perimeter boundary wall border on the illustrated map
  lc.strokeStyle = "#4d4b44";
  lc.lineWidth = 8;
  lc.strokeRect(4, 4, size - 8, size - 8);
  lc.strokeStyle = "#d98a2b";
  lc.lineWidth = 2.5;
  lc.strokeRect(4, 4, size - 8, size - 8);

  return { baseCanvas, labelCanvas, size, toMapX, toMapY, labels };
}
