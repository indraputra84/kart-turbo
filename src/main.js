import * as THREE from '../vendor/three.module.min.js';
import { TRACKS } from './tracks.js';
import { KartGame, TUNING_SCHEMA } from './game.js';
import { KARTS, DRIVERS, getKart, getDriver } from './garage.js';
import { createShowcase } from './showcase.js';
import { AudioEngine } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game-canvas');
const minimap = $('minimap');
const mctx = minimap.getContext('2d');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); // Always native resolution: never upscale a blurry buffer.
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;

// Full-resolution FXAA keeps edges crisp without 4x MSAA's fill-rate cost.
const sceneRT = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
  depthBuffer: true, stencilBuffer: false,
});
// Scene pass encodes sRGB; store raw RGBA8 so FXAA blends gamma-space values
// and writes them straight out without a darkening decode/encode round-trip.
sceneRT.texture.colorSpace = THREE.SRGBColorSpace;
sceneRT.texture.internalFormat = 'RGBA8';
const fxaaScene = new THREE.Scene();
const fxaaCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const fxaaMaterial = new THREE.ShaderMaterial({
  uniforms: {
    tDiffuse: { value: sceneRT.texture },
    uInvSize: { value: new THREE.Vector2(1 / window.innerWidth, 1 / window.innerHeight) },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uInvSize;
    varying vec2 vUv;
    float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
    void main() {
      vec3 m = texture2D(tDiffuse, vUv).rgb;
      vec3 nw = texture2D(tDiffuse, vUv + vec2(-1.0, -1.0) * uInvSize).rgb;
      vec3 ne = texture2D(tDiffuse, vUv + vec2( 1.0, -1.0) * uInvSize).rgb;
      vec3 sw = texture2D(tDiffuse, vUv + vec2(-1.0,  1.0) * uInvSize).rgb;
      vec3 se = texture2D(tDiffuse, vUv + vec2( 1.0,  1.0) * uInvSize).rgb;
      float lm = luma(m), lnw = luma(nw), lne = luma(ne), lsw = luma(sw), lse = luma(se);
      float lo = min(lm, min(min(lnw, lne), min(lsw, lse)));
      float hi = max(lm, max(max(lnw, lne), max(lsw, lse)));
      if (hi - lo < max(0.0312, hi * 0.125)) { gl_FragColor = vec4(m, 1.0); return; }
      vec2 dir = vec2((lsw + lse) - (lnw + lne), (lne + lse) - (lnw + lsw));
      float reduce = max((lnw + lne + lsw + lse) * 0.25 * 0.125, 0.0078125);
      float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + reduce);
      dir = clamp(dir * rcp, vec2(-8.0), vec2(8.0)) * uInvSize;
      vec3 rgbA = 0.5 * (
        texture2D(tDiffuse, vUv + dir * (1.0 / 3.0 - 0.5)).rgb +
        texture2D(tDiffuse, vUv + dir * (2.0 / 3.0 - 0.5)).rgb
      );
      vec3 rgbB = rgbA * 0.5 + 0.25 * (
        texture2D(tDiffuse, vUv + dir * -0.5).rgb +
        texture2D(tDiffuse, vUv + dir *  0.5).rgb
      );
      gl_FragColor = vec4((luma(rgbB) < lo || luma(rgbB) > hi) ? rgbA : rgbB, 1.0);
    }
  `,
  depthTest: false,
  depthWrite: false,
  toneMapped: false,
});
fxaaScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fxaaMaterial));

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 2200);
const audio = new AudioEngine();
const showcase = createShowcase();
let activeTab = 'tracks';
let bounds = null;
let lastPhase = 'menu';

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 100);
  return `${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
}

function ordinal(n) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][n - 1] || `${n}th`;
}

function drawMinimap(data) {
  const track = data.track;
  const w = minimap.width;
  const h = minimap.height;
  mctx.clearRect(0, 0, w, h);
  if (!bounds) return;
  const pad = 14;
  const sx = (w - pad * 2) / bounds.w;
  const sz = (h - pad * 2) / bounds.h;
  const scale = Math.min(sx, sz);
  const ox = (w - bounds.w * scale) / 2;
  const oz = (h - bounds.h * scale) / 2;
  const map = (x, z) => [ox + (x - bounds.minX) * scale, oz + (z - bounds.minZ) * scale];

  mctx.beginPath();
  track.points.forEach((p, i) => {
    const [x, y] = map(p.x, p.z);
    if (i === 0) mctx.moveTo(x, y);
    else mctx.lineTo(x, y);
  });
  mctx.closePath();
  mctx.strokeStyle = 'rgba(255,255,255,0.28)';
  mctx.lineWidth = 8;
  mctx.lineJoin = 'round';
  mctx.stroke();
  mctx.strokeStyle = track.def.accent;
  mctx.lineWidth = 3.5;
  mctx.stroke();

  const [fx, fy] = map(track.points[0].x, track.points[0].z);
  mctx.fillStyle = '#ffffff';
  mctx.fillRect(fx - 3, fy - 3, 6, 6);

  for (const r of data.racersList) {
    const [x, y] = map(r.x, r.z);
    mctx.beginPath();
    mctx.arc(x, y, r.isPlayer ? 4.8 : 3.4, 0, Math.PI * 2);
    mctx.fillStyle = '#' + new THREE.Color(r.kart.baseColor).getHexString();
    mctx.fill();
    if (r.isPlayer) {
      mctx.strokeStyle = '#ffffff';
      mctx.lineWidth = 1.8;
      mctx.stroke();
    }
  }
}

const ui = {
  renderTrackCards(bestLaps = {}, selectedId = TRACKS[0].id) {
    const wrap = $('track-cards');
    wrap.innerHTML = '';
    for (const t of TRACKS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'track-card' + (t.id === selectedId ? ' selected' : '');
      btn.dataset.trackId = t.id;
      btn.style.setProperty('--card-accent', t.accent);
      const swatch = document.createElement('div');
      swatch.className = 'track-swatch';
      swatch.style.background = t.cardGradient;
      const name = document.createElement('div');
      name.className = 'track-name';
      name.textContent = t.name;
      const sub = document.createElement('div');
      sub.className = 'track-sub';
      sub.textContent = t.subtitle;
      const meta = document.createElement('div');
      meta.className = 'track-meta';
      const diff = document.createElement('span');
      diff.className = 'pill';
      diff.textContent = t.difficulty;
      const best = document.createElement('span');
      best.className = 'pill';
      best.textContent = `Best ${formatTime(bestLaps[t.id] || Infinity)}`;
      meta.append(diff, best);
      btn.append(swatch, name, sub, meta);
      btn.addEventListener('click', () => {
        audio.unlock();
        audio.click();
        game.loadTrack(t.id);
      });
      wrap.append(btn);
    }
  },
  syncGarageCards(kartId, driverId) {
    for (const btn of document.querySelectorAll('#kart-cards .garage-card')) {
      const sel = btn.dataset.kartId === kartId;
      btn.classList.toggle('selected', sel);
      const pill = btn.querySelector('.garage-head .pill');
      if (pill) pill.textContent = sel ? '✓ SELECTED' : getKart(btn.dataset.kartId).tag;
    }
    for (const btn of document.querySelectorAll('#driver-cards .garage-card')) {
      const sel = btn.dataset.driverId === driverId;
      btn.classList.toggle('selected', sel);
      const pill = btn.querySelector('.garage-head .pill');
      if (pill) pill.textContent = sel ? '✓ SELECTED' : getDriver(btn.dataset.driverId).species;
    }
  },
  setGarageSelection(kartId, driverId) {
    const kart = getKart(kartId);
    const driver = getDriver(driverId);
    if (!$('kart-cards').children.length) this.renderKartCards(kart.id, driver.id);
    if (!$('driver-cards').children.length) this.renderDriverCards(kart.id, driver.id);
    this.syncGarageCards(kart.id, driver.id);
    $('garage-summary').innerHTML = `${driver.emoji} <span>${driver.name}</span> · ${kart.emoji} ${kart.name}`;
    $('preview-kart-name').textContent = `${kart.emoji} ${kart.name}`;
    $('preview-driver-name').textContent = `${driver.emoji} ${driver.name} the ${driver.species} · ${driver.trait}`;
    $('preview-stats').innerHTML = `
      <span class="pill">${kart.tag}</span>
      <span class="pill">SPD ${kart.stats.speed}</span>
      <span class="pill">ACC ${kart.stats.accel}</span>
      <span class="pill">HDL ${kart.stats.handling}</span>`;
    showcase.setSelection(kart.id, driver.id);
  },
  renderKartCards(selectedKartId, selectedDriverId) {
    const wrap = $('kart-cards');
    wrap.innerHTML = '';
    for (const k of KARTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'garage-card' + (k.id === selectedKartId ? ' selected' : '');
      btn.dataset.kartId = k.id;
      btn.style.setProperty('--card-accent', k.accent);
      const swatch = document.createElement('div');
      swatch.className = 'garage-swatch';
      swatch.style.background = k.cardGradient;
      const head = document.createElement('div');
      head.className = 'garage-head';
      const icon = document.createElement('span');
      icon.className = 'garage-icon';
      icon.textContent = k.emoji;
      const tag = document.createElement('span');
      tag.className = 'pill';
      tag.textContent = k.id === selectedKartId ? '✓ SELECTED' : k.tag;
      head.append(icon, tag);
      const name = document.createElement('div');
      name.className = 'garage-name';
      name.textContent = k.name;
      const sub = document.createElement('div');
      sub.className = 'garage-sub';
      sub.textContent = k.subtitle;
      const stats = document.createElement('div');
      stats.className = 'stats';
      for (const [label, value] of [['Speed', k.stats.speed], ['Accel', k.stats.accel], ['Handling', k.stats.handling]]) {
        const row = document.createElement('div');
        row.className = 'stat-row';
        const l = document.createElement('span');
        l.className = 'stat-mini';
        l.textContent = label;
        const bar = document.createElement('div');
        bar.className = 'stat-bar';
        const fill = document.createElement('div');
        fill.className = 'stat-fill';
        fill.style.width = `${value}%`;
        bar.append(fill);
        row.append(l, bar);
        stats.append(row);
      }
      btn.append(swatch, head, name, sub, stats);
      btn.addEventListener('click', () => {
        audio.unlock();
        audio.click();
        game.selectKart(k.id);
      });
      wrap.append(btn);
    }
  },
  renderDriverCards(selectedKartId, selectedDriverId) {
    const wrap = $('driver-cards');
    wrap.innerHTML = '';
    for (const d of DRIVERS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'garage-card' + (d.id === selectedDriverId ? ' selected' : '');
      btn.dataset.driverId = d.id;
      btn.style.setProperty('--card-accent', '#' + new THREE.Color(d.accent).getHexString());
      const swatch = document.createElement('div');
      swatch.className = 'garage-swatch';
      swatch.style.background = `linear-gradient(135deg, #${new THREE.Color(d.accent).getHexString()} 0%, #1e2438 100%)`;
      const head = document.createElement('div');
      head.className = 'garage-head';
      const icon = document.createElement('span');
      icon.className = 'garage-icon';
      icon.textContent = d.emoji;
      const tag = document.createElement('span');
      tag.className = 'pill';
      tag.textContent = d.id === selectedDriverId ? '✓ SELECTED' : d.species;
      head.append(icon, tag);
      const name = document.createElement('div');
      name.className = 'garage-name';
      name.textContent = d.name;
      const sub = document.createElement('div');
      sub.className = 'garage-sub';
      sub.textContent = `The ${d.species}`;
      const trait = document.createElement('div');
      trait.className = 'driver-trait';
      trait.textContent = d.trait;
      btn.append(swatch, head, name, sub, trait);
      btn.addEventListener('click', () => {
        audio.unlock();
        audio.click();
        game.selectDriver(d.id);
      });
      wrap.append(btn);
    }
  },
  setTrackInfo(def, track, bestLaps = {}) {
    document.documentElement.style.setProperty('--accent', def.accent);
    let minX = Infinity; let maxX = -Infinity; let minZ = Infinity; let maxZ = -Infinity;
    for (const p of track.points) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    }
    bounds = { minX, minZ, w: Math.max(1, maxX - minX), h: Math.max(1, maxZ - minZ) };
    this.renderTrackCards(bestLaps, def.id);
  },
  setPhase(phase) {
    $('menu').classList.toggle('hidden', phase !== 'menu');
    $('hud').classList.toggle('hidden', phase === 'menu' || phase === 'finished');
    $('pause').classList.toggle('hidden', phase !== 'paused');
    $('results').classList.toggle('hidden', phase !== 'finished');
    $('touch').classList.toggle('active', phase === 'racing' || phase === 'countdown');
    if (phase === 'menu' || phase === 'finished') {
      const sdk = window.OpenDesignGameSDK;
      sdk?.lifecycle?.gameplayStop?.();
    } else if (phase !== lastPhase) {
      window.OpenDesignGameSDK?.lifecycle?.gameplayStart?.();
    }
    lastPhase = phase;
  },
  setCount(value) {
    $('countdown').textContent = value === '' ? '' : String(value);
  },
  setToast(text) {
    $('toast').textContent = text;
    $('toast').classList.toggle('hidden', !text);
  },
  pulseItem() {
    const el = $('item-slot');
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
  },
  updateHud(data) {
    if (data.phase === 'menu' || data.phase === 'finished') return;
    const pos = `${ordinal(data.position)} / ${data.racers}`;
    const lap = `${data.lap} / ${data.laps}`;
    const time = formatTime(data.time);
    const speed = String(data.speedKmh);
    const posEl = $('hud-pos');
    if (posEl.textContent !== pos) posEl.textContent = pos;
    const lapEl = $('hud-lap');
    if (lapEl.textContent !== lap) lapEl.textContent = lap;
    $('hud-time').textContent = time;
    const spdEl = $('hud-speed-num');
    if (spdEl.textContent !== speed) spdEl.textContent = speed;

    const item = data.item;
    $('item-icon').textContent = item ? item.icon : '—';
    $('item-label').textContent = item ? item.label : 'NO ITEM';
    $('item-key').textContent = item ? 'Press E / tap ITEM' : 'Hit ? boxes';
    const itemBtn = $('t-item');
    itemBtn.textContent = item ? item.icon : 'ITEM';
    itemBtn.classList.toggle('has-item', Boolean(item));

    const charge = Math.min(1, data.driftCharge / 1.6);
    $('drift-fill').style.width = `${Math.round(charge * 100)}%`;
    const status = [];
    if (data.shield) status.push('🛡️ SHIELD');
    if (data.machineGun) status.push('🔫 MACHINE GUN');
    $('boost-tag').textContent = status.length ? status.join(' · ')
      : data.star ? '⭐ INVINCIBLE' : data.boosting ? '🔥 TURBO BOOST' : '';
    $('wrong-way').classList.toggle('hidden', !data.wrongWay);
    drawMinimap(data);
  },
  showResults(result) {
    $('result-title').textContent = `${ordinal(result.position)} Place!`;
    $('result-sub').textContent = `${result.trackName} · 3 laps`;
    $('result-time').textContent = formatTime(result.totalTime);
    $('result-best').textContent = formatTime(result.bestLap);
    const list = $('result-standings');
    list.innerHTML = '';
    for (const row of result.standings) {
      const div = document.createElement('div');
      div.className = 'standing-row' + (row.isPlayer ? ' you' : '');
      const place = document.createElement('span');
      place.className = 'standing-place';
      place.textContent = ordinal(row.place);
      const name = document.createElement('span');
      name.textContent = row.name + (row.isPlayer ? ' (YOU)' : '');
      const t = document.createElement('span');
      t.className = 'standing-time';
      t.textContent = row.time;
      div.append(place, name, t);
      list.append(div);
    }
  },
};

const game = new KartGame({ scene, camera, renderer, canvas, ui, audio });
const requestedTrack = new URLSearchParams(window.location.search).get('track');
if (requestedTrack && TRACKS.some((t) => t.id === requestedTrack)) game.loadTrack(requestedTrack);
ui.setTrackInfo(game.track.def, game.track, game.bestLaps);

// Tier-1 SDK: non-blocking init, storage hydration and lifecycle hooks.
const sdk = window.OpenDesignGameSDK;
sdk?.init?.();
sdk?.lifecycle?.firstFrameReady?.();
sdk?.lifecycle?.ready?.();
sdk?.platform?.onAudioChange?.((enabled) => setMute(!enabled));
sdk?.platform?.onPauseChange?.((paused) => {
  if (paused) game.pause();
  else game.resume();
});
const storage = sdk?.storage || {
  async getJson(key) { return JSON.parse(localStorage.getItem(key) || 'null'); },
  async setJson(key, val) { localStorage.setItem(key, JSON.stringify(val)); },
};
game.setStorage(storage);
game.loadBestLaps();
game.loadGarage();

for (const tab of document.querySelectorAll('.tab')) {
  tab.addEventListener('click', () => {
    audio.unlock();
    audio.click();
    activeTab = tab.dataset.tab;
    for (const t of document.querySelectorAll('.tab')) t.classList.toggle('active', t === tab);
    for (const pane of document.querySelectorAll('.tab-pane')) {
      pane.classList.toggle('hidden', pane.id !== `tab-${activeTab}`);
    }
  });
}

function setMute(muted) {
  audio.setMuted(muted);
  $('mute-btn').textContent = muted ? '🔇' : '🔊';
  $('mute-btn').setAttribute('aria-pressed', String(muted));
}
$('mute-btn').addEventListener('click', () => {
  audio.unlock();
  audio.click();
  setMute(audio.toggleMute());
});

// Non-blocking tuning.json fetch
fetch('./tuning.json')
  .then((r) => (r.ok ? r.json() : null))
  .then((cfg) => {
    if (!cfg || typeof cfg !== 'object') return;
    const schema = cfg.params || cfg;
    for (const [k, spec] of Object.entries(schema)) {
      if (k in game.tuning && typeof spec === 'number') game.tuning[k] = spec;
    }
    game.refreshTuning();
  })
  .catch(() => {});

// Intro gate: first key/touch requests fullscreen and (on phones) landscape orientation.
const introEl = $('intro');
const rotateHint = $('rotate-hint');
let introDismissed = false;

function updateRotateHint() {
  const landscape = (screen.orientation?.type || '').startsWith('landscape')
    || window.innerWidth > window.innerHeight;
  rotateHint.classList.toggle('hidden', !(isMobileDevice() && !landscape));
}

function lockLandscape() {
  if (!isMobileDevice()) return;
  const orientation = screen.orientation || screen;
  const lock = orientation?.lock || orientation?.lockOrientation;
  try {
    const res = lock?.call(orientation, 'landscape', 'landscape-primary');
    if (res && typeof res.catch === 'function') res.catch(() => {});
  } catch { /* Orientation lock is unavailable on some mobile browsers (e.g. iOS Safari). */ }
  updateRotateHint();
}

let fsPending = false;
function enterFullscreen() {
  if (fsPending) return;
  const root = document.documentElement;
  const request = root.requestFullscreen || root.webkitRequestFullscreen;
  if (request && !document.fullscreenElement && !document.webkitFullscreenElement) {
    fsPending = true;
    try {
      const res = request.call(root, { navigationUI: 'hide' });
      if (res && typeof res.catch === 'function') res.catch(() => { fsPending = false; });
      else fsPending = false;
    } catch {
      fsPending = false;
      try { request.call(root); } catch { /* Fullscreen blocked by browser policy. */ }
    }
  }
  lockLandscape();
}

function dismissIntro() {
  if (introDismissed) return;
  introDismissed = true;
  enterFullscreen();
  audio.unlock();
  audio.click();
  introEl.classList.add('hidden');
  // Land on the map / kart selection screen first; #start launches the race.
  game.showMenu();
}
introEl.addEventListener('pointerdown', (e) => { e.preventDefault(); dismissIntro(); });
introEl.addEventListener('click', dismissIntro);
// Chrome Android can decline the first fullscreen request; retry on the next user gesture.
document.addEventListener('pointerdown', () => {
  if (introDismissed && isMobileDevice()) enterFullscreen();
}, { passive: true });
window.addEventListener('keydown', () => {
  if (introDismissed && isMobileDevice()) enterFullscreen();
});
for (const evt of ['fullscreenchange', 'webkitfullscreenchange']) {
  window.addEventListener(evt, () => { fsPending = false; syncTouchMode(); updateRotateHint(); });
}
window.addEventListener('orientationchange', () => { syncTouchMode(); updateRotateHint(); });

// Installable PWA: launching from the home screen hides Chrome's address bar and navbar.
const installBtn = $('install-btn');
const introInstallBtn = $('intro-install');
let installPrompt = null;
function triggerInstall() {
  audio.unlock();
  audio.click();
  if (!installPrompt) return;
  installPrompt.prompt();
  installPrompt.userChoice.finally(() => { installPrompt = null; hideInstallButtons(); });
}
function hideInstallButtons() {
  installBtn.classList.add('hidden');
  introInstallBtn.classList.add('hidden');
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  installBtn.classList.remove('hidden');
  introInstallBtn.classList.remove('hidden');
});
installBtn.addEventListener('click', triggerInstall);
introInstallBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
introInstallBtn.addEventListener('click', (e) => { e.stopPropagation(); triggerInstall(); });
window.addEventListener('appinstalled', hideInstallButtons);
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
$('fullscreen-btn').addEventListener('click', () => {
  audio.click();
  enterFullscreen();
});


// Keyboard input
const keys = new Set();
const keyMap = {
  KeyW: 'throttle', ArrowUp: 'throttle',
  KeyS: 'brake', ArrowDown: 'brake',
  Space: 'drift', ShiftLeft: 'drift', ShiftRight: 'drift',
};
function syncKeyboard() {
  const inp = game.input;
  inp.throttle = keys.has('KeyW') || keys.has('ArrowUp');
  inp.brake = keys.has('KeyS') || keys.has('ArrowDown');
  const left = keys.has('KeyA') || keys.has('ArrowLeft');
  const right = keys.has('KeyD') || keys.has('ArrowRight');
  inp.steer = (right ? 1 : 0) - (left ? 1 : 0);
  inp.drift = keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight');
}
window.addEventListener('keydown', (e) => {
  if (!introDismissed) {
    e.preventDefault();
    dismissIntro();
    keys.add(e.code);
    syncKeyboard();
    return;
  }
  audio.unlock();
  if (e.code in keyMap || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'KeyE' || e.code === 'KeyX' || e.code === 'KeyJ') game.input.useItem = true;
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (game.phase === 'racing' || game.phase === 'countdown' || game.phase === 'paused') game.togglePause();
  }
  if (e.code === 'KeyR' && game.phase !== 'menu') game.restart();
  if (e.code === 'KeyM') setMute(audio.toggleMute());
  if (e.code === 'Enter' && (game.phase === 'menu' || game.phase === 'finished')) game.startRace();
  keys.add(e.code);
  syncKeyboard();
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  syncKeyboard();
});
window.addEventListener('blur', () => {
  keys.clear();
  syncKeyboard();
  if (game.phase === 'racing') game.pause();
});

// Buttons
$('start').addEventListener('click', () => {
  enterFullscreen();
  audio.unlock();
  audio.click();
  game.startRace();
});
$('resume-btn').addEventListener('click', () => { audio.click(); game.resume(); });
$('pause-restart-btn').addEventListener('click', () => { audio.click(); game.restart(); });
$('pause-menu-btn').addEventListener('click', () => { audio.click(); game.showMenu(); });
$('again-btn').addEventListener('click', () => { audio.click(); game.restart(); });
$('results-menu-btn').addEventListener('click', () => { audio.click(); game.showMenu(); });

// Touch controls (mobile only)
function isMobileDevice() {
  return window.matchMedia('(pointer: coarse)').matches
    || (navigator.maxTouchPoints > 0 && Math.min(window.innerWidth, window.innerHeight) <= 820);
}
function syncTouchMode() {
  document.body.classList.toggle('touch-device', isMobileDevice());
}
syncTouchMode();
updateRotateHint();

const touchState = { left: false, right: false, gas: false, brake: false, drift: false };
function syncTouchInput() {
  game.input.steer = (touchState.right ? 1 : 0) - (touchState.left ? 1 : 0);
  game.input.throttle = touchState.gas;
  game.input.brake = touchState.brake;
  game.input.drift = touchState.drift;
}
function bindTouch(id, key, onItem) {
  const el = $(id);
  const set = (down) => {
    el.classList.toggle('pressed', down);
    if (key) {
      touchState[key] = down;
      syncTouchInput();
    } else if (down && onItem) onItem();
  };
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    try { el.setPointerCapture(e.pointerId); } catch {}
    set(true);
  });
  for (const evt of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    el.addEventListener(evt, (e) => { e.preventDefault(); set(false); });
  }
}
bindTouch('t-left', 'left');
bindTouch('t-right', 'right');
bindTouch('t-brake', 'brake');
bindTouch('t-gas', 'gas');
bindTouch('t-drift', 'drift');
bindTouch('t-item', null, () => { game.input.useItem = true; });
$('t-pause').addEventListener('click', (e) => { e.preventDefault(); audio.click(); game.pause(); });

window.addEventListener('resize', () => {
  updateRotateHint();
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  sceneRT.setSize(w, h);
  fxaaMaterial.uniforms.uInvSize.value.set(1 / w, 1 / h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
});

window.__omGame = {
  getState: () => game.getState(),
  getStats: () => game.getStats(),
  sendAction: (action, payload) => {
    const name = typeof action === 'string' ? action : action?.action;
    return game.sendAction(name, payload || (typeof action === 'object' ? action : null));
  },
  runSelfTests: () => game.runSelfTests(),
  tuning: {
    get: () => ({ ...game.tuning }),
    set: (patch) => {
      for (const [k, v] of Object.entries(patch || {})) {
        if (k in game.tuning && typeof v === 'number') game.tuning[k] = v;
      }
      game.refreshTuning();
      return { ...game.tuning };
    },
    schema: TUNING_SCHEMA,
  },
  garage: {
    get: () => ({ kartId: game.selectedKartId, driverId: game.selectedDriverId }),
    selectKart: (kartId) => game.selectKart(kartId),
    selectDriver: (driverId) => game.selectDriver(driverId),
  },
};

// Main loop
let last = performance.now();
let smoothFps = 60;
let slowSeconds = 0;
let qualityReduced = false;
let shadowsReduced = false;
let frameCount = 0;
let shadowInterval = 3;
function frame(now) {
  const rawDt = Math.max(0.001, (now - last) / 1000);
  last = now;
  smoothFps = smoothFps * 0.9 + (1 / rawDt) * 0.1;
  game.fps = Math.round(smoothFps);
  // Quality ladder never lowers resolution (no blurry upscaling) and only
  // reacts during active racing, not while the menu showcase also renders.
  if (game.phase !== 'racing' && game.phase !== 'countdown') {
    slowSeconds = 0;
  } else if (smoothFps < 50) slowSeconds += rawDt;
  else if (smoothFps > 56) slowSeconds = 0;
  if (!qualityReduced && slowSeconds > 2.5) {
    // Stage 1: lighten shadow work; resolution stays native (never blurry).
    const sun = game.world?.sun;
    if (sun) {
      sun.shadow.mapSize.set(512, 512);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      renderer.shadowMap.needsUpdate = true;
    }
    shadowInterval = 5;
    qualityReduced = true;
    slowSeconds = 0;
  } else if (qualityReduced && !shadowsReduced && slowSeconds > 4) {
    if (game.world?.sun) game.world.sun.castShadow = false;
    renderer.shadowMap.needsUpdate = true;
    shadowsReduced = true;
  }
  if (game.world?.sun?.castShadow && frameCount++ % shadowInterval === 0) {
    renderer.shadowMap.needsUpdate = true;
  }
  let remaining = Math.min(0.25, rawDt);
  while (remaining > 0.0001) {
    const step = Math.min(1 / 30, remaining);
    game.step(step);
    remaining -= step;
  }
  renderer.setRenderTarget(sceneRT);
  renderer.render(scene, camera);
  game.lastRenderInfo = {
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
  };
  renderer.setRenderTarget(null);
  renderer.render(fxaaScene, fxaaCamera);
  if (game.phase === 'menu') {
    showcase.update(Math.min(0.05, rawDt), activeTab);
    showcase.render(renderer, $('preview-stage').getBoundingClientRect());
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
