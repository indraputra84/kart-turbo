export const KARTS = [
  {
    id: 'rocket',
    name: 'Red Rocket',
    subtitle: 'Classic balanced racer',
    tag: 'BALANCED',
    emoji: '🏎️',
    style: 'classic',
    color: 0xff463b,
    trim: 0xffd166,
    accent: '#ff5c4d',
    cardGradient: 'linear-gradient(135deg, #ff5c4d 0%, #b91c1c 100%)',
    stats: { speed: 72, accel: 72, handling: 74 },
    mods: { speed: 1, accel: 1, steering: 1, grip: 1, drift: 1 },
  },
  {
    id: 'comet',
    name: 'Turbo Comet',
    subtitle: 'Sleek formula speed machine',
    tag: 'TOP SPEED',
    emoji: '🚀',
    style: 'formula',
    color: 0x2f80ff,
    trim: 0x7dd3fc,
    accent: '#38bdf8',
    cardGradient: 'linear-gradient(135deg, #38bdf8 0%, #1d4ed8 100%)',
    stats: { speed: 98, accel: 64, handling: 56 },
    mods: { speed: 1.12, accel: 0.95, steering: 0.92, grip: 0.9, drift: 1.04 },
  },
  {
    id: 'hopper',
    name: 'Dune Hopper',
    subtitle: 'Chunky tires, instant launch',
    tag: 'ACCELERATION',
    emoji: '🛻',
    style: 'buggy',
    color: 0xf59e0b,
    trim: 0xfef08a,
    accent: '#fbbf24',
    cardGradient: 'linear-gradient(135deg, #fbbf24 0%, #b45309 100%)',
    stats: { speed: 60, accel: 98, handling: 86 },
    mods: { speed: 0.92, accel: 1.16, steering: 1.07, grip: 1.18, drift: 0.9 },
  },
  {
    id: 'zip',
    name: 'Zig-Zag Zip',
    subtitle: 'Tiny, nimble drift king',
    tag: 'DRIFT KING',
    emoji: '⚡',
    style: 'mini',
    color: 0x22d3ee,
    trim: 0xa7f3d0,
    accent: '#22d3ee',
    cardGradient: 'linear-gradient(135deg, #22d3ee 0%, #0e7490 100%)',
    stats: { speed: 58, accel: 84, handling: 98 },
    mods: { speed: 0.9, accel: 1.06, steering: 1.24, grip: 1.12, drift: 1.38 },
  },
  {
    id: 'crusher',
    name: 'Bumper Bear',
    subtitle: 'Heavy armored bruiser',
    tag: 'HEAVY GRIP',
    emoji: '🛡️',
    style: 'tank',
    color: 0x8b5cf6,
    trim: 0xf0abfc,
    accent: '#a78bfa',
    cardGradient: 'linear-gradient(135deg, #a78bfa 0%, #5b21b6 100%)',
    stats: { speed: 84, accel: 56, handling: 62 },
    mods: { speed: 1.05, accel: 0.9, steering: 0.88, grip: 1.3, drift: 0.8 },
  },
  {
    id: 'nova',
    name: 'Cosmic Nova',
    subtitle: 'Star-powered glider',
    tag: 'ALL-STAR',
    emoji: '🌟',
    style: 'hover',
    color: 0xec4899,
    trim: 0xfde047,
    accent: '#f472b6',
    cardGradient: 'linear-gradient(135deg, #f472b6 0%, #9d174d 100%)',
    stats: { speed: 92, accel: 88, handling: 80 },
    mods: { speed: 1.08, accel: 1.04, steering: 1.04, grip: 0.98, drift: 1.18 },
  },
];

export const DRIVERS = [
  {
    id: 'cat', name: 'Mochi', species: 'Cat', emoji: '🐱',
    fur: 0xffb26b, muzzle: 0xfff3e0, earInner: 0xff9eb8, accent: 0xffd166,
    trait: 'Purrs at top speed',
  },
  {
    id: 'bunny', name: 'Pip', species: 'Bunny', emoji: '🐰',
    fur: 0xf8fafc, muzzle: 0xffe4ec, earInner: 0xff9eb8, accent: 0x93c5fd,
    trait: 'Long-ear aerodynamicist',
  },
  {
    id: 'fox', name: 'Ember', species: 'Fox', emoji: '🦊',
    fur: 0xf97316, muzzle: 0xfff7ed, earInner: 0x22242c, accent: 0xfde047,
    trait: 'Sly corner-cutter',
  },
  {
    id: 'panda', name: 'Bao', species: 'Panda', emoji: '🐼',
    fur: 0xf8fafc, muzzle: 0xf8fafc, earInner: 0x22242c, accent: 0x4ade80,
    trait: 'Chill drift master',
  },
  {
    id: 'frog', name: 'Ribbit', species: 'Frog', emoji: '🐸',
    fur: 0x4ade80, muzzle: 0xd9f99d, earInner: 0x86efac, accent: 0x38bdf8,
    trait: 'Bouncy boost junkie',
  },
  {
    id: 'penguin', name: 'Chilly', species: 'Penguin', emoji: '🐧',
    fur: 0x334155, muzzle: 0xf8fafc, earInner: 0xfbbf24, accent: 0xfbbf24,
    trait: 'Ice-track specialist',
  },
];

export function getKart(id) {
  return KARTS.find((k) => k.id === id) || KARTS[0];
}

export function getDriver(id) {
  return DRIVERS.find((d) => d.id === id) || DRIVERS[0];
}

/** Apply a kart's handling modifiers on top of the global tuning. */
export function applyKartMods(tuning, kart) {
  const m = kart.mods;
  return {
    ...tuning,
    maxSpeed: tuning.maxSpeed * m.speed,
    acceleration: tuning.acceleration * m.accel,
    steering: tuning.steering * m.steering,
    grip: tuning.grip * m.grip,
    driftGrip: tuning.driftGrip * m.grip,
    driftChargeRate: tuning.driftChargeRate * m.drift,
  };
}
