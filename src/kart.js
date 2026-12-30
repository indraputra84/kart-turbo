import * as THREE from '../vendor/three.module.min.js';
import {
  MaterialPreset, createMaterial, createRoundedBox, createContactShadow,
} from '../vendor/VisualKit.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { KARTS, DRIVERS } from './garage.js';

function numberTexture(number, bg, fg) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(7, 7, 114, 114);
  ctx.fillStyle = bg;
  ctx.fillRect(13, 13, 102, 102);
  ctx.fillStyle = fg;
  ctx.font = 'bold 82px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(number), 64, 70);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const rounded = (opts) => createRoundedBox({ segments: 2, ...opts });

function mergeStaticParts(group, exclude = new Set()) {
  const parts = [];
  group.traverse((o) => {
    if (o.isMesh && !exclude.has(o) && !o.material?.transparent) parts.push(o);
  });
  if (!parts.length) return;
  // Refresh ancestors too so nested parents (e.g. the driver's head group)
  // keep their exact transform when baked into the merged geometry.
  group.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const rel = new THREE.Matrix4();
  const byMaterial = new Map();
  for (const mesh of parts) {
    // Bake the transform relative to `group`, preserving nested parent transforms (e.g. head).
    rel.multiplyMatrices(inv, mesh.matrixWorld);
    const geo = mesh.geometry.clone().applyMatrix4(rel);
    if (!byMaterial.has(mesh.material)) byMaterial.set(mesh.material, []);
    byMaterial.get(mesh.material).push(geo);
  }
  for (const mesh of parts) mesh.parent.remove(mesh);
  for (const [material, geos] of byMaterial) {
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (merged) {
      const m = new THREE.Mesh(merged, material);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
  }
}

/** Release GPU resources when a kart is replaced in the garage or showcase. */
export function disposeKart(root) {
  const geos = new Set();
  const mats = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.geometry) geos.add(o.geometry);
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (m) mats.add(m);
  });
  for (const g of geos) g.dispose();
  for (const m of mats) {
    for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
    m.dispose();
  }
}

const STYLES = {
  classic: {
    bodyW: 1.65, bodyH: 0.44, bodyD: 2.95, bodyY: 0.52,
    noseW: 1.15, noseH: 0.32, noseD: 1.05, noseZ: 1.62, noseY: 0.49,
    podW: 0.42, podH: 0.36, podD: 1.85, podX: 0.94, podY: 0.5,
    stripeY: 0.75, stripeD: 2.45, stripeW: 0.28,
    frontBumperZ: 2.02, rearBumperZ: -1.66, bumperW: 2.15,
    wheelR: 0.44, wheelW: 0.36, wheelX: 1.03, frontZ: 1.18, rearZ: -1.16,
    wingW: 1.95, wingZ: -1.5, wingY: 1.32, strutH: 0.62, strutX: 0.58,
    seatY: 0.96, seatZ: -0.48, driverY: 0,
    exhaustX: 0.46, exhaustZ: -1.68, flameZ: -2.3,
  },
  formula: {
    bodyW: 1.2, bodyH: 0.34, bodyD: 3.25, bodyY: 0.45,
    noseW: 0.62, noseH: 0.22, noseD: 1.55, noseZ: 1.9, noseY: 0.42,
    podW: 0.26, podH: 0.3, podD: 1.5, podX: 0.72, podY: 0.46,
    stripeY: 0.63, stripeD: 2.7, stripeW: 0.18,
    frontBumperZ: 2.45, rearBumperZ: -1.78, bumperW: 1.65,
    wheelR: 0.4, wheelW: 0.32, wheelX: 0.93, frontZ: 1.36, rearZ: -1.24,
    wingW: 1.9, wingZ: -1.62, wingY: 1.28, strutH: 0.6, strutX: 0.5,
    seatY: 0.88, seatZ: -0.55, driverY: -0.06,
    exhaustX: 0.3, exhaustZ: -1.8, flameZ: -2.4,
  },
  buggy: {
    bodyW: 1.5, bodyH: 0.5, bodyD: 2.65, bodyY: 0.66,
    noseW: 1.0, noseH: 0.36, noseD: 0.85, noseZ: 1.5, noseY: 0.62,
    podW: 0.36, podH: 0.4, podD: 1.35, podX: 0.88, podY: 0.64,
    stripeY: 0.92, stripeD: 2.0, stripeW: 0.3,
    frontBumperZ: 1.9, rearBumperZ: -1.5, bumperW: 1.95,
    wheelR: 0.56, wheelW: 0.46, wheelX: 1.02, frontZ: 1.12, rearZ: -1.06,
    wingW: 1.65, wingZ: -1.38, wingY: 1.42, strutH: 0.52, strutX: 0.5,
    seatY: 1.08, seatZ: -0.42, driverY: 0.12,
    exhaustX: 0.42, exhaustZ: -1.52, flameZ: -2.15,
  },
  mini: {
    bodyW: 1.3, bodyH: 0.42, bodyD: 2.15, bodyY: 0.46,
    noseW: 0.9, noseH: 0.3, noseD: 0.7, noseZ: 1.18, noseY: 0.44,
    podW: 0.28, podH: 0.3, podD: 1.1, podX: 0.74, podY: 0.46,
    stripeY: 0.68, stripeD: 1.75, stripeW: 0.24,
    frontBumperZ: 1.55, rearBumperZ: -1.2, bumperW: 1.75,
    wheelR: 0.36, wheelW: 0.3, wheelX: 0.82, frontZ: 0.88, rearZ: -0.86,
    wingW: 1.45, wingZ: -1.1, wingY: 1.16, strutH: 0.5, strutX: 0.42,
    seatY: 0.88, seatZ: -0.32, driverY: -0.02,
    exhaustX: 0.34, exhaustZ: -1.24, flameZ: -1.8,
  },
  tank: {
    bodyW: 1.84, bodyH: 0.58, bodyD: 2.85, bodyY: 0.62,
    noseW: 1.28, noseH: 0.42, noseD: 0.85, noseZ: 1.55, noseY: 0.6,
    podW: 0.42, podH: 0.48, podD: 1.9, podX: 0.98, podY: 0.62,
    stripeY: 0.92, stripeD: 2.3, stripeW: 0.4,
    frontBumperZ: 1.98, rearBumperZ: -1.62, bumperW: 2.42,
    wheelR: 0.52, wheelW: 0.46, wheelX: 1.06, frontZ: 1.12, rearZ: -1.1,
    wingW: 2.1, wingZ: -1.48, wingY: 1.4, strutH: 0.56, strutX: 0.7,
    seatY: 1.08, seatZ: -0.45, driverY: 0.14,
    exhaustX: 0.56, exhaustZ: -1.64, flameZ: -2.25,
  },
  hover: {
    bodyW: 1.5, bodyH: 0.4, bodyD: 3.05, bodyY: 0.56,
    noseW: 0.88, noseH: 0.26, noseD: 1.25, noseZ: 1.75, noseY: 0.54,
    podW: 0.38, podH: 0.26, podD: 1.75, podX: 0.9, podY: 0.54,
    stripeY: 0.77, stripeD: 2.4, stripeW: 0.22,
    frontBumperZ: 2.18, rearBumperZ: -1.68, bumperW: 1.8,
    wheelR: 0.38, wheelW: 0.28, wheelX: 0.96, frontZ: 1.22, rearZ: -1.18,
    wingW: 1.7, wingZ: -1.5, wingY: 1.26, strutH: 0.56, strutX: 0.5,
    seatY: 0.98, seatZ: -0.48, driverY: 0.04,
    exhaustX: 0.42, exhaustZ: -1.7, flameZ: -2.35,
  },
};

function buildAnimalDriver(driver, suitMat, darkMat, accentMat, visorMat) {
  const group = new THREE.Group();
  const furMat = createMaterial(MaterialPreset.CLOTH, { color: driver.fur, roughness: 0.88 });
  const muzzleMat = createMaterial(MaterialPreset.CLOTH, { color: driver.muzzle, roughness: 0.9 });
  const innerMat = createMaterial(MaterialPreset.CLOTH, { color: driver.earInner, roughness: 0.9 });
  const eyeMat = createMaterial(MaterialPreset.GLASS, { color: 0x11131a, roughness: 0.12, metalness: 0.1, opacity: 0.92 });
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const noseMat = createMaterial(MaterialPreset.LEATHER, { color: 0x1b1d24 });

  const torso = rounded({ width: 0.68, height: 0.58, depth: 0.46, radius: 0.15, material: suitMat });
  torso.position.set(0, 1.16, -0.35);
  torso.rotation.x = -0.18;
  torso.castShadow = true;
  torso.receiveShadow = true;
  group.add(torso);

  // Racing suit chest stripe, harness straps and shoulder pads.
  const chestStripe = rounded({ width: 0.16, height: 0.5, depth: 0.03, radius: 0.015, material: accentMat });
  chestStripe.position.set(0, 1.18, -0.11);
  chestStripe.rotation.x = -0.18;
  group.add(chestStripe);
  for (const side of [-1, 1]) {
    const strap = rounded({ width: 0.065, height: 0.5, depth: 0.03, radius: 0.015, material: darkMat });
    strap.position.set(side * 0.17, 1.19, -0.12);
    strap.rotation.z = side * 0.16;
    strap.rotation.x = -0.18;
    group.add(strap);
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), suitMat);
    shoulder.scale.set(1.1, 0.8, 1.0);
    shoulder.position.set(side * 0.34, 1.36, -0.34);
    shoulder.castShadow = true;
    group.add(shoulder);
  }

  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.075, 10, 24), accentMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.set(0, 1.38, -0.3);
  scarf.castShadow = true;
  group.add(scarf);

  for (const side of [-1, 1]) {
    const arm = rounded({ width: 0.16, height: 0.16, depth: 0.55, radius: 0.06, material: suitMat });
    arm.position.set(side * 0.34, 1.14, 0.15);
    arm.rotation.y = side * -0.35;
    arm.castShadow = true;
    group.add(arm);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 8, 14), accentMat);
    cuff.position.set(side * 0.27, 1.13, 0.32);
    group.add(cuff);
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), furMat);
    paw.position.set(side * 0.27, 1.13, 0.38);
    paw.castShadow = true;
    group.add(paw);
  }

  const head = new THREE.Group();
  head.position.set(0, 1.64, -0.22);
  group.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.36, 24, 18), furMat);
  skull.castShadow = true;
  skull.receiveShadow = true;
  head.add(skull);

  const addEye = (x, y, z, size = 0.055) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(size, 16, 12), eyeMat);
    eye.position.set(x, y, z);
    head.add(eye);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(size * 0.34, 8, 8), shineMat);
    glint.position.set(x - size * 0.22, y + size * 0.28, z + size * 0.82);
    head.add(glint);
    const brow = rounded({ width: 0.1, height: 0.02, depth: 0.025, radius: 0.01, material: furMat });
    brow.position.set(x, y + size * 1.65, z - 0.02);
    brow.rotation.z = -Math.sign(x) * 0.18;
    head.add(brow);
  };
  const addMuzzle = (scale = [1.25, 0.8, 0.9], pos = [0, -0.1, 0.29]) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 14), muzzleMat);
    m.scale.set(...scale);
    m.position.set(...pos);
    m.castShadow = true;
    head.add(m);
  };
  const addNose = (y = -0.05, z = 0.43, r = 0.045) => {
    const n = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), noseMat);
    n.position.set(0, y, z);
    head.add(n);
  };
  const addPointEars = (width, height, spread, tilt, innerColor) => {
    for (const side of [-1, 1]) {
      const outer = new THREE.Mesh(new THREE.ConeGeometry(width, height, 14, 3), furMat);
      outer.position.set(side * spread, 0.28 + height * 0.42, -0.02);
      outer.rotation.z = side * -tilt;
      outer.rotation.y = Math.PI / 4;
      outer.castShadow = true;
      head.add(outer);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(width * 0.56, height * 0.66, 12, 2), innerColor);
      inner.position.set(side * spread, 0.28 + height * 0.4, 0.05);
      inner.rotation.z = side * -tilt;
      inner.rotation.y = Math.PI / 4;
      head.add(inner);
    }
  };

  switch (driver.id) {
    case 'cat':
      addPointEars(0.14, 0.3, 0.22, 0.18, innerMat);
      addMuzzle([1.2, 0.78, 0.9]);
      addNose();
      addEye(-0.14, 0.06, 0.315);
      addEye(0.14, 0.06, 0.315);
      for (const side of [-1, 1]) {
        for (const dy of [-0.03, 0.03]) {
          const whisker = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.012, 0.012), darkMat);
          whisker.position.set(side * 0.23, -0.1 + dy, 0.34);
          whisker.rotation.z = side * dy * 2;
          head.add(whisker);
        }
      }
      break;
    case 'fox':
      addPointEars(0.16, 0.42, 0.23, 0.24, innerMat);
      addMuzzle([0.9, 0.7, 1.5], [0, -0.11, 0.34]);
      addNose(-0.06, 0.5, 0.055);
      for (const side of [-1, 1]) {
        const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), muzzleMat);
        cheek.scale.set(1, 0.7, 0.6);
        cheek.position.set(side * 0.24, -0.11, 0.22);
        head.add(cheek);
      }
      addEye(-0.14, 0.07, 0.315);
      addEye(0.14, 0.07, 0.315);
      break;
    case 'bunny':
      for (const side of [-1, 1]) {
        const ear = rounded({ width: 0.17, height: 0.66, depth: 0.14, radius: 0.07, material: furMat });
        ear.position.set(side * 0.17, 0.6, -0.04);
        ear.rotation.z = side * -0.12;
        ear.castShadow = true;
        head.add(ear);
        const inner = rounded({ width: 0.09, height: 0.48, depth: 0.04, radius: 0.02, material: innerMat });
        inner.position.set(side * 0.17, 0.6, 0.045);
        inner.rotation.z = side * -0.12;
        head.add(inner);
      }
      addMuzzle([1.05, 0.75, 0.85], [0, -0.1, 0.3]);
      addNose(-0.06, 0.41, 0.04);
      addEye(-0.14, 0.07, 0.315, 0.06);
      addEye(0.14, 0.07, 0.315, 0.06);
      break;
    case 'panda':
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), innerMat);
        ear.position.set(side * 0.26, 0.28, -0.02);
        head.add(ear);
        const patch = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), innerMat);
        patch.scale.set(1.05, 1.35, 0.35);
        patch.position.set(side * 0.14, 0.05, 0.31);
        patch.rotation.z = side * 0.22;
        head.add(patch);
      }
      addMuzzle([1.15, 0.8, 0.85], [0, -0.12, 0.3]);
      addNose(-0.05, 0.42);
      addEye(-0.14, 0.06, 0.345);
      addEye(0.14, 0.06, 0.345);
      break;
    case 'frog': {
      for (const side of [-1, 1]) {
        const bulge = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), furMat);
        bulge.position.set(side * 0.19, 0.27, 0.16);
        head.add(bulge);
        const white = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), muzzleMat);
        white.position.set(side * 0.19, 0.28, 0.25);
        head.add(white);
        addEye(side * 0.19, 0.28, 0.33, 0.055);
        const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), innerMat);
        cheek.scale.set(1, 0.6, 0.5);
        cheek.position.set(side * 0.25, -0.08, 0.26);
        head.add(cheek);
      }
      const smile = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 6, 14, Math.PI), noseMat);
      smile.rotation.z = Math.PI;
      smile.position.set(0, -0.02, 0.34);
      head.add(smile);
      break;
    }
    case 'penguin': {
      const face = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), muzzleMat);
      face.scale.set(1.05, 1.1, 0.55);
      face.position.set(0, -0.04, 0.19);
      head.add(face);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.22, 4), innerMat);
      beak.rotation.x = Math.PI / 2;
      beak.rotation.y = Math.PI / 4;
      beak.position.set(0, -0.08, 0.4);
      head.add(beak);
      addEye(-0.13, 0.08, 0.32);
      addEye(0.13, 0.08, 0.32);
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 5), furMat);
      tuft.position.set(0, 0.4, -0.02);
      head.add(tuft);
      break;
    }
    default:
      addMuzzle();
      addNose();
      addEye(-0.14, 0.06, 0.315);
      addEye(0.14, 0.06, 0.315);
  }

  // Racing goggles resting on the forehead so the face stays visible.
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.355, 0.035, 10, 28), darkMat);
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.2;
  head.add(band);
  for (const side of [-1, 1]) {
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.018, 8, 18), darkMat);
    frame.position.set(side * 0.14, 0.22, 0.315);
    head.add(frame);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 18), visorMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(side * 0.14, 0.22, 0.31);
    head.add(lens);
    const buckle = rounded({ width: 0.045, height: 0.05, depth: 0.03, radius: 0.008, material: accentMat });
    buckle.position.set(side * 0.33, 0.2, 0.13);
    head.add(buckle);
  }

  // Tail (visible from the chase camera)
  if (driver.id === 'cat' || driver.id === 'fox') {
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.62, 14, 4), furMat);
    tail.rotation.x = -0.9;
    tail.position.set(0.15, 1.0, -0.9);
    tail.castShadow = true;
    group.add(tail);
    if (driver.id === 'fox') {
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10), muzzleMat);
      tip.position.set(0.15, 1.24, -1.15);
      group.add(tip);
    }
  } else if (driver.id === 'bunny' || driver.id === 'panda') {
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10),
      driver.id === 'panda' ? innerMat : muzzleMat);
    tail.position.set(0, 1.06, -0.78);
    group.add(tail);
  }

  return group;
}

export function createKart({ kart = KARTS[0], driver = DRIVERS[0], number = 1, isPlayer = false } = {}) {
  const spec = STYLES[kart.style] || STYLES.classic;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const paintMat = createMaterial(MaterialPreset.PAINTED_METAL, { color: kart.color });
  const trimMat = createMaterial(MaterialPreset.PAINTED_METAL, { color: kart.trim });
  const darkMat = createMaterial(MaterialPreset.GUNMETAL, { color: 0x1e2430 });
  const rubberMat = createMaterial(MaterialPreset.RUBBER, { color: 0x171a20 });
  const rimMat = createMaterial(MaterialPreset.METAL, { color: 0xd9e1ec });
  const seatMat = createMaterial(MaterialPreset.LEATHER, { color: 0x22242c });
  const suitMat = createMaterial(MaterialPreset.CLOTH, { color: driver.accent });
  const visorMat = createMaterial(MaterialPreset.GLASS, { color: 0x16c5e8, metalness: 0.2, roughness: 0.1, clearcoat: 1, opacity: 0.62 });
  const lampMat = createMaterial(MaterialPreset.EMISSIVE, { color: 0xfff5c0, emissive: 0xfff5c0, emissiveIntensity: 1.8 });
  const tailMat = createMaterial(MaterialPreset.EMISSIVE, { color: 0xff2b2b, emissive: 0xff2b2b, emissiveIntensity: 1.6 });
  const carbonMat = createMaterial(MaterialPreset.GUNMETAL, { color: 0x141922, roughness: 0.36, metalness: 0.65 });
  const chromeMat = createMaterial(MaterialPreset.METAL, { color: 0xeef4ff, roughness: 0.18 });
  const glowMat = new THREE.MeshBasicMaterial({ color: kart.trim, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x4dd2ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });

  const hex = '#' + new THREE.Color(kart.color).getHexString();
  const decalMat = new THREE.MeshStandardMaterial({ map: numberTexture(number, hex, '#ffffff'), roughness: 0.4 });

  // Main chassis
  const chassis = rounded({ width: spec.bodyW, height: spec.bodyH, depth: spec.bodyD, radius: 0.14, segments: 3, material: paintMat });
  chassis.position.set(0, spec.bodyY, 0);
  chassis.castShadow = true;
  body.add(chassis);

  // Tapered nose
  const nose = rounded({ width: spec.noseW, height: spec.noseH, depth: spec.noseD, radius: 0.1, segments: 3, material: paintMat });
  nose.position.set(0, spec.noseY, spec.noseZ);
  nose.castShadow = true;
  body.add(nose);

  const stripe = rounded({ width: spec.stripeW, height: 0.06, depth: spec.stripeD, radius: 0.03, material: trimMat });
  stripe.position.set(0, spec.stripeY, 0.45);
  body.add(stripe);

  const noseDecal = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.55), decalMat);
  noseDecal.rotation.x = -Math.PI / 2;
  noseDecal.position.set(0, spec.noseY + spec.noseH / 2 + 0.01, spec.noseZ);
  body.add(noseDecal);

  // Side pods
  for (const side of [-1, 1]) {
    const pod = rounded({ width: spec.podW, height: spec.podH, depth: spec.podD, radius: 0.09, material: paintMat });
    pod.position.set(side * spec.podX, spec.podY, -0.05);
    pod.castShadow = true;
    body.add(pod);
    const podStripe = rounded({ width: spec.podW + 0.02, height: 0.07, depth: spec.podD * 0.8, radius: 0.02, material: trimMat });
    podStripe.position.set(side * spec.podX, spec.podY + spec.podH / 2 + 0.02, -0.05);
    body.add(podStripe);
    const sideDecal = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.44), decalMat);
    sideDecal.rotation.y = side * Math.PI / 2;
    sideDecal.position.set(side * (spec.podX + spec.podW / 2 + 0.01), spec.podY, 0.1);
    body.add(sideDecal);
  }

  // Bumpers + lamps
  const frontBumper = rounded({ width: spec.bumperW, height: 0.22, depth: 0.28, radius: 0.06, material: darkMat });
  frontBumper.position.set(0, 0.38, spec.frontBumperZ);
  body.add(frontBumper);
  const rearBumper = rounded({ width: spec.bumperW * 0.92, height: 0.22, depth: 0.28, radius: 0.06, material: darkMat });
  rearBumper.position.set(0, 0.38, spec.rearBumperZ);
  body.add(rearBumper);

  for (const side of [-1, 1]) {
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.03, 10, 20), chromeMat);
    bezel.position.set(side * Math.min(0.58, spec.bodyW * 0.36), spec.bodyY + 0.08, spec.frontBumperZ + 0.06);
    body.add(bezel);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 14), lampMat);
    lamp.position.set(side * Math.min(0.58, spec.bodyW * 0.36), spec.bodyY + 0.08, spec.frontBumperZ);
    body.add(lamp);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.06), tailMat);
    tail.position.set(side * Math.min(0.52, spec.bodyW * 0.34), spec.bodyY + 0.14, spec.rearBumperZ - 0.13);
    body.add(tail);
    // Aerodynamic side skirts and wheel-arch flares.
    const skirt = rounded({ width: 0.12, height: 0.12, depth: spec.bodyD * 0.68, radius: 0.04, material: carbonMat });
    skirt.position.set(side * (spec.bodyW * 0.5 + 0.06), 0.32, -0.05);
    body.add(skirt);
    for (const z of [spec.frontZ, spec.rearZ]) {
      const flare = new THREE.Mesh(new THREE.TorusGeometry(spec.wheelR + 0.07, 0.065, 8, 20, Math.PI), paintMat);
      flare.rotation.y = Math.PI / 2;
      flare.position.set(side * (spec.wheelX - 0.02), spec.wheelR, z);
      body.add(flare);
    }
    // Wing mirrors on stalks.
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.28, 8), carbonMat);
    stalk.position.set(side * (spec.bodyW * 0.55), spec.bodyY + 0.32, 0.62);
    stalk.rotation.z = side * -0.7;
    body.add(stalk);
    const mirror = rounded({ width: 0.2, height: 0.11, depth: 0.07, radius: 0.03, material: chromeMat });
    mirror.position.set(side * (spec.bodyW * 0.55 + 0.16), spec.bodyY + 0.42, 0.62);
    body.add(mirror);
  }
  // Front splitter, radiator grille and rear diffuser fins.
  const splitter = rounded({ width: spec.bumperW * 0.94, height: 0.06, depth: 0.42, radius: 0.02, material: carbonMat });
  splitter.position.set(0, 0.25, spec.frontBumperZ + 0.14);
  body.add(splitter);
  const grille = rounded({ width: spec.noseW * 0.52, height: 0.16, depth: 0.06, radius: 0.02, material: darkMat });
  grille.position.set(0, spec.noseY - 0.02, spec.noseZ + spec.noseD * 0.5 + 0.01);
  body.add(grille);
  for (const x of [-0.45, -0.15, 0.15, 0.45]) {
    const fin = rounded({ width: 0.045, height: 0.2, depth: 0.36, radius: 0.01, material: carbonMat });
    fin.position.set(x, 0.28, spec.rearBumperZ - 0.12);
    body.add(fin);
  }
  // Cockpit dashboard and roll hoop behind the driver.
  const dash = rounded({ width: 0.7, height: 0.18, depth: 0.22, radius: 0.05, material: darkMat });
  dash.position.set(0, spec.seatY + 0.18, 0.56);
  body.add(dash);
  const rollHoop = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 10, 24, Math.PI), darkMat);
  rollHoop.position.set(0, spec.seatY + 0.48, spec.seatZ - 0.36);
  rollHoop.castShadow = true;
  body.add(rollHoop);

  // Style-specific silhouettes
  if (kart.style === 'formula') {
    const frontWing = rounded({ width: 2.0, height: 0.08, depth: 0.36, radius: 0.03, material: trimMat });
    frontWing.position.set(0, 0.28, 2.48);
    body.add(frontWing);
    const fin = rounded({ width: 0.09, height: 0.52, depth: 1.15, radius: 0.03, material: trimMat });
    fin.position.set(0, 1.0, -0.95);
    body.add(fin);
    for (const side of [-1, 1]) {
      const intake = rounded({ width: 0.16, height: 0.28, depth: 0.7, radius: 0.05, material: darkMat });
      intake.position.set(side * 0.66, 0.62, -0.4);
      body.add(intake);
    }
  } else if (kart.style === 'buggy') {
    for (const side of [-1, 1]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.15, 8), darkMat);
      bar.position.set(side * 0.56, 1.45, -0.62);
      bar.rotation.x = 0.5;
      body.add(bar);
    }
    const rollbar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.2, 8), darkMat);
    rollbar.rotation.z = Math.PI / 2;
    rollbar.position.set(0, 1.72, -0.9);
    body.add(rollbar);
    const bullbar = rounded({ width: 1.75, height: 0.12, depth: 0.12, radius: 0.04, material: trimMat });
    bullbar.position.set(0, 0.72, 1.92);
    body.add(bullbar);
    const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12), rubberMat);
    spare.rotation.x = Math.PI / 2;
    spare.position.set(0, 1.1, -1.45);
    body.add(spare);
  } else if (kart.style === 'mini') {
    for (const side of [-1, 1]) {
      const fin = rounded({ width: 0.1, height: 0.26, depth: 0.9, radius: 0.04, material: trimMat });
      fin.position.set(side * 0.85, 0.72, -0.5);
      fin.rotation.z = side * -0.4;
      body.add(fin);
    }
    const spoiler = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.06, 6, 14, Math.PI), trimMat);
    spoiler.position.set(0, 1.02, -1.12);
    body.add(spoiler);
  } else if (kart.style === 'tank') {
    const plow = rounded({ width: 2.25, height: 0.42, depth: 0.32, radius: 0.06, material: trimMat });
    plow.position.set(0, 0.48, 2.02);
    plow.rotation.x = -0.35;
    body.add(plow);
    for (const side of [-1, 1]) {
      const armor = rounded({ width: 0.18, height: 0.34, depth: 1.5, radius: 0.05, material: darkMat });
      armor.position.set(side * 1.02, 0.8, -0.05);
      body.add(armor);
      for (const z of [0.55, -0.65]) {
        const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), trimMat);
        rivet.position.set(side * 1.12, 0.8, z);
        body.add(rivet);
      }
    }
  } else if (kart.style === 'hover') {
    for (const side of [-1, 1]) {
      const thruster = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.9, 10), darkMat);
      thruster.rotation.x = Math.PI / 2;
      thruster.position.set(side * 0.9, 0.72, -1.05);
      body.add(thruster);
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 10), glowMat);
      glow.rotation.x = Math.PI / 2;
      glow.position.set(side * 0.9, 0.72, -1.52);
      body.add(glow);
      const fin = rounded({ width: 0.1, height: 0.55, depth: 0.75, radius: 0.03, material: trimMat });
      fin.position.set(side * 0.72, 1.12, -1.35);
      fin.rotation.z = side * -0.35;
      body.add(fin);
    }
    const underglow = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.6), glowMat);
    underglow.rotation.x = -Math.PI / 2;
    underglow.position.set(0, 0.16, 0);
    body.add(underglow);
  }

  // Cockpit + seat + animal driver
  const seat = rounded({ width: 0.92, height: 0.62, depth: 0.65, radius: 0.1, material: seatMat });
  seat.position.set(0, spec.seatY, spec.seatZ);
  body.add(seat);

  const driverGroup = buildAnimalDriver(driver, suitMat, darkMat, trimMat, visorMat);
  // Merge the character by material; the whole driver group still leans/turns with steering.
  mergeStaticParts(driverGroup);
  driverGroup.position.y = spec.driverY;
  body.add(driverGroup);

  const steering = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 6, 14), darkMat);
  steering.position.set(0, 1.12 + spec.driverY * 0.4, 0.48);
  steering.rotation.x = 0.55;
  body.add(steering);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.45, 6), darkMat);
  column.position.set(0, 0.95, 0.36);
  column.rotation.x = 0.6;
  body.add(column);

  // Rear wing
  for (const side of [-1, 1]) {
    const strut = rounded({ width: 0.1, height: spec.strutH, depth: 0.24, radius: 0.03, material: darkMat });
    strut.position.set(side * spec.strutX, spec.wingY - spec.strutH / 2, spec.wingZ);
    body.add(strut);
  }
  const wing = rounded({ width: spec.wingW, height: 0.12, depth: 0.5, radius: 0.04, material: trimMat });
  wing.position.set(0, spec.wingY, spec.wingZ);
  wing.rotation.x = 0.14;
  wing.castShadow = true;
  body.add(wing);

  // Wheels: high-segment tyres, tread grooves, 5-spoke rims, hubs and brake discs.
  const wheels = [];
  const tireGeo = new THREE.CylinderGeometry(spec.wheelR, spec.wheelR, spec.wheelW, 28);
  const sidewallGeo = new THREE.TorusGeometry(spec.wheelR * 0.84, spec.wheelW * 0.42, 10, 28);
  const treadGeo = new THREE.TorusGeometry(spec.wheelR * 0.985, 0.022, 6, 28);
  const rimGeo = new THREE.CylinderGeometry(spec.wheelR * 0.57, spec.wheelR * 0.57, spec.wheelW + 0.03, 24);
  const hubGeo = new THREE.CylinderGeometry(spec.wheelR * 0.18, spec.wheelR * 0.18, spec.wheelW + 0.08, 14);
  const spokeGeo = new THREE.BoxGeometry(spec.wheelW * 1.08, 0.055, 0.1);
  const discGeo = new THREE.CylinderGeometry(spec.wheelR * 0.46, spec.wheelR * 0.46, 0.045, 20);
  const lugGeo = new THREE.SphereGeometry(0.022, 8, 6);
  const caliperGeo = rounded({ width: 0.09, height: 0.16, depth: 0.12, radius: 0.025, material: trimMat }).geometry;
  sidewallGeo.rotateY(Math.PI / 2);
  treadGeo.rotateY(Math.PI / 2);
  discGeo.rotateZ(Math.PI / 2);
  for (const z of [spec.frontZ, spec.rearZ]) {
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * spec.wheelX, spec.wheelR, z);
      const spin = new THREE.Group();
      pivot.add(spin);
      const tire = new THREE.Mesh(tireGeo, rubberMat);
      tire.rotation.z = Math.PI / 2;
      spin.add(tire);
      for (const offset of [-spec.wheelW * 0.32, spec.wheelW * 0.32]) {
        const groove = new THREE.Mesh(treadGeo, rubberMat);
        groove.position.x = offset;
        spin.add(groove);
      }
      const sidewall = new THREE.Mesh(sidewallGeo, rubberMat);
      sidewall.position.x = side * spec.wheelW * 0.32;
      sidewall.scale.set(1, 0.35, 0.35);
      spin.add(sidewall);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.rotation.z = Math.PI / 2;
      spin.add(rim);
      const hub = new THREE.Mesh(hubGeo, chromeMat);
      hub.rotation.z = Math.PI / 2;
      spin.add(hub);
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2;
        const spoke = new THREE.Mesh(spokeGeo, paintMat);
        spoke.position.set(side * (spec.wheelW * 0.54), Math.cos(a) * spec.wheelR * 0.28, Math.sin(a) * spec.wheelR * 0.28);
        spoke.rotation.x = a;
        spin.add(spoke);
        const lug = new THREE.Mesh(lugGeo, chromeMat);
        lug.position.set(side * (spec.wheelW * 0.57), Math.cos(a) * spec.wheelR * 0.13, Math.sin(a) * spec.wheelR * 0.13);
        spin.add(lug);
      }
      const disc = new THREE.Mesh(discGeo, chromeMat);
      disc.position.x = -side * (spec.wheelW * 0.2);
      spin.add(disc);
      // One merged mesh per material keeps the detailed wheel at 4 draw calls.
      mergeStaticParts(spin);
      const caliper = new THREE.Mesh(caliperGeo, darkMat);
      caliper.position.set(-side * (spec.wheelW * 0.2), spec.wheelR * 0.32, 0);
      caliper.castShadow = true;
      pivot.add(caliper);
      root.add(pivot);
      wheels.push({ pivot, spin, front: z > 0 });
    }
  }

  // Exhaust + boost flames
  const exhaustGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.38, 16);
  const flameGeo = new THREE.ConeGeometry(0.17, 1.05, 14);
  const flames = [];
  for (const side of [-1, 1]) {
    const pipe = new THREE.Mesh(exhaustGeo, darkMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(side * spec.exhaustX, 0.52, spec.exhaustZ);
    body.add(pipe);
    const flame = new THREE.Mesh(flameGeo, flameMat.clone());
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(side * spec.exhaustX, 0.52, spec.flameZ);
    flame.visible = false;
    body.add(flame);
    flames.push(flame);
  }

  const aura = new THREE.Mesh(
    new THREE.TorusGeometry(1.65, 0.09, 6, 20),
    new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true, opacity: 0.8, depthWrite: false }),
  );
  aura.rotation.x = -Math.PI / 2;
  aura.position.y = 0.2;
  aura.visible = false;
  root.add(aura);

  const shadow = createContactShadow({ radius: 2.0, opacity: 0.52, resolution: 128 });
  shadow.position.y = 0.035;
  root.add(shadow);

  // Player-only headlight beam and underbody light: accents the kart without
  // multiplying shadow-casting lights for all eight racers.
  if (isPlayer) {
    // Additive beam/glow meshes give the same look without two extra dynamic
    // lights in every PBR fragment shader across the whole scene.
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(1.6, 9, 16, 1, true).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xfff3d4, transparent: true, opacity: 0.045,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }),
    );
    beam.position.set(0, spec.bodyY + 0.2, spec.frontBumperZ + 4.5);
    body.add(beam);
    const underglow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 4.0).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: kart.trim, transparent: true, opacity: 0.12,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    underglow.position.set(0, 0.07, 0.2);
    root.add(underglow);
  }

  // Every driver part moves only with `driverGroup`, so batch all opaque parts
  // by material (nested head transforms are baked in) instead of issuing dozens
  // of separate draw calls per kart in both the main and shadow passes.
  driverGroup.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = !o.material?.transparent;
      o.receiveShadow = true;
    }
  });
  const exclude = new Set(flames);
  driverGroup.traverse((o) => { if (o.isMesh) exclude.add(o); });
  mergeStaticParts(body, exclude);
  mergeStaticParts(driverGroup);
  // Shield bubble & machine-gun barrels (toggle via racer state).
  const shield = new THREE.Mesh(
    new THREE.IcosahedronGeometry(2.4, 1),
    new THREE.MeshPhysicalMaterial({
      color: 0x4dd2ff, emissive: 0x2aa9ff, emissiveIntensity: 0.55,
      transparent: true, opacity: 0.26, roughness: 0.1, clearcoat: 1,
      side: THREE.DoubleSide, depthWrite: false,
    }),
  );
  shield.position.y = 0.95;
  shield.visible = false;
  root.add(shield);
  const shieldRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.4, 0.07, 6, 28),
    new THREE.MeshBasicMaterial({ color: 0x8ce8ff, transparent: true, opacity: 0.85, depthWrite: false }),
  );
  shieldRing.rotation.x = Math.PI / 2;
  shieldRing.position.y = 0.95;
  shieldRing.visible = false;
  root.add(shieldRing);
  const gun = new THREE.Mesh(
    mergeGeometries([-0.42, 0.42].map((x) => {
      const g = new THREE.CylinderGeometry(0.08, 0.1, 1.35, 8);
      g.rotateX(Math.PI / 2);
      g.translate(x, 0.95, 1.75);
      return g;
    }), false),
    darkMat,
  );
  gun.visible = false;
  root.add(gun);

  let wheelSpin = 0;
  function update(dt, state, time = 0) {
    root.position.set(state.x, state.y, state.z);
    root.rotation.y = state.yaw;
    const speedRatio = Math.min(1, Math.abs(state.speed) / 48);
    body.rotation.z = -state.steer * 0.08 * speedRatio;
    body.rotation.x = state.boostTimer > 0 ? -0.035 : state.braking ? 0.045 : 0;
    body.position.y = Math.sin(time * 19 + number) * 0.018 * speedRatio;

    driverGroup.rotation.y = -state.steer * 0.22;
    driverGroup.rotation.z = state.steer * 0.06 * speedRatio;
    driverGroup.rotation.x = state.boostTimer > 0 ? 0.1 : 0;

    wheelSpin -= (state.speed * dt) / spec.wheelR;
    for (const w of wheels) {
      w.spin.rotation.x = wheelSpin;
      if (w.front) w.pivot.rotation.y = -state.steer * 0.34;
    }
    const boosting = state.boostTimer > 0 || state.starTimer > 0;
    for (const flame of flames) {
      flame.visible = boosting;
      if (boosting) {
        const flicker = 0.75 + Math.sin(time * 42 + flame.position.x * 10) * 0.25;
        flame.scale.set(1, flicker * (state.starTimer > 0 ? 1.15 : 1), 1);
        flame.material.color.setHex(state.starTimer > 0 ? 0xffd84a : 0x4dd2ff);
      }
    }
    aura.visible = state.starTimer > 0;
    if (state.starTimer > 0) {
      paintMat.emissive.setHSL((time * 1.6) % 1, 0.9, 0.35);
      paintMat.emissiveIntensity = 0.85;
      aura.rotation.z = time * 4;
      aura.scale.setScalar(1 + Math.sin(time * 11) * 0.08);
      aura.material.color.setHSL((time * 1.6) % 1, 0.95, 0.6);
    } else {
      paintMat.emissive.setHex(0x000000);
      paintMat.emissiveIntensity = 0;
    }
    const shielded = state.shieldTimer > 0;
    shield.visible = shielded;
    shieldRing.visible = shielded;
    if (shielded) {
      shield.rotation.y = time * 1.2;
      shield.scale.setScalar(1 + Math.sin(time * 8) * 0.04);
      shieldRing.rotation.z = time * 3.2;
      shield.material.opacity = state.shieldTimer < 1.2
        ? 0.14 + Math.abs(Math.sin(time * 14)) * 0.2 : 0.26;
    }
    gun.visible = state.machineGunTimer > 0;
  }

  return { root, body, wheels, flames, update, baseColor: kart.color };
}
