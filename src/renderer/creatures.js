// Criaturas ORIGINAIS do Cobble Legacy, no estilo fofo de jogos de captura:
// corpo arredondado, olhos grandes com brilho, um elemento cada e animações próprias.
import * as THREE from '../../node_modules/three/build/three.module.js';

// sombreamento "desenho animado" (3 tons)
const gradient = (() => {
  const data = new Uint8Array([90, 90, 90, 255, 170, 170, 170, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();

const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: gradient, ...extra });

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

const sphere = (r, seg = 24) => new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75));

// olho grande estilo anime: íris escura + dois brilhos
function eye(size = 0.1) {
  const g = new THREE.Group();
  const iris = mesh(sphere(size, 20), new THREE.MeshBasicMaterial({ color: 0x1a1d2b }));
  iris.scale.set(0.85, 1.15, 0.5);
  const shine = mesh(sphere(size * 0.38, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }), size * 0.25, size * 0.4, size * 0.4);
  const shine2 = mesh(sphere(size * 0.18, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }), -size * 0.25, -size * 0.35, size * 0.42);
  g.add(iris, shine, shine2);
  return g;
}

function addEyes(parent, x, y, z, size, spreadAngle = 0.25) {
  const l = eye(size);
  const r = eye(size);
  l.position.set(-x, y, z);
  r.position.set(x, y, z);
  l.rotation.y = -spreadAngle;
  r.rotation.y = spreadAngle;
  parent.add(l, r);
  return [l, r];
}

function cheek(parent, x, y, z, color = 0xff8fb0) {
  const m = mesh(sphere(0.06, 12), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 }), x, y, z);
  m.scale.set(1.3, 0.7, 0.4);
  m.castShadow = false;
  parent.add(m);
}

// ---------- Raposinha de fogo ----------
export function buildEmberFox() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const orange = toon(0xff8a3d);
  const cream = toon(0xffe7c2);
  const dark = toon(0xc4521a);

  const torso = mesh(new THREE.CapsuleGeometry(0.34, 0.45, 8, 16), orange, 0, 0.42, 0);
  torso.rotation.x = Math.PI / 2;
  const belly = mesh(sphere(0.28), cream, 0, 0.34, 0.12);
  belly.scale.set(0.9, 0.8, 1.2);
  body.add(torso, belly);

  const head = new THREE.Group();
  head.position.set(0, 0.85, 0.42);
  head.add(mesh(sphere(0.36, 28), orange));
  const muzzle = mesh(sphere(0.17), cream, 0, -0.08, 0.28);
  muzzle.scale.set(1.2, 0.8, 1);
  head.add(muzzle, mesh(sphere(0.045, 10), new THREE.MeshBasicMaterial({ color: 0x1a1d2b }), 0, -0.02, 0.45));
  const eyes = addEyes(head, 0.15, 0.06, 0.29, 0.085);
  cheek(head, 0.25, -0.06, 0.24);
  cheek(head, -0.25, -0.06, 0.24);
  const ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(0.2 * s, 0.28, -0.02);
    ear.rotation.z = -0.35 * s;
    const outer = mesh(new THREE.ConeGeometry(0.13, 0.36, 12), orange, 0, 0.16, 0);
    const tip = mesh(new THREE.ConeGeometry(0.07, 0.14, 10), dark, 0, 0.3, 0);
    const inner = mesh(new THREE.ConeGeometry(0.07, 0.22, 10), cream, 0, 0.13, 0.05);
    ear.add(outer, tip, inner);
    head.add(ear);
    ears.push(ear);
  }
  body.add(head);

  const legs = [];
  for (const [x, z] of [[-0.18, 0.3], [0.18, 0.3], [-0.18, -0.3], [0.18, -0.3]]) {
    const leg = mesh(new THREE.CapsuleGeometry(0.08, 0.16, 4, 8), dark, x, 0.13, z);
    body.add(leg);
    legs.push(leg);
  }

  // cauda com chama
  const tail = new THREE.Group();
  tail.position.set(0, 0.5, -0.5);
  tail.rotation.x = -0.9;
  const tailMesh = mesh(new THREE.CapsuleGeometry(0.11, 0.4, 6, 10), orange, 0, 0.25, 0);
  tail.add(tailMesh);
  const flame = new THREE.Group();
  flame.position.set(0, 0.58, 0);
  const flameOuter = mesh(new THREE.ConeGeometry(0.16, 0.42, 14), new THREE.MeshBasicMaterial({ color: 0xff6a00, transparent: true, opacity: 0.9 }), 0, 0.12, 0);
  const flameInner = mesh(new THREE.ConeGeometry(0.09, 0.28, 12), new THREE.MeshBasicMaterial({ color: 0xffe066 }), 0, 0.06, 0);
  flameOuter.castShadow = flameInner.castShadow = false;
  flame.add(flameOuter, flameInner);
  tail.add(flame);
  const fireLight = new THREE.PointLight(0xff8a2a, 2.5, 4, 2);
  flame.add(fireLight);
  body.add(tail);

  root.userData.animate = (t, moving) => {
    const step = moving ? t * 9 : 0;
    legs.forEach((l, i) => (l.position.y = 0.13 + Math.max(0, Math.sin(step + (i % 2 ? Math.PI : 0))) * 0.08));
    body.position.y = moving ? Math.abs(Math.sin(step)) * 0.05 : Math.sin(t * 2) * 0.015;
    tail.rotation.z = Math.sin(t * (moving ? 8 : 3)) * 0.35;
    flame.scale.set(1 + Math.sin(t * 17) * 0.12, 1 + Math.sin(t * 13) * 0.2, 1 + Math.cos(t * 15) * 0.12);
    fireLight.intensity = 2.2 + Math.sin(t * 20) * 0.6;
    ears.forEach((e, i) => (e.rotation.x = Math.max(0, Math.sin(t * 1.3 + i)) * 0.25));
    head.rotation.y = moving ? 0 : Math.sin(t * 0.7) * 0.5;
    head.rotation.z = Math.sin(t * 0.9) * 0.08;
  };
  root.userData.eyes = eyes;
  return root;
}

// ---------- Axolote d'água ----------
export function buildAquaAxolotl() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const blue = toon(0x8fd8ff);
  const light = toon(0xd8f4ff);
  const pink = toon(0xff9ec7);

  const torso = mesh(sphere(0.42, 28), blue, 0, 0.4, -0.05);
  torso.scale.set(1, 0.82, 1.25);
  const belly = mesh(sphere(0.32), light, 0, 0.3, 0.12);
  belly.scale.set(0.9, 0.7, 1.1);
  body.add(torso, belly);

  const head = new THREE.Group();
  head.position.set(0, 0.62, 0.4);
  const skull = mesh(sphere(0.36, 28), blue);
  skull.scale.set(1.25, 0.95, 1);
  head.add(skull);
  const eyes = addEyes(head, 0.2, 0.05, 0.28, 0.08, 0.35);
  cheek(head, 0.3, -0.08, 0.22);
  cheek(head, -0.3, -0.08, 0.22);
  const smile = mesh(new THREE.TorusGeometry(0.07, 0.014, 6, 16, Math.PI), new THREE.MeshBasicMaterial({ color: 0x1a1d2b }), 0, -0.07, 0.34);
  smile.rotation.z = Math.PI;
  head.add(smile);

  // guelras (3 de cada lado)
  const gills = [];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      g.position.set(0.36 * s, 0.2 - i * 0.12, -0.08);
      g.rotation.z = (0.55 - i * 0.45) * s;
      const frond = mesh(new THREE.CapsuleGeometry(0.06, 0.3, 4, 8), pink, 0.17 * s, 0, 0);
      frond.rotation.z = Math.PI / 2;
      g.add(frond);
      head.add(g);
      gills.push({ g, s, i });
    }
  }
  body.add(head);

  const feet = [];
  for (const [x, z] of [[-0.28, 0.25], [0.28, 0.25], [-0.26, -0.3], [0.26, -0.3]]) {
    const f = mesh(sphere(0.09), blue, x, 0.1, z);
    f.scale.set(1.2, 0.6, 1.2);
    body.add(f);
    feet.push(f);
  }

  const tail = new THREE.Group();
  tail.position.set(0, 0.42, -0.55);
  const fin = mesh(sphere(0.28), light, 0, 0, -0.22);
  fin.scale.set(0.25, 0.9, 1.4);
  tail.add(fin);
  body.add(tail);

  root.userData.animate = (t, moving) => {
    const step = moving ? t * 7 : 0;
    body.position.y = moving ? Math.abs(Math.sin(step)) * 0.04 : Math.sin(t * 1.6) * 0.02;
    feet.forEach((f, i) => (f.position.y = 0.1 + Math.max(0, Math.sin(step + i * 1.6)) * 0.06));
    tail.rotation.y = Math.sin(t * (moving ? 7 : 2.5)) * 0.5;
    gills.forEach(({ g, s, i }) => (g.rotation.y = Math.sin(t * 4 + i) * 0.25 * s));
    head.rotation.y = moving ? Math.sin(t * 3) * 0.1 : Math.sin(t * 0.6) * 0.45;
    head.rotation.z = Math.sin(t * 1.1) * 0.06;
  };
  root.userData.eyes = eyes;
  return root;
}

// ---------- Coelhinho de planta ----------
export function buildLeafBunny() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const green = toon(0x7ed957);
  const cream = toon(0xf4ffe0);
  const leaf = toon(0x3fae49);

  const torso = mesh(sphere(0.36, 28), green, 0, 0.38, 0);
  torso.scale.set(1, 1.05, 0.95);
  const belly = mesh(sphere(0.25), cream, 0, 0.33, 0.14);
  belly.scale.set(0.9, 1, 0.8);
  body.add(torso, belly);

  const head = new THREE.Group();
  head.position.set(0, 0.86, 0.08);
  const skull = mesh(sphere(0.33, 28), green);
  skull.scale.set(1.08, 0.98, 1);
  head.add(skull);
  const eyes = addEyes(head, 0.14, 0.03, 0.27, 0.08, 0.3);
  cheek(head, 0.22, -0.08, 0.24);
  cheek(head, -0.22, -0.08, 0.24);
  head.add(mesh(sphere(0.035, 10), toon(0xff7aa8), 0, -0.04, 0.33));

  const ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(0.13 * s, 0.24, -0.04);
    ear.rotation.z = -0.22 * s;
    const blade = mesh(sphere(0.16, 16), leaf, 0, 0.3, 0);
    blade.scale.set(0.55, 1.9, 0.22);
    const vein = mesh(new THREE.BoxGeometry(0.015, 0.45, 0.01), toon(0x2e8a36), 0, 0.3, 0.035);
    ear.add(blade, vein);
    head.add(ear);
    ears.push(ear);
  }
  // florzinha
  const flower = new THREE.Group();
  flower.position.set(0.12, 0.3, 0.12);
  flower.add(mesh(sphere(0.05, 10), toon(0xffd23f)));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const p = mesh(sphere(0.05, 10), toon(0xff8fd0), Math.cos(a) * 0.075, Math.sin(a) * 0.075, -0.01);
    p.scale.set(1, 1, 0.5);
    flower.add(p);
  }
  flower.rotation.x = -0.6;
  head.add(flower);
  body.add(head);

  const feet = [];
  for (const s of [-1, 1]) {
    const f = mesh(sphere(0.1), cream, 0.15 * s, 0.07, 0.12);
    f.scale.set(0.9, 0.6, 1.5);
    body.add(f);
    feet.push(f);
  }
  body.add(mesh(sphere(0.1), cream, 0, 0.3, -0.33));

  root.userData.animate = (t, moving) => {
    // coelho anda pulando
    const hop = moving ? Math.abs(Math.sin(t * 6)) : 0;
    body.position.y = hop * 0.32 + (moving ? 0 : Math.sin(t * 2) * 0.012);
    body.scale.set(1 + (1 - hop) * 0.04 * (moving ? 1 : 0), 1 - (1 - hop) * 0.06 * (moving ? 1 : 0), 1);
    ears.forEach((e, i) => (e.rotation.x = -0.15 - hop * 0.4 + Math.sin(t * 2.2 + i) * 0.08));
    head.rotation.y = moving ? 0 : Math.sin(t * 0.8) * 0.5;
    head.rotation.z = Math.sin(t * 1.2) * 0.07;
    flower.rotation.z = t * 0.8;
  };
  root.userData.eyes = eyes;
  return root;
}

// piscar de olhos (chamado a cada quadro para cada criatura)
export function blink(creature, t, offset) {
  const phase = (t + offset) % 4.2;
  const s = phase < 0.12 ? 0.12 : 1;
  for (const e of creature.userData.eyes) e.scale.y = s;
}
