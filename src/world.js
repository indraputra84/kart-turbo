import * as THREE from '../vendor/three.module.min.js';
import {
  MaterialPreset, createMaterial, createSunLight,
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

function makeCanvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function roadTexture(theme, edgeGlow, baseColor) {
  const edge = '#' + new THREE.Color(edgeGlow).getHexString();
  const base = '#' + new THREE.Color(baseColor ?? (theme === 'neon' ? 0x454f73 : theme === 'frost' ? 0x3c4756 : 0x383e47)).getHexString();
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    const rand = seeded(theme.length * 977 + 13);
    for (let i = 0; i < 900; i += 1) {
      const v = Math.floor(150 + rand() * 85);
      ctx.fillStyle = `rgba(${v},${v},${v},${0.06 + rand() * 0.1})`;
      ctx.fillRect(rand() * w, rand() * h, 2, 2);
    }
    if (theme === 'neon') {
      // Wet asphalt reflections: soft coloured vertical smears catch the city glow.
      for (let i = 0; i < 26; i += 1) {
        const x = 20 + rand() * (w - 40);
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        const c = rand() > 0.5 ? '255,79,184' : '54,240,255';
        grad.addColorStop(0, `rgba(${c},0)`);
        grad.addColorStop(0.5, `rgba(${c},${0.05 + rand() * 0.1})`);
        grad.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(x, 0, 4 + rand() * 10, h);
      }
      ctx.fillStyle = 'rgba(120,190,255,0.18)';
      for (let y = 0; y < h; y += 64) ctx.fillRect(0, y, w, 2);
    }
    // Edge lines
    ctx.fillStyle = edge;
    ctx.fillRect(8, 0, 5, h);
    ctx.fillRect(w - 13, 0, 5, h);
    // Dashed center line
    ctx.fillStyle = theme === 'neon' ? 'rgba(210,240,255,0.85)' : 'rgba(255,255,255,0.7)';
    ctx.fillRect(w / 2 - 3, 10, 6, 90);
    ctx.fillRect(w / 2 - 3, 150, 6, 90);
  });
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
  return makeCanvasTexture(128, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1b2140';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#11162d';
    for (let x = 0; x < w; x += 32) ctx.fillRect(x, 0, 3, h);
    const rand = seeded(4211 + accent);
    for (let y = 12; y < h - 12; y += 24) {
      for (let x = 12; x < w - 12; x += 24) {
        const lit = rand();
        ctx.fillStyle = lit > 0.48 ? c : lit > 0.25 ? '#ff62e0' : '#10152c';
        ctx.globalAlpha = lit > 0.48 ? 0.8 + rand() * 0.2 : 0.45;
        ctx.fillRect(x, y, 14, 14);
      }
    }
    ctx.globalAlpha = 1;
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
  return makeCanvasTexture(128, 64, (ctx, w, h) => {
    for (let x = 0; x < w; x += 32) {
      ctx.fillStyle = (x / 32) % 2 === 0 ? '#ff5d5d' : '#fff8ec';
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
  const step = Math.max(8, Math.round(track.length / 155));
  const groups = { trunk: [], foliage: [], accent: [], buildings: [], rocks: [] };
  const near = { center: new THREE.Vector3(), tangent: new THREE.Vector3(), right: new THREE.Vector3(), lateral: 0, s: 0, index: 0 };

  for (let i = 0; i < track.count; i += step) {
    const p = track.points[i];
    const r = track.rights[i];
    const tangent = track.tangents[i];
    const roadYaw = groundPlaneYaw(tangent);
    for (const side of [-1, 1]) {
      if (rand() < 0.2) continue;
      const dist = half + (def.theme === 'neon' ? 26 : 18) + rand() * 34;
      const x = p.x + r.x * side * dist;
      const z = p.z + r.z * side * dist;
      track.nearest(new THREE.Vector3(x, p.y, z), 0, near, true);
      if (Math.abs(near.lateral) < half + 15) continue;
      const y = def.theme === 'frost' ? Math.max(-0.5, p.y - 1.2 - rand() * 2.5) : -0.3;
      const yaw = rand() * Math.PI * 2;
      const scale = 0.8 + rand() * 0.7;
      const item = { x, y, z, yaw, sx: scale, sy: scale, sz: scale };
      const faceYaw = groundPlaneYaw(new THREE.Vector3(
        near.center.x - x, 0, near.center.z - z,
      ).normalize());

      if (def.theme === 'sunshine') {
        const pick = rand();
        if (pick < 0.44) {
          const trunkGrow = 1.5 + rand() * 0.4;
          groups.trunk.push({ ...item, sy: scale * trunkGrow, rz: (rand() - 0.5) * 0.12 });
          groups.foliage.push({ ...item, y: y + 9.3 * scale * trunkGrow, sy: scale * (0.9 + rand() * 0.35) });
          groups.accent.push({ ...item, y: y + 8.6 * scale * trunkGrow, sy: scale * 0.8 });
        } else if (pick < 0.68) {
          groups.umbrellas = groups.umbrellas || [];
          groups.umbrellas.push({ ...item, y: y + 0.15, sy: scale * (1.1 + rand() * 0.3), yaw: faceYaw });
          groups.chairs = groups.chairs || [];
          groups.chairs.push({
            ...item, x: x + r.x * side * -3.2, z: z + r.z * side * -3.2,
            y: y + 0.1, yaw: faceYaw + (rand() - 0.5) * 0.4, sy: scale,
          });
        } else if (pick < 0.80) {
          // Coastal rock cluster
          groups.rocks.push({ ...item, sx: scale * 2.4, sy: scale * 1.3, sz: scale * 2.0 });
          groups.accent.push({ ...item, y: y + 0.5, sx: scale * 0.9, sy: scale * 0.8, sz: scale * 0.9 });
        } else if (pick < 0.91) {
          // Flowering bush + beach flag
          groups.foliage.push({ ...item, y: y + 0.9 * scale, sx: scale * 1.4, sy: scale * 1.0, sz: scale * 1.4 });
          groups.bushes = groups.bushes || [];
          groups.bushes.push({ ...item, y: y + 1.4 * scale, sx: scale * 1.2, sy: scale * 1.0, sz: scale * 1.2 });
        } else {
          // Lifeguard hut on stilts
          groups.huts = groups.huts || [];
          groups.huts.push({ ...item, y: y + 0.1, yaw: faceYaw, sx: scale * 1.2, sy: scale * 1.2, sz: scale * 1.2 });
        }
      } else if (def.theme === 'neon') {
        // Mix of varied tower archetypes, signage and street-level details.
        const h = 10 + rand() * 42;
        const w = 6 + rand() * 7;
        const d = 6 + rand() * 7;
        const variant = Math.floor(rand() * 4);
        const colorIdx = Math.floor(rand() * 3);
        const key = `tower${colorIdx}`;
        groups[key] = groups[key] || [];
        groups[key].push({ x, y: y + h / 2, z, yaw, sx: w, sy: h, sz: d });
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
        if (pick < 0.62) {
          groups.trunk.push({ ...item, sy: scale * 0.9 });
          groups.foliage.push({ ...item, y: y + 3.6 * scale });
          groups.accent.push({ ...item, y: y + 5.5 * scale, sx: scale * 0.72, sy: scale * 0.7, sz: scale * 0.72 });
        } else if (pick < 0.84) {
          groups.rocks.push({ ...item, sx: scale * 2.1, sy: scale * 1.4, sz: scale * 1.8 });
        } else {
          // Glacial ice crystals
          groups.crystals = groups.crystals || [];
          groups.crystals.push({ ...item, y: y + 2.2 * scale, sx: scale * 1.3, sy: scale * 3.4, sz: scale * 1.3 });
        }
      }
    }
  }

  // A few signature landmarks that make each map memorable.
  if (def.theme === 'sunshine') {
    const p = track.points[Math.floor(track.count * 0.34)];
    const r = track.rights[Math.floor(track.count * 0.34)];
    groups.landmark = [{
      x: p.x + r.x * (half + 36), y: -0.3, z: p.z + r.z * (half + 36),
      yaw: 0, sx: 1, sy: 1, sz: 1,
    }];
    const p2 = track.points[Math.floor(track.count * 0.72)];
    const r2 = track.rights[Math.floor(track.count * 0.72)];
    groups.landmark.push({
      x: p2.x - r2.x * (half + 40), y: -0.3, z: p2.z - r2.z * (half + 40),
      yaw: 0.6, sx: 0.85, sy: 0.85, sz: 0.85,
    });
  } else if (def.theme === 'neon') {
    const p = track.points[Math.floor(track.count * 0.25)];
    const r = track.rights[Math.floor(track.count * 0.25)];
    groups.landmark = [{
      x: p.x + r.x * (half + 34), y: -0.3, z: p.z + r.z * (half + 34),
      yaw: groundPlaneYaw(track.tangents[Math.floor(track.count * 0.25)]),
      sx: 1.4, sy: 1.6, sz: 1.4,
    }];
  }
  return groups;
}

function placeScenery(scene, track, def) {
  const groups = computeScenery(track, def);
  if (def.theme === 'sunshine') {
    const trunkMat = createMaterial(MaterialPreset.WOOD, { color: 0x9d6a3e });
    const leafMat = createMaterial(MaterialPreset.GRASS, { color: 0x2fa955, side: THREE.DoubleSide });
    const coconutMat = createMaterial(MaterialPreset.WOOD, { color: 0x6b4226 });
    const umbrellaMat = new THREE.MeshStandardMaterial({ map: umbrellaTexture(), side: THREE.DoubleSide, roughness: 0.65 });
    const poleMat = createMaterial(MaterialPreset.PLASTIC, { color: 0xfff6e8 });
    const chairMat = createMaterial(MaterialPreset.PLASTIC, { color: 0x3bc9ff });
    const rockMat = createMaterial(MaterialPreset.STONE, { color: 0xb9b2a1 });
    const bushMat = createMaterial(MaterialPreset.GRASS, { color: 0xff77a8 });
    const hutMat = createMaterial(MaterialPreset.WOOD, { color: 0xf6e3bd });
    const roofMat = createMaterial(MaterialPreset.PLASTIC, { color: 0xe84545 });

    const palmTrunk = composeGeo([
      { geo: new THREE.CylinderGeometry(0.22, 0.42, 6, 7), y: 3, rz: -0.09 },
      { geo: new THREE.CylinderGeometry(0.18, 0.24, 4, 7), y: 7.6, x: 0.46, rz: -0.16 },
    ]);
    const palmCrown = composeGeo([
      ...Array.from({ length: 7 }, (_, i) => ({
        geo: new THREE.ConeGeometry(0.95, 6.2, 4),
        y: -0.15,
        ry: (i / 7) * Math.PI * 2,
        rz: Math.PI / 2 - 0.38,
        x: Math.cos((i / 7) * Math.PI * 2) * 2.4,
        z: Math.sin((i / 7) * Math.PI * 2) * 2.4,
      })),
    ]);
    addInstanced(scene, palmTrunk, trunkMat, groups.trunk, true);
    addInstanced(scene, palmCrown, leafMat, groups.foliage, true);
    addInstanced(scene, new THREE.SphereGeometry(0.35, 6, 5), coconutMat, groups.accent);
    // Umbrella: striped canopy + pole
    addInstanced(scene, composeGeo([
      { geo: new THREE.ConeGeometry(2.9, 1.25, 12), y: 3.2 },
      { geo: new THREE.CylinderGeometry(0.1, 0.1, 3.2, 6), y: 1.6 },
    ]), umbrellaMat, groups.umbrellas);
    addInstanced(scene, composeGeo([
      { geo: new THREE.BoxGeometry(0.9, 0.14, 2.0), y: 0.5, rx: -0.25 },
      { geo: new THREE.BoxGeometry(0.12, 0.5, 1.8), x: -0.35, y: 0.25 },
      { geo: new THREE.BoxGeometry(0.12, 0.5, 1.8), x: 0.35, y: 0.25 },
    ]), chairMat, groups.chairs);
    addInstanced(scene, new THREE.DodecahedronGeometry(1, 0), rockMat, groups.rocks, true);
    addInstanced(scene, new THREE.SphereGeometry(1.1, 8, 6), bushMat, groups.bushes);
    addInstanced(scene, composeGeo([
      { geo: new THREE.BoxGeometry(4.2, 2.8, 3.6), y: 4.1 },
      { geo: new THREE.ConeGeometry(3.4, 1.5, 4), y: 6.25, ry: Math.PI / 4 },
      { geo: new THREE.BoxGeometry(0.3, 2.8, 0.3), x: -1.7, y: 1.4 },
      { geo: new THREE.BoxGeometry(0.3, 2.8, 0.3), x: 1.7, y: 1.4 },
      { geo: new THREE.BoxGeometry(0.3, 2.8, 0.3), z: -1.5, y: 1.4 },
      { geo: new THREE.BoxGeometry(0.3, 2.8, 0.3), z: 1.5, y: 1.4 },
    ]), hutMat, groups.huts, true);
    // Two striped coastal lighthouses
    if (groups.landmark) {
      const lhMat = new THREE.MeshStandardMaterial({ map: umbrellaTexture(), roughness: 0.6 });
      const lanternMat = createMaterial(MaterialPreset.EMISSIVE, { color: 0xffe680, emissive: 0xffd166, emissiveIntensity: 2 });
      const lhGeo = composeGeo([
        { geo: new THREE.CylinderGeometry(1.5, 2.8, 22, 12), y: 11 },
        { geo: new THREE.CylinderGeometry(2.2, 2.2, 0.7, 12), y: 22.2 },
        { geo: new THREE.CylinderGeometry(1.35, 1.35, 2.6, 10), y: 23.8 },
        { geo: new THREE.ConeGeometry(2.1, 2.2, 10), y: 26.2 },
      ]);
      addInstanced(scene, lhGeo, lhMat, groups.landmark, true);
      addInstanced(scene, new THREE.CylinderGeometry(1.2, 1.2, 2.2, 10), lanternMat,
        groups.landmark.map((t) => ({ ...t, y: t.y + 23.8 * t.sy })));
    }
  } else if (def.theme === 'neon') {
    const accents = [0x36f0ff, 0xff4fb8, 0xffc857];
    const winMats = accents.map((c) => {
      const tex = windowTexture(c);
      return new THREE.MeshStandardMaterial({
        map: tex, emissiveMap: tex,
        emissive: 0xffffff, emissiveIntensity: 0.95, roughness: 0.55, metalness: 0.25,
      });
    });
    for (let i = 0; i < 3; i += 1) {
      addInstanced(scene, new THREE.BoxGeometry(1, 1, 1), winMats[i], groups[`tower${i}`]);
    }
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x2b3560, roughness: 0.4, metalness: 0.5 });
    const spireMat = createMaterial(MaterialPreset.EMISSIVE, { color: 0xff4fb8, emissive: 0xff4fb8, emissiveIntensity: 2.2 });
    const stripMat = createMaterial(MaterialPreset.EMISSIVE, { color: 0x36f0ff, emissive: 0x36f0ff, emissiveIntensity: 1.8 });
    addInstanced(scene, new THREE.BoxGeometry(1, 1, 1), roofMat, groups.roof);
    addInstanced(scene, new THREE.CylinderGeometry(0.3, 0.6, 1, 6), spireMat, groups.spire);
    addInstanced(scene, new THREE.CylinderGeometry(0.5, 0.5, 1, 12), winMats[0], groups.round);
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
        map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 1.35, roughness: 0.4,
      });
      const subset = (groups.sign || []).filter((_, idx) => idx % signLabels.length === i)
        .concat((groups.billboard || []).filter((_, idx) => idx % signLabels.length === i));
      addInstanced(scene, new THREE.BoxGeometry(1, 1, 1), mat, subset);
    });
    // Giant holographic tower landmark
    if (groups.landmark) {
      const tex = signTexture('TURBO CUP', '#170b3a', '#36f0ff');
      const mat = new THREE.MeshStandardMaterial({
        map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 1.8,
      });
      addInstanced(scene, composeGeo([
        { geo: new THREE.CylinderGeometry(4.5, 6.5, 38, 10), y: 19 },
        { geo: new THREE.BoxGeometry(13, 6, 1), y: 39 },
        { geo: new THREE.ConeGeometry(1, 10, 6), y: 47 },
      ]), winMats[1], groups.landmark);
      addInstanced(scene, new THREE.BoxGeometry(12, 4.5, 1.2), mat,
        groups.landmark.map((t) => ({ ...t, y: t.y + 39 * t.sy })));
    }
  } else {
    const trunkMat = createMaterial(MaterialPreset.WOOD, { color: 0x5a4030 });
    const pineMat = createMaterial(MaterialPreset.GRASS, { color: 0x1f6b57 });
    const snowMat = createMaterial(MaterialPreset.SAND, { color: 0xf4fbff });
    const rockMat = createMaterial(MaterialPreset.STONE, { color: 0x7f92a6 });
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x8ce8ff, emissive: 0x2e9fd6, emissiveIntensity: 0.45,
      roughness: 0.14, metalness: 0.1, transparent: true, opacity: 0.85,
    });
    addInstanced(scene, new THREE.CylinderGeometry(0.32, 0.5, 4, 6), trunkMat, groups.trunk, true);
    addInstanced(scene, new THREE.ConeGeometry(2.7, 7, 7), pineMat, groups.foliage, true);
    addInstanced(scene, new THREE.ConeGeometry(1.9, 2.4, 7), snowMat, groups.accent, true);
    addInstanced(scene, new THREE.DodecahedronGeometry(1, 0), rockMat, groups.rocks, true);
    addInstanced(scene, new THREE.OctahedronGeometry(1.4, 0), crystalMat, groups.crystals);
  }
}

/** Close-to-road props: street lamps and ice warning posts (outside the barrier, never on the road). */
function placeRoadsideProps(scene, track, def) {
  const half = track.width / 2;
  const dist = half + 3.2;
  const step = Math.max(16, Math.round(track.length / 75));
  const lamps = [];
  const iceSigns = [];
  for (let i = 0; i < track.count; i += step) {
    const p = track.points[i];
    const r = track.rights[i];
    const side = (i / step) % 2 === 0 ? -1 : 1;
    lamps.push({
      x: p.x + r.x * side * dist, y: p.y, z: p.z + r.z * side * dist,
      yaw: groundPlaneYaw(track.tangents[i]),
      sx: 1, sy: 1, sz: 1,
    });
  }
  if (def.iceZones.length) {
    const iceTex = signTexture('ICE', '#0d3c6e', '#9be7ff');
    for (const [a] of def.iceZones) {
      const s = a * track.length;
      const frame = track.sampleAt(s);
      for (const side of [-1, 1]) {
        iceSigns.push({
          x: frame.center.x + frame.right.x * side * dist,
          y: frame.center.y, z: frame.center.z + frame.right.z * side * dist,
          yaw: groundPlaneYaw(frame.tangent), sx: 1, sy: 1, sz: 1,
        });
      }
    }
    const iceSignMat = new THREE.MeshStandardMaterial({
      map: iceTex, emissiveMap: iceTex, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.4,
    });
    addInstanced(scene, composeGeo([
      { geo: new THREE.BoxGeometry(2.6, 1.1, 0.2), y: 3.1 },
      { geo: new THREE.CylinderGeometry(0.1, 0.1, 3.1, 6), y: 1.55 },
    ]), iceSignMat, iceSigns);
  }
  if (def.theme === 'neon') {
    const poleMat = createMaterial(MaterialPreset.GUNMETAL, { color: 0x2b3355 });
    const bulbMat = createMaterial(MaterialPreset.EMISSIVE, {
      color: 0x36d8ff, emissive: 0x36d8ff, emissiveIntensity: 0.95,
    });
    const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 7.2, 6).translate(0, 3.6, 0);
    const bulbGeo = new THREE.BoxGeometry(0.35, 0.22, 2.2).translate(0, 7.2, 0.9);
    addInstanced(scene, poleGeo, poleMat, lamps);
    addInstanced(scene, bulbGeo, bulbMat, lamps);
  }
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
  const pillarGeo = new THREE.CylinderGeometry(0.24, 0.3, height, 8);
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(pillarGeo, pillarMat);
    pillar.position.copy(center).addScaledVector(right, side * half);
    pillar.position.y = height / 2;
    pillar.castShadow = true;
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
      map: bannerTex, roughness: 0.6,
      emissive: 0xffffff, emissiveMap: bannerTex, emissiveIntensity: 0.25,
    }),
  );
  banner.position.copy(center).setY(height - (big ? 0.7 : 0.45));
  banner.rotation.y = yaw;
  group.add(banner);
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
  scene.add(createSunLight({ ...def.sun, radius: Math.max(180, maxR + 60), mapSize: 1024 }));
  scene.add(createFillLight(def.fill));

  // Shared miter-limited offsets: road edge, curb, barrier and skirt are perfectly aligned.
  const off = {
    negHalf: offsetPositions(track, -half),
    half: offsetPositions(track, half),
    negCurb: offsetPositions(track, -half - curbW),
    curb: offsetPositions(track, half + curbW),
  };

  // Ground + sea (sea sits just above ground so it is actually visible).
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

  if (def.sea) {
    const sea = new THREE.Mesh(
      new THREE.CircleGeometry(maxR + 440, 56),
      new THREE.MeshStandardMaterial({ color: 0x159bd0, roughness: 0.22, metalness: 0.15 }),
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(midX, -0.45, midZ);
    scene.add(sea);
  }

  // Road + curbs + barriers + under-road skirt
  const roadTex = roadTexture(def.theme, def.edgeGlow, def.roadColor);
  const emissiveTex = roadEmissiveTexture(def.theme, def.edgeGlow);
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTex,
    emissiveMap: emissiveTex,
    emissive: emissiveTex ? 0xffffff : 0x000000,
    emissiveIntensity: emissiveTex ? 1.05 : 0,
    roughness: def.theme === 'neon' ? 0.34 : def.theme === 'frost' ? 0.62 : 0.82,
    metalness: def.theme === 'neon' ? 0.22 : 0.02,
  });
  const road = new THREE.Mesh(ribbonGeometry(track, off.negHalf, off.half, 0.06, 10), roadMat);
  road.receiveShadow = true;
  scene.add(road);

  const curbTex = curbTexture(def.curbA, def.curbB);
  const curbMat = new THREE.MeshStandardMaterial({
    map: curbTex, roughness: 0.65,
    emissive: def.theme === 'neon' ? def.curbB : 0x000000,
    emissiveIntensity: def.theme === 'neon' ? 0.35 : 0,
  });
  scene.add(new THREE.Mesh(ribbonGeometry(track, off.negCurb, off.negHalf, 0.08, 4), curbMat));
  scene.add(new THREE.Mesh(ribbonGeometry(track, off.half, off.curb, 0.08, 4), curbMat));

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

  function update(dt, time) {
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

  return { update, itemBoxes, boostPads, sky };
}
