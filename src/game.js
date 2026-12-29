import * as THREE from '../vendor/three.module.min.js';
import { TRACKS, buildTrack, advanceLap, shortestAngleDelta } from './tracks.js';
import { buildWorld, groundPlaneYaw, gantryPillarPositions, computeScenery, tntTexture } from './world.js';
import { createKart, disposeKart } from './kart.js';
import { KARTS, DRIVERS, getKart, getDriver, applyKartMods } from './garage.js';
import { AudioEngine } from './audio.js';

export const KART_HALF_WIDTH = 1.3;
export const BARRIER_OFFSET = 1.4;
export const BARRIER_LIMIT = 0.1;

export const DEFAULT_TUNING = {
  maxSpeed: 46,
  acceleration: 34,
  brake: 58,
  coast: 14,
  steering: 2.15,
  grip: 7.2,
  driftGrip: 2.1,
  driftChargeRate: 1.0,
  aiSkill: 0.92,
};

export const TUNING_SCHEMA = {
  maxSpeed: { min: 32, max: 62, step: 1, default: DEFAULT_TUNING.maxSpeed },
  acceleration: { min: 20, max: 55, step: 1, default: DEFAULT_TUNING.acceleration },
  steering: { min: 1.4, max: 3.2, step: 0.05, default: DEFAULT_TUNING.steering },
  grip: { min: 3, max: 12, step: 0.2, default: DEFAULT_TUNING.grip },
  driftChargeRate: { min: 0.5, max: 2, step: 0.1, default: DEFAULT_TUNING.driftChargeRate },
  aiSkill: { min: 0.65, max: 1.1, step: 0.01, default: DEFAULT_TUNING.aiSkill },
  presets: {
    Chill: { maxSpeed: 40, acceleration: 30, steering: 2.0, grip: 8, driftChargeRate: 1.2, aiSkill: 0.82 },
    Arcade: { ...DEFAULT_TUNING },
    Turbo: { maxSpeed: 56, acceleration: 44, steering: 2.4, grip: 6.4, driftChargeRate: 1.3, aiSkill: 1.02 },
  },
};
function skidMarkTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d');
  const cross = ctx.createLinearGradient(0, 0, 64, 0);
  cross.addColorStop(0, 'rgba(8,9,12,0)');
  cross.addColorStop(0.18, 'rgba(8,9,12,0.85)');
  cross.addColorStop(0.5, 'rgba(14,15,18,0.95)');
  cross.addColorStop(0.82, 'rgba(8,9,12,0.85)');
  cross.addColorStop(1, 'rgba(8,9,12,0)');
  ctx.fillStyle = cross;
  ctx.fillRect(0, 0, 64, 128);
  // Rubber striations along the tyre footprint.
  for (let i = 0; i < 70; i += 1) {
    ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.28})`;
    ctx.fillRect(8 + Math.random() * 48, Math.random() * 128, 1 + Math.random() * 2, 4 + Math.random() * 22);
  }
  ctx.globalCompositeOperation = 'destination-in';
  const along = ctx.createLinearGradient(0, 0, 0, 128);
  along.addColorStop(0, 'rgba(0,0,0,0.15)');
  along.addColorStop(0.15, 'rgba(0,0,0,1)');
  along.addColorStop(0.85, 'rgba(0,0,0,1)');
  along.addColorStop(1, 'rgba(0,0,0,0.15)');
  ctx.fillStyle = along;
  ctx.fillRect(0, 0, 64, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 8;
  return tex;
}

function smokePuffTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.42)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const colorForProjectile = (type) => ({
  shell: 0x3ddc84, banana: 0xffe066, bullet: 0xffd84a, fireRing: 0xff6b1a,
  rocket: 0xff4b6e, tnt: 0xff7a1a,
}[type] || 0xffffff);

const ITEMS = ['boost', 'shell', 'star', 'banana', 'machineGun', 'shield', 'fireRing', 'rocket', 'tnt'];
const ITEM_META = {
  boost: { label: 'MUSHROOM', icon: '🍄', color: '#ff6b3d' },
  shell: { label: 'GREEN SHELL', icon: '🐢', color: '#3ddc84' },
  star: { label: 'STAR', icon: '⭐', color: '#ffd84a' },
  banana: { label: 'BANANA', icon: '🍌', color: '#ffe066' },
  machineGun: { label: 'MACHINE GUN', icon: '🔫', color: '#ff944d' },
  shield: { label: 'SHIELD', icon: '🛡️', color: '#4dd2ff' },
  fireRing: { label: 'FIRE RING', icon: '🔥', color: '#ff5733' },
  rocket: { label: 'HOMING ROCKET', icon: '🚀', color: '#ff4b6e' },
  tnt: { label: 'TNT', icon: '🧨', color: '#ff3b3b' },
};
const RACERS = [
  { id: 'player-1', isPlayer: true, number: 1 },
  { id: 'ai-1', name: 'Ember', kartId: 'comet', driverId: 'fox', isPlayer: false, number: 2, lane: -9, phase: 0.4, skill: 0.98 },
  { id: 'ai-2', name: 'Bao', kartId: 'hopper', driverId: 'panda', isPlayer: false, number: 3, lane: 9, phase: 2.1, skill: 0.94 },
  { id: 'ai-3', name: 'Pip', kartId: 'zip', driverId: 'bunny', isPlayer: false, number: 4, lane: -4.5, phase: 4.0, skill: 0.91 },
  { id: 'ai-4', name: 'Ribbit', kartId: 'crusher', driverId: 'frog', isPlayer: false, number: 5, lane: 4.5, phase: 1.3, skill: 0.88 },
  { id: 'ai-5', name: 'Chilly', kartId: 'nova', driverId: 'penguin', isPlayer: false, number: 6, lane: 0, phase: 3.2, skill: 0.86 },
  { id: 'ai-6', name: 'Mochi', kartId: 'rocket', driverId: 'cat', isPlayer: false, number: 7, lane: -11, phase: 5.1, skill: 0.83 },
  { id: 'ai-7', name: 'Miso', kartId: 'nova', driverId: 'cat', isPlayer: false, number: 8, lane: 11, phase: 2.7, skill: 0.80 },
];

export function computeDriftBoost(charge) {
  if (charge >= 1.6) return { tier: 2, duration: 1.5, strength: 1.38, label: 'SUPER TURBO!' };
  if (charge >= 0.7) return { tier: 1, duration: 0.85, strength: 1.22, label: 'MINI TURBO!' };
  return { tier: 0, duration: 0, strength: 1, label: '' };
}

/** Pure item effect application shared by gameplay and self-tests. */
export function applyItemToRacer(racer, item) {
  const out = {
    boostTimer: racer.boostTimer, starTimer: racer.starTimer,
    machineGunTimer: racer.machineGunTimer || 0,
    shieldTimer: racer.shieldTimer || 0,
    spawn: null,
  };
  if (item === 'boost') {
    out.boostTimer = Math.max(out.boostTimer, 1.7);
    out.boostStrength = 1.35;
  } else if (item === 'star') {
    out.starTimer = 5.2;
    out.boostStrength = 1.2;
  } else if (item === 'machineGun') {
    out.machineGunTimer = 2.4;
  } else if (item === 'shield') {
    out.shieldTimer = 7.0;
  } else if (item === 'shell' || item === 'banana' || item === 'fireRing' || item === 'rocket' || item === 'tnt') {
    out.spawn = item;
  }
  return out;
}

export function rankRacers(racers) {
  return [...racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 100);
  return `${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
}

function ordinal(n) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][n - 1] || `${n}th`;
}

export class KartGame {
  constructor({ scene, camera, renderer, canvas, ui, audio = null }) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.canvas = canvas;
    this.ui = ui;
    this.audio = audio || new AudioEngine();
    this.tuning = { ...DEFAULT_TUNING };
    this.tuningVersion = 0;
    this.phase = 'menu';
    this.selectedKartId = KARTS[0].id;
    this.selectedDriverId = DRIVERS[0].id;
    this.garageUserEdited = false;
    this.world = null;
    this.racers = [];
    this.projectiles = [];
    this.particles = [];
    this.countdown = 0;
    this.raceTime = 0;
    this.elapsed = 0;
    this.tick = 0;
    this.shake = 0;
    this.finishOrder = 0;
    this.input = { throttle: false, brake: false, steer: 0, drift: false, useItem: false };
    this.overrideInput = null;
    this.bestLaps = {};
    this.toastText = '';
    this.toastTimer = 0;
    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.camDesired = new THREE.Vector3();
    this.camLookTarget = new THREE.Vector3();
    this.camReady = false;
    this.storage = null;
    this.hudTimer = 0;
    this._pos = new THREE.Vector3();
    this._near = {
      center: new THREE.Vector3(), tangent: new THREE.Vector3(), right: new THREE.Vector3(),
      index: 0, s: 0, lateral: 0, dist: 0,
    };

    this.maxParticles = 220;
    this.particleMesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, depthWrite: false }),
      this.maxParticles,
    );
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.count = 0;
    this.particleDummy = new THREE.Object3D();
    this.particleColor = new THREE.Color();
    this.scene.add(this.particleMesh);

    // Persistent dark rubber marks from drifting rear tyres (ring buffer with per-instance fade).
    this.maxSkids = 640;
    const skidGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    skidGeo.setAttribute('aOpacity', new THREE.InstancedBufferAttribute(new Float32Array(this.maxSkids), 1));
    const skidMat = new THREE.MeshBasicMaterial({
      map: skidMarkTexture(), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    skidMat.onBeforeCompile = (shader) => {
      shader.vertexShader = 'attribute float aOpacity;\nvarying float vSkidOpacity;\n'
        + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkidOpacity = aOpacity;');
      shader.fragmentShader = 'varying float vSkidOpacity;\n'
        + shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vSkidOpacity;');
    };
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, this.maxSkids);
    this.skidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.skidMesh.frustumCulled = false;
    this.skidMesh.count = 0;
    this.skidDummy = new THREE.Object3D();
    this.skids = Array.from({ length: this.maxSkids }, () => ({
      life: 0, maxLife: 14, x: 0, y: 0, z: 0, yaw: 0,
    }));
    this.skidCursor = 0;
    this.scene.add(this.skidMesh);

    // Expanding tyre smoke puffs, driven by a lightweight point-sprite shader.
    this.maxSmoke = 420;
    this.smoke = [];
    const smokeGeo = new THREE.BufferGeometry();
    smokeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.maxSmoke * 3), 3));
    smokeGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(this.maxSmoke), 1));
    smokeGeo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(this.maxSmoke), 1));
    smokeGeo.setDrawRange(0, 0);
    const smokeMat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: smokePuffTexture() }, uColor: { value: new THREE.Color(0xd9dee8) } },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (340.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uTex;
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          vec4 t = texture2D(uTex, gl_PointCoord);
          gl_FragColor = vec4(uColor, t.a * vAlpha);
        }`,
      transparent: true,
      depthWrite: false,
    });
    this.smokePoints = new THREE.Points(smokeGeo, smokeMat);
    this.smokePoints.frustumCulled = false;
    this.scene.add(this.smokePoints);

    this.shellGeo = new THREE.SphereGeometry(0.55, 10, 8);
    this.shellMat = new THREE.MeshStandardMaterial({ color: 0x2dd472, emissive: 0x0e6b35, emissiveIntensity: 0.6, roughness: 0.4 });
    this.bananaGeo = new THREE.ConeGeometry(0.38, 1.0, 7);
    this.bananaMat = new THREE.MeshStandardMaterial({ color: 0xffdf4a, emissive: 0x7a5b00, emissiveIntensity: 0.35, roughness: 0.5 });
    this.bulletGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.95, 6);
    this.bulletGeo.rotateX(Math.PI / 2);
    this.bulletMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
    this.fireRingGeo = new THREE.TorusGeometry(2.7, 0.4, 8, 22);
    this.fireRingMat = new THREE.MeshBasicMaterial({
      color: 0xff6b1a, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.rocketGeo = new THREE.ConeGeometry(0.38, 1.7, 8);
    this.rocketGeo.rotateX(Math.PI / 2);
    this.rocketMat = new THREE.MeshStandardMaterial({ color: 0xff4b6e, emissive: 0xff2e55, emissiveIntensity: 1.2, roughness: 0.3 });
    this.tntGeo = new THREE.BoxGeometry(1.35, 1.35, 1.35);
    this.tntMat = new THREE.MeshStandardMaterial({ map: tntTexture(), roughness: 0.65 });
    this.lockGeo = new THREE.TorusGeometry(1.9, 0.09, 6, 20);
    this.lockGeo.rotateX(Math.PI / 2);
    this.lockMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.9, depthWrite: false });
    this.lockMarker = new THREE.Mesh(this.lockGeo, this.lockMat);
    this.lockMarker.visible = false;
    this.scene.add(this.lockMarker);

    this.loadTrack(this.selectedTrackId);
  }

  setStorage(storage) {
    this.storage = storage;
  }

  async loadBestLaps() {
    if (!this.storage) return;
    try {
      const saved = await this.storage.getJson('turbo-kart-best-laps');
      if (saved && typeof saved === 'object') this.bestLaps = saved;
      this.ui.renderTrackCards?.(this.bestLaps, this.selectedTrackId);
    } catch {
      this.bestLaps = {};
    }
  }
  async saveBestLap(trackId, lap) {
    const prev = this.bestLaps[trackId];
    if (prev && prev <= lap) return;
    this.bestLaps[trackId] = lap;
    this.ui.renderTrackCards?.(this.bestLaps, this.selectedTrackId);
    if (this.storage) {
      try { await this.storage.setJson('turbo-kart-best-laps', this.bestLaps); } catch { /* storage optional */ }
    }
  }

  async loadGarage() {
    if (!this.storage || this.garageUserEdited) return;
    try {
      const saved = await this.storage.getJson('turbo-kart-garage');
      if (this.garageUserEdited) return;
      if (saved && typeof saved === 'object') this.setGarage(saved.kartId, saved.driverId);
    } catch {
      if (!this.garageUserEdited) {
        this.selectedKartId = KARTS[0].id;
        this.selectedDriverId = DRIVERS[0].id;
      }
    }
  }

  saveGarage() {
    if (!this.storage) return;
    try {
      this.storage.setJson('turbo-kart-garage', {
        kartId: this.selectedKartId, driverId: this.selectedDriverId,
      });
    } catch { /* storage optional */ }
  }

  setGarage(kartId = this.selectedKartId, driverId = this.selectedDriverId, persist = false) {
    const kart = getKart(kartId);
    const driver = getDriver(driverId);
    if (persist) this.garageUserEdited = true;
    if (kart.id === this.selectedKartId && driver.id === this.selectedDriverId && this.racers[0]) {
      this.ui.setGarageSelection?.(kart.id, driver.id);
      if (persist) this.saveGarage();
      return;
    }
    this.selectedKartId = kart.id;
    this.selectedDriverId = driver.id;
    const player = this.racers[0];
    if (player) {
      this.scene.remove(player.kart.root);
      disposeKart(player.kart.root);
      player.kart = createKart({ kart, driver, number: 1, isPlayer: true });
      player.name = driver.name;
      player.kartSpec = kart;
      player.driverSpec = driver;
      this.scene.add(player.kart.root);
      player.kart.update(0, player, 0);
      this.refreshTuning();
      this.camReady = false;
    }
    this.ui.setGarageSelection?.(kart.id, driver.id);
    if (persist) this.saveGarage();
  }

  selectKart(kartId) { this.setGarage(kartId, this.selectedDriverId, true); }
  selectDriver(driverId) { this.setGarage(this.selectedKartId, driverId, true); }

  refreshTuning() { this.tuningVersion += 1; }

  tuningFor(r) {
    if (r.tuningVersion !== this.tuningVersion) {
      r.tuning = applyKartMods(this.tuning, r.kartSpec);
      r.tuningVersion = this.tuningVersion;
    }
    return r.tuning;
  }

  clearScene() {
    for (let i = this.scene.children.length - 1; i >= 0; i -= 1) {
      const child = this.scene.children[i];
      if (child !== this.particleMesh && child !== this.lockMarker
        && child !== this.skidMesh && child !== this.smokePoints) this.scene.remove(child);
    }
    this.projectiles = [];
    this.particles.length = 0;
    this.particleMesh.count = 0;
    this.clearParticles();
  }

  loadTrack(trackId) {
    const def = TRACKS.find((t) => t.id === trackId) || TRACKS[0];
    this.selectedTrackId = def.id;
    this.track = buildTrack(def);
    this.clearScene();
    this.world = buildWorld(this.scene, this.track);
    this.audio.setTheme(def.bgm);

    this.racers = RACERS.map((cfg, idx) => {
      const kartSpec = cfg.isPlayer ? getKart(this.selectedKartId) : getKart(cfg.kartId);
      const driverSpec = cfg.isPlayer ? getDriver(this.selectedDriverId) : getDriver(cfg.driverId);
      const kart = createKart({ kart: kartSpec, driver: driverSpec, number: cfg.number, isPlayer: cfg.isPlayer });
      this.scene.add(kart.root);
      return {
        ...cfg,
        name: cfg.isPlayer ? driverSpec.name : cfg.name,
        kart, kartSpec, driverSpec,
        tuning: null, tuningVersion: -1,
        x: 0, y: 0, z: 0, yaw: 0,
        speed: 0, lateralVel: 0, steer: 0, braking: false,
        drifting: false, driftDir: 0, driftCharge: 0,
        boostTimer: 0, boostStrength: 1.2, starTimer: 0,
        machineGunTimer: 0, machineGunCooldown: 0, shieldTimer: 0,
        spinTimer: 0, spinAngle: 0, bumpCooldown: 0,
        lap: 0, s: 0, checkpoint: false, lapCompleted: true,
        totalProgress: 0, lapStartTime: 0, bestLap: Infinity,
        finished: false, finishTime: 0, hint: 0,
        wrongWay: false,
      };
    });
    this.placeAtGrid();
    this.camReady = false;
    this.ui.renderTrackCards?.(this.bestLaps, this.selectedTrackId);
    this.ui.setTrackInfo?.(def, this.track, this.bestLaps);
    this.ui.setGarageSelection?.(this.selectedKartId, this.selectedDriverId);
  }

  placeAtGrid() {
    const startS = this.track.length;
    let aiIndex = 0;
    for (let i = 0; i < this.racers.length; i += 1) {
      const r = this.racers[i];
      // Player starts 3rd so there is immediate overtaking action.
      const gridSlot = r.isPlayer ? 2 : (aiIndex++ < 2 ? aiIndex - 1 : aiIndex);
      const s = startS - 6 - gridSlot * 6.2;
      const frame = this.track.sampleAt(s);
      const lateral = (gridSlot % 2 === 0 ? -1 : 1) * this.track.width * 0.16;
      r.x = frame.center.x + frame.right.x * lateral;
      r.y = frame.center.y;
      r.z = frame.center.z + frame.right.z * lateral;
      r.yaw = Math.atan2(frame.tangent.x, frame.tangent.z);
      r.speed = 0;
      r.lateralVel = 0;
      r.steer = 0;
      r.drifting = false;
      r.driftCharge = 0;
      r.driftTier = 0;
      r.boostTimer = 0;
      r.starTimer = 0;
      r.machineGunTimer = 0;
      r.machineGunCooldown = 0;
      r.shieldTimer = 0;
      r.item = null;
      r.itemCooldown = 0;
      r.aiItemTimer = 3 + i;
      r.spinTimer = 0;
      r.lap = 0;
      r.s = s % this.track.length;
      r.hint = Math.floor((r.s / this.track.length) * this.track.count);
      r.checkpoint = false;
      r.totalProgress = -6 - gridSlot * 6.2;
      r.lapStartTime = 0;
      r.bestLap = Infinity;
      r.finished = false;
      r.finishTime = 0;
      r.wrongWay = false;
      r.kart.update(0, r, 0);
    }
    for (const box of this.world.itemBoxes) {
      box.active = true;
      box.timer = 0;
      box.mesh.visible = true;
    }
    this.finishOrder = 0;
    this.raceTime = 0;
    this.countdown = 2.8;
    this.shake = 0;
    this.camReady = false;
    this.clearParticles();
  }

  startRace(trackId = this.selectedTrackId) {
    if (trackId !== this.selectedTrackId) this.loadTrack(trackId);
    this.clearProjectiles();
    this.placeAtGrid();
    this.phase = 'countdown';
    this.ui.updateHud?.(this.getHudData());
    this.lastBeep = 4;
    this.ui.setPhase?.('countdown');
    this.ui.setCount?.(3);
    this.audio.unlock();
    this.audio.resume();
    this.audio.startMusic();
  }

  restart() {
    this.startRace(this.selectedTrackId);
  }

  nextTrack() {
    const idx = TRACKS.findIndex((t) => t.id === this.selectedTrackId);
    const next = TRACKS[(idx + 1) % TRACKS.length];
    this.startRace(next.id);
  }

  showMenu() {
    this.phase = 'menu';
    this.audio.setEngine(0, false, false);
    this.audio.stopMusic();
    this.clearProjectiles();
    this.placeAtGrid();
    this.ui.setPhase?.('menu');
  }

  pause() {
    if (this.phase !== 'racing' && this.phase !== 'countdown') return;
    this.previousPhase = this.phase;
    this.phase = 'paused';
    this.audio.setEngine(0, false, false);
    this.audio.stopMusic();
    this.ui.setPhase?.('paused');
  }

  resume() {
    if (this.phase !== 'paused') return;
    this.phase = this.previousPhase || 'racing';
    this.audio.resume();
    this.audio.startMusic();
    this.ui.setPhase?.(this.phase);
  }

  togglePause() {
    if (this.phase === 'paused') this.resume();
    else this.pause();
  }

  toast(text, duration = 1.35) {
    this.toastText = text;
    this.toastTimer = duration;
    this.ui.setToast?.(text);
  }

  clearProjectiles() {
    if (this.lockMarker) this.lockMarker.visible = false;
    this.projectiles = [];
    this.clearParticles();
  }

  clearParticles() {
    this.particles.length = 0;
    this.particleMesh.count = 0;
    this.smoke.length = 0;
    this.smokePoints.geometry.setDrawRange(0, 0);
    for (const s of this.skids) s.life = 0;
    this.skidMesh.count = 0;
    this.skidCursor = 0;
  }

  sendAction(action, payload = null) {
    switch (action) {
      case 'start': this.startRace(payload?.trackId || this.selectedTrackId); return true;
      case 'restart': this.restart(); return true;
      case 'nextTrack': this.nextTrack(); return true;
      case 'menu':
      case 'trackSelect': this.showMenu(); return true;
      case 'selectTrack': this.loadTrack(payload?.trackId || payload); return true;
      case 'selectKart': this.selectKart(payload?.kartId || payload); return true;
      case 'selectDriver': this.selectDriver(payload?.driverId || payload); return true;
      case 'setGarage': this.setGarage(payload?.kartId, payload?.driverId, true); return true;
      case 'pause': this.pause(); return true;
      case 'resume': this.resume(); return true;
      case 'togglePause': this.togglePause(); return true;
      case 'useItem': this.input.useItem = true; return true;
      default: return false;
    }
  }

  getEffectiveInput() {
    return this.overrideInput || this.input;
  }

  step(dt) {
    this.elapsed += dt;
    this.tick += 1;
    this.world.update(dt, this.elapsed, this.racers[0]);

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.ui.setToast?.('');
    }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2.5);

    if (this.phase === 'countdown') {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (n < this.lastBeep && n >= 1) {
        this.lastBeep = n;
        this.ui.setCount?.(n);
        this.audio.beep(false);
      }
      if (this.countdown <= 0) {
        this.phase = 'racing';
        this.ui.setCount?.('GO!');
        this.audio.go();
        this.toast('GO!', 0.7);
        setTimeout(() => { if (this.phase === 'racing') this.ui.setCount?.(''); }, 650);
      }
      this.updateCamera(dt, true);
    } else if (this.phase === 'racing') {
      this.raceTime += dt;
      const input = this.getEffectiveInput();
      for (const r of this.racers) {
        this.updateRacer(r, dt, r.isPlayer ? input : null);
      }
      this.resolveKartCollisions();
      this.updateProjectiles(dt);
      this.checkItemBoxes();
      this.updateCamera(dt, true);
      this.audio.setEngine(Math.abs(this.racers[0].speed) / this.tuningFor(this.racers[0]).maxSpeed, this.racers[0].boostTimer > 0, true);
    } else {
      // Menu / paused / finished: gentle idle camera
      if (this.phase === 'finished') {
        for (const r of this.racers) {
          r.speed *= Math.max(0, 1 - dt * 1.4);
          r.x += Math.sin(r.yaw) * r.speed * dt;
          r.z += Math.cos(r.yaw) * r.speed * dt;
          r.kart.update(dt, r, this.elapsed);
        }
      }
      this.updateCamera(dt, false);
      this.audio.setEngine(0, false, false);
    }
    this.updateParticles(dt);
    this.hudTimer += dt;
    if (this.hudTimer >= 0.05 || this.phase !== 'racing') {
      this.hudTimer = 0;
      this.ui.updateHud?.(this.getHudData());
    }
  }

  updateRacer(r, dt, playerInput) {
    const track = this.track;
    const def = track.def;
    const input = playerInput || this.computeAiInput(r);
    const t = this.tuningFor(r);

    if (r.spinTimer > 0) {
      r.spinTimer -= dt;
      r.spinAngle += dt * 13;
    } else {
      r.spinAngle = 0;
    }
    const spun = r.spinTimer > 0;
    const steer = spun ? 0 : THREE.MathUtils.clamp(input.steer || 0, -1, 1);
    r.steer = steer;
    r.braking = Boolean(input.brake);

    const near = track.nearest(this._pos.set(r.x, r.y, r.z), r.hint, this._near);
    r.hint = near.index;
    const half = track.width / 2;
    const offroad = Math.abs(near.lateral) > half + 0.02;
    const ice = track.isIce(near.s) && !offroad;
    const star = r.starTimer > 0;

    if (r.boostTimer > 0) r.boostTimer = Math.max(0, r.boostTimer - dt);
    if (r.starTimer > 0) r.starTimer = Math.max(0, r.starTimer - dt);
    if (r.itemCooldown > 0) r.itemCooldown = Math.max(0, r.itemCooldown - dt);
    if (r.bumpCooldown > 0) r.bumpCooldown = Math.max(0, r.bumpCooldown - dt);
    if (r.machineGunTimer > 0) r.machineGunTimer = Math.max(0, r.machineGunTimer - dt);
    if (r.shieldTimer > 0) r.shieldTimer = Math.max(0, r.shieldTimer - dt);
    if (r.machineGunTimer > 0) {
      r.machineGunCooldown -= dt;
      if (r.machineGunCooldown <= 0) {
        r.machineGunCooldown = 0.11;
        this.spawnBullet(r);
      }
    }

    // Drift state
    if (!spun && input.drift && Math.abs(steer) > 0.2 && r.speed > 14 && !offroad) {
      if (!r.drifting) {
        r.drifting = true;
        r.driftDir = Math.sign(steer);
        r.driftCharge = 0;
      }
      r.driftCharge += dt * t.driftChargeRate * (0.75 + Math.abs(steer) * 0.35);
      if (r.isPlayer && r.driftCharge >= 1.6 && r.driftTier !== 2) {
        r.driftTier = 2;
        this.audio.tone(760, 0.1, { type: 'sine', gain: 0.1 });
      } else if (r.isPlayer && r.driftCharge >= 0.7 && !r.driftTier) {
        r.driftTier = 1;
        this.audio.tone(520, 0.1, { type: 'sine', gain: 0.08 });
      }
      this.emitSpark(r, dt);
      this.emitDriftEffects(r, dt);
    } else if (r.drifting) {
      const reward = computeDriftBoost(r.driftCharge);
      if (reward.tier > 0 && !spun) {
        r.boostTimer = Math.max(r.boostTimer, reward.duration);
        r.boostStrength = reward.strength;
        r.speed = Math.max(r.speed, t.maxSpeed * 0.95);
        if (r.isPlayer) {
          this.toast(reward.label);
          this.audio.boost(reward.tier === 2 ? 1.28 : 1);
          this.shake = Math.max(this.shake, 0.22);
        }
      }
      r.drifting = false;
      r.driftCharge = 0;
      r.driftTier = 0;
    }

    // Steering & yaw (increasing yaw turns toward screen-left)
    const speedRatio = Math.min(1, Math.abs(r.speed) / t.maxSpeed);
    const turnRate = t.steering * (0.36 + 0.64 * speedRatio)
      * (r.drifting ? 1.26 : 1) * (ice ? 0.72 : 1);
    let dyaw = -steer * turnRate * dt * (r.speed >= -0.5 ? 1 : -1);
    if (r.drifting) dyaw -= r.driftDir * 0.32 * dt;
    if (spun) dyaw = r.spinTimer > 0.1 ? dt * 10 : 0;
    r.yaw += dyaw;
    // Turning rotates part of forward momentum into lateral slip
    r.lateralVel += r.speed * dyaw * (ice ? 1.35 : 1);
    r.lateralVel = THREE.MathUtils.clamp(r.lateralVel, -28, 28);

    const grip = spun ? 1.5 : ice ? 0.85 : r.drifting ? t.driftGrip : t.grip;
    r.lateralVel *= Math.exp(-grip * dt);

    // Longitudinal speed
    const boosting = r.boostTimer > 0;
    const maxSpeed = t.maxSpeed
      * (boosting ? r.boostStrength : 1)
      * (star ? 1.18 : 1)
      * (offroad && !star ? 0.82 : 1);
    if (spun) {
      r.speed *= Math.exp(-2.4 * dt);
    } else if (input.throttle) {
      r.speed += t.acceleration * (boosting ? 1.8 : 1) * dt;
    } else if (input.brake) {
      r.speed -= t.brake * dt;
    } else {
      const coast = t.coast * dt;
      if (Math.abs(r.speed) <= coast) r.speed = 0;
      else r.speed -= Math.sign(r.speed) * coast;
    }
    if (offroad && !star && !boosting) r.speed *= Math.exp(-0.55 * dt);
    if (boosting) r.speed = Math.max(r.speed, t.maxSpeed * 0.9);
    r.speed = THREE.MathUtils.clamp(r.speed, -12, maxSpeed);

    // Integrate motion
    const fx = Math.sin(r.yaw);
    const fz = Math.cos(r.yaw);
    const rx = -Math.cos(r.yaw);
    const rz = Math.sin(r.yaw);
    r.x += (fx * r.speed + rx * r.lateralVel) * dt;
    r.z += (fz * r.speed + rz * r.lateralVel) * dt;

    // Barrier collision & elevation
    const post = track.nearest(this._pos.set(r.x, r.y, r.z), r.hint, this._near);
    r.hint = post.index;
    this.clampToBarrier(r, post);
    r.y = post.center.y;
    r.wrongWay = (fx * post.tangent.x + fz * post.tangent.z) < -0.32 && r.speed > 5;

    // Item motion effects
    if (r.spinTimer > 0) this.emitSpinStars(r, dt);
    else if (r.boostTimer > 0 || r.starTimer > 0) this.emitBoostTrail(r, dt);

    // Boost pads
    for (const pad of this.world.boostPads) {
      const delta = ((post.s - pad.s + track.length * 1.5) % track.length) - track.length * 0.5;
      if (Math.abs(delta) < pad.length / 2
        && Math.abs(post.lateral - pad.lane) < 2.6) {
        if (r.boostTimer < 0.75) {
          r.boostTimer = Math.max(r.boostTimer, 1.05);
          r.boostStrength = 1.34;
          r.speed = Math.max(r.speed, t.maxSpeed * 1.15);
          if (r.isPlayer) {
            this.audio.boost();
            this.toast('BOOST PAD!', 0.8);
          }
        }
      }
    }

    // Item use
    if (r.item && r.itemCooldown <= 0 && (input.useItem || (!r.isPlayer && r.aiItemTimer <= 0))) {
      this.useItem(r);
    }
    if (!r.isPlayer && r.aiItemTimer > 0) r.aiItemTimer -= dt;

    // Lap progress
    const prevS = r.s;
    r.s = post.s;
    const lapState = advanceLap({
      lap: r.lap, s: prevS, checkpoint: r.checkpoint, lapCompleted: r.lapCompleted,
    }, post.s, track.length, def.laps);
    r.lap = lapState.lap;
    r.checkpoint = lapState.checkpoint;
    if (lapState.lapCompleted) {
      const lapTime = this.raceTime - r.lapStartTime;
      r.lapStartTime = this.raceTime;
      if (lapTime > 2 && lapTime < r.bestLap) r.bestLap = lapTime;
      if (r.isPlayer) {
        if (r.lap < def.laps) {
          this.audio.lap();
          this.toast(`LAP ${r.lap + 1} / ${def.laps}  ·  ${formatTime(lapTime)}`, 1.9);
        }
        if (Number.isFinite(r.bestLap)) this.saveBestLap(def.id, r.bestLap);
      }
      if (r.lap >= def.laps && !r.finished) {
        r.finished = true;
        r.finishTime = this.raceTime;
        this.finishOrder += 1;
        if (r.isPlayer) this.finishRace();
      }
    }
    r.totalProgress = r.lap * track.length
      + (r.lap === 0 && r.s > track.length * 0.8 ? r.s - track.length : r.s);

    r.kart.update(dt, r, this.elapsed);
  }

  computeAiInput(r) {
    const track = this.track;
    const lookahead = 11 + Math.abs(r.speed) * 0.28;
    const targetFrame = track.sampleAt(r.s + lookahead);
    const weave = Math.sin(this.elapsed * 0.9 + r.phase) * Math.min(2.4, track.width * 0.07);
    const targetX = targetFrame.center.x + targetFrame.right.x * (r.lane + weave);
    const targetZ = targetFrame.center.z + targetFrame.right.z * (r.lane + weave);
    const desiredYaw = Math.atan2(targetX - r.x, targetZ - r.z);
    const delta = shortestAngleDelta(r.yaw, desiredYaw);
    const steer = THREE.MathUtils.clamp(-delta * 2.3, -1, 1);

    const future = track.sampleAt(r.s + 26);
    const curvature = Math.abs(shortestAngleDelta(track.yawAt(r.s), track.yawAt(r.s + 26)));
    const player = this.racers[0];
    const gap = player.totalProgress - r.totalProgress;
    // Mild rubber-banding keeps the pack competitive.
    const rubber = THREE.MathUtils.clamp(1 + gap / 420, 0.91, 1.09);
    const targetSpeed = this.tuningFor(r).maxSpeed * this.tuning.aiSkill * r.skill * rubber
      * (1 - Math.min(0.36, curvature * 0.55));

    return {
      throttle: r.speed < targetSpeed,
      brake: r.speed > targetSpeed + 10,
      steer,
      drift: curvature > 0.42 && Math.abs(r.speed) > 26,
      useItem: false,
    };
  }

  clampToBarrier(r, near) {
    const limit = this.track.width / 2 + BARRIER_LIMIT;
    if (Math.abs(near.lateral) <= limit) return;
    const side = Math.sign(near.lateral);
    r.x = near.center.x + near.right.x * side * limit;
    r.z = near.center.z + near.right.z * side * limit;
    r.lateralVel *= -0.28;
    r.speed *= 0.86;
    if (r.bumpCooldown <= 0) {
      r.bumpCooldown = 0.35;
      this.spawnBurst(r.x, r.y + 0.5, r.z, 0xffe066, 6, 5);
      if (r.isPlayer) {
        this.audio.bump();
        this.shake = Math.max(this.shake, 0.14);
      }
    }
  }

  resolveKartCollisions() {
    for (let i = 0; i < this.racers.length; i += 1) {
      for (let j = i + 1; j < this.racers.length; j += 1) {
        const a = this.racers[i];
        const b = this.racers[j];
        if (Math.abs(a.y - b.y) > 2.5) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 2.25 || dist < 0.001) continue;
        const push = (2.25 - dist) * 0.5;
        const nx = dx / dist;
        const nz = dz / dist;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
        a.speed *= 0.94;
        b.speed *= 0.94;
        this.clampToBarrier(a, this.track.nearest(this._pos.set(a.x, a.y, a.z), a.hint, this._near));
        a.hint = this._near.index;
        this.clampToBarrier(b, this.track.nearest(this._pos.set(b.x, b.y, b.z), b.hint, this._near));
        b.hint = this._near.index;
        if (a.bumpCooldown <= 0 || b.bumpCooldown <= 0) {
          a.bumpCooldown = 0.3;
          b.bumpCooldown = 0.3;
          if (a.isPlayer || b.isPlayer) {
            this.audio.bump();
            this.shake = Math.max(this.shake, 0.12);
          }
        }
      }
    }
  }

  checkItemBoxes() {
    for (const box of this.world.itemBoxes) {
      if (!box.active) continue;
      for (const r of this.racers) {
        if (r.item || r.finished) continue;
        const dx = r.x - box.mesh.position.x;
        const dz = r.z - box.mesh.position.z;
        if (dx * dx + dz * dz < 5.5 && Math.abs(r.y - (box.baseY - 1.6)) < 3) {
          r.item = ITEMS[Math.floor(Math.random() * ITEMS.length)];
          r.itemCooldown = 0.35;
          r.aiItemTimer = 1.2 + Math.random() * 2.5;
          box.active = false;
          box.timer = 5.0;
          box.mesh.visible = false;
          this.spawnBurst(box.mesh.position.x, box.mesh.position.y, box.mesh.position.z, 0xffa62b, 16, 9);
          if (r.isPlayer) {
            this.audio.pickup();
            this.ui.pulseItem?.();
            this.toast(`${ITEM_META[r.item].icon} ${ITEM_META[r.item].label} — PRESS E`, 1.6);
          }
          break;
        }
      }
    }
    this.input.useItem = false;
  }

  spawnBullet(r) {
    const x = r.x + Math.sin(r.yaw) * 2.9;
    const y = r.y + 0.9;
    const z = r.z + Math.cos(r.yaw) * 2.9;
    const near = this.track.nearest(this._pos.set(r.x, r.y, r.z), r.hint, this._near);
    const half = this.track.width / 2;
    const mesh = new THREE.Mesh(this.bulletGeo, this.bulletMat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = r.yaw;
    this.scene.add(mesh);
    this.projectiles.push({
      type: 'bullet', owner: r, mesh, x, y, z,
      s: near.s, lane: THREE.MathUtils.clamp(near.lateral, -half + 1.2, half - 1.2),
      speed: 145, life: 0.9,
    });
    this.spawnBurst(x, y, z, 0xffd84a, 3, 4);
    if (r.isPlayer) this.audio.machineGunShot();
  }

  findRocketTarget(owner) {
    const L = this.track.length;
    let best = null;
    let bestGap = Infinity;
    for (const r of this.racers) {
      if (r === owner || r.finished) continue;
      const gap = ((r.s - owner.s + L) % L);
      if (gap > 3 && gap < 220 && gap < bestGap) {
        bestGap = gap;
        best = r;
      }
    }
    return best;
  }

  explodeTnt(x, y, z) {
    this.spawnBurst(x, y + 0.8, z, 0xff7a1a, 34, 17);
    this.spawnBurst(x, y + 1.2, z, 0xffe066, 18, 12);
    this.audio.explosion();
    const player = this.racers[0];
    if (Math.hypot(player.x - x, player.z - z) < 18) {
      this.shake = Math.max(this.shake, 0.6);
    }
    for (const r of this.racers) {
      if (Math.hypot(r.x - x, r.z - z) < 7.5 && Math.abs(r.y - y) < 4.5) {
        this.applyHit(r);
      }
    }
  }

  useItem(r) {
    const item = r.item;
    r.item = null;
    r.itemCooldown = 0.5;
    this.ui.pulseItem?.();
    const color = new THREE.Color(ITEM_META[item]?.color || '#ff6b3d').getHex();
    this.spawnBurst(r.x - Math.sin(r.yaw) * 1.8, r.y + 0.7, r.z - Math.cos(r.yaw) * 1.8, color, 18, 10);
    const effect = applyItemToRacer(r, item);
    r.boostTimer = effect.boostTimer;
    if (effect.boostStrength) r.boostStrength = effect.boostStrength;
    r.starTimer = effect.starTimer;
    r.machineGunTimer = effect.machineGunTimer;
    r.machineGunCooldown = 0;
    r.shieldTimer = effect.shieldTimer;

    if (effect.spawn === 'shell') {
      const mesh = new THREE.Mesh(this.shellGeo, this.shellMat);
      mesh.position.set(r.x + Math.sin(r.yaw) * 2.6, r.y + 0.7, r.z + Math.cos(r.yaw) * 2.6);
      this.scene.add(mesh);
      this.projectiles.push({
        type: 'shell', owner: r, mesh,
        x: mesh.position.x, y: mesh.position.y, z: mesh.position.z,
        yaw: r.yaw, speed: Math.max(72, r.speed + 42), life: 4.5,
      });
      if (r.isPlayer) this.audio.launch();
    } else if (effect.spawn === 'banana') {
      const mesh = new THREE.Mesh(this.bananaGeo, this.bananaMat);
      mesh.position.set(r.x - Math.sin(r.yaw) * 2.8, r.y + 0.55, r.z - Math.cos(r.yaw) * 2.8);
      mesh.rotation.z = 0.3;
      this.scene.add(mesh);
      this.projectiles.push({ type: 'banana', owner: r, mesh, x: mesh.position.x, y: mesh.position.y, z: mesh.position.z, life: 14 });
      if (r.isPlayer) this.audio.launch();
    } else if (effect.spawn === 'fireRing') {
      const mesh = new THREE.Mesh(this.fireRingGeo, this.fireRingMat);
      const near = this.track.nearest(this._pos.set(r.x, r.y, r.z), r.hint, this._near);
      mesh.position.set(r.x, r.y + 1.3, r.z);
      mesh.rotation.y = r.yaw;
      this.scene.add(mesh);
      this.projectiles.push({
        type: 'fireRing', owner: r, mesh,
        x: mesh.position.x, y: mesh.position.y, z: mesh.position.z,
        s: near.s, speed: 40, life: 3.8, hitIds: new Set(),
      });
      if (r.isPlayer) { this.audio.fireRing(); this.toast('🔥 FIRE RING!', 1.1); }
    } else if (effect.spawn === 'rocket') {
      const target = this.findRocketTarget(r);
      const mesh = new THREE.Mesh(this.rocketGeo, this.rocketMat);
      mesh.position.set(r.x + Math.sin(r.yaw) * 2.8, r.y + 1.0, r.z + Math.cos(r.yaw) * 2.8);
      mesh.rotation.y = r.yaw;
      this.scene.add(mesh);
      this.projectiles.push({
        type: 'rocket', owner: r, target, mesh,
        x: mesh.position.x, y: mesh.position.y, z: mesh.position.z,
        yaw: r.yaw, speed: 62, life: 4.8,
      });
      if (r.isPlayer) {
        this.audio.lockOn();
        this.audio.rocketLaunch();
        this.toast(target ? `🔒 LOCKED: ${target.name.toUpperCase()}` : '🚀 ROCKET LAUNCHED!', 1.3);
      }
    } else if (effect.spawn === 'tnt') {
      const mesh = new THREE.Mesh(this.tntGeo, this.tntMat);
      mesh.position.set(r.x - Math.sin(r.yaw) * 3.2, r.y + 0.7, r.z - Math.cos(r.yaw) * 3.2);
      this.scene.add(mesh);
      this.projectiles.push({
        type: 'tnt', owner: r, mesh,
        x: mesh.position.x, y: mesh.position.y, z: mesh.position.z, life: 18,
      });
      if (r.isPlayer) { this.audio.launch(); this.toast('🧨 TNT DROPPED!', 1.1); }
    } else if (r.isPlayer) {
      if (item === 'machineGun') {
        this.shake = Math.max(this.shake, 0.1);
        this.toast('🔫 MACHINE GUN!', 1.1);
      } else if (item === 'shield') {
        this.audio.shieldUp();
        this.toast('🛡️ SHIELD UP!', 1.2);
      } else {
        this.audio.boost(item === 'star' ? 1.25 : 1);
        this.shake = Math.max(this.shake, 0.18);
        this.toast(item === 'star' ? '⭐ STAR POWER!' : '🍄 BOOST!', 1.2);
      }
    }
  }

  applyHit(target) {
    if (target.finished) return;
    if (target.shieldTimer > 0) {
      this.spawnBurst(target.x, target.y + 1.0, target.z, 0x4dd2ff, 18, 10);
      if (target.isPlayer) {
        this.audio.shieldBlock();
        this.toast('🛡️ BLOCKED!', 0.9);
      }
      return;
    }
    if (target.starTimer > 0) return;
    this.spawnBurst(target.x, target.y + 0.9, target.z, 0xffffff, 20, 11);
    target.spinTimer = 1.15;
    target.speed *= 0.32;
    target.lateralVel = 0;
    target.drifting = false;
    target.driftCharge = 0;
    target.boostTimer = 0;
    target.machineGunTimer = 0;
    if (target.isPlayer) {
      this.audio.hit();
      this.shake = Math.max(this.shake, 0.35);
      this.toast('SPIN OUT!', 1.1);
    }
  }

  updateProjectiles(dt) {
    const half = this.track.width / 2;
    let playerLock = null;
    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      const p = this.projectiles[i];
      p.life -= dt;
      let remove = p.life <= 0;
      if (p.type === 'shell') {
        p.x += Math.sin(p.yaw) * p.speed * dt;
        p.z += Math.cos(p.yaw) * p.speed * dt;
        const near = this.track.nearest(this._pos.set(p.x, p.y, p.z), 0, null, true);
        p.y = near.center.y + 0.7;
        if (Math.abs(near.lateral) > half + 1.0) {
          const tangentYaw = Math.atan2(near.tangent.x, near.tangent.z);
          const incoming = shortestAngleDelta(tangentYaw, p.yaw);
          p.yaw = tangentYaw - incoming;
          p.x = near.center.x + near.right.x * Math.sign(near.lateral) * (half + 0.8);
          p.z = near.center.z + near.right.z * Math.sign(near.lateral) * (half + 0.8);
          p.speed *= 0.85;
        }
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.rotation.x += dt * 12;
        this.emitTrail(p.x, p.y, p.z, 0x3ddc84, dt * 30, 2, 0.55);
      } else if (p.type === 'banana') {
        p.mesh.rotation.y += dt * 2;
        this.emitTrail(p.x, p.y + 0.4, p.z, 0xffe066, dt * 6, 0.8, 0.9);
      } else if (p.type === 'bullet') {
        p.s = (p.s + p.speed * dt) % this.track.length;
        const frame = this.track.sampleAt(p.s);
        p.x = frame.center.x + frame.right.x * p.lane;
        p.y = frame.center.y + 0.9;
        p.z = frame.center.z + frame.right.z * p.lane;
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.rotation.y = Math.atan2(frame.tangent.x, frame.tangent.z);
      } else if (p.type === 'fireRing') {
        p.s = ((p.s + p.speed * dt) % this.track.length + this.track.length) % this.track.length;
        const frame = this.track.sampleAt(p.s);
        p.x = frame.center.x;
        p.y = frame.center.y + 1.3;
        p.z = frame.center.z;
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.rotation.z += dt * 6;
        p.mesh.rotation.y = Math.atan2(frame.tangent.x, frame.tangent.z);
        this.emitTrail(p.x, p.y + 0.6, p.z, 0xff7a1a, dt * 40, 3.4, 0.4);
        if (!remove) {
          for (const r of this.racers) {
            if (r === p.owner || p.hitIds.has(r)) continue;
            if (Math.hypot(r.x - p.x, r.z - p.z) < 3.4 && Math.abs(r.y - p.y) < 3) {
              p.hitIds.add(r);
              this.applyHit(r);
              this.spawnBurst(r.x, r.y + 0.9, r.z, 0xff6b1a, 18, 10);
              if (r.isPlayer || p.owner.isPlayer) this.audio.hit();
            }
          }
        }
      } else if (p.type === 'rocket') {
        if (p.target && p.target.finished) p.target = null;
        if (p.target && p.owner.isPlayer) playerLock = p.target;
        if (p.target) {
          const desired = Math.atan2(p.target.x - p.x, p.target.z - p.z);
          const delta = shortestAngleDelta(p.yaw, desired);
          p.yaw += THREE.MathUtils.clamp(delta, -3.4 * dt, 3.4 * dt);
        }
        p.x += Math.sin(p.yaw) * p.speed * dt;
        p.z += Math.cos(p.yaw) * p.speed * dt;
        const near = this.track.nearest(this._pos.set(p.x, p.y, p.z), 0, null, true);
        p.y = near.center.y + 1.0;
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.rotation.y = p.yaw;
        this.emitTrail(p.x - Math.sin(p.yaw) * 0.9, p.y, p.z - Math.cos(p.yaw) * 0.9, 0xff944d, dt * 42, 1.2, 0.42);
        if (Math.abs(near.lateral) > half + 8) remove = true;
      } else if (p.type === 'tnt') {
        p.mesh.rotation.y += dt * 0.8;
        this.emitTrail(p.x, p.y + 0.9, p.z, 0xff944d, dt * 8, 0.6, 0.35);
      }

      if (!remove) {
        if (p.type === 'rocket' || p.type === 'tnt') {
          const triggered = p.type === 'rocket'
            ? this.racers.some((r) => r !== p.owner && Math.hypot(r.x - p.x, r.z - p.z) < 3.0 && Math.abs(r.y - p.y) < 3)
            : this.racers.some((r) => (r !== p.owner || p.life < 16.5)
              && Math.hypot(r.x - p.x, r.z - p.z) < 2.7 && Math.abs(r.y - p.y) < 3);
          if (triggered) {
            this.explodeTnt(p.x, p.y, p.z);
            if (p.type === 'rocket' && p.owner.isPlayer) this.toast('💥 DIRECT HIT!', 1.1);
            remove = true;
          }
        } else {
          for (const r of this.racers) {
            if (r === p.owner) continue;
            const radius = p.type === 'bullet' ? 2.2 : p.type === 'fireRing' ? 3.4 : p.type === 'shell' ? 2.1 : 1.8;
            if (r === p.owner && p.life <= 13.4) continue;
            const d = Math.hypot(r.x - p.x, r.z - p.z);
            if (d < radius && Math.abs(r.y - p.y) < 2.6) {
              this.applyHit(r);
              this.spawnBurst(p.x, p.y, p.z, colorForProjectile(p.type), 14, 8);
              if (r.isPlayer || p.owner.isPlayer) this.audio.hit();
              remove = true;
              break;
            }
          }
        }
      }
      if (remove) {
        if (p.type === 'tnt') this.explodeTnt(p.x, p.y, p.z);
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
    if (playerLock && this.lockMarker) {
      this.lockMarker.visible = true;
      this.lockMarker.position.set(playerLock.x, playerLock.y + 2.8, playerLock.z);
      this.lockMarker.rotation.z = this.elapsed * 4;
      this.lockMarker.scale.setScalar(1 + Math.sin(this.elapsed * 12) * 0.08);
    } else if (this.lockMarker) {
      this.lockMarker.visible = false;
    }
  }

  spawnParticle(x, y, z, vx, vy, vz, life, size, color) {
    if (this.particles.length >= this.maxParticles) this.particles.shift();
    this.particles.push({ x, y, z, vx, vy, vz, life, maxLife: life, size, color });
  }

  spawnBurst(x, y, z, color, count = 14, speed = 8) {
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const s = speed * (0.45 + Math.random() * 0.75);
      this.spawnParticle(
        x, y, z, Math.cos(a) * s, 2 + Math.random() * speed * 0.7, Math.sin(a) * s,
        0.38 + Math.random() * 0.25, 0.8 + Math.random() * 0.7, color,
      );
    }
  }

  emitTrail(x, y, z, color, rate, spread = 2, life = 0.4) {
    if (Math.random() > rate) return;
    this.spawnParticle(
      x + (Math.random() - 0.5) * spread, y + (Math.random() - 0.5) * 0.5, z + (Math.random() - 0.5) * spread,
      (Math.random() - 0.5) * 2, 1.2 + Math.random() * 2, (Math.random() - 0.5) * 2,
      life, 0.7 + Math.random() * 0.5, color,
    );
  }

  emitSpark(r, dt) {
    if (Math.random() > dt * 36) return;
    const tier = r.driftCharge >= 1.6 ? 1 : 0;
    const rx = -Math.cos(r.yaw);
    const rz = Math.sin(r.yaw);
    const side = -r.driftDir;
    this.spawnParticle(
      r.x + rx * side * 1.0 - Math.sin(r.yaw) * 1.1,
      r.y + 0.25,
      r.z + rz * side * 1.0 - Math.cos(r.yaw) * 1.1,
      rx * side * 4 + (Math.random() - 0.5) * 3, 1.5, rz * side * 4 + (Math.random() - 0.5) * 3,
      0.28, tier ? 1.3 : 0.85, tier ? 0xffa62b : 0x4dd2ff,
    );
  }

  addSkid(x, y, z, yaw) {
    const s = this.skids[this.skidCursor];
    this.skidCursor = (this.skidCursor + 1) % this.maxSkids;
    s.x = x; s.y = y; s.z = z; s.yaw = yaw;
    s.life = s.maxLife = 14;
  }

  spawnSmoke(x, y, z, vx, vy, vz, tier = 0) {
    if (this.smoke.length >= this.maxSmoke) this.smoke.shift();
    this.smoke.push({
      x, y, z, vx, vy, vz,
      life: 0, maxLife: tier ? 1.15 : 0.85,
      size: 0.65 + Math.random() * 0.35,
    });
  }

  /** Rear-tyre rubber deposits and billowing smoke while a kart drifts. */
  emitDriftEffects(r, dt) {
    if (Math.random() > dt * 30) return;
    const fx = Math.sin(r.yaw);
    const fz = Math.cos(r.yaw);
    const rx = -Math.cos(r.yaw);
    const rz = Math.sin(r.yaw);
    const tier = r.driftCharge >= 1.6 ? 1 : 0;
    for (const side of [-1, 1]) {
      const x = r.x + rx * side * 0.98 - fx * 1.12;
      const z = r.z + rz * side * 0.98 - fz * 1.12;
      this.addSkid(x, r.y + 0.082, z, r.yaw);
      this.spawnSmoke(
        x, r.y + 0.22, z,
        -fx * 2.4 + (Math.random() - 0.5) * 2.6,
        1.3 + Math.random() * 1.3,
        -fz * 2.4 + (Math.random() - 0.5) * 2.6,
        tier,
      );
    }
  }

  updateSkidsAndSmoke(dt) {
    const dummy = this.skidDummy;
    const opacities = this.skidMesh.geometry.attributes.aOpacity.array;
    let count = 0;
    for (const s of this.skids) {
      if (s.life <= 0) continue;
      s.life -= dt;
      const alpha = Math.min(1, s.life / 3) * 0.85;
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(0.42, 1, 1.05);
      dummy.updateMatrix();
      this.skidMesh.setMatrixAt(count, dummy.matrix);
      opacities[count] = Math.max(0, alpha);
      count += 1;
    }
    this.skidMesh.count = count;
    if (count) {
      this.skidMesh.instanceMatrix.needsUpdate = true;
      this.skidMesh.geometry.attributes.aOpacity.needsUpdate = true;
    }

    const pos = this.smokePoints.geometry.attributes.position.array;
    const sizes = this.smokePoints.geometry.attributes.aSize.array;
    const alphas = this.smokePoints.geometry.attributes.aAlpha.array;
    let n = 0;
    for (let i = this.smoke.length - 1; i >= 0; i -= 1) {
      const p = this.smoke[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.smoke.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= Math.exp(-1.4 * dt);
      p.vz *= Math.exp(-1.4 * dt);
      const t = p.life / p.maxLife;
      pos[n * 3] = p.x;
      pos[n * 3 + 1] = p.y;
      pos[n * 3 + 2] = p.z;
      sizes[n] = p.size * (1 + t * 2.3);
      alphas[n] = (1 - t) * (1 - t) * 0.56;
      n += 1;
    }
    this.smokePoints.geometry.setDrawRange(0, n);
    if (n) {
      this.smokePoints.geometry.attributes.position.needsUpdate = true;
      this.smokePoints.geometry.attributes.aSize.needsUpdate = true;
      this.smokePoints.geometry.attributes.aAlpha.needsUpdate = true;
    }
  }

  emitBoostTrail(r, dt) {
    const color = r.starTimer > 0
      ? this.particleColor.setHSL((this.elapsed * 1.8 + r.number * 0.2) % 1, 0.95, 0.6).getHex()
      : 0x4dd2ff;
    this.emitTrail(r.x - Math.sin(r.yaw) * 1.7, r.y + 0.45, r.z - Math.cos(r.yaw) * 1.7, color, dt * 34, 1.6, 0.36);
  }

  emitSpinStars(r, dt) {
    this.emitTrail(r.x, r.y + 1.6, r.z, 0xffd84a, dt * 26, 2.2, 0.45);
  }

  updateParticles(dt) {
    const dummy = this.particleDummy;
    const color = this.particleColor;
    let n = 0;
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 9.5 * dt;
      const scale = p.size * Math.max(0.05, p.life / p.maxLife);
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.life * 6, p.life * 8, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      this.particleMesh.setMatrixAt(n, dummy.matrix);
      this.particleMesh.setColorAt(n, color.setHex(p.color));
      n += 1;
    }
    this.particleMesh.count = n;
    if (n > 0) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
    this.updateSkidsAndSmoke(dt);
  }

  finishRace() {
    this.phase = 'finished';
    this.audio.finish();
    this.audio.stopMusic();
    const standings = rankRacers(this.racers);
    const position = standings.findIndex((r) => r.isPlayer) + 1;
    const player = this.racers[0];
    this.ui.showResults?.({
      position,
      totalTime: player.finishTime,
      bestLap: player.bestLap,
      trackName: this.track.def.name,
      standings: standings.map((r, i) => ({
        place: i + 1, name: r.name, isPlayer: r.isPlayer,
        time: r.finished ? formatTime(r.finishTime) : `Lap ${Math.min(r.lap + 1, this.track.def.laps)}`,
      })),
    });
    this.ui.setPhase?.('finished');
  }

  updateCamera(dt, racing) {
    const p = this.racers[0];
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    const desired = this.camDesired;
    const look = this.camLookTarget;
    if (!racing) {
      desired.set(p.x - fx * 9.5, p.y + 4.2 + Math.sin(this.elapsed * 0.5) * 0.25, p.z - fz * 9.5);
      look.set(p.x + fx * 9, p.y + 1.15, p.z + fz * 9);
    } else {
      const back = 8.6 + Math.min(2.5, p.speed * 0.045);
      desired.set(p.x - fx * back, p.y + 3.8, p.z - fz * back);
      look.set(p.x + fx * 7.5, p.y + 1.15, p.z + fz * 7.5);
    }
    if (!this.camReady) {
      this.camPos.copy(desired);
      this.camLook.copy(look);
      this.camReady = true;
    } else {
      const k = 1 - Math.exp(-dt * (racing ? 7.5 : 3.5));
      this.camPos.lerp(desired, k);
      this.camLook.lerp(look, 1 - Math.exp(-dt * 10));
    }
    this.camera.position.copy(this.camPos);
    if (this.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
    }
    this.camera.lookAt(this.camLook);
    const targetFov = 60 + (p.boostTimer > 0 ? 9 : 0) + Math.min(5, Math.abs(p.speed) * 0.09);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 5);
    this.camera.updateProjectionMatrix();
  }

  getHudData() {
    const player = this.racers[0];
    const standings = rankRacers(this.racers);
    const position = standings.findIndex((r) => r.isPlayer) + 1;
    const item = player.item ? ITEM_META[player.item] : null;
    return {
      phase: this.phase,
      lap: Math.min(player.lap + 1, this.track.def.laps),
      laps: this.track.def.laps,
      position,
      racers: this.racers.length,
      time: this.raceTime,
      speedKmh: Math.round(Math.abs(player.speed) * 3.6),
      item,
      driftCharge: player.driftCharge,
      driftTier: player.driftTier || 0,
      boosting: player.boostTimer > 0 || player.starTimer > 0,
      star: player.starTimer > 0,
      shield: player.shieldTimer > 0,
      machineGun: player.machineGunTimer > 0,
      wrongWay: player.wrongWay,
      track: this.track,
      racersList: this.racers,
      standings,
    };
  }

  getState() {
    const player = this.racers[0];
    const standings = rankRacers(this.racers);
    return {
      selfId: 'player-1',
      players: {
        'player-1': {
          connected: true, x: player.x, y: player.y, z: player.z,
          lap: player.lap, speed: player.speed, item: player.item, finished: player.finished,
        },
      },
      opponents: this.racers.slice(1).map((r) => ({
        id: r.id, connected: true, x: r.x, y: r.y, z: r.z, lap: r.lap,
      })),
      phase: this.phase === 'racing' ? 'playing' : this.phase === 'finished' ? 'win' : this.phase,
      result: this.phase === 'finished'
        ? { position: standings.findIndex((r) => r.isPlayer) + 1, time: player.finishTime }
        : null,
      trackId: this.selectedTrackId,
      kartId: this.selectedKartId,
      driverId: this.selectedDriverId,
    };
  }

  getStats() {
    const info = this.lastRenderInfo || this.renderer.info.render;
    return {
      fps: Math.round(this.fps || 60),
      drawCalls: info.calls,
      triangles: info.triangles,
      shadows: Boolean(this.world?.sun?.castShadow),
      entities: this.racers.length + this.projectiles.length + this.particles.length
        + this.world.itemBoxes.length + this.skidMesh.count + this.smoke.length,
      tick: this.tick,
    };
  }

  runSelfTests() {
    const tests = {};
    const check = (name, fn) => {
      try {
        const [pass, detail] = fn();
        tests[name] = { pass: Boolean(pass), detail };
      } catch (err) {
        tests[name] = { pass: false, detail: String(err) };
      }
    };
    check('threeDistinctTracks', () => {
      const ids = new Set(TRACKS.map((t) => t.id));
      const themes = new Set(TRACKS.map((t) => t.theme));
      return [
        TRACKS.length === 3 && ids.size === 3 && themes.size === 3
          && TRACKS.every((t) => t.points.length >= 12 && t.width >= 14),
        `3 tracks with distinct themes: ${[...themes].join(', ')}`,
      ];
    });
    check('distinctLongerRoutes', () => {
      const [a, b, c] = TRACKS.map((def) => buildTrack(def).length);
      const signatures = new Set(TRACKS.map((def) => JSON.stringify(def.points)));
      return [
        signatures.size === 3 && b > a * 1.8 && c > a * 2.0 && Math.abs(b - c) > 100,
        `Distinct routes: ${a.toFixed(0)}m / ${b.toFixed(0)}m / ${c.toFixed(0)}m.`,
      ];
    });
    check('eightRacers', () => {
      const ids = new Set(RACERS.map((r) => r.id));
      const numbers = new Set(RACERS.map((r) => r.number));
      return [
        RACERS.length === 8 && ids.size === 8 && numbers.size === 8
          && RACERS.filter((r) => r.isPlayer).length === 1
          && RACERS.filter((r) => !r.isPlayer).every((r) => KARTS.some((k) => k.id === r.kartId)
            && DRIVERS.some((d) => d.id === r.driverId)),
        '8 racers on the grid (1 player + 7 AI) with unique numbers and valid karts/drivers.',
      ];
    });
    check('doubleWidthRoads', () => [
      TRACKS.length === 3 && TRACKS.every((t) => t.width >= 32 && t.width <= 34),
      `Road widths: ${TRACKS.map((t) => t.width).join('m / ')}m.`,
    ]);
    check('splineClosedAndProjectable', () => {
      for (const def of TRACKS) {
        const tr = buildTrack(def);
        if (!(tr.length > 500 && tr.count > 200)) return [false, `Short track: ${def.id}`];
        for (const frac of [0, 0.17, 0.42, 0.73, 0.95]) {
          const s = frac * tr.length;
          const f = tr.sampleAt(s);
          const near = tr.nearest(f.center, f.index);
          if (Math.abs(near.lateral) > 0.15 || Math.abs(near.tangent.length() - 1) > 0.01) {
            return [false, `Projection mismatch on ${def.id} at ${frac}`];
          }
        }
      }
      return [true, 'All 3 closed splines project cleanly onto their centerlines.'];
    });
    check('lapCheckpointRule', () => {
      const L = 800;
      let st = { lap: 0, s: 0.95 * L, checkpoint: false, lapCompleted: true };
      st = advanceLap(st, 0.02 * L, L, 3);
      const noCheat = st.lap === 0;
      st = advanceLap(st, 0.5 * L, L, 3);
      st = advanceLap(st, 0.95 * L, L, 3);
      st = advanceLap(st, 0.02 * L, L, 3);
      return [noCheat && st.lap === 1, 'Half-lap checkpoint gates lap counting and prevents reverse cheating.'];
    });
    check('threeLapFinish', () => {
      const L = 800;
      let st = { lap: 0, s: 0, checkpoint: false, lapCompleted: false };
      let completions = 0;
      const frames = [0.02, 0.3, 0.5, 0.7, 0.95];
      for (let i = 0; i < 16; i += 1) {
        st = advanceLap(st, frames[i % frames.length] * L, L, 3);
        if (st.lapCompleted) completions += 1;
      }
      return [st.lap === 3 && completions === 3, 'Exactly 3 checkpointed lap crossings reach the finish.'];
    });
    check('driftBoostTiers', () => {
      const a = computeDriftBoost(0.4);
      const b = computeDriftBoost(0.9);
      const c = computeDriftBoost(1.8);
      return [
        a.tier === 0 && b.tier === 1 && c.tier === 2 && c.duration > b.duration,
        'Drift charge unlocks mini-turbo then stronger super-turbo.',
      ];
    });
    check('itemEffects', () => {
      const base = { boostTimer: 0, starTimer: 0, machineGunTimer: 0, shieldTimer: 0 };
      const boost = applyItemToRacer(base, 'boost');
      const star = applyItemToRacer(base, 'star');
      const gun = applyItemToRacer(base, 'machineGun');
      const shield = applyItemToRacer(base, 'shield');
      const spawns = ['shell', 'banana', 'fireRing', 'rocket', 'tnt']
        .map((item) => applyItemToRacer(base, item).spawn);
      return [
        boost.boostTimer > 0 && star.starTimer > 0 && gun.machineGunTimer > 0 && shield.shieldTimer > 0
          && spawns.join(',') === 'shell,banana,fireRing,rocket,tnt',
        'All 9 items produce their distinct race effects.',
      ];
    });
    check('standingsOrder', () => {
      const arr = [
        { id: 'a', totalProgress: 100, finished: false, finishTime: 0 },
        { id: 'b', totalProgress: 300, finished: false, finishTime: 0 },
        { id: 'c', totalProgress: 2000, finished: true, finishTime: 62 },
        { id: 'd', totalProgress: 2000, finished: true, finishTime: 58 },
      ];
      const order = rankRacers(arr).map((r) => r.id).join('');
      return [order === 'dcba', 'Finished racers rank by time, others by track progress.'];
    });
    check('startOnStraight', () => {
      for (const def of TRACKS) {
        const tr = buildTrack(def);
        const start = tr.sampleAt(0).tangent;
        const behind = tr.sampleAt(-22).tangent;
        const ahead = tr.sampleAt(45).tangent;
        if (behind.dot(start) < 0.97 || ahead.dot(start) < 0.95) {
          return [false, `Start line sits on a curve: ${def.id}`];
        }
      }
      return [true, 'All 3 start/finish lines sit on straight sections.'];
    });
    check('boostPadFacesForward', () => {
      const dir = new THREE.Vector3();
      const euler = new THREE.Euler();
      for (const def of TRACKS) {
        const tr = buildTrack(def);
        for (const pad of def.boostPads) {
          const t = tr.sampleAt(pad.t * tr.length).tangent;
          euler.set(-Math.PI / 2, 0, groundPlaneYaw(t), 'XYZ');
          dir.set(0, 1, 0).applyEuler(euler);
          if (dir.dot(t) < 0.99) return [false, `Boost pad reversed on ${def.id}`];
        }
      }
      return [true, 'Boost pad chevrons point forward along the track.'];
    });
    check('barrierClearance', () => {
      return [
        KART_HALF_WIDTH + BARRIER_LIMIT <= BARRIER_OFFSET + 0.05,
        'Kart body stays inside the barrier when clamped at the wall.',
      ];
    });
    check('gantryAndSceneryClearance', () => {
      const near = {
        center: new THREE.Vector3(), tangent: new THREE.Vector3(),
        right: new THREE.Vector3(), lateral: 0, s: 0, index: 0,
      };
      const probe = new THREE.Vector3();
      for (const def of TRACKS) {
        const tr = buildTrack(def);
        const half = tr.width / 2;
        for (const [s, big] of [[0, true], [tr.length * 0.34, false], [tr.length * 0.68, false]]) {
          for (const pillar of gantryPillarPositions(tr, s, big)) {
            tr.nearest(pillar, 0, near, true);
            if (Math.abs(near.lateral) < half + 2.5) {
              return [false, `Gantry pillar crosses road on ${def.id}`];
            }
          }
        }
        for (const list of Object.values(computeScenery(tr, def))) {
          for (const item of list) {
            probe.set(item.x, 0, item.z);
            tr.nearest(probe, 0, near, true);
            if (Math.abs(near.lateral) < half + 14.5) {
              return [false, `Scenery too close to road on ${def.id}`];
            }
          }
        }
      }
      return [true, 'Gantry pillars and scenery stay clear of the track.'];
    });
    check('audioNoContextSafe', () => {
      const a = new AudioEngine();
      a.setEngine(0.5, true, true);
      a.tone(440, 0.1);
      a.startMusic();
      a.stopMusic();
      return [true, 'Audio engine degrades safely before user gesture.'];
    });
    check('garageCatalog', () => {
      const kartIds = new Set(KARTS.map((k) => k.id));
      const styles = new Set(KARTS.map((k) => k.style));
      const driverIds = new Set(DRIVERS.map((d) => d.id));
      const species = new Set(DRIVERS.map((d) => d.species));
      return [
        KARTS.length >= 6 && kartIds.size === KARTS.length && styles.size === KARTS.length
          && DRIVERS.length >= 6 && driverIds.size === DRIVERS.length && species.size === DRIVERS.length,
        `${KARTS.length} distinct karts and ${DRIVERS.length} animal drivers.`,
      ];
    });
    check('kartHandlingMods', () => {
      const comet = applyKartMods(DEFAULT_TUNING, getKart('comet'));
      const hopper = applyKartMods(DEFAULT_TUNING, getKart('hopper'));
      const zip = applyKartMods(DEFAULT_TUNING, getKart('zip'));
      const crusher = applyKartMods(DEFAULT_TUNING, getKart('crusher'));
      return [
        comet.maxSpeed > hopper.maxSpeed && hopper.acceleration > comet.acceleration
          && zip.steering > crusher.steering && zip.driftChargeRate > crusher.driftChargeRate,
        'Kart choice meaningfully changes speed, acceleration, steering and drift.',
      ];
    });
    return tests;
  }
}
