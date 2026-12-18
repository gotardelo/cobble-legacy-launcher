// Cena 3D do launcher: ilha flutuante de blocos, bola de captura, criaturas, nuvens e partículas.
// Tudo é gerado por código (texturas incluídas), sem arquivos externos.
import * as THREE from '../../node_modules/three/build/three.module.js';
import { buildEmberFox, buildAquaAxolotl, buildLeafBunny, blink } from './creatures.js';

// ---------- utilidades ----------
function rng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pixelTexture(draw) {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function noiseFill(g, palette, r, x0 = 0, y0 = 0, w = 16, h = 16) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      g.fillStyle = palette[Math.floor(r() * palette.length)];
      g.fillRect(x, y, 1, 1);
    }
  }
}

function softDot(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- texturas de bloco (originais, geradas por código) ----------
const GREEN = ['#5fb83e', '#6cc04a', '#4ea832', '#7ed957', '#58b23a'];
const DIRT = ['#7a4e2b', '#8b5a32', '#6b4423', '#9a6a3e', '#7f5230'];
const STONE = ['#8a8f98', '#7b8089', '#959aa3', '#6f747c', '#868b93'];
const BARK = ['#6b4423', '#5a3a1d', '#7a5230'];
const LEAF = ['#2f7d32', '#3f9a42', '#256b28', '#358a38'];

function makeTextures() {
  const r = rng(42);
  const grassTop = pixelTexture((g) => noiseFill(g, GREEN, r));
  const dirt = pixelTexture((g) => noiseFill(g, DIRT, r));
  const stone = pixelTexture((g) => noiseFill(g, STONE, r));
  const grassSide = pixelTexture((g) => {
    noiseFill(g, DIRT, r);
    for (let x = 0; x < 16; x++) {
      const h = 3 + (r() < 0.5 ? 1 : 0) + (r() < 0.25 ? 1 : 0);
      noiseFill(g, GREEN, r, x, 0, 1, h);
    }
  });
  const log = pixelTexture((g) => {
    for (let x = 0; x < 16; x++) {
      const base = BARK[Math.floor(r() * BARK.length)];
      for (let y = 0; y < 16; y++) {
        g.fillStyle = r() < 0.2 ? BARK[Math.floor(r() * BARK.length)] : base;
        g.fillRect(x, y, 1, 1);
      }
    }
  });
  const logTop = pixelTexture((g) => {
    noiseFill(g, ['#b08a55', '#a07a48', '#c29a62'], r);
    g.strokeStyle = '#8a6438';
    g.strokeRect(3.5, 3.5, 9, 9);
    g.strokeRect(6.5, 6.5, 3, 3);
  });
  const leaves = pixelTexture((g) => noiseFill(g, LEAF, r));
  return { grassTop, grassSide, dirt, stone, log, logTop, leaves };
}

// ---------- construção da ilha ----------
function buildIsland(tex) {
  const r = rng(7);
  const R = 7;
  const grass = [];
  const dirt = [];
  const stone = [];
  const tops = new Map();
  const hill = (x, z) => Math.hypot(x - 5, z - 1) < 1.6;

  for (let x = -R; x <= R; x++) {
    for (let z = -R; z <= R; z++) {
      const d = Math.hypot(x, z);
      const edge = R - 0.4 + (r() - 0.5) * 1.3;
      if (d > edge) continue;
      const top = hill(x, z) ? 1 : 0;
      tops.set(`${x},${z}`, top);
      const depth = 2 + Math.floor((edge - d) * 1.15 + r() * 1.6);
      for (let y = top; y >= top - depth; y--) {
        if (y === top) grass.push([x, y, z]);
        else if (y >= top - 2 - (r() < 0.3 ? 1 : 0)) dirt.push([x, y, z]);
        else stone.push([x, y, z]);
      }
    }
  }

  const logs = [];
  const leaves = [];
  const trees = [[-5, -2], [3, -5]];
  for (const [tx, tz] of trees) {
    const base = tops.get(`${tx},${tz}`);
    if (base === undefined) continue;
    const h = 3 + Math.floor(r() * 2);
    for (let y = base + 1; y <= base + h; y++) logs.push([tx, y, tz]);
    const ly = base + h;
    for (let dy = -1; dy <= 1; dy++) {
      const rad = dy <= 0 ? 2 : 1;
      for (let dx = -rad; dx <= rad; dx++) {
        for (let dz = -rad; dz <= rad; dz++) {
          if (dx === 0 && dz === 0 && dy <= 0) continue; // lugar do tronco
          const corner = Math.abs(dx) === rad && Math.abs(dz) === rad;
          if (corner && (dy === 1 || r() < 0.6)) continue;
          leaves.push([tx + dx, ly + dy, tz + dz]);
        }
      }
    }
  }

  // flores pequenas espalhadas
  const flowers = [];
  for (const [key, top] of tops) {
    const [x, z] = key.split(',').map(Number);
    if (r() < 0.12 && !trees.some(([a, b]) => Math.abs(a - x) <= 1 && Math.abs(b - z) <= 1)) {
      flowers.push([x + (r() - 0.5) * 0.5, top + 0.62, z + (r() - 0.5) * 0.5]);
    }
  }

  const group = new THREE.Group();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const lam = (map) => new THREE.MeshLambertMaterial({ map });
  const side = lam(tex.grassSide);
  const grassMats = [side, side, lam(tex.grassTop), lam(tex.dirt), side, side];
  const logSide = lam(tex.log);
  const logTopM = lam(tex.logTop);
  const logMats = [logSide, logSide, logTopM, logTopM, logSide, logSide];

  const m4 = new THREE.Matrix4();
  const addInstanced = (list, mat, geo = box) => {
    if (!list.length) return null;
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach(([x, y, z], i) => mesh.setMatrixAt(i, m4.makeTranslation(x, y, z)));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  addInstanced(grass, grassMats);
  addInstanced(dirt, lam(tex.dirt));
  addInstanced(stone, lam(tex.stone));
  addInstanced(logs, logMats);
  addInstanced(leaves, lam(tex.leaves));

  const flowerMesh = addInstanced(flowers, new THREE.MeshLambertMaterial(), new THREE.BoxGeometry(0.22, 0.22, 0.22));
  if (flowerMesh) {
    const colors = ['#ff5a5a', '#ffd23f', '#ffffff', '#ff8fd0', '#7fd7ff'].map((c) => new THREE.Color(c));
    flowers.forEach((_, i) => flowerMesh.setColorAt(i, colors[Math.floor(r() * colors.length)]));
    flowerMesh.castShadow = false;
  }
  return group;
}


// ---------- bola de captura (design original do Cobble Legacy) ----------
function starShape(outer, inner) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? outer : inner;
    const x = Math.cos(a) * rad;
    const y = -Math.sin(a) * rad;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

function verticalFade() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(c);
}

// Bola que abre: a metade de cima gira numa dobradiça atrás e solta um feixe de luz
function buildBall() {
  const R = 1.5;
  const root = new THREE.Group();
  const shell = new THREE.MeshPhysicalMaterial({ color: 0x2f62d8, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide });
  const white = new THREE.MeshPhysicalMaterial({ color: 0xf7f5ef, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ color: 0x14151c, roughness: 0.45, side: THREE.DoubleSide });
  const gold = new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.25, metalness: 0.7, emissive: 0x4a3300 });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xbfe8ff });

  // metade de baixo (fixa)
  root.add(new THREE.Mesh(new THREE.SphereGeometry(R, 64, 32, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), white));
  const lowerBand = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.006, R * 1.006, 0.18, 64, 1, true), dark);
  lowerBand.position.y = -0.09;
  root.add(lowerBand);
  const innerGlow = new THREE.Mesh(new THREE.CircleGeometry(R * 0.99, 48), glowMat);
  innerGlow.rotation.x = -Math.PI / 2;
  innerGlow.position.y = -0.005;
  root.add(innerGlow);

  // botão na frente
  const buttonGroup = new THREE.Group();
  buttonGroup.position.z = R - 0.02;
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.2, 48), dark);
  ring.rotation.x = Math.PI / 2;
  const button = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.26, 48), white);
  button.rotation.x = Math.PI / 2;
  button.position.z = 0.03;
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.035, 12, 48), new THREE.MeshBasicMaterial({ color: 0x7fd4ff }));
  halo.position.z = 0.16;
  const star = new THREE.Mesh(new THREE.ShapeGeometry(starShape(0.2, 0.085)), gold);
  star.position.z = 0.17;
  buttonGroup.add(ring, button, halo, star);
  root.add(buttonGroup);

  // metade de cima (abre)
  const hinge = new THREE.Group();
  hinge.position.set(0, 0, -R);
  root.add(hinge);
  const lid = new THREE.Group();
  lid.position.set(0, 0, R);
  hinge.add(lid);
  lid.add(new THREE.Mesh(new THREE.SphereGeometry(R, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2), shell));
  const upperBand = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.006, R * 1.006, 0.18, 64, 1, true), dark);
  upperBand.position.y = 0.09;
  lid.add(upperBand);
  // faixas douradas decorativas no topo
  for (const s of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(R * 1.002, 0.035, 8, 64, Math.PI * 0.5), gold);
    stripe.rotation.y = s * 0.55;
    stripe.rotation.z = Math.PI * 0.25;
    lid.add(stripe);
  }

  // feixe de luz que sai quando abre
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.6, 0.7, 9, 32, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xcdeeff, map: verticalFade(), transparent: true, opacity: 0, side: THREE.DoubleSide,
      depthWrite: false, blending: THREE.AdditiveBlending,
    })
  );
  beam.position.y = 4.5;
  root.add(beam);

  root.traverse((o) => { if (o.isMesh && o !== beam) o.castShadow = true; });
  root.userData = { hinge, beam, innerGlow, halo };
  return root;
}

// ---------- nuvens de blocos ----------
function buildCloud(r) {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x8a9bb0, transparent: true, opacity: 0.92 });
  const n = 3 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const w = 2 + r() * 3;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9 + r() * 0.6, 1.6 + r() * 1.6), mat);
    m.position.set(i * 1.6 - n * 0.8 + r(), r() * 0.6, (r() - 0.5) * 1.5);
    g.add(m);
  }
  return g;
}

// ---------- partículas ----------
function buildParticles(count, spread, color, size, tex) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const speed = new Float32Array(count);
  const r = rng(count * 13);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (r() - 0.5) * spread.x;
    pos[i * 3 + 1] = r() * spread.y;
    pos[i * 3 + 2] = (r() - 0.5) * spread.z;
    speed[i] = 0.2 + r() * 0.6;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color, size, map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.userData = { speed, spread };
  return pts;
}

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------- cena ----------
const BALL_Y = 8;

export function createScene(canvas) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xa9d8f7, 62, 135);

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 200);

  // luzes
  scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x4f6b35, 1.5));
  const sun = new THREE.DirectionalLight(0xfff0d0, 2.6);
  sun.position.set(12, 20, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 60 });
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x9fc8ff, 0.8);
  rim.position.set(-14, 6, -10);
  scene.add(rim);

  // ilha (gira devagar e flutua)
  const tex = makeTextures();
  const world = new THREE.Group();
  scene.add(world);
  const island = buildIsland(tex);
  world.add(island);

  // criaturas originais passeando pela ilha
  const SCALE = 2.1;
  const crew = [
    { obj: buildEmberFox(), radius: 2.7, speed: 0.42, angle: 0, phase: 0 },
    { obj: buildAquaAxolotl(), radius: 4.1, speed: -0.3, angle: 2.2, phase: 2.5 },
    { obj: buildLeafBunny(), radius: 1.3, speed: 0.55, angle: 4.1, phase: 5 },
  ];
  for (const c of crew) {
    c.obj.scale.setScalar(SCALE);
    island.add(c.obj);
  }

  // bola de captura + brilho
  const ballPivot = new THREE.Group();
  ballPivot.position.set(0, BALL_Y, 0);
  world.add(ballPivot);
  const ball = buildBall();
  ballPivot.add(ball);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softDot('rgba(255,240,180,0.9)', 'rgba(255,240,180,0)'),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  glow.scale.set(8, 8, 1);
  ballPivot.add(glow);
  const ballLight = new THREE.PointLight(0xffe7a0, 6, 10, 2);
  ballPivot.add(ballLight);

  // partículas: brilhos dourados subindo da bola + pólen ao redor da ilha
  const dot = softDot();
  const sparks = buildParticles(110, { x: 5, y: 9, z: 5 }, 0xffd86b, 0.24, dot);
  sparks.position.y = BALL_Y - 3.5;
  world.add(sparks);
  const pollen = buildParticles(160, { x: 34, y: 16, z: 26 }, 0xffffff, 0.12, dot);
  pollen.position.y = -4;
  scene.add(pollen);

  // nuvens passando lá no fundo, da esquerda para a direita
  const cr = rng(99);
  const clouds = [];
  const CLOUD_SPAN = 110;
  for (let i = 0; i < 9; i++) {
    const c = buildCloud(cr);
    const s = 0.7 + cr() * 0.6;
    c.scale.setScalar(s);
    c.userData = {
      x: -CLOUD_SPAN / 2 + (i / 9) * CLOUD_SPAN + cr() * 6,
      y: 2 + cr() * 14,
      z: -18 - cr() * 22,
      speed: 0.8 + cr() * 1.2,
    };
    clouds.push(c);
    scene.add(c);
  }

  // ---------- câmera, enquadramento e mouse ----------
  const target = new THREE.Vector3();
  const base = new THREE.Vector3();
  const pointer = { x: 0, y: 0 };
  const smooth = { x: 0, y: 0 };

  function resize() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // a ilha fica à direita, deixando o lado esquerdo livre para o texto
    const dist = 43;
    const visH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const shift = Math.min(visH * camera.aspect * 0.19, 11);
    target.set(-shift, -1.5, 0);
    base.set(-shift, 9, dist);
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  window.addEventListener('pointermove', (e) => {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
  });

  // ---------- animação ----------
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let last = performance.now();
  const delta = () => { const now = performance.now(); const d = (now - last) / 1000; last = now; return d; };
  let active = true;
  let raf = 0;
  let t = 0;
  const BALL_CYCLE = 10;

  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(delta(), 0.05);
    t += dt;

    world.rotation.y = t * 0.07;
    world.position.y = Math.sin(t * 0.6) * 0.35;

    // bola: flutua, chacoalha, abre soltando luz e fecha de novo
    const c = t % BALL_CYCLE;
    const open = smoothstep(3.0, 3.5, c) * (1 - smoothstep(5.2, 5.8, c));
    const { hinge, beam, innerGlow, halo } = ball.userData;
    hinge.rotation.x = -open * 1.15;
    beam.material.opacity = open * 0.55;
    beam.scale.set(0.6 + open * 0.4, 0.4 + open * 0.6, 0.6 + open * 0.4);
    innerGlow.material.color.setHSL(0.55, 1, 0.75 + open * 0.2);
    halo.material.color.setHSL(0.55, 1, 0.6 + Math.sin(t * 3) * 0.15);
    ballPivot.position.y = BALL_Y + Math.sin(t * 1.3) * 0.3 + open * 0.4;
    ball.rotation.y = -world.rotation.y + Math.sin(t * 0.5) * 0.5 * (1 - open);
    ball.rotation.z = c < 1.4 ? Math.sin((c / 1.4) * Math.PI * 4) * 0.28 * (1 - c / 1.4) : 0;
    ball.rotation.x = 0.12 + Math.sin(t * 0.8) * 0.05;
    glow.scale.setScalar(8 + open * 5);
    glow.material.opacity = 0.75 + Math.sin(t * 2) * 0.15;
    ballLight.intensity = 5 + Math.sin(t * 2) * 1.5 + open * 12;

    // criaturas: andam, param para olhar em volta, piscam
    for (const cr of crew) {
      const moving = Math.sin(t * 0.32 + cr.phase) > -0.25;
      if (moving) cr.angle += cr.speed * dt;
      const a = cr.angle;
      cr.obj.position.set(Math.cos(a) * cr.radius, 0.5, Math.sin(a) * cr.radius);
      cr.obj.rotation.y = cr.speed > 0 ? -a : Math.PI - a;
      cr.obj.userData.animate(t + cr.phase, moving);
      blink(cr.obj, t, cr.phase);
    }

    // partículas (os brilhos sobem mais rápido quando a bola abre)
    const burst = 1 + open * 5;
    for (const p of [sparks, pollen]) {
      const arr = p.geometry.attributes.position.array;
      const { speed, spread } = p.userData;
      for (let i = 0; i < speed.length; i++) {
        arr[i * 3 + 1] += speed[i] * dt * (p === sparks ? 1.2 * burst : 0.35);
        arr[i * 3] += Math.sin(t + i) * dt * 0.08;
        if (arr[i * 3 + 1] > spread.y) arr[i * 3 + 1] = 0;
      }
      p.geometry.attributes.position.needsUpdate = true;
    }
    sparks.material.size = 0.24 + open * 0.14;

    for (const cl of clouds) {
      cl.userData.x += cl.userData.speed * dt;
      if (cl.userData.x > CLOUD_SPAN / 2) cl.userData.x -= CLOUD_SPAN;
      cl.position.set(cl.userData.x, cl.userData.y, cl.userData.z);
    }

    // câmera segue o mouse suavemente (efeito de profundidade)
    smooth.x += (pointer.x - smooth.x) * Math.min(1, dt * 2.5);
    smooth.y += (pointer.y - smooth.y) * Math.min(1, dt * 2.5);
    camera.position.set(base.x + smooth.x * 2.4, base.y - smooth.y * 1.4, base.z);
    camera.lookAt(target.x + smooth.x * 0.6, target.y - smooth.y * 0.3, target.z);

    renderer.render(scene, camera);
  }

  function start() {
    if (raf) return;
    delta();
    if (reduced) {
      t = 2;
      frame();
      cancelAnimationFrame(raf);
      raf = 0;
      return;
    }
    frame();
  }
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
  }

  start();
  return {
    setActive(on) {
      active = on;
      if (active) start();
      else stop();
    },
    // usado só para prints de teste: pula para um momento da animação
    seek(seconds) {
      t = seconds;
    },
  };
}

// inicializa e expõe para o resto da interface
const canvas = document.getElementById('scene');
const api = canvas ? createScene(canvas) : null;
if (!api) document.body.classList.add('no-webgl');
window.cobbleScene = api;
window.dispatchEvent(new Event('scene-ready'));
