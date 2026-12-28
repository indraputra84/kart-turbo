import * as THREE from '../vendor/three.module.min.js';

const UP = new THREE.Vector3(0, 1, 0);

export const TRACKS = [
  {
    id: 'sunshine-coast',
    name: 'Sunshine Coast',
    subtitle: 'Sunny seaside boulevard · wide sweepers',
    difficulty: 'Easy',
    accent: '#ffb03b',
    cardGradient: 'linear-gradient(135deg,#23b5e8 0%,#62d6a8 52%,#ffd166 100%)',
    width: 17,
    laps: 3,
    theme: 'sunshine',
    sky: { zenith: 0x1d8ad6, horizon: 0xbfe9ff, ground: 0x5ec5a8, sunColor: 0xfff4c2, cloudCoverage: 0.35 },
    fog: { color: 0xbfe9ff, near: 180, far: 520 },
    sun: { color: 0xfff2d6, intensity: 2.5, position: { x: 70, y: 110, z: -60 } },
    fill: { skyColor: 0xa7dcff, groundColor: 0x4a9b68, intensity: 0.75 },
    groundColor: 0x53ba72,
    roadColor: 0x383d45,
    curbA: 0xef4444,
    curbB: 0xf8fafc,
    edgeGlow: 0xffffff,
    boostColor: 0xffb020,
    sea: true,
    bgm: { tempo: 138, root: 261.63, mode: 'major' },
    points: [
      [0, 0, 0], [0, 0, -70], [35, 1, -125], [105, 2, -140],
      [155, 1, -100], [150, 0, -35], [105, 0, 0], [70, 0, 38],
      [95, 1, 95], [55, 2, 140], [-15, 1, 135], [-60, 0, 95],
      [-55, 0, 35], [-20, 0, 45], [0, 0, 32], [0, 0, 16],
    ],
    boostPads: [
      { t: 0.09, lane: 0 }, { t: 0.30, lane: -3 }, { t: 0.56, lane: 3 }, { t: 0.82, lane: 0 },
    ],
    itemRows: [{ t: 0.20, count: 3 }, { t: 0.46, count: 3 }, { t: 0.72, count: 3 }],
    iceZones: [],
  },
  {
    id: 'neon-night',
    name: 'Neon Night City',
    subtitle: 'Glowing downtown · long boulevards & chicanes',
    difficulty: 'Medium',
    accent: '#38e8ff',
    cardGradient: 'linear-gradient(135deg,#170b3a 0%,#4b1d7a 55%,#00d4ff 100%)',
    width: 16,
    laps: 3,
    theme: 'neon',
    sky: { zenith: 0x101440, horizon: 0x432775, ground: 0x241a44, sunColor: 0xb68cff, cloudCoverage: 0.12, sunGlow: 70 },
    fog: { color: 0x2b1d55, near: 190, far: 900 },
    sun: { color: 0xc4dcff, intensity: 2.6, position: { x: -60, y: 140, z: 40 } },
    fill: { skyColor: 0x8ea8ff, groundColor: 0x2c2050, intensity: 1.15 },
    groundColor: 0x272244,
    roadColor: 0x4a5478,
    curbA: 0xff4fb8,
    curbB: 0x36f0ff,
    edgeGlow: 0x36f0ff,
    boostColor: 0x36f0ff,
    sea: false,
    bgm: { tempo: 148, root: 220.0, mode: 'minor' },
    points: [
      [0, 0, 0], [0, 0, -95], [0, 0, -190],
      [20, 0, -245], [80, 0, -270], [150, 0, -265],
      [210, 0, -230], [235, 1, -175], [235, 2, -110],
      [215, 2, -75], [175, 3, -80], [145, 2, -40], [165, 1, -5],
      [225, 0, 10], [240, 0, 60],
      [225, 0, 120], [180, 0, 165], [110, 0, 175],
      [60, 0, 140], [30, 0, 95], [-20, 0, 85],
      [-75, 0, 115], [-135, 0, 110], [-165, 0, 60],
      [-150, 0, 0], [-110, 1, -30], [-70, 1, -20],
      [-55, 0, 25], [-25, 0, 55], [0, 0, 40], [0, 0, 16],
    ],
    boostPads: [
      { t: 0.05, lane: -3 }, { t: 0.22, lane: 3 }, { t: 0.38, lane: 0 },
      { t: 0.55, lane: -3 }, { t: 0.72, lane: 3 }, { t: 0.90, lane: 0 },
    ],
    itemRows: [
      { t: 0.14, count: 3 }, { t: 0.32, count: 3 }, { t: 0.49, count: 3 },
      { t: 0.66, count: 3 }, { t: 0.84, count: 3 },
    ],
    iceZones: [],
  },
  {
    id: 'frost-peak',
    name: 'Frost Peak Pass',
    subtitle: 'Mountain switchbacks · long glacial ice runs',
    difficulty: 'Hard',
    accent: '#9be7ff',
    cardGradient: 'linear-gradient(135deg,#2b5f9e 0%,#7cc7e8 55%,#f2fbff 100%)',
    width: 16.5,
    laps: 3,
    theme: 'frost',
    sky: { zenith: 0x3b78b8, horizon: 0xd9efff, ground: 0xcfe8f5, sunColor: 0xffffff, cloudCoverage: 0.55 },
    fog: { color: 0xd9efff, near: 180, far: 980 },
    sun: { color: 0xeef6ff, intensity: 2.2, position: { x: 80, y: 120, z: 50 } },
    fill: { skyColor: 0xc4e6ff, groundColor: 0x8aa7c2, intensity: 0.8 },
    groundColor: 0xe8f4fb,
    roadColor: 0x3b4654,
    curbA: 0x2d7dd2,
    curbB: 0xf8fcff,
    edgeGlow: 0x9be7ff,
    boostColor: 0xffc63b,
    sea: false,
    bgm: { tempo: 132, root: 293.66, mode: 'major' },
    points: [
      [0, 0, 0], [0, 1, -70], [0, 3, -140], [10, 5, -205],
      [45, 8, -260], [115, 11, -280], [190, 13, -260],
      [225, 15, -210], [195, 17, -165], [140, 19, -175],
      [115, 21, -125], [165, 23, -95], [225, 25, -110],
      [265, 27, -60], [230, 29, -5], [170, 30, 10],
      [125, 28, 45], [150, 25, 100], [220, 23, 130], [255, 20, 185],
      [200, 17, 225], [130, 15, 215], [60, 12, 185], [20, 9, 135],
      [-35, 7, 115], [-90, 5, 140], [-140, 4, 105], [-145, 2, 45],
      [-110, 1, 10], [-65, 0, 25], [-30, 0, 55], [0, 0, 38], [0, 0, 18],
    ],
    boostPads: [
      { t: 0.07, lane: -2 }, { t: 0.24, lane: 0 }, { t: 0.41, lane: 3 },
      { t: 0.57, lane: -2 }, { t: 0.74, lane: 0 }, { t: 0.89, lane: 2 },
    ],
    itemRows: [
      { t: 0.13, count: 3 }, { t: 0.31, count: 3 }, { t: 0.50, count: 3 },
      { t: 0.69, count: 3 }, { t: 0.86, count: 3 },
    ],
    iceZones: [[0.14, 0.23], [0.37, 0.47], [0.60, 0.70], [0.81, 0.90]],
  },
];

export function getTrackById(id) {
  return TRACKS.find((t) => t.id === id) || TRACKS[0];
}

export function buildTrack(def) {
  const control = def.points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  // Centripetal parameterization avoids cusps and wall kinks on tight switchbacks.
  const curve = new THREE.CatmullRomCurve3(control, true, 'centripetal');
  const approx = curve.getLength();
  const count = Math.max(320, Math.round(approx / 1.4));
  const raw = curve.getSpacedPoints(count);
  const points = raw.slice(0, count);

  const cum = [0];
  for (let i = 1; i <= count; i += 1) {
    cum.push(cum[i - 1] + points[i % count].distanceTo(points[i - 1]));
  }
  const length = cum[count];

  const tangents = [];
  const rights = [];
  for (let i = 0; i < count; i += 1) {
    const prev = points[(i - 1 + count) % count];
    const next = points[(i + 1) % count];
    const tangent = next.clone().sub(prev).normalize();
    // Screen-right when travelling along tangent (camera behind kart).
    const right = new THREE.Vector3().crossVectors(tangent, UP).normalize();
    tangents.push(tangent);
    rights.push(right);
  }

  function sampleAt(s) {
    const wrapped = ((s % length) + length) % length;
    const exact = (wrapped / length) * count;
    const i0 = Math.floor(exact) % count;
    const i1 = (i0 + 1) % count;
    const f = exact - Math.floor(exact);
    const center = points[i0].clone().lerp(points[i1], f);
    const tangent = tangents[i0].clone().lerp(tangents[i1], f).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, UP).normalize();
    return { center, tangent, right, s: wrapped, index: i0 };
  }

  function nearest(pos, hint = 0, out = null, full = false) {
    const window = 30;
    let bestDistSq = Infinity;
    let bestI = hint % count;
    let bestF = 0;
    const from = full ? 0 : hint - window;
    const to = full ? count - 1 : hint + window;
    for (let k = from; k <= to; k += 1) {
      const i = ((k % count) + count) % count;
      const a = points[i];
      const b = points[(i + 1) % count];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const abz = b.z - a.z;
      const lenSq = abx * abx + aby * aby + abz * abz || 1;
      const f = THREE.MathUtils.clamp(
        ((pos.x - a.x) * abx + (pos.y - a.y) * aby + (pos.z - a.z) * abz) / lenSq,
        0, 1,
      );
      const px = a.x + abx * f;
      const py = a.y + aby * f;
      const pz = a.z + abz * f;
      const dx = pos.x - px;
      const dy = pos.y - py;
      const dz = pos.z - pz;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestI = i;
        bestF = f;
      }
    }
    const i1 = (bestI + 1) % count;
    const res = out || {
      center: new THREE.Vector3(), tangent: new THREE.Vector3(), right: new THREE.Vector3(),
    };
    res.center.copy(points[bestI]).lerp(points[i1], bestF);
    res.tangent.copy(tangents[bestI]).lerp(tangents[i1], bestF).normalize();
    res.right.crossVectors(res.tangent, UP).normalize();
    res.index = bestI;
    res.s = cum[bestI] + (cum[bestI + 1] - cum[bestI]) * bestF;
    res.lateral = (pos.x - res.center.x) * res.right.x + (pos.z - res.center.z) * res.right.z;
    res.dist = Math.sqrt(bestDistSq);
    return res;
  }

  function isIce(s) {
    const t = ((s % length) + length) % length / length;
    return def.iceZones.some(([a, b]) => t >= a && t <= b);
  }

  return {
    def, points, tangents, rights, cum, length, count, sampleAt, nearest, isIce,
    width: def.width,
    yawAt(s) {
      const t = sampleAt(s).tangent;
      return Math.atan2(t.x, t.z);
    },
  };
}

export function shortestAngleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Pure lap-advance rule: crossing the start line only counts after the
 * half-lap checkpoint was reached, preventing reverse-line farming.
 */
export function advanceLap(state, s, length, laps) {
  const next = { ...state, lapCompleted: false };
  if (s >= length * 0.42 && s <= length * 0.75) next.checkpoint = true;
  if (next.s > length * 0.8 && s < length * 0.2 && next.checkpoint) {
    next.lap += 1;
    next.checkpoint = false;
    next.lapCompleted = next.lap <= laps;
  }
  next.s = s;
  return next;
}
