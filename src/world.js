import * as THREE from '../vendor/three.module.min.js';
import {
  MaterialPreset, createMaterial, createRoundedBox, createSunLight,
  createFillLight, createSkyGradient, createDistantRange, createCloudLayer,
} from '../vendor/VisualKit.js';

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

function roadTexture(theme, edgeGlow) {
  const edge = '#' + new THREE.Color(edgeGlow).getHexString();
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = theme === 'neon' ? '#1b2030' : theme === 'frost' ? '#3c4756' : '#383e47';
    ctx.fillRect(0, 0, w, h);
    const rand = seeded(theme.length * 977 + 13);
    for (let i = 0; i < 900; i += 1) {
      const v = Math.floor(150 + rand() * 65);
      ctx.fillStyle = `rgba(${v},${v},${v},${0.06 + rand() * 0.08})`;
      ctx.fillRect(rand() * w, rand() * h, 2, 2);
    }
    // Edge lines
    ctx.fillStyle = edge;
    ctx.fillRect(8, 0, 5, h);
    ctx.fillRect(w - 13, 0, 5, h);
    // Dashed center line
    ctx.fillStyle = theme === 'neon' ? 'rgba(120,160,255,0.55)' : 'rgba(255,255,255,0.65)';
    ctx.fillRect(w / 2 - 3, 10, 6, 90);
    ctx.fillRect(w / 2 - 3, 150, 6, 90);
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
    ctx.fillStyle = '#0d1023';
    ctx.fillRect(0, 0, w, h);
    const rand = seeded(4211);
    for (let y = 12; y < h - 12; y += 24) {
      for (let x = 12; x < w - 12; x += 24) {
        const lit = rand();
        ctx.fillStyle = lit > 0.52 ? c : lit > 0.28 ? '#ff4fd8' : '#161b36';
        ctx.globalAlpha = lit > 0.52 ? 0.75 + rand() * 0.25 : 0.4;
        ctx.fillRect(x, y, 14, 14);
      }
    }
    ctx.globalAlpha = 1;
  });
}

function ribbonGeometry(track, innerOffset, outerOffset, yOffset = 0.04, uvScale = 10) {
  const { count, points, rights, cum } = track;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= count; i += 1) {
    const k = i % count;
    const p = points[k];
    const r = rights[k];
    const a = innerOffset;
    const b = outerOffset;
    positions.push(
      p.x + r.x * a, p.y + yOffset, p.z + r.z * a,
      p.x + r.x * b, p.y + yOffset, p.z + r.z * b,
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

function barrierGeometry(track, side, halfWidth, height = 1.15) {
  const { count, points, rights, cum } = track;
  const lat = side * (halfWidth + 1.25);
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= count; i += 1) {
    const k = i % count;
    const p = points[k];
    const r = rights[k];
    const x = p.x + r.x * lat;
    const z = p.z + r.z * lat;
    positions.push(x, p.y + 0.05, z, x, p.y + height, z);
    const v = (i === count ? cum[count] : cum[k]) / 6;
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
    dummy.rotation.set(0, t.yaw || 0, 0);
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
  const step = Math.max(8, Math.round(track.length / 110));
  const groups = {
    trunk: [], foliage: [], accent: [], buildings: [], rocks: [],
  };
  const near = { center: new THREE.Vector3(), tangent: new THREE.Vector3(), right: new THREE.Vector3(), lateral: 0, s: 0, index: 0 };

  for (let i = 0; i < track.count; i += step) {
    const p = track.points[i];
    const r = track.rights[i];
    for (const side of [-1, 1]) {
      if (rand() < 0.24) continue;
      const dist = half + 18 + rand() * 28;
      const x = p.x + r.x * side * dist;
      const z = p.z + r.z * side * dist;
      track.nearest(new THREE.Vector3(x, p.y, z), 0, near, true);
      if (Math.abs(near.lateral) < half + 15) continue;
      const y = def.theme === 'frost' ? Math.max(-0.5, p.y - 1.2 - rand() * 2.5) : -0.2;
      const yaw = rand() * Math.PI * 2;
      const scale = 0.75 + rand() * 0.7;
      const item = { x, y, z, yaw, sx: scale, sy: scale, sz: scale };
      if (def.theme === 'sunshine') {
        if (rand() < 0.68) {
          groups.trunk.push({ ...item, sy: scale * (1.2 + rand() * 0.5) });
          groups.foliage.push({ ...item, y: y + 4.6 * scale });
        } else {
          groups.trunk.push({ ...item, y: y + 1.5 * scale, sy: scale * 1.1 });
          groups.accent.push({ ...item, y: y + 2.4 * scale, sx: scale * 1.25, sz: scale * 1.25 });
        }
      } else if (def.theme === 'neon') {
        const h = 8 + rand() * 26;
        groups.buildings.push({
          x, y: y + h / 2, z, yaw,
          sx: 5 + rand() * 5, sy: h, sz: 5 + rand() * 5,
        });
        if (rand() < 0.6) {
          groups.accent.push({ x: x + r.x * side * -3.5, y: y + 3.4, z: z + r.z * side * -3.5, yaw, sx: 0.25, sy: 6.8, sz: 0.25 });
        }
      } else {
        if (rand() < 0.72) {
          groups.trunk.push({ ...item, sy: scale * 0.9 });
          groups.foliage.push({ ...item, y: y + 3.6 * scale });
          groups.accent.push({ ...item, y: y + 5.5 * scale, sx: scale * 0.72, sy: scale * 0.7, sz: scale * 0.72 });
        } else {
          groups.rocks.push({ ...item, sx: scale * 2.1, sy: scale * 1.4, sz: scale * 1.8 });
        }
      }
    }
  }

  return groups;
}

function placeScenery(scene, track, def) {
  const groups = computeScenery(track, def);
  if (def.theme === 'sunshine') {
    const trunkMat = createMaterial(MaterialPreset.WOOD, { color: 0xa06a3c });
    const leafMat = createMaterial(MaterialPreset.GRASS, { color: 0x2ea84f, side: THREE.DoubleSide });
    const umbrellaMat = createMaterial(MaterialPreset.PLASTIC, { color: 0xff6b6b, side: THREE.DoubleSide });
    addInstanced(scene, new THREE.CylinderGeometry(0.28, 0.45, 9, 6), trunkMat, groups.trunk, true);
    addInstanced(scene, new THREE.ConeGeometry(3.6, 2.6, 7), leafMat, groups.foliage, true);
    addInstanced(scene, new THREE.ConeGeometry(2.6, 1.0, 8), umbrellaMat, groups.accent, true);
  } else if (def.theme === 'neon') {
    const winTex = windowTexture(def.edgeGlow);
    const bldMat = new THREE.MeshStandardMaterial({ map: winTex, emissiveMap: winTex, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.7 });
    const neonMat = createMaterial(MaterialPreset.EMISSIVE, { color: 0xff2ea6, emissive: 0xff2ea6, emissiveIntensity: 1.8 });
    addInstanced(scene, new THREE.BoxGeometry(1, 1, 1), bldMat, groups.buildings);
    addInstanced(scene, new THREE.CylinderGeometry(0.5, 0.5, 1, 6), neonMat, groups.accent);
  } else {
    const trunkMat = createMaterial(MaterialPreset.WOOD, { color: 0x5a4030 });
    const pineMat = createMaterial(MaterialPreset.GRASS, { color: 0x1f6b57 });
    const snowMat = createMaterial(MaterialPreset.SAND, { color: 0xf4fbff });
    const rockMat = createMaterial(MaterialPreset.STONE, { color: 0x7f92a6 });
    addInstanced(scene, new THREE.CylinderGeometry(0.32, 0.5, 4, 6), trunkMat, groups.trunk, true);
    addInstanced(scene, new THREE.ConeGeometry(2.7, 7, 7), pineMat, groups.foliage, true);
    addInstanced(scene, new THREE.ConeGeometry(1.9, 2.4, 7), snowMat, groups.accent, true);
    addInstanced(scene, new THREE.DodecahedronGeometry(1, 0), rockMat, groups.rocks, true);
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

  scene.fog = new THREE.Fog(def.fog.color, def.fog.near, def.fog.far);
  const sky = createSkyGradient({ ...def.sky });
  cheapSkyShader(sky.material);
  scene.add(sky);
  scene.add(createDistantRange({
    radius: 420,
    height: def.theme === 'frost' ? 90 : 55,
    color: def.theme === 'neon' ? 0x241a48 : def.theme === 'frost' ? 0xc9e4f5 : 0x4aa87a,
    seed: def.id.length * 37,
  }));
  scene.add(createCloudLayer({ count: def.theme === 'neon' ? 4 : 8, color: def.theme === 'neon' ? 0x6a4fa8 : 0xffffff }));
  scene.add(createSunLight({ ...def.sun, radius: 180, mapSize: 1024 }));
  scene.add(createFillLight(def.fill));

  // Ground
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 1400),
    createMaterial(def.theme === 'frost' ? MaterialPreset.SAND : MaterialPreset.GRASS, {
      color: def.groundColor, roughness: 0.95,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(50, -0.6, 0);
  ground.receiveShadow = true;
  scene.add(ground);

  if (def.sea) {
    const sea = new THREE.Mesh(
      new THREE.CircleGeometry(680, 48),
      new THREE.MeshStandardMaterial({ color: 0x159bd0, roughness: 0.24, metalness: 0.12 }),
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(50, -1.2, 0);
    scene.add(sea);
  }

  // Road + curbs + barriers
  const roadTex = roadTexture(def.theme, def.edgeGlow);
  const road = new THREE.Mesh(
    ribbonGeometry(track, -half, half, 0.06, 10),
    new THREE.MeshStandardMaterial({
      map: roadTex, roughness: def.theme === 'neon' ? 0.42 : 0.82, metalness: def.theme === 'neon' ? 0.18 : 0.02,
    }),
  );
  road.receiveShadow = true;
  scene.add(road);

  const curbTex = curbTexture(def.curbA, def.curbB);
  const curbMat = new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.65 });
  scene.add(new THREE.Mesh(ribbonGeometry(track, -half - 1.25, -half, 0.08, 4), curbMat));
  scene.add(new THREE.Mesh(ribbonGeometry(track, half, half + 1.25, 0.08, 4), curbMat));

  const barrierMat = new THREE.MeshStandardMaterial({
    color: def.theme === 'neon' ? 0x2a1d4f : 0xe8edf2,
    emissive: def.theme === 'neon' ? def.edgeGlow : 0x000000,
    emissiveIntensity: def.theme === 'neon' ? 0.45 : 0,
    roughness: 0.55, side: THREE.DoubleSide,
  });
  scene.add(new THREE.Mesh(barrierGeometry(track, -1, half), barrierMat));
  scene.add(new THREE.Mesh(barrierGeometry(track, 1, half), barrierMat));

  // Ice patches (frost only)
  if (def.iceZones.length) {
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0x9fe4ff, transparent: true, opacity: 0.55, roughness: 0.08, metalness: 0.15,
    });
    for (const [a, b] of def.iceZones) {
      const start = Math.round(a * track.count);
      const end = Math.round(b * track.count);
      const pts = [];
      const idx = [];
      for (let i = start; i <= end; i += 2) {
        const k = i % track.count;
        const p = track.points[k];
        const r = track.rights[k];
        pts.push(
          p.x + r.x * (-half * 0.85), p.y + 0.085, p.z + r.z * (-half * 0.85),
          p.x + r.x * (half * 0.85), p.y + 0.085, p.z + r.z * (half * 0.85),
        );
      }
      const rows = Math.floor((end - start) / 2) + 1;
      for (let i = 0; i < rows - 1; i += 1) {
        const o = i * 2;
        idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      scene.add(new THREE.Mesh(geo, iceMat));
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

  // Snow / ambient particles
  let snow = null;
  if (def.theme === 'frost') {
    const rand = seeded(881);
    const count = 380;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      arr[i * 3] = -100 + rand() * 360;
      arr[i * 3 + 1] = rand() * 45;
      arr[i * 3 + 2] = -220 + rand() * 420;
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
        if (arr[i + 1] < 0) arr[i + 1] = 45;
      }
      snow.geometry.attributes.position.needsUpdate = true;
    }
  }

  return { update, itemBoxes, boostPads, sky };
}
