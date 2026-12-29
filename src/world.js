import * as THREE from '../vendor/three.module.min.js';
import {
  MaterialPreset, createMaterial, createRoundedBox, createSunLight,
  createFillLight, createSkyGradient, createDistantRange, createCloudLayer,
} from '../vendor/VisualKit.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

/** Euler Z angle for a horizontal plane (rotX=-PI/2) whose local +Y aligns with tangent. */
export function groundPlaneYaw(tangent) {
  return Math.atan2(-tangent.x, -tangent.z);
}

function cheapSkyShader(material) {
  // Full-screen 3x FBM cloud noise is costly on integrated/mobile GPUs;
  // the dedicated cloud layer provides the clouds instead.
  material.fragmentShader = /* glsl */ `
    varying vec3 vDirection;
    uniform vec3 uZenith, uHorizon, uGround, uSunColor, uSunDirection;
    uniform float uSunSize, uSunGlow, uHaze;
    void main() {
      vec3 dir = normalize(vDirection);
      float height = dir.y;
      vec3 sky = mix(uHorizon, uZenith, height <= 0.0 ? 0.0 : pow(clamp(height, 0.0001, 1.0), 0.42));
      sky = mix(sky, uGround, 1.0 - smoothstep(-0.10, 0.0, height));
      float sunDot = clamp(dot(dir, normalize(uSunDirection)), 0.0, 1.0);
      float safeSunDot = max(0.0001, sunDot);
      sky += uSunColor * pow(safeSunDot, 6.0) * uHaze * (1.0 - smoothstep(0.0, 0.6, height));
      sky += uSunColor * pow(safeSunDot, uSunGlow) * 0.9;
      sky += uSunColor * smoothstep(1.0 - uSunSize, 1.0 - uSunSize * 0.25, sunDot) * 6.0;
      gl_FragColor = vec4(sky, 1.0);
    }
  `;
  material.needsUpdate = true;
}

function seeded(seed) {
  let x = seed >>> 0;
  return () => {
    x = (x * 1664525 + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

function makeCanvasTexture(w, h, draw, srgb = true) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** Multi-layer procedural tarmac: aggregate, tar seams, tyre-polished lanes and worn paint. */
function asphaltTextures(theme, edgeGlow, baseColor) {
  const edge = '#' + new THREE.Color(edgeGlow).getHexString();
  const base = '#' + new THREE.Color(
    baseColor ?? (theme === 'neon' ? 0x454f73 : theme === 'frost' ? 0x3c4756 : 0x383e47),
  ).getHexString();
  const seed = theme.length * 977 + 13;
  const size = 512;

  const map = makeCanvasTexture(size, size, (ctx, w, h) => {
    const rand = seeded(seed);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    // Broad tonal variation: patched tarmac and sun-bleached areas.
    for (let i = 0; i < 38; i += 1) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 28 + rand() * 95;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const light = rand() > 0.5;
      g.addColorStop(0, light ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.075)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Fine mineral aggregate and tar speckles (tiling-safe with wrapped draws).
    for (let i = 0; i < 14000; i += 1) {
      const v = Math.floor(75 + rand() * 155);
      const a = 0.035 + rand() * 0.1;
      ctx.fillStyle = `rgba(${v},${v},${v},${a})`;
      const x = rand() * w;
      const y = rand() * h;
      const s = rand() > 0.86 ? 2.5 : 1.3;
      ctx.fillRect(x, y, s, s);
      if (x + s > w) ctx.fillRect(x - w, y, s, s);
      if (y + s > h) ctx.fillRect(x, y - h, s, s);
    }
    // Coarse stone chips catch the light.
    for (let i = 0; i < 1100; i += 1) {
      const v = Math.floor(105 + rand() * 110);
      ctx.fillStyle = `rgba(${v},${v},${v},${0.09 + rand() * 0.16})`;
      ctx.beginPath();
      const x = rand() * w;
      const y = rand() * h;
      const r = 0.8 + rand() * 1.8;
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Tyre-polished racing grooves.
    for (const cx of [w * 0.27, w * 0.73]) {
      const g = ctx.createLinearGradient(cx - 36, 0, cx + 36, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.5, 'rgba(8,10,14,0.13)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - 36, 0, 72, h);
    }
    // Hairline expansion cracks and patched seam.
    ctx.lineWidth = 1;
    for (let i = 0; i < 9; i += 1) {
      let x = rand() * w;
      let y = rand() * h;
      ctx.strokeStyle = `rgba(6,8,12,${0.16 + rand() * 0.18})`;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 5; s += 1) {
        x += (rand() - 0.5) * 40;
        y += (rand() - 0.5) * 40;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    if (theme === 'neon') {
      // Wet asphalt reflections: soft coloured vertical smears catch the city glow.
      for (let i = 0; i < 30; i += 1) {
        const x = 20 + rand() * (w - 40);
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        const c = rand() > 0.5 ? '255,79,184' : '54,240,255';
        grad.addColorStop(0, `rgba(${c},0)`);
        grad.addColorStop(0.5, `rgba(${c},${0.04 + rand() * 0.09})`);
        grad.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(x, 0, 4 + rand() * 10, h);
      }
    }
    // Slightly weathered painted edge lines and dashed centre line.
    ctx.fillStyle = edge;
    ctx.fillRect(8, 0, 6, h);
    ctx.fillRect(w - 14, 0, 6, h);
    ctx.fillStyle = theme === 'neon' ? 'rgba(215,240,255,0.88)' : 'rgba(242,242,235,0.78)';
    ctx.fillRect(w / 2 - 3, 12, 6, 86);
    ctx.fillRect(w / 2 - 3, 154, 6, 86);
    for (let i = 0; i < 360; i += 1) {
      ctx.clearRect(rand() * w, rand() * h, 1.5, 1.5);
    }
  });

  // Bump map from the same aggregate grain gives real micro-relief under raking sun.
  const bumpMap = makeCanvasTexture(256, 256, (ctx, w, h) => {
    const rand = seeded(seed + 71);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 7500; i += 1) {
      const v = Math.floor(65 + rand() * 155);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2);
    }
    for (let i = 0; i < 10; i += 1) {
      let x = rand() * w;
      let y = rand() * h;
      ctx.strokeStyle = '#3a3a3a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 5; s += 1) {
        x += (rand() - 0.5) * 28;
        y += (rand() - 0.5) * 28;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }, false);

  // Roughness variation: polished tyre lanes are smoother than coarse aggregate.
  const roughnessMap = makeCanvasTexture(256, 256, (ctx, w, h) => {
    const rand = seeded(seed + 191);
    ctx.fillStyle = theme === 'neon' ? '#9a9a9a' : '#d2d2d2';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 28; i += 1) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 18 + rand() * 60;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const dark = theme === 'neon' && rand() > 0.45;
      g.addColorStop(0, dark ? 'rgba(50,50,50,0.55)' : 'rgba(255,255,255,0.22)');
      g.addColorStop(1, 'rgba(128,128,128,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const cx of [w * 0.27, w * 0.73]) {
      const g = ctx.createLinearGradient(cx - 22, 0, cx + 22, 0);
      g.addColorStop(0, 'rgba(90,90,90,0)');
      g.addColorStop(0.5, 'rgba(90,90,90,0.35)');
      g.addColorStop(1, 'rgba(90,90,90,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - 22, 0, 44, h);
    }
  }, false);

  return { map, bumpMap, roughnessMap };
}

function roadEmissiveTexture(theme, edgeGlow) {
  if (theme !== 'neon') return null;
  const edge = '#' + new THREE.Color(edgeGlow).getHexString();
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = edge;
    ctx.fillRect(7, 0, 7, h);
    ctx.fillRect(w - 14, 0, 7, h);
    ctx.fillStyle = '#7dd3ff';
    ctx.fillRect(w / 2 - 3, 10, 6, 90);
    ctx.fillRect(w / 2 - 3, 150, 6, 90);
    const rand = seeded(701);
    for (let i = 0; i < 16; i += 1) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,79,184,0.28)' : 'rgba(54,240,255,0.28)';
      ctx.fillRect(24 + rand() * (w - 48), 0, 3 + rand() * 7, h);
    }
  });
}

function curbTexture(colorA, colorB) {
  return makeCanvasTexture(64, 128, (ctx, w, h) => {
    ctx.fillStyle = '#' + new THREE.Color(colorA).getHexString();
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#' + new THREE.Color(colorB).getHexString();
    ctx.fillRect(0, 0, w, h / 2);
  });
}

function barrierTexture(theme, colorA, colorB) {
  return makeCanvasTexture(64, 128, (ctx, w, h) => {
    ctx.fillStyle = theme === 'neon' ? '#252d50' : theme === 'frost' ? '#dbeefb' : '#f2f5f8';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#' + new THREE.Color(colorA).getHexString();
    ctx.fillRect(0, 0, w, 14);
    ctx.fillRect(0, h - 12, w, 12);
    if (theme === 'neon') {
      ctx.fillStyle = '#' + new THREE.Color(colorB).getHexString();
      ctx.fillRect(0, 16, w, 5);
      ctx.fillRect(0, h - 20, w, 5);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(0, 0, 3, h);
    } else if (theme === 'frost') {
      ctx.fillStyle = 'rgba(160,205,235,0.35)';
      for (let y = 24; y < h - 20; y += 22) ctx.fillRect(0, y, w, 3);
    } else {
      ctx.fillStyle = '#' + new THREE.Color(colorB).getHexString();
      ctx.fillRect(0, 18, w, 10);
    }
  });
}

function checkeredTexture(label) {
  return makeCanvasTexture(512, 128, (ctx, w, h) => {
    const cell = 32;
    for (let y = 0; y < h; y += cell) {
      for (let x = 0; x < w; x += cell) {
        ctx.fillStyle = ((x / cell + y / cell) % 2 === 0) ? '#ffffff' : '#141822';
        ctx.fillRect(x, y, cell, cell);
      }
    }
    if (label) {
      ctx.fillStyle = 'rgba(10,12,22,0.78)';
      ctx.fillRect(0, h * 0.22, w, h * 0.56);
      ctx.fillStyle = '#ffd84a';
      ctx.font = 'bold 62px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, w / 2, h / 2 + 3);
    }
  });
}

function questionTexture() {
  return makeCanvasTexture(128, 128, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#ff9f1c');
    grad.addColorStop(1, '#ff3d77');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 92px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', w / 2, h / 2 + 6);
  });
}

function boostTexture(color) {
  return makeCanvasTexture(128, 256, (ctx, w, h) => {
    ctx.fillStyle = 'rgba(12,18,30,0.9)';
    ctx.fillRect(0, 0, w, h);
    const c = '#' + new THREE.Color(color).getHexString();
    ctx.fillStyle = c;
    for (let i = 0; i < 3; i += 1) {
      const y = 20 + i * 78;
      ctx.beginPath();
      ctx.moveTo(16, y + 46);
      ctx.lineTo(w / 2, y);
      ctx.lineTo(w - 16, y + 46);
      ctx.lineTo(w - 16, y + 68);
      ctx.lineTo(w / 2, y + 22);
      ctx.lineTo(16, y + 68);
      ctx.closePath();
      ctx.fill();
    }
  });
}

function windowTexture(accent) {
  const c = '#' + new THREE.Color(accent).getHexString();
  return makeCanvasTexture(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#171d38';
    ctx.fillRect(0, 0, w, h);
    // Concrete structural mullions and spandrel bands.
    ctx.fillStyle = '#242c52';
    for (let x = 0; x < w; x += 64) ctx.fillRect(x, 0, 7, h);
    for (let y = 0; y < h; y += 48) ctx.fillRect(0, y, w, 7);
    const rand = seeded(4211 + accent);
    for (let y = 12; y < h - 12; y += 48) {
      for (let x = 12; x < w - 12; x += 64) {
        const lit = rand();
        const g = ctx.createLinearGradient(x, y, x, y + 34);
        if (lit > 0.42) {
          g.addColorStop(0, c);
          g.addColorStop(1, '#1c2446');
        } else {
          g.addColorStop(0, lit > 0.2 ? '#c76bd8' : '#0d1228');
          g.addColorStop(1, '#0d1228');
        }
        ctx.fillStyle = g;
        ctx.globalAlpha = lit > 0.42 ? 0.72 + rand() * 0.28 : 0.55;
        ctx.fillRect(x, y, 50, 34);
        ctx.globalAlpha = 1;
        ctx.fillStyle = 'rgba(180,220,255,0.14)';
        ctx.fillRect(x + 3, y + 3, 18, 4);
      }
    }
  });
}

function signTexture(text, bg, fg) {
  return makeCanvasTexture(256, 96, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 7;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = fg;
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 3);
  });
}

function umbrellaTexture() {
  return makeCanvasTexture(256, 128, (ctx, w, h) => {
    for (let x = 0; x < w; x += 32) {
      ctx.fillStyle = (x / 32) % 2 === 0 ? '#d85858' : '#f4ead6';
      ctx.fillRect(x, 0, 32, h);
    }
    const rand = seeded(84);
    for (let i = 0; i < 400; i += 1) {
      ctx.fillStyle = `rgba(0,0,0,${rand() * 0.05})`;
      ctx.fillRect(rand() * w, rand() * h, 2, 2);
    }
  });
}

function radialGlowTexture(color = '255,220,140') {
  return makeCanvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, `rgba(${color},0.72)`);
    g.addColorStop(0.4, `rgba(${color},0.24)`);
    g.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

function sponsorTexture(label, bg, fg, stripe) {
  return makeCanvasTexture(512, 128, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = stripe;
    ctx.fillRect(0, 0, w, 14);
    ctx.fillRect(0, h - 14, w, 14);
    ctx.fillStyle = fg;
    ctx.font = '900 64px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, h / 2 + 3);
    const rand = seeded(label.length * 53);
    for (let i = 0; i < 260; i += 1) {
      ctx.fillStyle = `rgba(255,255,255,${rand() * 0.06})`;
      ctx.fillRect(rand() * w, rand() * h, 2, 2);
    }
  });
}

function iceTexture() {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#e9fbff');
    grad.addColorStop(0.45, '#a9e4ff');
    grad.addColorStop(1, '#d8f5ff');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    const rand = seeded(6021);
    // Frosty cloudy patches
    for (let i = 0; i < 40; i += 1) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 8 + rand() * 28;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Crystalline cracks and scratch streaks
    for (let i = 0; i < 46; i += 1) {
      let x = rand() * w;
      let y = rand() * h;
      ctx.strokeStyle = rand() > 0.4 ? 'rgba(255,255,255,0.72)' : 'rgba(76,155,215,0.42)';
      ctx.lineWidth = 0.8 + rand() * 1.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const segs = 2 + Math.floor(rand() * 3);
      for (let s = 0; s < segs; s += 1) {
        x += (rand() - 0.5) * 48;
        y += (rand() - 0.5) * 48;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Sparkles
    for (let i = 0; i < 90; i += 1) {
      const x = rand() * w;
      const y = rand() * h;
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillRect(x, y, 1.5 + rand() * 2, 1.5 + rand() * 2);
    }
  });
}

export function tntTexture() {
  return makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#c82323';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#8b1414';
    ctx.fillRect(0, 0, w, 12);
    ctx.fillRect(0, h - 12, w, 12);
    ctx.fillStyle = '#fff4d6';
    ctx.fillRect(8, 36, w - 16, 56);
    ctx.fillStyle = '#c82323';
    ctx.font = 'bold 50px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TNT', w / 2, 65);
  });
}

/** Merge primitive parts into one geometry so a whole prop renders in one instanced draw call. */
function composeGeo(parts) {
  const geos = parts.map(({ geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 }) => {
    const g = geo.clone();
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(sx, sy, sz),
    );
    g.applyMatrix4(m);
    return g;
  });
  const merged = mergeGeometries(geos, false) || geos[0];
  if (merged !== geos[0]) geos.forEach((g) => g.dispose());
  return merged;
}

/** Curved, tapered palm frond with a raised midrib — far richer than a flat cone. */
function palmFrondGeometry() {
  const segL = 10;
  const segW = 3;
  const width = 1.3;
  const pos = [];
  const uvs = [];
  const idx = [];
  for (let i = 0; i <= segL; i += 1) {
    const t = i / segL;
    const arch = 1.0 * Math.sin(t * Math.PI * 0.55) - 2.5 * t * t;
    const w = width * Math.sin(Math.PI * Math.pow(t, 0.68)) * (1 - 0.2 * t);
    for (let j = 0; j <= segW; j += 1) {
      const s = (j / segW - 0.5) * 2;
      const ridge = (1 - Math.abs(s)) * 0.16 * (1 - t * 0.7);
      pos.push(s * w, arch + ridge - Math.abs(s) * 0.22 * t, 0.3 * Math.sin(t * Math.PI));
      uvs.push(j / segW, t);
    }
  }
  for (let i = 0; i < segL; i += 1) {
    for (let j = 0; j < segW; j += 1) {
      const o = i * (segW + 1) + j;
      idx.push(o, o + 1, o + segW + 1, o + 1, o + segW + 2, o + segW + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Organic displaced boulder (high-resolution icosphere with deterministic noise). */
function boulderGeometry(seed = 1) {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 1) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 4.7 + seed) * 0.11
      + Math.cos(v.y * 5.3 + seed * 1.7) * 0.09
      + Math.sin(v.z * 3.9 - seed * 0.8) * 0.08;
    v.multiplyScalar(1 + n);
    p.setXYZ(i, v.x, v.y * 0.78, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Rounded human silhouette for grandstand crowds: shirt/bodies and shared skin/pants detail. */
function spectatorGeometries(cheering = false) {
  const head = new THREE.SphereGeometry(0.16, 10, 8);
  const nose = new THREE.SphereGeometry(0.04, 6, 5);
  const cap = new THREE.SphereGeometry(0.168, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const leg = new THREE.CylinderGeometry(0.085, 0.075, 0.72, 7);
  const shoe = new THREE.SphereGeometry(0.11, 7, 5);
  const hand = new THREE.SphereGeometry(0.075, 7, 5);
  const tint = (geo, hex) => {
    const c = new THREE.Color(hex);
    const count = geo.attributes.position.count;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return geo;
  };
  const parts = [
    { geo: tint(head, 0xf2c89c), y: 1.62 },
    { geo: tint(nose, 0xe4b285), y: 1.6, z: 0.15 },
    { geo: tint(cap, 0x272f45), y: 1.68 },
    { geo: tint(leg, 0x313c5a), x: -0.12, y: 0.38 },
    { geo: tint(leg, 0x313c5a), x: 0.12, y: 0.38 },
    { geo: tint(shoe, 0x181c28), x: -0.12, y: 0.08, z: 0.06, sz: 1.35 },
    { geo: tint(shoe, 0x181c28), x: 0.12, y: 0.08, z: 0.06, sz: 1.35 },
    { geo: tint(hand, 0xf2c89c), x: -0.31, y: cheering ? 1.86 : 1.02, z: cheering ? 0.08 : 0.05 },
    { geo: tint(hand, 0xf2c89c), x: 0.31, y: cheering ? 1.94 : 1.02, z: cheering ? 0.08 : 0.05 },
  ];
  const shirt = createRoundedBox({ width: 0.48, height: 0.62, depth: 0.28, radius: 0.1, segments: 1 });
  const sleeveL = new THREE.CylinderGeometry(0.085, 0.075, 0.52, 7);
  const sleeveR = new THREE.CylinderGeometry(0.085, 0.075, 0.52, 7);
  const shirtParts = [
    { geo: shirt.geometry, y: 1.2 },
    { geo: sleeveL, x: -0.3, y: cheering ? 1.58 : 1.14, rz: cheering ? -0.35 : 0.18, rx: cheering ? -0.2 : 0.25 },
    { geo: sleeveR, x: 0.3, y: cheering ? 1.64 : 1.14, rz: cheering ? 0.35 : -0.18, rx: cheering ? -0.2 : 0.25 },
  ];
  shirt.geometry.dispose();
  return { shirt: composeGeo(shirtParts), detail: composeGeo(parts) };
}

/** Miter-limited lateral offsets keep road edges, curbs, barriers and skirts flush at corners. */
function offsetPositions(track, dist) {
  const { count, points, rights } = track;
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const p = points[i];
    const r = rights[i];
    const prev = rights[(i - 1 + count) % count];
    const next = rights[(i + 1) % count];
    const bisector = prev.clone().add(next).normalize();
    const miter = Math.min(1.3, 1 / Math.max(0.77, bisector.dot(r)));
    out.push(new THREE.Vector3(p.x + r.x * dist * miter, p.y, p.z + r.z * dist * miter));
  }
  return out;
}

function ribbonGeometry(track, offA, offB, yOffset = 0.04, uvScale = 10) {
  const { count, cum } = track;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= count; i += 1) {
    const k = i % count;
    const a = offA[k];
    const b = offB[k];
    positions.push(
      a.x, a.y + yOffset, a.z,
      b.x, b.y + yOffset, b.z,
    );
    const v = (i === count ? cum[count] : cum[k]) / uvScale;
    uvs.push(0, v, 1, v);
  }
  for (let i = 0; i < count; i += 1) {
    const o = i * 2;
    indices.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function verticalRibbonGeometry(track, off, bottomOffset, topOffset, uvScale = 6, side = 1) {
  const { count, cum } = track;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= count; i += 1) {
    const k = i % count;
    const p = off[k];
    positions.push(p.x, p.y + bottomOffset, p.z, p.x, p.y + topOffset, p.z);
    const v = (i === count ? cum[count] : cum[k]) / uvScale;
    uvs.push(0, v, 1, v);
  }
  for (let i = 0; i < count; i += 1) {
    const o = i * 2;
    if (side > 0) indices.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    else indices.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function addInstanced(scene, geometry, material, transforms, castShadow = false) {
  if (!transforms.length) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
  const dummy = new THREE.Object3D();
  transforms.forEach((t, i) => {
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(t.rx || 0, t.yaw || 0, t.rz || 0);
    dummy.scale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

export function computeScenery(track, def) {
  const rand = seeded(def.id.length * 7919 + def.points.length * 131);
  const half = track.width / 2;
  const step = Math.max(6, Math.round(track.length / 185));
  const groups = { trunk: [], foliage: [], accent: [], buildings: [], rocks: [] };
  const near = { center: new THREE.Vector3(), tangent: new THREE.Vector3(), right: new THREE.Vector3(), lateral: 0, s: 0, index: 0 };

  for (let i = 0; i < track.count; i += step) {
    const p = track.points[i];
    const r = track.rights[i];
    const tangent = track.tangents[i];
    const roadYaw = groundPlaneYaw(tangent);
    for (const side of [-1, 1]) {
      if (rand() < 0.12) continue;
      const dist = half + (def.theme === 'neon' ? 26 : 20) + rand() * 34;
      const x = p.x + r.x * side * dist;
      const z = p.z + r.z * side * dist;
      track.nearest(new THREE.Vector3(x, p.y, z), 0, near, true);
      if (Math.abs(near.lateral) < half + 15) continue;
      const y = def.sea ? -0.32 : -0.78;
      const yaw = rand() * Math.PI * 2;
      const scale = 0.8 + rand() * 0.7;
      const item = { x, y, z, yaw, sx: scale, sy: scale, sz: scale };
      const faceYaw = groundPlaneYaw(new THREE.Vector3(
        near.center.x - x, 0, near.center.z - z,
      ).normalize());

      if (def.theme === 'sunshine') {
        const pick = rand();
        if (pick < 0.40) {
          const trunkGrow = 1.05 + rand() * 0.3;
          groups.trunk.push({ ...item, sy: scale * trunkGrow, rz: (rand() - 0.5) * 0.12 });
          groups.foliage.push({ ...item, y: y + 9.3 * scale * trunkGrow, sy: scale * (0.9 + rand() * 0.35), yaw });
          groups.accent.push({ ...item, y: y + 8.6 * scale * trunkGrow, sy: scale * 0.8 });
        } else if (pick < 0.60) {
          groups.umbrellas = groups.umbrellas || [];
          groups.umbrellas.push({ ...item, y: y + 0.15, sy: scale * (0.9 + rand() * 0.2), yaw: faceYaw });
          groups.chairs = groups.chairs || [];
          groups.chairs.push({
            ...item, x: x + r.x * side * -3.2, z: z + r.z * side * -3.2,
            y: y + 0.1, yaw: faceYaw + (rand() - 0.5) * 0.4, sy: scale,
          });
          groups.chairs.push({
            ...item, x: x + r.x * side * -3.2 + Math.cos(faceYaw) * 1.3,
            z: z + r.z * side * -3.2 - Math.sin(faceYaw) * 1.3,
            y: y + 0.1, yaw: faceYaw + (rand() - 0.5) * 0.25, sy: scale,
          });
        } else if (pick < 0.72) {
          groups.rocks.push({ ...item, sx: scale * 2.4, sy: scale * 1.3, sz: scale * 2.0 });
          groups.accent.push({ ...item, y: y + 0.5, sx: scale * 0.9, sy: scale * 0.8, sz: scale * 0.9 });
        } else if (pick < 0.83) {
          groups.foliage.push({ ...item, y: y + 0.9 * scale, sx: scale * 1.4, sy: scale * 1.0, sz: scale * 1.4 });
          groups.bushes = groups.bushes || [];
          groups.bushes.push({ ...item, y: y + 1.4 * scale, sx: scale * 1.2, sy: scale * 1.0, sz: scale * 1.2 });
        } else if (pick < 0.92) {
          groups.huts = groups.huts || [];
          groups.huts.push({ ...item, y: y + 0.1, yaw: faceYaw, sx: scale * 1.2, sy: scale * 1.2, sz: scale * 1.2 });
        } else {
          // Beach food stall with striped awning
          groups.stalls = groups.stalls || [];
          groups.stalls.push({ ...item, y: y + 0.1, yaw: faceYaw, sx: scale * 1.15, sy: scale * 1.15, sz: scale * 1.15 });
        }
      } else if (def.theme === 'neon') {
        // Mix of varied tower archetypes, signage and street-level details.
        const h = 12 + rand() * 50;
        const w = 6 + rand() * 8;
        const d = 6 + rand() * 8;
        const variant = Math.floor(rand() * 4);
        const colorIdx = Math.floor(rand() * 3);
        const key = `tower${colorIdx}`;
        groups[key] = groups[key] || [];
        groups[key].push({ x, y: y + h / 2, z, yaw, sx: w, sy: h, sz: d });
        groups.roof = groups.roof || [];
        groups.roof.push({ x, y: y + h + 0.5, z, yaw, sx: w * 0.92, sy: 1, sz: d * 0.92 });
        const front = (mul) => {
          const sx = x - r.x * side * (d * mul);
          const sz = z - r.z * side * (d * mul);
          track.nearest(new THREE.Vector3(sx, 0, sz), 0, near, true);
          return Math.abs(near.lateral) >= half + 15 ? { x: sx, z: sz } : null;
        };
        if (variant === 0 && h > 26) {
          groups.roof = groups.roof || [];
          groups.roof.push({ x, y: y + h + 2.2, z, yaw, sx: w * 0.62, sy: 4.4, sz: d * 0.62 });
          groups.spire = groups.spire || [];
          groups.spire.push({ x, y: y + h + 8.5, z, yaw, sx: 0.22, sy: 8.5, sz: 0.22 });
        } else if (variant === 1) {
          const pos = front(0.52);
          if (pos) {
            groups.sign = groups.sign || [];
            groups.sign.push({ ...pos, y: y + Math.min(h * 0.55, 12), yaw: faceYaw, sx: 5.5, sy: 2.1, sz: 0.4 });
          }
        } else if (variant === 2) {
          const pos = front(0.5);
          if (pos) {
            groups.strips = groups.strips || [];
            groups.strips.push({ ...pos, y: y + h * 0.5, yaw, sx: 0.3, sy: h * 0.85, sz: 0.3 });
          }
        } else {
          groups.round = groups.round || [];
          groups.round.push({ x, y: y + h * 0.45, z, yaw, sx: w * 0.55, sy: h * 0.9, sz: d * 0.55 });
        }
        if (rand() < 0.45) {
          const pos = front(0.55);
          if (pos) {
            groups.billboard = groups.billboard || [];
            groups.billboard.push({ ...pos, y: y + h * 0.78, yaw: faceYaw, sx: 7, sy: 2.8, sz: 0.35 });
          }
        }
      } else {
        const pick = rand();
        if (pick < 0.58) {
          groups.trunk.push({ ...item, sy: scale * 0.9 });
          groups.foliage.push({ ...item, y: y + 3.6 * scale });
          groups.accent.push({ ...item, y: y + 5.5 * scale, sx: scale * 0.72, sy: scale * 0.7, sz: scale * 0.72 });
        } else if (pick < 0.76) {
          groups.rocks.push({ ...item, sx: scale * 2.1, sy: scale * 1.4, sz: scale * 1.8 });
        } else if (pick < 0.90) {
          groups.crystals = groups.crystals || [];
          groups.crystals.push({ ...item, y: y + 2.2 * scale, sx: scale * 1.3, sy: scale * 3.4, sz: scale * 1.3 });
        } else {
          // Alpine chalet with snowy roof
          groups.chalets = groups.chalets || [];
          groups.chalets.push({ ...item, y: y + 0.1, yaw: faceYaw, sx: scale * 1.1, sy: scale * 1.1, sz: scale * 1.1 });
        }
      }
    }
  }

  // A few signature landmarks that make each map memorable.
  if (def.theme === 'sunshine') {
    const p = track.points[Math.floor(track.count * 0.34)];
    const r = track.rights[Math.floor(track.count * 0.34)];
    groups.landmark = [{
      x: p.x + r.x * (half + 36), y: -0.32, z: p.z + r.z * (half + 36),
      yaw: 0, sx: 1, sy: 1, sz: 1,
    }];
    const p2 = track.points[Math.floor(track.count * 0.72)];
    const r2 = track.rights[Math.floor(track.count * 0.72)];
    groups.landmark.push({
      x: p2.x - r2.x * (half + 40), y: -0.32, z: p2.z - r2.z * (half + 40),
      yaw: 0.6, sx: 0.85, sy: 0.85, sz: 0.85,
    });
  } else if (def.theme === 'neon') {
    const p = track.points[Math.floor(track.count * 0.25)];
    const r = track.rights[Math.floor(track.count * 0.25)];
    groups.landmark = [{
      x: p.x + r.x * (half + 34), y: -0.78, z: p.z + r.z * (half + 34),
      yaw: groundPlaneYaw(track.tangents[Math.floor(track.count * 0.25)]),
      sx: 1.4, sy: 1.6, sz: 1.4,
    }];
  }
  return groups;
}

function placeScenery(scene, track, def) {
  const groups = computeScenery(track, def);
  const box = (w, h, d, r = 0.06, seg = 2) => createRoundedBox({ width: w, height: h, depth: d, radius: r, segments: seg }).geometry;

  if (def.theme === 'sunshine') {
    const trunkMat = createMaterial(MaterialPreset.WOOD, { color: 0xa47142 });
    const leafMat = createMaterial(MaterialPreset.GRASS, { color: 0x248a45, side: THREE.DoubleSide, roughness: 0.82 });
    const coconutMat = createMaterial(MaterialPreset.WOOD, { color: 0x54351d });
    const umbrellaMat = new THREE.MeshStandardMaterial({ map: umbrellaTexture(), side: THREE.DoubleSide, roughness: 0.62 });
    const chairMat = createMaterial(MaterialPreset.PLASTIC, { color: 0x3bc9ff });
    const rockMat = createMaterial(MaterialPreset.STONE, { color: 0xb9b2a1 });
    const bushMat = createMaterial(MaterialPreset.GRASS, { color: 0xff77a8 });
    const hutMat = createMaterial(MaterialPreset.WOOD, { color: 0xf6e3bd });
    const glassMat = createMaterial(MaterialPreset.GLASS, { color: 0x9bd7f0, transparent: true, opacity: 0.7 });

    // Segmented, gently curving trunk with bark rings.
    const barkRing = new THREE.TorusGeometry(0.31, 0.045, 5, 12);
    barkRing.rotateX(Math.PI / 2);
    const palmTrunk = composeGeo([
      { geo: new THREE.CylinderGeometry(0.30, 0.44, 3.2, 10, 2), y: 1.6, rz: -0.05 },
      { geo: new THREE.CylinderGeometry(0.25, 0.31, 3.0, 10, 2), y: 4.65, x: 0.18, rz: -0.08 },
      { geo: new THREE.CylinderGeometry(0.19, 0.25, 3.2, 10, 2), y: 7.6, x: 0.5, rz: -0.12 },
      ...Array.from({ length: 6 }, (_, i) => ({ geo: barkRing, y: 0.9 + i * 1.15, x: i * 0.055, rz: -0.08 })),
    ]);
    const frond = palmFrondGeometry();
    const palmCrown = composeGeo(Array.from({ length: 11 }, (_, i) => {
      const a = (i / 11) * Math.PI * 2;
      return {
        geo: frond, y: 0.15, ry: a, rx: -0.22 - (i % 3) * 0.08,
        x: Math.cos(a) * 0.2, z: Math.sin(a) * 0.2,
        sx: 1.65, sy: 1.35, sz: 1.65,
      };
    }));
    addInstanced(scene, palmTrunk, trunkMat, groups.trunk, true);
    addInstanced(scene, palmCrown, leafMat, groups.foliage, true);
    addInstanced(scene, composeGeo([
      ...[[-0.28, 0, 0.2], [0.28, -0.08, 0.15], [0, -0.12, -0.3], [0.06, 0.14, 0.05]]
        .map(([x, y, z]) => ({ geo: new THREE.SphereGeometry(0.24, 8, 6), x, y, z })),
    ]), coconutMat, groups.accent, false);

    addInstanced(scene, composeGeo([
      { geo: new THREE.SphereGeometry(2.3, 16, 7, 0, Math.PI * 2, 0, Math.PI * 0.42), y: 2.85, sy: 0.52 },
      { geo: new THREE.TorusGeometry(2.1, 0.08, 6, 18), y: 2.58, rx: Math.PI / 2 },
      { geo: new THREE.CylinderGeometry(0.09, 0.11, 3.3, 8), y: 1.65 },
      { geo: new THREE.CylinderGeometry(0.45, 0.5, 0.14, 10), y: 0.07 },
    ]), umbrellaMat, groups.umbrellas, false);
    addInstanced(scene, composeGeo([
      { geo: box(0.95, 0.14, 1.9, 0.06, 1), y: 0.48, rx: -0.2 },
      { geo: box(0.95, 0.7, 0.12, 0.05, 1), y: 0.82, z: -0.85, rx: -0.2 },
      { geo: box(0.1, 0.48, 1.85, 0.04, 1), x: -0.42, y: 0.24 },
      { geo: box(0.1, 0.48, 1.85, 0.04, 1), x: 0.42, y: 0.24 },
    ]), chairMat, groups.chairs, false);
    addInstanced(scene, boulderGeometry(2.3), rockMat, groups.rocks, true);
    addInstanced(scene, composeGeo([
      ...[[0, 0.95, 0], [0.62, 0.72, 0.25], [-0.6, 0.74, -0.2], [0.1, 1.45, -0.15], [-0.35, 1.05, 0.5]]
        .map(([x, y, z], i) => ({ geo: new THREE.SphereGeometry(0.72 + (i % 2) * 0.12, 10, 7), x, y, z })),
    ]), bushMat, groups.bushes, false);
    addInstanced(scene, composeGeo([
      { geo: box(4.5, 0.25, 4.0, 0.06, 2), y: 2.5 },
      { geo: box(3.8, 2.5, 3.2, 0.12, 3), y: 3.9 },
      { geo: new THREE.BoxGeometry(5.0, 0.35, 4.4), y: 5.28 },
      { geo: new THREE.ConeGeometry(3.6, 1.3, 4), y: 6.05, ry: Math.PI / 4 },
      ...[[-1.8, -1.5], [1.8, -1.5], [-1.8, 1.5], [1.8, 1.5]]
        .map(([x, z]) => ({ geo: new THREE.CylinderGeometry(0.14, 0.16, 2.5, 10), x, y: 1.25, z })),
      { geo: box(3.6, 0.12, 0.12, 0.03, 1), y: 3.25, z: 1.65 },
      { geo: box(0.12, 0.12, 3.6, 0.03, 1), x: 1.95, y: 3.25 },
    ]), hutMat, groups.huts, true);
    addInstanced(scene, composeGeo([
      { geo: box(4.0, 0.25, 2.4, 0.05, 2), y: 1.25 },
      ...[[-1.7, -0.95], [1.7, -0.95], [-1.7, 0.95], [1.7, 0.95]]
        .map(([x, z]) => ({ geo: new THREE.CylinderGeometry(0.09, 0.09, 1.25, 10), x, y: 0.62, z })),
      { geo: box(4.6, 0.3, 3.2, 0.06, 2), y: 2.75, rx: -0.22 },
      { geo: box(3.4, 1.1, 0.14, 0.04, 1), y: 1.95, z: -1.1 },
    ]), umbrellaMat, groups.stalls, true);
    addInstanced(scene, box(1.0, 0.7, 0.08, 0.03, 1), glassMat,
      (groups.huts || []).map((t) => ({ ...t, y: t.y + 4.0 * t.sy, z: t.z + 1.58 * t.sz })));

    if (groups.landmark) {
      const lhMat = new THREE.MeshStandardMaterial({ map: umbrellaTexture(), roughness: 0.52 });
      const lanternMat = createMaterial(MaterialPreset.EMISSIVE, { color: 0xffe680, emissive: 0xffd166, emissiveIntensity: 2.2 });
      const lhGeo = composeGeo([
        { geo: new THREE.CylinderGeometry(1.5, 2.9, 22, 24, 4), y: 11 },
        { geo: new THREE.TorusGeometry(2.25, 0.16, 8, 24), y: 22.2, rx: Math.PI / 2 },
        { geo: new THREE.CylinderGeometry(2.25, 2.25, 0.7, 24), y: 22.2 },
        { geo: new THREE.CylinderGeometry(1.35, 1.35, 2.8, 18), y: 23.9 },
        { geo: new THREE.TorusGeometry(1.4, 0.1, 8, 20), y: 25.25, rx: Math.PI / 2 },
        { geo: new THREE.ConeGeometry(2.1, 2.3, 18), y: 26.5 },
      ]);
      addInstanced(scene, lhGeo, lhMat, groups.landmark, true);
      addInstanced(scene, new THREE.CylinderGeometry(1.2, 1.2, 2.2, 18), lanternMat,
        groups.landmark.map((t) => ({ ...t, y: t.y + 23.9 * t.sy })));
    }
  } else if (def.theme === 'neon') {
    const accents = [0x36f0ff, 0xff4fb8, 0xffc857];
    const winMats = accents.map((c) => {
      const tex = windowTexture(c);
      return new THREE.MeshStandardMaterial({
        map: tex, emissiveMap: tex,
        emissive: 0xffffff, emissiveIntensity: 0.95, roughness: 0.45, metalness: 0.32,
      });
    });
    for (let i = 0; i < 3; i += 1) {
      addInstanced(scene, new THREE.BoxGeometry(1, 1, 1), winMats[i], groups[`tower${i}`], true);
    }
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x2b3560, roughness: 0.36, metalness: 0.55 });
    const spireMat = createMaterial(MaterialPreset.EMISSIVE, { color: 0xff4fb8, emissive: 0xff4fb8, emissiveIntensity: 2.2 });
    const stripMat = createMaterial(MaterialPreset.EMISSIVE, { color: 0x36f0ff, emissive: 0x36f0ff, emissiveIntensity: 1.8 });
    addInstanced(scene, composeGeo([
      { geo: new THREE.BoxGeometry(1, 1, 1) },
      { geo: new THREE.BoxGeometry(0.22, 0.14, 0.22), y: 0.57 },
      { geo: new THREE.CylinderGeometry(0.08, 0.08, 0.2, 10), y: 0.72 },
    ]), roofMat, groups.roof, true);
    addInstanced(scene, new THREE.CylinderGeometry(0.3, 0.6, 1, 10), spireMat, groups.spire);
    addInstanced(scene, new THREE.CylinderGeometry(0.5, 0.5, 1, 20), winMats[0], groups.round, true);
    addInstanced(scene, new THREE.BoxGeometry(1, 1, 1), stripMat, groups.strips);

    const signLabels = ['ARCADE', 'NEON', 'TURBO', '24H', 'CITY'];
    const signColors = [
      ['#210b3d', '#36f0ff'], ['#3a0a2e', '#ff4fb8'], ['#0f2b40', '#ffd166'],
      ['#2b1240', '#7cf7a8'], ['#1a1442', '#ff8a4c'],
    ];
    signLabels.forEach((label, i) => {
      const [bg, fg] = signColors[i];
      const tex = signTexture(label, bg, fg);
      const mat = new THREE.MeshStandardMaterial({
        map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 1.45, roughness: 0.35,
      });
      const subset = (groups.sign || []).filter((_, idx) => idx % signLabels.length === i)
        .concat((groups.billboard || []).filter((_, idx) => idx % signLabels.length === i));
      addInstanced(scene, new THREE.BoxGeometry(1, 1, 1), mat, subset);
    });
    if (groups.landmark) {
      const tex = signTexture('TURBO CUP', '#170b3a', '#36f0ff');
      const mat = new THREE.MeshStandardMaterial({
        map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 1.8,
      });
      addInstanced(scene, composeGeo([
        { geo: new THREE.CylinderGeometry(4.5, 6.5, 38, 20, 4), y: 19 },
        { geo: new THREE.CylinderGeometry(6.8, 6.8, 0.6, 20), y: 38.2 },
        { geo: new THREE.BoxGeometry(13, 6, 1.2), y: 39 },
        { geo: new THREE.ConeGeometry(1, 10, 10), y: 47 },
      ]), winMats[1], groups.landmark, true);
      addInstanced(scene, new THREE.BoxGeometry(12, 4.5, 1.3), mat,
        groups.landmark.map((t) => ({ ...t, y: t.y + 39 * t.sy })));
    }
  } else {
    const trunkMat = createMaterial(MaterialPreset.WOOD, { color: 0x5a4030 });
    const pineMat = createMaterial(MaterialPreset.GRASS, { color: 0x1f6b57 });
    const snowMat = createMaterial(MaterialPreset.SAND, { color: 0xf4fbff });
    const rockMat = createMaterial(MaterialPreset.STONE, { color: 0x7f92a6 });
    const woodMat = createMaterial(MaterialPreset.WOOD, { color: 0x8a5d3b });
    const glassMat = createMaterial(MaterialPreset.EMISSIVE, { color: 0xffd27f, emissive: 0xffb347, emissiveIntensity: 1.1 });
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x8ce8ff, emissive: 0x2e9fd6, emissiveIntensity: 0.45,
      roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.85,
    });
    addInstanced(scene, new THREE.CylinderGeometry(0.28, 0.52, 4.2, 12, 2), trunkMat, groups.trunk, true);
    addInstanced(scene, composeGeo([
      { geo: new THREE.ConeGeometry(2.75, 4.6, 16, 3), y: 0.5 },
      { geo: new THREE.ConeGeometry(2.25, 4.0, 16, 3), y: 2.2 },
      { geo: new THREE.ConeGeometry(1.6, 3.2, 16, 3), y: 3.8 },
    ]), pineMat, groups.foliage, true);
    addInstanced(scene, new THREE.ConeGeometry(1.55, 1.8, 16, 2), snowMat, groups.accent, true);
    addInstanced(scene, boulderGeometry(5.1), rockMat, groups.rocks, true);
    addInstanced(scene, composeGeo([
      { geo: new THREE.CylinderGeometry(0, 1.25, 3.6, 8), y: 0 },
      { geo: new THREE.CylinderGeometry(0, 0.8, 2.4, 8), x: 0.9, y: -0.6, rz: -0.28 },
      { geo: new THREE.CylinderGeometry(0, 0.65, 1.9, 8), x: -0.8, y: -0.8, rz: 0.32 },
    ]), crystalMat, groups.crystals, true);
    addInstanced(scene, composeGeo([
      { geo: box(4.4, 2.8, 3.8, 0.1, 2), y: 1.4 },
      { geo: new THREE.ConeGeometry(3.6, 2.0, 4), y: 3.78, ry: Math.PI / 4 },
      { geo: new THREE.ConeGeometry(3.5, 1.1, 4), y: 4.15, ry: Math.PI / 4 },
      { geo: box(0.7, 1.6, 0.7, 0.05, 1), x: 1.3, y: 3.65, z: -0.9 },
      { geo: box(1.1, 1.0, 0.12, 0.04, 1), y: 1.5, z: 1.92 },
    ]), woodMat, groups.chalets, true);
    addInstanced(scene, box(1.1, 1.0, 0.14, 0.04, 1), glassMat,
      (groups.chalets || []).map((t) => ({ ...t, y: t.y + 1.5 * t.sy, z: t.z + 1.95 * t.sz })));
  }
}

/** Sample a safe point outside the barrier, rejecting spots where another track segment passes nearby. */
function tracksideFrame(track, s, lateral, near, minClear) {
  const frame = track.sampleAt(s);
  const x = frame.center.x + frame.right.x * lateral;
  const z = frame.center.z + frame.right.z * lateral;
  track.nearest(new THREE.Vector3(x, 0, z), frame.index, near, true);
  if (Math.abs(near.lateral) < minClear) return null;
  const fx = frame.center.x - x;
  const fz = frame.center.z - z;
  return {
    x, y: near.center.y, z,
    yaw: Math.atan2(fx, fz),
    alongYaw: groundPlaneYaw(frame.tangent),
    sx: 1, sy: 1, sz: 1,
  };
}

/** Close-to-road props: track lamps, sponsor boards, tyre walls and ice signs. */
function placeRoadsideProps(scene, track, def) {
  const half = track.width / 2;
  const dist = half + 3.1;
  const near = { center: new THREE.Vector3(), tangent: new THREE.Vector3(), right: new THREE.Vector3(), lateral: 0, s: 0, index: 0 };
  const step = Math.max(14, Math.round(track.length / 92));
  const lamps = [];
  const boards = [];
  const tyres = [];
  const box = (w, h, d, r = 0.06, seg = 2) => createRoundedBox({ width: w, height: h, depth: d, radius: r, segments: seg }).geometry;

  for (let i = 0; i < track.count; i += step) {
    const s = (i / track.count) * track.length;
    const n = Math.floor(i / step);
    const side = (n % 2 === 0) ? -1 : 1;
    const lamp = tracksideFrame(track, s, side * dist, near, half + 2.2);
    if (lamp) lamps.push(lamp);
    // Boards face the track (local +Z -> road centre) and sit above the barrier.
    if (n % 2 === 0) {
      const board = tracksideFrame(track, s + step * 1.5, -side * (half + 3.4), near, half + 2.6);
      if (board) boards.push(board);
    }
  }
  // Tyre stacks protecting the outside of tight corners.
  for (let i = 0; i < track.count; i += 24) {
    const t0 = track.tangents[i];
    const t1 = track.tangents[(i + 24) % track.count];
    const turn = 1 - t0.dot(t1);
    if (turn < 0.02) continue;
    const side = t0.x * t1.z - t0.z * t1.x > 0 ? -1 : 1;
    const s = (i / track.count) * track.length;
    const p = tracksideFrame(track, s, side * (half + 3.1), near, half + 2.2);
    if (!p) continue;
    for (let k = 0; k < 2; k += 1) {
      const offset = (k - 0.5) * 1.1;
      const fx = Math.cos(p.alongYaw) * offset;
      const fz = -Math.sin(p.alongYaw) * offset;
      tyres.push({ ...p, x: p.x + fx, z: p.z + fz, y: p.y - 0.2 });
    }
  }

  const poleColor = def.theme === 'neon' ? 0x2b3355 : def.theme === 'frost' ? 0x4c5b6b : 0xd8dce2;
  const bulbColor = def.theme === 'neon' ? 0x36d8ff : def.theme === 'frost' ? 0xd8f2ff : 0xfff1c4;
  const poleMat = createMaterial(MaterialPreset.GUNMETAL, { color: poleColor });
  const bulbMat = createMaterial(MaterialPreset.EMISSIVE, {
    color: bulbColor, emissive: bulbColor, emissiveIntensity: def.theme === 'neon' ? 1.6 : 1.1,
  });
  const lampGeo = composeGeo([
    { geo: new THREE.CylinderGeometry(0.24, 0.32, 0.35, 12), y: 0.17 },
    { geo: new THREE.CylinderGeometry(0.1, 0.16, 7.4, 12, 2), y: 3.7 },
    { geo: new THREE.CylinderGeometry(0.08, 0.08, 2.1, 10), y: 7.25, rz: Math.PI / 2, x: 1.0 },
    { geo: box(0.85, 0.24, 0.46, 0.06, 2), x: 1.95, y: 7.15 },
  ]);
  const lensGeo = box(0.72, 0.08, 0.36, 0.03, 1);
  addInstanced(scene, lampGeo, poleMat, lamps, true);
  addInstanced(scene, lensGeo, bulbMat, lamps.map((t) => ({
    ...t, x: t.x + Math.cos(t.yaw) * 1.95, z: t.z - Math.sin(t.yaw) * 1.95, y: t.y + 7.0,
  })));
  if (lamps.length) {
    const glowGeo = new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2);
    const glowMat = new THREE.MeshBasicMaterial({
      map: radialGlowTexture(def.theme === 'neon' ? '54,240,255' : '255,230,160'),
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.38,
    });
    addInstanced(scene, glowGeo, glowMat, lamps.map((t) => ({ ...t, y: t.y + 0.1 })));
  }

  const sponsorLabels = ['TURBO CUP', 'NITRO', 'DRIFT KING', 'SPEEDWAY', 'RACING'];
  const sponsorColors = [
    ['#101b36', '#ffd166', '#36f0ff'], ['#2a0c2e', '#ff4fb8', '#ffd166'],
    ['#0d2d38', '#36f0ff', '#ffffff'], ['#351510', '#ff8a4c', '#ffd166'],
    ['#142b1d', '#7cf7a8', '#ffffff'],
  ];
  sponsorLabels.forEach((label, idx) => {
    const [bg, fg, stripe] = sponsorColors[idx];
    const tex = sponsorTexture(label, bg, fg, stripe);
    const mat = new THREE.MeshStandardMaterial({
      map: tex, emissiveMap: def.theme === 'neon' ? tex : null,
      emissive: def.theme === 'neon' ? 0xffffff : 0x000000, emissiveIntensity: 0.6, roughness: 0.55,
    });
    const subset = boards.filter((_, i) => i % sponsorLabels.length === idx)
      .map((t) => ({ ...t, y: t.y + 1.85 }));
    addInstanced(scene, box(5.4, 1.25, 0.16, 0.05, 1), mat, subset, true);
  });
  if (boards.length) {
    const frameGeo = composeGeo([
      { geo: new THREE.CylinderGeometry(0.07, 0.07, 1.3, 7), x: -2.45, y: -1.2 },
      { geo: new THREE.CylinderGeometry(0.07, 0.07, 1.3, 7), x: 2.45, y: -1.2 },
    ]);
    addInstanced(scene, frameGeo, createMaterial(MaterialPreset.GUNMETAL, { color: 0x2b3140 }),
      boards.map((t) => ({ ...t, y: t.y + 1.85 })), true);
  }

  const tyreGeo = composeGeo(Array.from({ length: 2 }, (_, k) => ({
    geo: new THREE.TorusGeometry(0.55, 0.22, 8, 14), y: 0.22 + k * 0.42, rx: Math.PI / 2,
  })));
  addInstanced(scene, tyreGeo, createMaterial(MaterialPreset.RUBBER, { color: 0x1b1e25 }), tyres, false);

  if (def.iceZones.length) {
    const iceTex = signTexture('ICE', '#0d3c6e', '#9be7ff');
    const iceSigns = [];
    for (const [a] of def.iceZones) {
      for (const side of [-1, 1]) {
        const p = tracksideFrame(track, a * track.length, side * dist, near, half + 2.2);
        if (p) iceSigns.push(p);
      }
    }
    const iceSignMat = new THREE.MeshStandardMaterial({
      map: iceTex, emissiveMap: iceTex, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.4,
    });
    addInstanced(scene, composeGeo([
      { geo: box(2.6, 1.1, 0.2, 0.05, 2), y: 3.1 },
      { geo: new THREE.CylinderGeometry(0.1, 0.13, 3.1, 10), y: 1.55 },
      { geo: new THREE.CylinderGeometry(0.28, 0.32, 0.2, 10), y: 0.1 },
    ]), iceSignMat, iceSigns, true);
  }
}

/** Grandstands, cheering spectators, pit complex and marshal flags around the circuit. */
function placeCircuitDetails(scene, track, def) {
  const half = track.width / 2;
  const near = { center: new THREE.Vector3(), tangent: new THREE.Vector3(), right: new THREE.Vector3(), lateral: 0, s: 0, index: 0 };
  const rand = seeded(def.id.length * 3571 + 91);
  const box = (w, h, d, r = 0.06, seg = 2) => createRoundedBox({ width: w, height: h, depth: d, radius: r, segments: seg }).geometry;
  const standsPos = [];
  const crowd = [];
  const cheering = [];
  const flags = [];
  const shirtPalette = def.theme === 'neon'
    ? [0xff4fb8, 0x36f0ff, 0xffc857, 0x8a7cff, 0x7cf7a8, 0xffffff]
    : def.theme === 'frost'
      ? [0xe84545, 0x2d7dd2, 0xffd166, 0x7cf7a8, 0xf2f6ff, 0xff8a4c]
      : [0xff5d5d, 0x2fa955, 0xffd166, 0x36c5ff, 0xffffff, 0xff8a4c];

  const pushSpectator = (x, y, z, yaw, scale) => {
    const item = {
      x, y, z, yaw, sx: scale, sy: scale, sz: scale,
      color: shirtPalette[Math.floor(rand() * shirtPalette.length)],
    };
    (rand() > 0.55 ? cheering : crowd).push(item);
  };

  // Four tiered grandstands with roofs, railings and packed crowds.
  for (const [frac, side] of [[0.015, 1], [0.26, -1], [0.52, 1], [0.78, -1]]) {
    const p = tracksideFrame(track, frac * track.length, side * (half + 10.5), near, half + 7.5);
    if (!p) continue;
    standsPos.push(p);
    for (let row = 0; row < 4; row += 1) {
      const back = -4.2 + row * 1.45;
      const rowY = p.y + 0.8 + row * 0.72;
      for (let col = -5; col <= 5; col += 1) {
        if (rand() < 0.12) continue;
        const px = p.x + Math.cos(p.yaw) * back - Math.sin(p.yaw) * (col * 1.08);
        const pz = p.z - Math.sin(p.yaw) * back - Math.cos(p.yaw) * (col * 1.08);
        pushSpectator(px, rowY, pz, p.yaw + (rand() - 0.5) * 0.35, 0.94 + rand() * 0.14);
      }
    }
    for (let i = 0; i < 3; i += 1) {
      const col = (i - 1) * 4.4;
      flags.push({
        x: p.x + Math.sin(p.yaw) * 4.6 - Math.sin(p.yaw) * col,
        y: p.y + 6.8,
        z: p.z + Math.cos(p.yaw) * 4.6 - Math.cos(p.yaw) * col,
        yaw: p.yaw, sx: 1, sy: 1, sz: 1,
      });
    }
  }

  const standGeo = composeGeo([
    ...Array.from({ length: 4 }, (_, row) => ({
      geo: box(15, 0.75 + row * 0.7, 1.5, 0.05, 2),
      y: (0.75 + row * 0.7) / 2, z: -4.2 + row * 1.45,
    })),
    ...Array.from({ length: 4 }, (_, row) => ({
      geo: box(15.2, 0.14, 0.5, 0.04, 1),
      y: 0.8 + row * 0.72, z: -3.65 + row * 1.45,
    })),
    { geo: new THREE.CylinderGeometry(0.16, 0.2, 7.2, 10), x: -7.1, y: 3.6, z: -5.0 },
    { geo: new THREE.CylinderGeometry(0.16, 0.2, 7.2, 10), x: 7.1, y: 3.6, z: -5.0 },
    { geo: new THREE.CylinderGeometry(0.16, 0.2, 7.2, 10), x: -7.1, y: 3.6, z: 3.2 },
    { geo: new THREE.CylinderGeometry(0.16, 0.2, 7.2, 10), x: 7.1, y: 3.6, z: 3.2 },
    { geo: box(16, 0.35, 10.5, 0.08, 2), y: 7.35, z: -0.9 },
    { geo: box(15.6, 1.15, 0.2, 0.04, 1), y: 6.7, z: -5.0 },
  ]);
  const standMat = createMaterial(MaterialPreset.CONCRETE, { color: def.theme === 'neon' ? 0x394269 : 0xd4d9df });
  const roofMat = createMaterial(MaterialPreset.PLASTIC, {
    color: def.theme === 'neon' ? 0x222b55 : def.theme === 'frost' ? 0x3a5778 : 0xe84545,
  });
  addInstanced(scene, standGeo, standMat, standsPos, true);
  addInstanced(scene, box(16.2, 0.26, 10.8, 0.06, 2), roofMat,
    standsPos.map((t) => ({ ...t, y: t.y + 7.42 })), true);
  addInstanced(scene, box(13.5, 1.0, 0.18, 0.04, 1), new THREE.MeshStandardMaterial({
    map: sponsorTexture('GRAND PRIX', '#121b36', '#ffd166', def.accent), roughness: 0.5,
  }), standsPos.map((t) => ({ ...t, y: t.y + 6.7, z: t.z + Math.cos(t.yaw) * 5.1, x: t.x + Math.sin(t.yaw) * 5.1 })));

  // Trackside spectator clusters behind the barriers at multiple corners.
  for (let k = 0; k < 8; k += 1) {
    const s = ((k + 0.35) / 8) * track.length;
    const side = k % 2 === 0 ? -1 : 1;
    const base = tracksideFrame(track, s, side * (half + 5.4), near, half + 3.8);
    if (!base) continue;
    for (let j = -3; j <= 3; j += 1) {
      if (rand() < 0.12) continue;
      const px = base.x + Math.cos(base.alongYaw) * (j * 1.05);
      const pz = base.z - Math.sin(base.alongYaw) * (j * 1.05);
      pushSpectator(px, base.y + 0.45, pz, base.yaw + (rand() - 0.5) * 0.5, 0.95 + rand() * 0.14);
    }
    if (k % 3 === 0) {
      flags.push({ ...base, y: base.y + 2.4, x: base.x + Math.sin(base.yaw) * 0.9, z: base.z + Math.cos(base.yaw) * 0.9 });
    }
  }

  const geo = spectatorGeometries(false);
  const cheeringGeo = spectatorGeometries(true);
  const detailMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
  for (const [list, shape] of [[crowd, geo], [cheering, cheeringGeo]]) {
    if (!list.length) continue;
    const shirtsMesh = addInstanced(scene, shape.shirt, shirtMat, list, false);
    if (shirtsMesh) {
      list.forEach((t, i) => shirtsMesh.setColorAt(i, new THREE.Color(t.color)));
      if (shirtsMesh.instanceColor) shirtsMesh.instanceColor.needsUpdate = true;
    }
    addInstanced(scene, shape.detail, detailMat, list, false);
  }
  // Weaving flags held by marshals and fans.
  const flagGeo = composeGeo([
    { geo: new THREE.CylinderGeometry(0.035, 0.035, 2.6, 8), y: 1.3 },
    { geo: box(0.75, 0.5, 0.03, 0.01, 1), x: 0.38, y: 2.25 },
  ]);
  const flagMat = new THREE.MeshStandardMaterial({
    color: def.theme === 'neon' ? 0x36f0ff : 0xffd166,
    emissive: def.theme === 'neon' ? 0x36f0ff : 0x000000, emissiveIntensity: 0.5,
    side: THREE.DoubleSide, roughness: 0.6,
  });
  const flagMesh = addInstanced(scene, flagGeo, flagMat, flags, false);

  // Pit lane complex beside the main straight.
  const pit = tracksideFrame(track, track.length - 48, -(half + 10.5), near, half + 7.0);
  if (pit) {
    const pitGroup = new THREE.Group();
    pitGroup.position.set(pit.x, pit.y, pit.z);
    pitGroup.rotation.y = pit.yaw;
    const garage = new THREE.Mesh(box(30, 4.2, 8, 0.15, 3), standMat);
    garage.position.set(0, 2.1, -2);
    garage.castShadow = true;
    garage.receiveShadow = true;
    pitGroup.add(garage);
    const canopy = new THREE.Mesh(box(32, 0.35, 12, 0.08, 2), roofMat);
    canopy.position.set(0, 4.4, 0.5);
    canopy.castShadow = true;
    pitGroup.add(canopy);
    for (let i = -2; i <= 2; i += 1) {
      const bay = new THREE.Mesh(box(4.4, 3.0, 0.18, 0.04, 1), createMaterial(MaterialPreset.GUNMETAL, { color: 0x232a38 }));
      bay.position.set(i * 5.6, 1.55, 2.05);
      pitGroup.add(bay);
    }
    const tower = new THREE.Mesh(box(6.5, 8.5, 6, 0.14, 3), standMat);
    tower.position.set(-11, 8.5, -3);
    tower.castShadow = true;
    pitGroup.add(tower);
    const towerGlass = new THREE.Mesh(box(6.7, 2.2, 6.2, 0.05, 1), createMaterial(MaterialPreset.GLASS, {
      color: 0x8bd8ff, transparent: true, opacity: 0.72,
    }));
    towerGlass.position.set(-11, 10.5, -3);
    pitGroup.add(towerGlass);
    const pitSign = new THREE.Mesh(box(11, 1.2, 0.2, 0.04, 1), new THREE.MeshStandardMaterial({
      map: sponsorTexture('PIT LANE', '#101a32', '#ffffff', def.accent), roughness: 0.5,
    }));
    pitSign.position.set(7, 5.2, 2.1);
    pitGroup.add(pitSign);
    scene.add(pitGroup);
  }

  return { flagMesh, flags };
}

function gantryLayout(track, s, big = false) {
  const { center, tangent, right } = track.sampleAt(s);
  const half = track.width / 2 + 3.2;
  const height = big ? 8.2 : 6.6;
  return { center, tangent, right, half, height, yaw: groundPlaneYaw(tangent) };
}

export function gantryPillarPositions(track, s, big = false) {
  const { center, right, half, height } = gantryLayout(track, s, big);
  return [-1, 1].map((side) => center.clone()
    .addScaledVector(right, side * half)
    .setY(height / 2));
}

function createGantry(track, s, label, def, big = false) {
  const group = new THREE.Group();
  const { center, right, half, height, yaw } = gantryLayout(track, s, big);

  const pillarMat = createMaterial(MaterialPreset.GUNMETAL, { color: 0x2a3140 });
  const glowMat = createMaterial(MaterialPreset.EMISSIVE, {
    color: def.edgeGlow, emissive: def.edgeGlow, emissiveIntensity: 1.5,
  });
  const pillarGeo = composeGeo([
    { geo: new THREE.CylinderGeometry(0.24, 0.34, height, 14, 2), y: height / 2 },
    { geo: new THREE.CylinderGeometry(0.46, 0.52, 0.3, 14), y: 0.15 },
  ]);
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(pillarGeo, pillarMat);
    pillar.position.copy(center).addScaledVector(right, side * half);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    group.add(pillar);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.16, height * 0.8, 0.16), glowMat);
    strip.position.copy(center).addScaledVector(right, side * (half - 0.4));
    strip.position.y = height / 2;
    group.add(strip);
  }
  const bannerTex = checkeredTexture(label);
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(half * 2 + 1.2, big ? 1.45 : 0.9, 0.35),
    new THREE.MeshStandardMaterial({
      map: bannerTex, roughness: 0.55,
      emissive: 0xffffff, emissiveMap: bannerTex, emissiveIntensity: 0.3,
    }),
  );
  banner.position.copy(center).setY(height - (big ? 0.7 : 0.45));
  banner.rotation.y = yaw;
  banner.castShadow = true;
  group.add(banner);
  if (big) {
    // Five-light start gantry signal above the start/finish line.
    const housing = new THREE.Mesh(
      createRoundedBox({ width: 5.4, height: 0.85, depth: 0.45, radius: 0.08, segments: 2 }).geometry,
      pillarMat,
    );
    housing.position.copy(center).setY(height + 0.75);
    housing.rotation.y = yaw;
    housing.castShadow = true;
    group.add(housing);
    const lampGeo = new THREE.SphereGeometry(0.23, 14, 10);
    const lampMat = createMaterial(MaterialPreset.EMISSIVE, {
      color: 0xff3b3b, emissive: 0xff3b3b, emissiveIntensity: 1.6,
    });
    for (let i = -2; i <= 2; i += 1) {
      const bulb = new THREE.Mesh(lampGeo, lampMat);
      bulb.position.copy(housing.position)
        .addScaledVector(right, i * 1.02)
        .add(new THREE.Vector3(0, 0, 0));
      group.add(bulb);
    }
  }
  return group;
}

export function buildWorld(scene, track) {
  const def = track.def;
  const half = track.width / 2;
  const curbW = 1.4;

  let minX = Infinity; let maxX = -Infinity; let minZ = Infinity; let maxZ = -Infinity;
  for (const p of track.points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  const midX = (minX + maxX) / 2;
  const midZ = (minZ + maxZ) / 2;
  const maxR = Math.max(...track.points.map((p) => Math.hypot(p.x - midX, p.z - midZ)));
  const rangeRadius = Math.max(420, maxR + 320);
  const fogFar = Math.max(def.fog.far, maxR + 560);

  scene.fog = new THREE.Fog(def.fog.color, def.fog.near, fogFar);
  const sky = createSkyGradient({ ...def.sky });
  cheapSkyShader(sky.material);
  scene.add(sky);
  const range = createDistantRange({
    radius: rangeRadius,
    height: def.theme === 'frost' ? 110 : def.theme === 'neon' ? 75 : 55,
    color: def.theme === 'neon' ? 0x2b2055 : def.theme === 'frost' ? 0xc9e4f5 : 0x4aa87a,
    seed: def.id.length * 37,
  });
  range.position.set(midX, 0, midZ);
  scene.add(range);
  const clouds = createCloudLayer({
    count: def.theme === 'neon' ? 5 : 9,
    radius: Math.max(420, maxR + 260),
    color: def.theme === 'neon' ? 0x6a4fa8 : 0xffffff,
  });
  clouds.position.set(midX, 0, midZ);
  scene.add(clouds);
  // A player-following sun keeps a tight ±92m shadow frustum: crisp kart and
  // spectator shadows at 1024px without a heavy shadow map.
  const sunOffset = new THREE.Vector3(def.sun.position.x, def.sun.position.y, def.sun.position.z);
  const sun = createSunLight({
    ...def.sun,
    color: def.theme === 'neon' ? def.sun.color : new THREE.Color(def.sun.color).multiplyScalar(0.85).getHex(),
    radius: 92,
    mapSize: 1024,
  });
  sun.position.copy(sunOffset);
  scene.add(sun);
  scene.add(sun.target);
  const rim = new THREE.DirectionalLight(
    def.theme === 'neon' ? 0xff6ad5 : def.theme === 'frost' ? 0xa8dcff : 0xffe1b0,
    def.theme === 'neon' ? 0.45 : 0.28,
  );
  rim.position.copy(sunOffset).multiplyScalar(-0.6).setY(70);
  scene.add(rim);
  scene.add(createFillLight({ ...def.fill, intensity: (def.fill?.intensity ?? 0.7) + 0.12 }));

  // Shared miter-limited offsets: road edge, curb, barrier and skirt are perfectly aligned.
  const off = {
    negHalf: offsetPositions(track, -half),
    half: offsetPositions(track, half),
    negCurb: offsetPositions(track, -half - curbW),
    curb: offsetPositions(track, half + curbW),
  };

  // Ground + sea: beach map gets a sandy island above the ocean so palm trees stay on land.
  if (def.sea) {
    const sea = new THREE.Mesh(
      new THREE.CircleGeometry(maxR + 440, 56),
      new THREE.MeshStandardMaterial({ color: 0x159bd0, roughness: 0.22, metalness: 0.15 }),
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(midX, -0.45, midZ);
    scene.add(sea);

    const islandR = maxR + 90;
    const shore = new THREE.Mesh(
      new THREE.CircleGeometry(islandR + 12, 64),
      createMaterial(MaterialPreset.SAND, { color: 0xe9d49a, roughness: 0.95 }),
    );
    shore.rotation.x = -Math.PI / 2;
    shore.position.set(midX, -0.38, midZ);
    scene.add(shore);

    const beach = new THREE.Mesh(
      new THREE.CircleGeometry(islandR, 64),
      createMaterial(MaterialPreset.SAND, { color: 0xf6e3b3, roughness: 0.95 }),
    );
    beach.rotation.x = -Math.PI / 2;
    beach.position.set(midX, -0.3, midZ);
    beach.receiveShadow = true;
    scene.add(beach);
  } else {
    const groundSize = (maxR + 460) * 2;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(groundSize, groundSize),
      createMaterial(def.theme === 'frost' ? MaterialPreset.SAND : MaterialPreset.GRASS, {
        color: def.groundColor, roughness: 0.95,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(midX, -0.8, midZ);
    ground.receiveShadow = true;
    scene.add(ground);
  }

  // Road + curbs + barriers + under-road skirt
  const asphalt = asphaltTextures(def.theme, def.edgeGlow, def.roadColor);
  const emissiveTex = roadEmissiveTexture(def.theme, def.edgeGlow);
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphalt.map,
    bumpMap: asphalt.bumpMap,
    bumpScale: 0.05,
    roughnessMap: asphalt.roughnessMap,
    emissiveMap: emissiveTex,
    emissive: emissiveTex ? 0xffffff : 0x000000,
    emissiveIntensity: emissiveTex ? 0.85 : 0,
    roughness: def.theme === 'neon' ? 0.62 : 0.95,
    metalness: def.theme === 'neon' ? 0.18 : 0.02,
  });
  const road = new THREE.Mesh(ribbonGeometry(track, off.negHalf, off.half, 0.06, 10), roadMat);
  road.receiveShadow = true;
  scene.add(road);

  const curbTex = curbTexture(def.curbA, def.curbB);
  const curbMat = new THREE.MeshStandardMaterial({
    map: curbTex, roughness: 0.62,
    emissive: def.theme === 'neon' ? def.curbB : 0x000000,
    emissiveIntensity: def.theme === 'neon' ? 0.35 : 0,
  });
  const curbL = new THREE.Mesh(ribbonGeometry(track, off.negCurb, off.negHalf, 0.08, 4), curbMat);
  const curbR = new THREE.Mesh(ribbonGeometry(track, off.half, off.curb, 0.08, 4), curbMat);
  curbL.receiveShadow = true;
  curbR.receiveShadow = true;
  scene.add(curbL, curbR);

  const barrierTex = barrierTexture(def.theme, def.curbA, def.curbB);
  const barrierMat = new THREE.MeshStandardMaterial({
    map: barrierTex,
    emissive: def.theme === 'neon' ? def.curbB : 0x000000,
    emissiveIntensity: def.theme === 'neon' ? 0.35 : 0,
    roughness: 0.55, side: THREE.DoubleSide,
  });
  const barrierTop = def.theme === 'frost' ? 1.35 : 1.2;
  scene.add(new THREE.Mesh(
    verticalRibbonGeometry(track, off.negCurb, -0.4, barrierTop, 6, -1), barrierMat,
  ));
  scene.add(new THREE.Mesh(
    verticalRibbonGeometry(track, off.curb, -0.4, barrierTop, 6, 1), barrierMat,
  ));

  // Smooth continuous embankment walls + supports under elevated road (even corners on Frost Peak).
  const skirtMat = createMaterial(def.theme === 'frost' ? MaterialPreset.STONE : MaterialPreset.CONCRETE, {
    color: def.theme === 'frost' ? 0xb7cfe0 : 0x4b5268,
    roughness: 0.9, side: THREE.DoubleSide,
  });
  scene.add(new THREE.Mesh(
    verticalRibbonGeometry(track, off.negCurb, -3.4, -0.05, 10, -1), skirtMat,
  ));
  scene.add(new THREE.Mesh(
    verticalRibbonGeometry(track, off.curb, -3.4, -0.05, 10, 1), skirtMat,
  ));
  if (def.theme === 'frost' || def.theme === 'neon') {
    const pillars = [];
    const step = 12;
    for (let i = 0; i < track.count; i += step) {
      const p = track.points[i];
      if (p.y < 2.5) continue;
      const h = p.y + 0.6;
      pillars.push({ x: p.x, y: h / 2 - 0.8, z: p.z, sx: 3.6, sy: h, sz: 3.6 });
    }
    const pillarMat = createMaterial(MaterialPreset.CONCRETE, { color: def.theme === 'frost' ? 0x8fa8bd : 0x394060 });
    addInstanced(scene, new THREE.CylinderGeometry(1, 1.25, 1, 8), pillarMat, pillars);
  }

  // Glowing edge strips keep the Neon Night road unmistakably visible.
  if (def.theme === 'neon') {
    const stripMat = createMaterial(MaterialPreset.EMISSIVE, {
      color: def.edgeGlow, emissive: def.edgeGlow, emissiveIntensity: 2.1,
    });
    scene.add(new THREE.Mesh(
      ribbonGeometry(track, off.negCurb, off.negHalf, 0.14, 6), stripMat,
    ));
    const pinkMat = createMaterial(MaterialPreset.EMISSIVE, {
      color: 0xff4fb8, emissive: 0xff4fb8, emissiveIntensity: 2.1,
    });
    scene.add(new THREE.Mesh(
      ribbonGeometry(track, off.half, off.curb, 0.14, 6), pinkMat,
    ));
  }

  // Ice patches (frost only) — crystalline glossy surface with visible edges.
  if (def.iceZones.length) {
    const iceTex = iceTexture();
    const iceMat = new THREE.MeshPhysicalMaterial({
      map: iceTex,
      emissiveMap: iceTex,
      emissive: 0x5fb8ee,
      emissiveIntensity: 0.32,
      roughness: 0.06,
      metalness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
    });
    const iceInnerL = offsetPositions(track, -half * 0.88);
    const iceInnerR = offsetPositions(track, half * 0.88);
    for (const [a, b] of def.iceZones) {
      const start = Math.round(a * track.count);
      const end = Math.round(b * track.count);
      const rows = [];
      for (let i = start; i <= end; i += 1) {
        const k = i % track.count;
        rows.push({
          lx: iceInnerL[k].x, ly: iceInnerL[k].y + 0.09, lz: iceInnerL[k].z,
          rx: iceInnerR[k].x, ry: iceInnerR[k].y + 0.09, rz: iceInnerR[k].z,
          v: (track.cum[k] || 0) / 14,
        });
      }
      const pts = [];
      const uvs = [];
      const idx = [];
      rows.forEach((r) => {
        pts.push(r.lx, r.ly, r.lz, r.rx, r.ry, r.rz);
        uvs.push(0, r.v, 1, r.v);
      });
      for (let i = 0; i < rows.length - 1; i += 1) {
        const o = i * 2;
        idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      scene.add(new THREE.Mesh(geo, iceMat));
      // Frosted white transition strips at the zone boundaries
      const frostMat = new THREE.MeshStandardMaterial({
        color: 0xffffff, emissive: 0x9be7ff, emissiveIntensity: 0.55, roughness: 0.3,
        transparent: true, opacity: 0.85, side: THREE.DoubleSide,
      });
      for (const k of [start, end]) {
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(track.width * 0.88, 1.2), frostMat);
        strip.rotation.x = -Math.PI / 2;
        strip.rotation.z = groundPlaneYaw(track.tangents[k % track.count]);
        const center = track.points[k % track.count];
        strip.position.set(center.x, center.y + 0.1, center.z);
        scene.add(strip);
      }
    }
  }

  // Start/finish line + gantries
  const startFrame = track.sampleAt(0);
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(track.width, 3.2),
    new THREE.MeshStandardMaterial({ map: checkeredTexture(), roughness: 0.6 }),
  );
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = groundPlaneYaw(startFrame.tangent);
  line.position.copy(startFrame.center).add(new THREE.Vector3(0, 0.1, 0));
  scene.add(line);
  scene.add(createGantry(track, 0, 'START / FINISH', def, true));
  scene.add(createGantry(track, track.length * 0.34, 'TURBO ZONE', def));
  scene.add(createGantry(track, track.length * 0.68, 'KART CUP', def));

  // Boost pads
  const boostTex = boostTexture(def.boostColor);
  const boostPads = def.boostPads.map((pad) => {
    const frame = track.sampleAt(pad.t * track.length);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 7.5),
      new THREE.MeshStandardMaterial({
        map: boostTex, emissiveMap: boostTex, emissive: 0xffffff,
        emissiveIntensity: 0.85, roughness: 0.35,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = groundPlaneYaw(frame.tangent);
    mesh.position.copy(frame.center)
      .addScaledVector(frame.right, pad.lane)
      .add(new THREE.Vector3(0, 0.11, 0));
    scene.add(mesh);
    return { s: pad.t * track.length, lane: pad.lane, length: 7.5, mesh };
  });

  // Item boxes
  const qTex = questionTexture();
  const boxMat = new THREE.MeshStandardMaterial({
    map: qTex, emissiveMap: qTex, emissive: 0xffffff, emissiveIntensity: 0.45,
    roughness: 0.3, metalness: 0.1,
  });
  const boxGeo = new THREE.BoxGeometry(1.7, 1.7, 1.7);
  const itemBoxes = [];
  for (const row of def.itemRows) {
    const frame = track.sampleAt(row.t * track.length);
    for (let j = 0; j < row.count; j += 1) {
      const lane = (j - (row.count - 1) / 2) * (track.width * 0.24);
      const pos = frame.center.clone().addScaledVector(frame.right, lane);
      pos.y += 1.6;
      const mesh = new THREE.Mesh(boxGeo, boxMat);
      mesh.position.copy(pos);
      scene.add(mesh);
      itemBoxes.push({
        mesh, baseY: pos.y, s: row.t * track.length, lane,
        active: true, timer: 0, phase: itemBoxes.length * 0.7,
      });
    }
  }

  placeScenery(scene, track, def);
  placeRoadsideProps(scene, track, def);
  const details = placeCircuitDetails(scene, track, def);
  const flagDummy = new THREE.Object3D();

  // Snow / ambient particles
  let snow = null;
  if (def.theme === 'frost') {
    const rand = seeded(881);
    const count = 420;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      arr[i * 3] = midX + (rand() - 0.5) * (maxR * 2.2 + 120);
      arr[i * 3 + 1] = rand() * 50;
      arr[i * 3 + 2] = midZ + (rand() - 0.5) * (maxR * 2.2 + 120);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    snow = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xffffff, size: 0.55, transparent: true, opacity: 0.8, depthWrite: false,
    }));
    scene.add(snow);
  }

  function update(dt, time, focus = null) {
    if (focus) {
      sun.position.set(focus.x + sunOffset.x, focus.y + sunOffset.y, focus.z + sunOffset.z);
      sun.target.position.set(focus.x, focus.y, focus.z);
      sun.target.updateMatrixWorld();
      rim.position.set(focus.x - sunOffset.x * 0.6, focus.y + 70, focus.z - sunOffset.z * 0.6);
    }
    if (details?.flagMesh && details.flags.length) {
      details.flags.forEach((t, i) => {
        flagDummy.position.set(t.x, t.y, t.z);
        flagDummy.rotation.set(0, t.yaw, Math.sin(time * 4 + i * 1.7) * 0.22);
        flagDummy.scale.set(1, 1, 1);
        flagDummy.updateMatrix();
        details.flagMesh.setMatrixAt(i, flagDummy.matrix);
      });
      details.flagMesh.instanceMatrix.needsUpdate = true;
    }
    if (sky.material.uniforms && sky.material.uniforms.uTime) {
      sky.material.uniforms.uTime.value = time;
    }
    for (const box of itemBoxes) {
      if (!box.active) {
        box.timer -= dt;
        if (box.timer <= 0) {
          box.active = true;
          box.mesh.visible = true;
        }
      }
      box.mesh.rotation.y = time * 1.8 + box.phase;
      box.mesh.position.y = box.baseY + Math.sin(time * 3 + box.phase) * 0.28;
      box.mesh.scale.setScalar(box.active ? 1 : 0.01);
    }
    boostTex.offset.y = (boostTex.offset.y - dt * 1.8) % 1;
    if (snow) {
      const arr = snow.geometry.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= dt * 4.5;
        arr[i] += Math.sin(time + i) * dt * 0.6;
        if (arr[i + 1] < 0) arr[i + 1] = 50;
      }
      snow.geometry.attributes.position.needsUpdate = true;
    }
  }

  return { update, itemBoxes, boostPads, sky, sun };
}
