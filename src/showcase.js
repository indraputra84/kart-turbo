import * as THREE from '../vendor/three.module.min.js';
import { createKart, disposeKart } from './kart.js';
import { getKart, getDriver } from './garage.js';

export function createShowcase() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c1326);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  const camPos = new THREE.Vector3(5.8, 3.1, 6.6);
  const camLook = new THREE.Vector3(0, 1.0, 0);
  camera.position.copy(camPos);
  camera.lookAt(camLook);

  scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x2a1f44, 1.4));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(5, 9, 7);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x60a5fa, 1.8);
  rim.position.set(-6, 4, -7);
  scene.add(rim);
  const warm = new THREE.PointLight(0xffb03b, 18, 18);
  warm.position.set(-3, 3, 4);
  scene.add(warm);

  const pedestalMat = new THREE.MeshStandardMaterial({ color: 0x1a2238, metalness: 0.55, roughness: 0.4 });
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.85, 0.28, 36), pedestalMat);
  pedestal.position.y = 0.02;
  scene.add(pedestal);

  const rimMat = new THREE.MeshBasicMaterial({ color: 0xffb03b, transparent: true, opacity: 0.9 });
  const rimRing = new THREE.Mesh(new THREE.TorusGeometry(2.62, 0.045, 6, 48), rimMat);
  rimRing.rotation.x = Math.PI / 2;
  rimRing.position.y = 0.17;
  scene.add(rimRing);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(3.4, 36),
    new THREE.MeshBasicMaterial({ color: 0x141d35, transparent: true, opacity: 0.6 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.13;
  scene.add(floor);

  const sparks = new THREE.Group();
  const sparkGeo = new THREE.OctahedronGeometry(0.075, 0);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
  for (let i = 0; i < 10; i += 1) {
    const s = new THREE.Mesh(sparkGeo, sparkMat);
    const a = (i / 10) * Math.PI * 2;
    s.userData.angle = a;
    s.userData.radius = 2.3 + (i % 3) * 0.35;
    s.userData.height = 0.35 + (i % 4) * 0.35;
    sparks.add(s);
  }
  scene.add(sparks);

  let current = null;
  let yaw = 0.55;
  let time = 0;
  const size = new THREE.Vector2();

  function setSelection(kartId, driverId) {
    if (current) {
      scene.remove(current.root);
      disposeKart(current.root);
    }
    const kart = getKart(kartId);
    const driver = getDriver(driverId);
    current = createKart({ kart, driver, number: 1 });
    current.root.position.set(0, 0.17, 0);
    current.root.rotation.y = yaw;
    scene.add(current.root);
    rimMat.color.set(kart.color);
    sparkMat.color.set(kart.trim);
    warm.color.setHex(kart.color);
  }

  function update(dt, focus = 'tracks') {
    time += dt;
    const driverFocus = focus === 'drivers';
    if (driverFocus) {
      const delta = Math.atan2(Math.sin(0.35 - yaw), Math.cos(0.35 - yaw));
      yaw += delta * (1 - Math.exp(-dt * 3.5));
    } else {
      yaw += dt * 0.5;
    }
    if (current) {
      current.root.rotation.y = yaw;
      current.root.position.y = 0.17 + Math.sin(time * 2.1) * 0.035;
    }
    sparks.rotation.y = -time * 0.35;
    for (const s of sparks.children) {
      s.position.set(
        Math.cos(s.userData.angle) * s.userData.radius,
        s.userData.height + Math.sin(time * 2.5 + s.userData.angle * 3) * 0.15,
        Math.sin(s.userData.angle) * s.userData.radius,
      );
      s.rotation.set(time * 2, time * 3, 0);
    }
    const target = driverFocus
      ? { pos: [2.2, 2.7, 5.3], look: [0, 1.55, -0.15] }
      : { pos: [5.8, 3.1, 6.6], look: [0, 1.0, 0] };
    const k = 1 - Math.exp(-dt * 4);
    camPos.lerp(new THREE.Vector3(...target.pos), k);
    camLook.lerp(new THREE.Vector3(...target.look), k);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }

  function render(renderer, rect) {
    renderer.getSize(size);
    if (rect.width < 4 || rect.height < 4) return;
    const x = Math.floor(rect.left);
    const y = Math.floor(size.y - rect.bottom);
    const w = Math.floor(rect.width);
    const h = Math.floor(rect.height);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setScissorTest(true);
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, size.x, size.y);
  }

  return { scene, camera, setSelection, update, render };
}
