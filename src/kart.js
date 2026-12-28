import * as THREE from '../vendor/three.module.min.js';
import {
  MaterialPreset, createMaterial, createRoundedBox, createContactShadow,
} from '../vendor/VisualKit.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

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

const rounded = (opts) => createRoundedBox({ segments: 1, ...opts });

function mergeStaticParts(group, exclude = new Set()) {
  const parts = [];
  group.traverse((o) => { if (o.isMesh && !exclude.has(o)) parts.push(o); });
  const byMaterial = new Map();
  for (const mesh of parts) {
    mesh.updateMatrix();
    const geo = mesh.geometry.clone().applyMatrix4(mesh.matrix);
    if (!byMaterial.has(mesh.material)) byMaterial.set(mesh.material, []);
    byMaterial.get(mesh.material).push(geo);
  }
  for (const mesh of parts) mesh.parent.remove(mesh);
  for (const [material, geos] of byMaterial) {
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (merged) group.add(new THREE.Mesh(merged, material));
  }
}

export function createKart({ color = 0xff4b3e, trim = 0xffd166, number = 1, helmetColor = 0xffffff } = {}) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const paintMat = createMaterial(MaterialPreset.PAINTED_METAL, { color });
  const trimMat = createMaterial(MaterialPreset.PAINTED_METAL, { color: trim });
  const darkMat = createMaterial(MaterialPreset.GUNMETAL, { color: 0x1e2430 });
  const rubberMat = createMaterial(MaterialPreset.RUBBER, { color: 0x171a20 });
  const rimMat = createMaterial(MaterialPreset.METAL, { color: 0xd9e1ec });
  const seatMat = createMaterial(MaterialPreset.LEATHER, { color: 0x22242c });
  const suitMat = createMaterial(MaterialPreset.CLOTH, { color: trim });
  const helmetMat = createMaterial(MaterialPreset.PAINTED_METAL, { color: helmetColor });
  const visorMat = createMaterial(MaterialPreset.GLASS, { color: 0x16c5e8, metalness: 0.2, roughness: 0.1, clearcoat: 1 });
  const lampMat = createMaterial(MaterialPreset.EMISSIVE, { color: 0xfff5c0, emissive: 0xfff5c0, emissiveIntensity: 1.4 });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x4dd2ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });

  const hex = '#' + new THREE.Color(color).getHexString();
  const decalMat = new THREE.MeshStandardMaterial({ map: numberTexture(number, hex, '#ffffff'), roughness: 0.4 });

  // Main chassis
  const chassis = rounded({ width: 1.65, height: 0.44, depth: 2.95, radius: 0.14, material: paintMat });
  chassis.position.set(0, 0.52, 0);
  chassis.castShadow = true;
  body.add(chassis);

  // Tapered nose
  const nose = rounded({ width: 1.15, height: 0.32, depth: 1.05, radius: 0.1, material: paintMat });
  nose.position.set(0, 0.49, 1.62);
  nose.castShadow = true;
  body.add(nose);

  const stripe = rounded({ width: 0.28, height: 0.06, depth: 2.45, radius: 0.03, material: trimMat });
  stripe.position.set(0, 0.75, 0.45);
  body.add(stripe);

  const noseDecal = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), decalMat);
  noseDecal.rotation.x = -Math.PI / 2;
  noseDecal.position.set(0, 0.665, 1.65);
  body.add(noseDecal);

  // Side pods
  for (const side of [-1, 1]) {
    const pod = rounded({ width: 0.42, height: 0.36, depth: 1.85, radius: 0.09, material: paintMat });
    pod.position.set(side * 0.94, 0.5, -0.05);
    pod.castShadow = true;
    body.add(pod);
    const podStripe = rounded({ width: 0.44, height: 0.07, depth: 1.5, radius: 0.02, material: trimMat });
    podStripe.position.set(side * 0.94, 0.7, -0.05);
    body.add(podStripe);
    const sideDecal = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), decalMat);
    sideDecal.rotation.y = side * Math.PI / 2;
    sideDecal.position.set(side * 1.16, 0.52, 0.1);
    body.add(sideDecal);
  }

  // Bumpers
  const frontBumper = rounded({ width: 2.15, height: 0.22, depth: 0.28, radius: 0.06, material: darkMat });
  frontBumper.position.set(0, 0.38, 2.02);
  body.add(frontBumper);
  const rearBumper = rounded({ width: 2.0, height: 0.22, depth: 0.28, radius: 0.06, material: darkMat });
  rearBumper.position.set(0, 0.38, -1.66);
  body.add(rearBumper);

  for (const side of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), lampMat);
    lamp.position.set(side * 0.58, 0.6, 2.02);
    body.add(lamp);
  }

  // Cockpit + seat + driver
  const seat = rounded({ width: 0.92, height: 0.62, depth: 0.65, radius: 0.1, material: seatMat });
  seat.position.set(0, 0.96, -0.48);
  body.add(seat);

  const torso = rounded({ width: 0.66, height: 0.58, depth: 0.45, radius: 0.14, material: suitMat });
  torso.position.set(0, 1.16, -0.35);
  torso.rotation.x = -0.18;
  torso.castShadow = true;
  body.add(torso);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), helmetMat);
  helmet.position.set(0, 1.62, -0.22);
  helmet.castShadow = true;
  body.add(helmet);

  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.365, 16, 12, -0.9, 1.8, 0.85, 0.7),
    visorMat,
  );
  visor.position.copy(helmet.position);
  body.add(visor);

  const steering = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 6, 14), darkMat);
  steering.position.set(0, 1.12, 0.48);
  steering.rotation.x = 0.55;
  body.add(steering);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.45, 6), darkMat);
  column.position.set(0, 0.95, 0.36);
  column.rotation.x = 0.6;
  body.add(column);

  for (const side of [-1, 1]) {
    const arm = rounded({ width: 0.16, height: 0.16, depth: 0.55, radius: 0.06, material: suitMat });
    arm.position.set(side * 0.34, 1.14, 0.15);
    arm.rotation.y = side * -0.35;
    body.add(arm);
  }

  // Rear wing
  for (const side of [-1, 1]) {
    const strut = rounded({ width: 0.1, height: 0.62, depth: 0.24, radius: 0.03, material: darkMat });
    strut.position.set(side * 0.58, 1.0, -1.45);
    body.add(strut);
  }
  const wing = rounded({ width: 1.95, height: 0.12, depth: 0.5, radius: 0.04, material: trimMat });
  wing.position.set(0, 1.32, -1.5);
  wing.rotation.x = 0.14;
  wing.castShadow = true;
  body.add(wing);

  // Wheels
  const wheels = [];
  const tireGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.36, 14);
  const rimGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.38, 10);
  const spokeGeo = new THREE.BoxGeometry(0.4, 0.06, 0.1);
  for (const z of [1.18, -1.16]) {
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 1.03, 0.44, z);
      const spin = new THREE.Group();
      pivot.add(spin);
      const tire = new THREE.Mesh(tireGeo, rubberMat);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      spin.add(tire);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.rotation.z = Math.PI / 2;
      spin.add(rim);
      const spoke = new THREE.Mesh(spokeGeo, paintMat);
      spoke.position.x = side * 0.2;
      spin.add(spoke);
      const spoke2 = spoke.clone();
      spoke2.rotation.x = Math.PI / 2;
      spin.add(spoke2);
      root.add(pivot);
      wheels.push({ pivot, spin, front: z > 0 });
    }
  }

  // Exhaust + boost flames
  const exhaustGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.38, 8);
  const flameGeo = new THREE.ConeGeometry(0.17, 1.05, 8);
  const flames = [];
  for (const side of [-1, 1]) {
    const pipe = new THREE.Mesh(exhaustGeo, darkMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(side * 0.46, 0.52, -1.68);
    body.add(pipe);
    const flame = new THREE.Mesh(flameGeo, flameMat.clone());
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(side * 0.46, 0.52, -2.3);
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

  const shadow = createContactShadow({ radius: 1.9, opacity: 0.45 });
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;
  root.add(shadow);

  mergeStaticParts(body, new Set(flames));

  let wheelSpin = 0;
  function update(dt, state, time = 0) {
    root.position.set(state.x, state.y, state.z);
    root.rotation.y = state.yaw;
    const speedRatio = Math.min(1, Math.abs(state.speed) / 48);
    body.rotation.z = -state.steer * 0.08 * speedRatio;
    body.rotation.x = state.boostTimer > 0 ? -0.035 : state.braking ? 0.045 : 0;
    body.position.y = Math.sin(time * 19 + number) * 0.018 * speedRatio;

    wheelSpin -= (state.speed * dt) / 0.44;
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
  }

  return { root, body, wheels, flames, update, baseColor: color };
}
