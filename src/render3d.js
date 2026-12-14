/* Padel en Sevilla — rendu 3D (Three.js / WebGL).
   Lit l'état du moteur (window.PISTA) ; repère moteur : x droite, y vers le fond, z haut (mètres).
   Repère Three : X = x, Y = z, Z = -y. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { init as decorInit, setDecor } from './decor.js';

const E = window.PISTA, S = E.S;
const { CW, CL, SERV, R: BR, BACK_GLASS, BACK_TOP, sideProfile, netH } = E;
const V = (x, y, z) => new THREE.Vector3(x, z, -y);
const setV = (v, x, y, z) => v.set(x, z, -y);
const fromE = a => new THREE.Vector3(a[0], a[2], -a[1]);

let renderer, scene, camera, cv, W = 0, H = 0, DPR = 1, maxDPR = 2;
const VIEWS = { classic: { f: 1.4, fh: 0.64, cy: 0.5 }, shoulder: { f: 1.25, fh: 0.62, cy: 0.37 } };
let F = 500, CY = 300;

// ---------- Textures procédurales ----------
function srand(sd) { let s = sd >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = opts.data ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function grain(x, w, h, amt, seed, base) {
  const id = x.getImageData(0, 0, w, h), r = srand(seed);
  for (let i = 0; i < id.data.length; i += 4) { const n = (r() - 0.5) * amt; id.data[i] += n; id.data[i + 1] += n; id.data[i + 2] += n; }
  x.putImageData(id, 0, 0);
}

// ---------- Scène ----------
const M = {};   // matériaux partagés
function materials() {
  M.steel = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.45, metalness: 0.6 });
  M.turf = new THREE.MeshStandardMaterial({
    map: canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#1f5aa3'; x.fillRect(0, 0, w, h); grain(x, w, h, 38, 3);
      const r = srand(9); x.globalAlpha = 0.08; for (let i = 0; i < 900; i++) { x.fillStyle = r() < 0.5 ? '#0b3570' : '#4f86c9'; x.fillRect(r() * w, r() * h, 1, 2 + r() * 3); } }),
    roughness: 0.92, metalness: 0
  });
  M.turf.map.repeat.set(10 / 1.5, 20 / 1.5);
  M.line = new THREE.MeshStandardMaterial({ color: 0xf6f8fb, roughness: 0.8 });
  M.concrete = new THREE.MeshStandardMaterial({ color: 0x5b5d63, roughness: 0.95 });
  M.walk = new THREE.MeshStandardMaterial({
    map: canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#4a4548'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 2;
      for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * w / 4, 0); x.lineTo(i * w / 4, h); x.moveTo(0, i * h / 4); x.lineTo(w, i * h / 4); x.stroke(); } grain(x, w, h, 22, 5); }),
    roughness: 0.9
  });
  M.walk.emissiveMap = M.walk.map; M.walk.emissive = new THREE.Color(0xffffff); M.walk.emissiveIntensity = 0.22;
  M.walk.map.repeat.set(6, 6);
  M.ground = new THREE.MeshStandardMaterial({ color: 0x45404a, roughness: 1, emissive: 0x38333d, emissiveIntensity: 0.6 });
  M.hedge = new THREE.MeshStandardMaterial({
    map: canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#1f3526'; x.fillRect(0, 0, w, h); const r = srand(11);
      for (let i = 0; i < 2600; i++) { const g = 40 + r() * 70 | 0; x.fillStyle = `rgba(${g * 0.5 | 0},${g},${g * 0.6 | 0},0.7)`; x.beginPath(); x.ellipse(r() * w, r() * h, 2 + r() * 4, 1.5 + r() * 2.5, r() * 3, 0, 7); x.fill(); } }),
    roughness: 1
  });
  M.hedge.map.repeat.set(12, 1); M.hedge.emissiveMap = M.hedge.map; M.hedge.emissive = new THREE.Color(0xb8e0c0); M.hedge.emissiveIntensity = 0.75;
  // grillage : losanges de fil, mipmaps → se fond en voile sombre au loin
  M.mesh = new THREE.MeshStandardMaterial({
    map: canvasTex(64, 64, (x, w, h) => { x.fillStyle = 'rgba(150,160,172,0.16)'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(200,206,214,1)'; x.lineWidth = 5;
      x.beginPath(); x.moveTo(0, 0); x.lineTo(w, h); x.moveTo(w, 0); x.lineTo(0, h); x.stroke(); }),
    transparent: true, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.35, depthWrite: false, color: 0xa4abb4, emissive: 0x2a2f36
  });
  M.mesh.map.repeat.set(1 / 0.06, 1 / 0.06);
  const glassTex = canvasTex(256, 384, (x, w, h) => {   // un panneau (2 m × 3 m) : dégradé vertical + deux reflets obliques
    const g = x.createLinearGradient(0, h, 0, 0); g.addColorStop(0, '#2c4152'); g.addColorStop(0.75, '#5d7f99'); g.addColorStop(1, '#8fb2cc');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    const band = (u0, u1, a) => { x.fillStyle = `rgba(255,255,255,${a})`; x.beginPath(); x.moveTo(u0 * w, h * 0.95); x.lineTo(u1 * w, h * 0.95);
      x.lineTo((u1 + 0.2) * w, h * 0.04); x.lineTo((u0 + 0.2) * w, h * 0.04); x.fill(); };
    band(0.02, 0.14, 0.22); band(0.17, 0.2, 0.3);
  });
  glassTex.repeat.set(0.5, 1 / 3);
  M.glass = new THREE.MeshPhysicalMaterial({
    color: 0xd8efff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.26,
    emissive: 0xffffff, emissiveMap: glassTex, emissiveIntensity: 1.25,
    envMapIntensity: 3.2, side: THREE.DoubleSide, depthWrite: false, specularIntensity: 1, ior: 1.5
  });
  M.glassNear = new THREE.MeshPhysicalMaterial({ color: 0xcfe8ff, roughness: 0.05, transparent: true, opacity: 0.03, envMapIntensity: 0.6, side: THREE.DoubleSide, depthWrite: false });
  M.glassEdge = new THREE.MeshStandardMaterial({ color: 0x9fd2c8, emissive: 0x3d6a62, roughness: 0.1, transparent: true, opacity: 0.5 });
  M.clamp = new THREE.MeshStandardMaterial({ color: 0xc9ccd1, roughness: 0.25, metalness: 0.9 });
  M.netMesh = new THREE.MeshStandardMaterial({
    map: canvasTex(32, 32, (x, w, h) => { x.clearRect(0, 0, w, h); x.strokeStyle = '#d8dbe0'; x.lineWidth = 2; x.strokeRect(1, 1, w - 2, h - 2); }),
    transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.8, color: 0x30343c
  });
  M.netMesh.map.repeat.set(10 / 0.045, 1 / 0.045);
  M.netBand = new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.7 });
  M.ball = new THREE.MeshStandardMaterial({ color: 0xdff23a, roughness: 0.55, emissive: 0x3a4405, emissiveIntensity: 0.6 });
  M.lampHead = new THREE.MeshStandardMaterial({ color: 0x1a1e25, roughness: 0.6, metalness: 0.5 });
  M.lampFace = new THREE.MeshBasicMaterial({ color: 0xfff4dc });
  M.palm = new THREE.MeshStandardMaterial({ color: 0x141a24, roughness: 1 });
  M.silhouette = new THREE.MeshBasicMaterial({ color: 0x151b2d, fog: false });
}

function box(w, d, h, mat, x, y, z, cast) {   // boîte : largeur x, profondeur y, hauteur z, posée en (x, y, z bas)
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  setV(m.position, x, y, z + h / 2); if (cast) m.castShadow = true; m.receiveShadow = true; scene.add(m); return m;
}
function plane(w, d, mat, x, y, z) {   // plan horizontal
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; setV(m.position, x, y, z);
  m.receiveShadow = true; scene.add(m); return m;
}
// panneau vertical : le long de l'axe x (fond, ax='y') ou de l'axe y (côté, ax='x')
function vpanel(ax, c, a0, a1, z0, z1) {
  const w = a1 - a0, h = z1 - z0, g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, a0 + uv.getX(i) * w, z0 + uv.getY(i) * h);
  if (ax === 'y') g.translate((a0 + a1) / 2, (z0 + z1) / 2, -c);
  else { g.rotateY(Math.PI / 2); g.translate(c, (z0 + z1) / 2, -(a0 + a1) / 2); }
  return g;
}

function buildSky() {
  const g = new THREE.SphereGeometry(400, 32, 16);
  const v3 = () => new THREE.Vector3();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: v3() }, c0: { value: v3() }, c1: { value: v3() }, c2: { value: v3() }, c3: { value: v3() }, cg: { value: v3() }, sunC: { value: v3() } },   // couleurs : décor
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: `varying vec3 vD; uniform vec3 sunDir, c0, c1, c2, c3, cg, sunC;
      void main(){ float h = clamp(vD.y, -0.2, 1.0);
        vec3 c = mix(c0, c1, smoothstep(0.0, 0.06, h));
        c = mix(c, c2, smoothstep(0.06, 0.28, h));
        c = mix(c, c3, smoothstep(0.28, 0.85, h));
        float s = max(dot(vD, sunDir), 0.0); c += sunC * pow(s, 6.0) * (1.0 - smoothstep(0.0, 0.3, h));
        if (h < 0.0) c = cg;
        gl_FragColor = vec4(c, 1.0); }`
  });
  G.skyMat = mat; const sky = new THREE.Mesh(g, mat); sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
  // étoiles
  const r = srand(42), pts = [];
  for (let i = 0; i < 260; i++) { const a = r() * Math.PI * 2, e = 0.25 + r() * 1.2; pts.push(Math.cos(a) * Math.cos(e) * 380, Math.sin(e) * 380, Math.sin(a) * Math.cos(e) * 380); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const st = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.7, fog: false }));
  st.renderOrder = -9; scene.add(st); G.stars = st;
  // silhouettes lointaines : toits et palmiers de Séville
  const geos = [], r2 = srand(77);
  for (let i = 0; i < 90; i++) {
    const a = i / 90 * Math.PI * 2 + r2() * 0.03, d = 70 + r2() * 30, h = 4 + r2() * 12, w = 6 + r2() * 14;
    const b = new THREE.BoxGeometry(w, h, 4); b.translate(0, h / 2, 0); b.rotateY(-a + Math.PI / 2); b.translate(Math.cos(a) * d, 0, Math.sin(a) * d); geos.push(b);
  }
  const city = new THREE.Mesh(mergeGeometries(geos), M.silhouette); scene.add(city); G.city = city;
}

function palmTree(x, y, h, rnd) {
  const geos = [];
  const trunk = new THREE.CylinderGeometry(0.16, 0.26, h, 7); trunk.translate(0, h / 2, 0); geos.push(trunk);
  for (let k = 0; k < 9; k++) {
    const a = k / 9 * Math.PI * 2 + rnd() * 0.3, fr = new THREE.ConeGeometry(0.32, 3.2, 4, 1); fr.scale(1, 1, 0.12);
    fr.translate(0, 1.6, 0); fr.rotateX(1.25 + rnd() * 0.5); fr.rotateY(a); fr.translate(0, h, 0); geos.push(fr);
  }
  const m = new THREE.Mesh(mergeGeometries(geos), M.palm); setV(m.position, x, y, 0); scene.add(m);
}

const LAMPS = [];
function lightPole(x, y, face, shadow) {
  const h = 6.8;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, h, 8), M.steel); setV(pole.position, x, y, h / 2); scene.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.07, 0.07), M.steel); setV(arm.position, x + face * 0.35, y, h); scene.add(arm);
  const head = new THREE.Group(); setV(head.position, x + face * 0.75, y, h + 0.02);
  const hb = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 0.42), M.lampHead); head.add(hb);
  const hf = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.34), M.lampFace); hf.rotation.x = Math.PI / 2; hf.position.y = -0.085; head.add(hf);
  // orientation vers le centre de la piste
  const aim = V(face * 2.6 + x * 0.25, y * 0.55, 0); head.lookAt(aim); head.rotateX(-Math.PI / 2);
  scene.add(head);
  const sp = new THREE.SpotLight(0xfff0d8, 95, 34, 0.95, 0.55, 1.6);
  sp.position.copy(head.position); sp.target.position.copy(aim); scene.add(sp, sp.target);
  if (shadow) {
    sp.castShadow = true; sp.shadow.mapSize.set(1024, 1024); sp.shadow.camera.near = 2; sp.shadow.camera.far = 30;
    sp.shadow.bias = -0.0004; sp.shadow.normalBias = 0.02; sp.shadow.radius = 3;
  }
  LAMPS.push({ pos: head.position.clone(), sp });
}
function glowSprites() {
  const tex = canvasTex(128, 128, (x, w) => { const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgba(255,248,230,1)'); g.addColorStop(0.18, 'rgba(255,236,200,0.45)'); g.addColorStop(1, 'rgba(255,230,190,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); }, { clamp: true });
  const mat = new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
  for (const l of LAMPS) { const s = new THREE.Sprite(mat); s.position.copy(l.pos); s.position.y -= 0.12; s.scale.set(4.2, 4.2, 1); s.renderOrder = 5; scene.add(s); }
}

function buildEnvironment() {
  // petite scène « nuit au club » pour les reflets (vitres, métal, pala)
  const es = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying vec3 vD; void main(){ float h = vD.y; vec3 c = mix(vec3(0.18,0.13,0.12), vec3(0.6,0.42,0.33), smoothstep(-0.1,0.02,h)); c = mix(c, vec3(0.07,0.1,0.22), smoothstep(0.02,0.4,h)); gl_FragColor = vec4(c,1.0); }' }));
  es.add(sky);
  const lm = new THREE.MeshBasicMaterial({ color: 0xffffff }); lm.color.setScalar(9);
  for (const [x, y] of [[-6, 10.6], [6, 10.6], [-6, 1.5], [6, 1.5], [-6, -10.6], [6, -10.6]]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.7), lm); setV(p.position, x, y, 6.8); p.lookAt(0, 0, 0); es.add(p);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(es, 0.02).texture; pm.dispose();
  scene.environment = env; scene.environmentIntensity = 0.35;
}

function buildCourt() {
  const T = THREE;
  // sol extérieur, allée, socle, gazon
  G.ground = plane(120, 120, M.ground, 0, 0, -0.01);
  plane(2 * CW + 3.2, 2 * CL + 3.2, M.walk, 0, 0, 0);
  plane(2 * CW + 0.7, 2 * CL + 0.7, M.concrete, 0, 0, 0.004);
  plane(2 * CW, 2 * CL, M.turf, 0, 0, 0.008);
  // lignes
  const lg = [];
  const ln = (x0, y0, x1, y1) => { const l = Math.hypot(x1 - x0, y1 - y0), g = new T.PlaneGeometry(Math.abs(x1 - x0) > 0.01 ? l : 0.05, Math.abs(x1 - x0) > 0.01 ? 0.05 : l);
    g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, 0.012, -(y0 + y1) / 2); lg.push(g); };
  for (const sg of [1, -1]) { ln(-CW, sg * SERV, CW, sg * SERV); ln(0, sg * (SERV + 0.2), 0, 0); }
  const lines = new T.Mesh(mergeGeometries(lg), M.line); lines.receiveShadow = true; scene.add(lines);
  // haies et palmiers du club (décor « base ») : regroupés pour être masqués par les autres décors
  const n0 = scene.children.length;
  box(2 * CW + 12, 0.9, 2.4, M.hedge, 0, CL + 6, 0);
  box(0.9, 2 * CL + 12, 2.4, M.hedge, -CW - 6, 0, 0); box(0.9, 2 * CL + 12, 2.4, M.hedge, CW + 6, 0, 0);
  box(2 * CW + 12, 0.9, 2.4, M.hedge, 0, -CL - 6.5, 0);
  const rp = srand(31);
  for (const [x, y] of [[-CW - 8, CL + 9], [CW + 9, CL + 7], [-CW - 10, 2], [CW + 10, -3], [-CW - 9, -9], [CW + 8.5, CL + 14], [-2, CL + 13], [4, CL + 16]]) palmTree(x, y, 7 + rp() * 4, rp);
  G.club = new T.Group(); scene.children.slice(n0).forEach(o => G.club.add(o)); scene.add(G.club);

  // parois : vitres + grillage
  const glassG = [], meshG = [], clamps = [];
  const addGlass = (ax, c, a0, a1, z0, z1) => {
    glassG.push(vpanel(ax, c, a0, a1, z0, z1));
    for (const a of [a0 + 0.12, a1 - 0.12]) for (const z of [z0 + 0.35, z1 - 0.35]) clamps.push(ax === 'y' ? [a, c, z] : [c, a, z]);
  };
  // fond adverse complet ; fond côté joueur (y = -CL) : seulement une vitre très discrète, la caméra est derrière
  for (let x = -CW; x < CW - 1e-6; x += 2) { addGlass('y', CL, x, x + 2, 0, BACK_GLASS); meshG.push(vpanel('y', CL, x, x + 2, BACK_GLASS, BACK_TOP)); }
  const nearG = []; for (let x = -CW; x < CW - 1e-6; x += 2) nearG.push(vpanel('y', -CL, x, x + 2, 0, BACK_GLASS));
  const near = new T.Mesh(mergeGeometries(nearG), M.glassNear); near.renderOrder = 3; scene.add(near);
  const segs = [[-10, -8], [-8, -6], [-6, -4], [-4, -2], [-2, -1], [-1, 1], [1, 2], [2, 4], [4, 6], [6, 8], [8, 10]];
  for (const sx of [-CW, CW]) for (const [a0, a1] of segs) {
    const p = sideProfile((a0 + a1) / 2);
    if (p.door) { meshG.push(vpanel('x', sx, a0, a1, 2, p.top)); continue; }
    if (p.glass) addGlass('x', sx, a0, a1, 0, p.glass);
    meshG.push(vpanel('x', sx, a0, a1, p.glass, p.top));
  }
  const glass = new T.Mesh(mergeGeometries(glassG), M.glass); glass.renderOrder = 2; scene.add(glass);
  const fence = new T.Mesh(mergeGeometries(meshG), M.mesh); fence.renderOrder = 1; scene.add(fence);
  const cg = new T.CylinderGeometry(0.035, 0.035, 0.03, 10); cg.rotateX(Math.PI / 2);
  const ci = new T.InstancedMesh(cg, M.clamp, clamps.length), mt = new T.Matrix4(), q = new T.Quaternion();
  clamps.forEach((p, i) => { const side = Math.abs(p[0]) > CW - 0.01; q.setFromEuler(new T.Euler(0, side ? Math.PI / 2 : 0, 0));
    mt.compose(V(p[0] + (side ? -Math.sign(p[0]) * 0.016 : 0), p[1] + (side ? 0 : -Math.sign(p[1]) * 0.016), p[2]), q, new T.Vector3(1, 1, 1)); ci.setMatrixAt(i, mt); });
  scene.add(ci);
  // chants de vitre (liseré verdâtre visible de profil)
  const eg = [];
  for (let x = -CW; x <= CW + 1e-6; x += 2) { const b = new T.BoxGeometry(0.012, BACK_GLASS, 0.012); b.translate(x, BACK_GLASS / 2, -CL); eg.push(b); }
  scene.add(new T.Mesh(mergeGeometries(eg), M.glassEdge));
  // montants et lisses en acier
  const posts = [];
  for (let x = -CW; x <= CW + 1e-6; x += 2) posts.push([x, CL]);
  for (const sx of [-CW, CW]) for (const a of [-8, -6, -4, -2, -1, 1, 2, 4, 6, 8]) posts.push([sx, a]);
  const pg = new T.BoxGeometry(0.08, 4, 0.08); pg.translate(0, 2, 0);
  const pi = new T.InstancedMesh(pg, M.steel, posts.length);
  posts.forEach((p, i) => { mt.makeTranslation(p[0], 0, -p[1]); pi.setMatrixAt(i, mt); });
  pi.castShadow = true; scene.add(pi);
  const rails = [];
  const rail = (x0, y0, x1, y1, z, s) => { const l = Math.hypot(x1 - x0, y1 - y0), b = new T.BoxGeometry(Math.abs(x1 - x0) > 0.01 ? l : s, s, Math.abs(x1 - x0) > 0.01 ? s : l);
    b.translate((x0 + x1) / 2, z, -(y0 + y1) / 2); rails.push(b); };
  rail(-CW, CL, CW, CL, 4, 0.06); rail(-CW, CL, CW, CL, BACK_GLASS, 0.05);
  for (const sx of [-CW, CW]) { rail(sx, -CL, sx, CL, 4, 0.06); for (const sg of [1, -1]) { rail(sx, sg * 6, sx, sg * CL, 3, 0.05); rail(sx, sg * 1, sx, sg * 2, 2, 0.05); rail(sx, sg * 2, sx, sg * 6, 0.03, 0.05); rail(sx, -1, sx, 1, 0.03, 0.05); } }
  const rl = new T.Mesh(mergeGeometries(rails), M.steel); rl.castShadow = true; scene.add(rl);

  // projecteurs (les deux près du filet portent les ombres)
  for (const [x, y, f, sh] of [[-CW - 0.8, CL + 0.6, 1, false], [CW + 0.8, CL + 0.6, -1, false], [-CW - 0.8, 1.5, 1, true], [CW + 0.8, 1.5, -1, true],
    [-CW - 0.8, -CL - 0.6, 1, false], [CW + 0.8, -CL - 0.6, -1, false]]) lightPole(x, y, f, sh);
  glowSprites();
  G.hemi = new T.HemisphereLight(0x6a7cab, 0x3a3234, 0.8); scene.add(G.hemi);
  G.sun = new T.DirectionalLight(0xffffff, 0); scene.add(G.sun, G.sun.target);
}

// ---------- Filet ----------
const G = {};
function buildNet() {
  const T = THREE;
  G.net = new T.Group(); scene.add(G.net);
  const ng = new T.PlaneGeometry(2 * CW, 1, 40, 1), pos = ng.attributes.position;
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), top = pos.getY(i) > 0; pos.setY(i, top ? netH(x) : 0); }
  ng.computeVertexNormals();
  const nm = new T.Mesh(ng, M.netMesh); nm.renderOrder = 1; G.net.add(nm);
  const bg = [];
  for (let x = -CW; x < CW - 1e-6; x += 0.25) { const b = new T.BoxGeometry(0.25, 0.06, 0.01); b.translate(x + 0.125, (netH(x) + netH(x + 0.25)) / 2 - 0.03, 0); bg.push(b); }
  G.net.add(new T.Mesh(mergeGeometries(bg), M.netBand));
  const pg = []; for (const sx of [-CW, CW]) { const p = new T.CylinderGeometry(0.045, 0.045, 0.95, 10); p.translate(sx, 0.475, 0); pg.push(p); }
  const posts = new T.Mesh(mergeGeometries(pg), M.steel); posts.castShadow = true; G.net.add(posts);
}

// ---------- Balle ----------
let ball, ballShadow, trail, aimRing, aimDot, marks = [];
function buildBall() {
  const T = THREE;
  ball = new T.Mesh(new T.SphereGeometry(BR, 18, 12), M.ball); ball.castShadow = true; scene.add(ball);
  const seam = new T.Mesh(new T.TorusGeometry(BR * 0.98, BR * 0.07, 6, 24), new T.MeshStandardMaterial({ color: 0xf6fbe0, roughness: 0.6 }));
  seam.rotation.x = 1.1; ball.add(seam);
  const st = canvasTex(64, 64, (x, w) => { const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, 'rgba(0,0,10,0.55)'); g.addColorStop(1, 'rgba(0,0,10,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); }, { clamp: true });
  ballShadow = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: st, transparent: true, depthWrite: false }));
  ballShadow.rotation.x = -Math.PI / 2; ballShadow.renderOrder = 1; scene.add(ballShadow);
  const tm = new T.MeshBasicMaterial({ color: 0xe6f75a, transparent: true, opacity: 0.32, depthWrite: false, blending: T.AdditiveBlending });
  trail = new T.InstancedMesh(new T.SphereGeometry(BR, 8, 6), tm, 10); trail.frustumCulled = false; scene.add(trail);
  // cercle d'anticipation : où Valentin va frapper (doré et plus grand pour une balle haute)
  const flat = (g, mat) => { const m = new T.Mesh(g, mat); m.rotation.x = -Math.PI / 2; m.renderOrder = 2; m.visible = false; scene.add(m); return m; };
  const ringMat = () => new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, fog: false });
  aimRing = flat(new T.RingGeometry(0.42, 0.5, 40), ringMat());
  aimDot = flat(new T.CircleGeometry(0.1, 20), ringMat());
  // marques de rebond (les 4 derniers), qui s'effacent
  const mg = new T.RingGeometry(0.05, 0.11, 20);
  for (let i = 0; i < 4; i++) marks.push(flat(mg, new T.MeshBasicMaterial({ color: 0xf2ff9a, transparent: true, opacity: 0, depthWrite: false, fog: false })));
}
function updateMarkers(now) {
  const pl = S.pl, t = pl.tgt, on = S.phase === 'live' && S.des === pl && t && t.bx !== undefined && !(pl.swing >= 0 && pl.swingHit);
  aimRing.visible = aimDot.visible = !!on;
  if (on) {
    const hi = t.type === 'over', rem = Math.max(0, t.t - (S.t - pl.tgtAt));
    const pulse = 1 + 0.08 * Math.sin(now / 90), sc = (hi ? 1.25 : 0.8) * (0.85 + Math.min(1, rem / 1.2) * 0.6) * (hi ? pulse : 1);
    setV(aimRing.position, t.bx, t.by, 0.02); aimRing.scale.set(sc, sc, 1);
    setV(aimDot.position, t.bx, t.by, 0.021);
    const col = hi ? 0xffc34d : 0xe8f56a; aimRing.material.color.setHex(col); aimDot.material.color.setHex(col);
    aimRing.material.opacity = hi ? 0.95 : 0.7;
  }
  marks.forEach((m, i) => {
    const k = S.marks[i]; if (!k) { m.visible = false; return; }
    const age = S.t - k.t; m.visible = age < 1.6;
    setV(m.position, k.x, k.y, 0.016); m.material.opacity = Math.max(0, 0.85 * (1 - age / 1.6)); m.scale.setScalar(1 + age * 0.6);
  });
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
function updateBall() {
  const b = S.ball;
  setV(ball.position, b.x, b.y, b.z);
  // taille minimale à l'écran (sinon la balle disparaît au fond)
  const dist = ball.position.distanceTo(camera.position), px = BR * F / dist, k = Math.max(1, 3.0 / px);
  ball.scale.setScalar(k);
  ball.rotation.x -= b.vy * 0.02; ball.rotation.z -= b.vx * 0.02;
  setV(ballShadow.position, b.x, b.y, 0.015);
  const sc = (0.09 + b.z * 0.03) * Math.max(1, k * 0.7); ballShadow.scale.set(sc, sc, 1);
  ballShadow.material.opacity = Math.max(0.45, 1 - b.z / 6);
  const tr = b.trail;
  for (let i = 0; i < 10; i++) {
    const p = tr[i]; if (!p) { _s.setScalar(0); _m.compose(_p.set(0, -10, 0), _q, _s); trail.setMatrixAt(i, _m); continue; }
    _s.setScalar(k * (0.35 + 0.65 * i / tr.length)); _m.compose(_p.set(p[0], p[2], -p[1]), _q, _s); trail.setMatrixAt(i, _m);
  }
  trail.instanceMatrix.needsUpdate = true;
}

// ---------- Pala (géométrie partagée, couleur de cadre par joueur) ----------
const RK = {};
function racketParts() {
  const T = THREE;
  // tamis en goutte : plus large en haut, rétréci vers le cœur
  const shape = new T.Shape(), N = 64, HC = 0.27;   // centre du tamis à 27 cm du milieu du grip
  for (let i = 0; i <= N; i++) {
    const th = i / N * Math.PI * 2, cy = Math.cos(th), sx = Math.sin(th);
    const hw = 0.128 - 0.024 * Math.max(0, -cy) ** 1.6;
    const px = sx * hw, py = HC + cy * 0.15;
    i ? shape.lineTo(px, py) : shape.moveTo(px, py);
  }
  for (let v = -0.11; v <= 0.115; v += 0.026) for (let u = -0.1; u <= 0.1; u += 0.026) {
    const uu = u + (Math.round(v / 0.026) & 1 ? 0.013 : 0);
    if ((uu / 0.095) ** 2 + (v / 0.125) ** 2 < 1) { const h = new T.Path(); h.absarc(uu, HC + v, 0.0062, 0, Math.PI * 2, true); shape.holes.push(h); }
  }
  RK.head = new T.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.006, bevelSegments: 2, curveSegments: 6 });
  RK.head.translate(0, 0, -0.015);
  // cœur (deux bras) + col : une seule géométrie
  const fg = [];
  for (const sd of [-1, 1]) {
    const a = new T.Vector3(sd * 0.012, 0.065, 0), b = new T.Vector3(sd * 0.07, HC - 0.135, 0);
    const l = a.distanceTo(b), c = new T.CylinderGeometry(0.012, 0.014, l, 8); c.scale(1, 1, 1.6);
    c.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    c.translate((a.x + b.x) / 2, (a.y + b.y) / 2, 0); fg.push(c);
  }
  const neck = new T.CylinderGeometry(0.013, 0.016, 0.03, 10); neck.translate(0, 0.083, 0); fg.push(neck);
  RK.frameParts = mergeGeometries(fg);
  const grip = new T.CylinderGeometry(0.017, 0.019, 0.14, 12); grip.scale(1, 1, 0.8); RK.grip = grip;
  const butt = new T.CylinderGeometry(0.022, 0.02, 0.018, 12); butt.translate(0, -0.078, 0);
  const strap = new T.TorusGeometry(0.06, 0.0035, 6, 24); strap.scale(0.6, 1, 1); strap.translate(0, -0.14, 0.01);
  RK.dark = mergeGeometries([butt.toNonIndexed(), strap.toNonIndexed()]);
  const faceTex = canvasTex(256, 300, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#3a3f4a'); g.addColorStop(0.5, '#1b1e26'); g.addColorStop(1, '#2b2f38'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.globalAlpha = 0.18; for (let i = 0; i < w; i += 4) for (let j = 0; j < h; j += 4) { x.fillStyle = ((i + j) / 4) & 1 ? '#000' : '#555'; x.fillRect(i, j, 4, 4); }
    x.globalAlpha = 0.9; x.fillStyle = '#ffffff';
    x.beginPath(); for (let i = 0; i <= 20; i++) { const u = i / 20 * w; x.lineTo(u, h * 0.30 + Math.cos(i / 20 * 4) * 18); }
    for (let i = 20; i >= 0; i--) { const u = i / 20 * w; x.lineTo(u, h * 0.21 + Math.cos(i / 20 * 4) * 18); } x.fill();
    x.fillStyle = '#f2efe6'; x.globalAlpha = 0.85; x.fillRect(0, h * 0.34, w, 3);
  }, { clamp: true });
  faceTex.repeat.set(1 / 0.27, 1 / 0.31); faceTex.offset.set(0.5, 0.5 - HC / 0.31);
  RK.faceTex = faceTex;
  const gripTex = canvasTex(64, 128, (x, w, h) => { x.fillStyle = '#efeee9'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(0,0,0,0.12)'; x.lineWidth = 3;
    for (let j = -h; j < h * 2; j += 14) { x.beginPath(); x.moveTo(0, j); x.lineTo(w, j + 18); x.stroke(); } });
  RK.gripMat = new T.MeshStandardMaterial({ map: gripTex, roughness: 0.9 });
  RK.darkMat = new T.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.6 });
}
function buildRacket(color) {
  const T = THREE, grp = new T.Group();
  if (!RK.head) racketParts();
  const frameMat = new T.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.25 });
  const faceMat = new T.MeshStandardMaterial({ map: RK.faceTex, color: new T.Color(color).lerp(new T.Color(0xffffff), 0.35), roughness: 0.35, metalness: 0.2 });
  const hm = new T.Mesh(RK.head, [faceMat, frameMat]); hm.castShadow = true; grp.add(hm);
  const fp = new T.Mesh(RK.frameParts, frameMat); fp.castShadow = true; grp.add(fp);
  grp.add(new T.Mesh(RK.grip, RK.gripMat), new T.Mesh(RK.dark, RK.darkMat));
  scene.add(grp);
  return grp;
}

// ---------- Personnages ----------
// Modèles : assets/valentin.glb (Superhero_Male peint) et assets/agathe.glb (Superhero_Female peint) ; les adversaires
// sont des clones du modèle masculin avec leur propre texture (même squelette pour tous : même animation).
const LOOKS = {
  valentin: { glb: 'valentin', frame: 0xe8573d, H: 1.81 },
  agathe: { glb: 'agathe', frame: 0x2aa7a0, H: 1.767, tail: 0x5a3b26 },
  paco: { glb: 'valentin', tex: 'assets/paco.jpg', frame: 0xc9a227, H: 1.81 },
  manolo: { glb: 'valentin', tex: 'assets/manolo.jpg', frame: 0x8a8f98, H: 1.81 },
  rocio: { glb: 'agathe', tex: 'assets/rocio.jpg', frame: 0xf06ba8, H: 1.767, tail: 0x2b1a12 },
  macarena: { glb: 'agathe', tex: 'assets/macarena.jpg', frame: 0xffffff, H: 1.767, tail: 0x141012 },
  santome: { glb: 'valentin', tex: 'assets/santome.jpg', frame: 0xf2c230, H: 1.81 },
  barral: { glb: 'valentin', tex: 'assets/barral.jpg', frame: 0x2d6fd6, H: 1.81 },
  sacha: { glb: 'valentin', tex: 'assets/sacha.jpg', frame: 0x1b2335, H: 1.81, brow: 0x2a1c14 },
  aymeric: { glb: 'valentin', tex: 'assets/aymeric.jpg', frame: 0xf2f2f2, H: 1.81, brow: 0x1e1a18 }
};
const PL = [];   // une instance par joueur du moteur (même ordre que S.players)
let playersReady = false;
const CHILD = { pelvis: 'spine_01', spine_01: 'spine_02', spine_02: 'spine_03', spine_03: 'neck_01', neck_01: 'Head',
  upperarm_r: 'lowerarm_r', lowerarm_r: 'hand_r', hand_r: 'middle_01_r', upperarm_l: 'lowerarm_l', lowerarm_l: 'hand_l', hand_l: 'middle_01_l',
  thigh_r: 'calf_r', calf_r: 'foot_r', foot_r: 'ball_r', thigh_l: 'calf_l', calf_l: 'foot_l', foot_l: 'ball_l' };

const GLB = {}, TEX = {}, USED = {};   // caches : modèles, textures, scène d'origine déjà utilisée
async function loadAssets(list) {
  const T = THREE, loader = new GLTFLoader(), texLoader = new T.TextureLoader();
  const looks = list.map(p => LOOKS[p.model] || LOOKS.valentin);
  await Promise.all([...new Set(looks.map(L => L.glb))].filter(n => !GLB[n]).map(async n => { GLB[n] = await loader.loadAsync(`assets/${n}.glb`); }));
  await Promise.all([...new Set(looks.filter(L => L.tex).map(L => L.tex))].filter(t => !TEX[t]).map(async u => {
    const t = await texLoader.loadAsync(u); t.flipY = false; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; TEX[u] = t; }));
}
// maillot au prénom d'un invité : on efface le nom imprimé dans la texture et on écrit le sien (même place, même couleur de fond)
const JERSEY = { valentin: { cx: 146, y0: 778, y1: 806 }, agathe: { cx: 150, y0: 726, y1: 760 } };
function jerseyTex(base, name, glb) {
  const J = JERSEY[glb], img = base.image, W = img.width || 1024, k = W / 1024;
  const c = document.createElement('canvas'); c.width = W; c.height = img.height || W;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
  const x0 = Math.round((J.cx - 104) * k), y0 = Math.round((J.y0 - 5) * k), w = Math.round(208 * k), h = Math.round((J.y1 - J.y0 + 10) * k);
  const d = g.getImageData(x0, y0 - Math.round(8 * k), w, h + Math.round(16 * k)).data, rs = [], gs = [], bs = [];
  for (let i = 0; i < d.length; i += 4) if (Math.min(d[i], d[i + 1], d[i + 2]) < 190) { rs.push(d[i]); gs.push(d[i + 1]); bs.push(d[i + 2]); }
  const med = a => a.sort((u, v) => u - v)[a.length >> 1] || 0;
  g.fillStyle = `rgb(${med(rs)},${med(gs)},${med(bs)})`; g.fillRect(x0, y0, w, h);
  const txt = name.toUpperCase(); let fs = Math.round((J.y1 - J.y0) * 1.15 * k);
  g.font = `800 ${fs}px Arial, Helvetica, sans-serif`;
  while (g.measureText(txt).width > 196 * k && fs > 10) { fs--; g.font = `800 ${fs}px Arial, Helvetica, sans-serif`; }
  g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(txt, J.cx * k, (J.y0 + J.y1) / 2 * k + 1);
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function instance(p) {
  const L = LOOKS[p.model] || LOOKS.valentin, src = GLB[L.glb];
  const map = L.tex && p.jersey && JERSEY[L.glb] ? jerseyTex(TEX[L.tex], p.jersey, L.glb) : TEX[L.tex];
  const root = USED[L.glb] ? cloneSkinned(src.scene) : src.scene; USED[L.glb] = true;
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    if (o.material) { o.material = o.material.clone(); o.material.roughness = 0.75; o.material.metalness = 0;
      if (L.tex && o.material.map && o.material.map.image && o.material.map.image.width >= 512) o.material.map = map;
      if (L.brow && /Hair/.test(o.material.name)) o.material.color.set(L.brow); } } });   // sourcils teintés
  return makeInstance(root, p, L);
}
async function loadPlayers() {
  await loadAssets(S.players);
  for (const p of S.players) PL.push(instance(p));
  playersReady = true;
}
// deux téléphones : on remplace les joueurs dont l'apparence a changé (prénoms des humains, équipier IA)
async function swapPlayers() {
  await loadAssets(S.players);
  playersReady = false;
  for (let i = 0; i < PL.length; i++) {
    const P = PL[i]; if (P.model === P.pl.model && P.h === P.pl.h && P.jersey === P.pl.jersey) continue;
    scene.remove(P.root, P.racket);
    P.root.traverse(o => { if (o.isMesh && o.material) o.material.dispose(); });
    P.racket.traverse(o => { if (o.isMesh) [].concat(o.material).forEach(m => { if (m !== RK.gripMat && m !== RK.darkMat) m.dispose(); }); });
    PL[i] = instance(P.pl);
  }
  setDecor(S.opp);
  playersReady = true;
}
// changement d'adversaires (tour suivant du tournoi) : on remplace les instances de l'équipe 1
async function swapOpponents() {
  const opp = S.players.filter(p => p.team === 1);
  await loadAssets(opp);
  playersReady = false;
  for (let i = 0; i < PL.length; i++) {
    const P = PL[i]; if (P.pl.team !== 1) continue;
    scene.remove(P.root, P.racket);
    P.root.traverse(o => { if (o.isMesh && o.material) o.material.dispose(); });
    P.racket.traverse(o => { if (o.isMesh) [].concat(o.material).forEach(m => { if (m !== RK.gripMat && m !== RK.darkMat) m.dispose(); }); });
    PL[i] = instance(P.pl);
  }
  setDecor(S.opp);
  playersReady = true;
}

function makeInstance(root, pl, L) {
  const T = THREE, P = { pl, model: pl.model, h: pl.h, jersey: pl.jersey };
  const scale = pl.h / L.H;
  root.scale.setScalar(scale); root.rotation.y = 0; root.position.set(0, 0, 0);
  scene.add(root); root.updateMatrixWorld(true);
  const bones = {}; root.traverse(o => { if (o.isBone) bones[o.name] = o; });
  // queue de cheval (modèle féminin chauve) : petite géométrie attachée à l'os de la tête, construite au repos (face +Z)
  if (L.tail) {
    const hd = bones.Head, inv = hd.matrixWorld.clone().invert(), k = L.H / 1.767 * scale;
    const g1 = new T.SphereGeometry(0.052, 12, 9); g1.scale(1, 0.9, 0.85); g1.translate(0, 1.665, -0.105);
    const g2 = new T.CylinderGeometry(0.034, 0.012, 0.24, 9, 3); g2.translate(0, -0.12, 0); g2.rotateX(-0.28); g2.translate(0, 1.655, -0.13);
    const hair = mergeGeometries([g1.toNonIndexed(), g2.toNonIndexed()]); hair.scale(k, k, k); hair.applyMatrix4(inv);
    const m = new T.Mesh(hair, new T.MeshStandardMaterial({ color: L.tail, roughness: 0.8 })); m.castShadow = true; hd.add(m);
  }
  // le modèle regarde +Z : on le tourne vers le filet (équipe du bas) ou vers nous (équipe du fond)
  root.rotation.y = pl.team ? 0 : Math.PI;
  root.updateMatrixWorld(true);
  P.root = root; P.bones = bones; P.scale = scale; P.face = pl.team ? Math.PI : 0;
  P.rest = {};
  for (const [n, b] of Object.entries(bones)) P.rest[n] = { qw: b.getWorldQuaternion(new T.Quaternion()), p: b.getWorldPosition(new T.Vector3()), ql: b.quaternion.clone() };
  const rp = n => P.rest[n].p;
  P.L0 = rp('thigh_l').clone().sub(rp('thigh_r')).normalize();             // gauche du personnage au repos
  P.len = {
    upR: rp('upperarm_r').distanceTo(rp('lowerarm_r')), loR: rp('lowerarm_r').distanceTo(rp('hand_r')),
    upL: rp('upperarm_l').distanceTo(rp('lowerarm_l')), loL: rp('lowerarm_l').distanceTo(rp('hand_l')),
    th: rp('thigh_r').distanceTo(rp('calf_r')), ca: rp('calf_r').distanceTo(rp('foot_r'))
  };
  P.pelvisH = rp('pelvis').y; P.ankleH = rp('foot_r').y;
  P.d0 = {}; for (const [a, c] of Object.entries(CHILD)) P.d0[a] = rp(c).clone().sub(rp(a)).normalize();
  P.d0.Head = new T.Vector3(0, 1, 0);
  // charnières de repos : coude (bras en T, paume vers le bas : le coude se plie vers l'avant du personnage)
  const FWD = new T.Vector3(0, 0, pl.team ? 1 : -1);
  P.h0 = { armR: P.d0.upperarm_r.clone().cross(FWD).normalize(), armL: P.d0.upperarm_l.clone().cross(FWD).normalize(), leg: P.L0.clone() };
  P.palm0 = new T.Vector3(0, -1, 0);
  // doigts : main droite serrée sur le grip, main gauche détendue
  const curl = (side, ang, thumbAng) => {
    for (const f of ['index', 'middle', 'ring', 'pinky', 'thumb']) for (let k = 1; k <= 3; k++) {
      const n = `${f}_0${k}_${side}`, b = bones[n], c = bones[`${f}_0${k + 1}_${side}`] || bones[`${f}_04_leaf_${side}`]; if (!b || !c) continue;
      const d = P.rest[c.name] ? P.rest[c.name].p.clone().sub(rp(n)).normalize() : null; if (!d) continue;
      const ax = d.clone().cross(P.palm0).normalize(); if (ax.lengthSq() < 0.5) continue;
      const axL = ax.applyQuaternion(P.rest[n].qw.clone().invert());
      const a = f === 'thumb' ? thumbAng * (k === 1 ? 0.3 : 0.6) : ang * (k === 1 ? 0.9 : 1.05);
      b.quaternion.copy(P.rest[n].ql).multiply(new T.Quaternion().setFromAxisAngle(axL, a));
    }
  };
  curl('r', 1.45, 0.9); curl('l', 0.35, 0.2);
  P.racket = buildRacket(L.frame);
  return P;
}

const _b0 = new THREE.Matrix4(), _b1 = new THREE.Matrix4(), _qa = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
function basis(m, d, s) {   // base orthonormée (d, s⊥, d×s)
  _v1.copy(d).normalize(); _v2.copy(s).addScaledVector(_v1, -_v1.dot(s)).normalize(); _v3.crossVectors(_v1, _v2);
  return m.makeBasis(_v1, _v2, _v3);
}
// oriente un os en monde : sa direction de repos d0 → d1, son axe secondaire s0 → s1
function aimBone(P, name, d1, s1, s0) {
  const b = P.bones[name], r = P.rest[name];
  basis(_b0, P.d0[name], s0); basis(_b1, d1, s1);
  _b1.multiply(_b0.transpose());
  _qa.setFromRotationMatrix(_b1).multiply(r.qw);
  b.parent.getWorldQuaternion(_qp);
  b.quaternion.copy(_qp.invert().multiply(_qa));
  b.updateMatrixWorld(true);
}
function ik(a, c, l1, l2, pole) {   // renvoie le coude/genou (THREE.Vector3)
  const d = c.clone().sub(a); let L = d.length(); const mx = l1 + l2 - 0.002;
  if (L > mx) { d.multiplyScalar(mx / L); L = mx; }
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const dn = d.clone().normalize(), p = pole.clone().addScaledVector(dn, -pole.dot(dn)).normalize();
  return { mid: a.clone().addScaledVector(dn, x).addScaledVector(p, h), end: a.clone().add(d) };
}
const UP = new THREE.Vector3(0, 1, 0);
function updatePlayer(P) {
  const T = THREE, pl = P.pl, sk = E.skeleton(pl), bn = P.bones, wp = n => bn[n].getWorldPosition(new T.Vector3());
  const face = P.face, s = E.sg(pl);
  setV(P.root.position, pl.x, pl.y, 0);
  P.root.updateMatrixWorld(true);
  const crouch = sk.ps.crouch * pl.k;
  const pelvisW = V(pl.x, pl.y, P.pelvisH - crouch * 1.1 + (sk.ps.jump || 0));
  bn.pelvis.position.copy(bn.pelvis.parent.worldToLocal(pelvisW.clone()));
  // directions (angle local du moteur → monde, en tenant compte du sens du joueur)
  const left = a => { const r = E.v3.rotZ([1, 0, 0], a + face); return V(-r[0], -r[1], 0).normalize(); };
  const lean = 0.18 + sk.ps.crouch * 0.9 + sk.ps.run * 0.12;
  const fwd = a => { const r = E.v3.rotZ([0, 1, 0], a + face); return V(r[0], r[1], 0); };
  const upLean = a => UP.clone().multiplyScalar(Math.cos(lean)).addScaledVector(fwd(a), Math.sin(lean)).normalize();
  const L0 = P.L0;
  aimBone(P, 'pelvis', upLean(sk.hipYaw).lerp(UP, 0.6).normalize(), left(sk.hipYaw), L0);
  const yaws = [sk.hipYaw + (sk.yaw - sk.hipYaw) * 0.4, sk.hipYaw + (sk.yaw - sk.hipYaw) * 0.75, sk.yaw];
  ['spine_01', 'spine_02', 'spine_03'].forEach((n, i) => aimBone(P, n, upLean(yaws[i]), left(yaws[i]), L0));
  // tête : regarde la balle (limité)
  const b = S.ball, hp = wp('Head');
  const lx = s * (b.x - pl.x), ly = s * (b.y - pl.y);
  let look = Math.atan2(-lx, Math.max(0.3, ly));
  look = Math.max(sk.yaw - 1.1, Math.min(sk.yaw + 1.1, look));
  aimBone(P, 'neck_01', upLean(sk.yaw * 0.5 + look * 0.5).lerp(UP, 0.5).normalize(), left(sk.yaw * 0.5 + look * 0.5), L0);
  const pitch = Math.atan2(b.z - hp.y, Math.max(0.5, Math.hypot(lx, ly)));
  const hu = UP.clone().multiplyScalar(Math.cos(-pitch * 0.4 + 0.05)).addScaledVector(fwd(look), Math.sin(-pitch * 0.4 + 0.05)).normalize();
  aimBone(P, 'Head', hu, left(look), L0);

  // bras : IK (longueurs du modèle) vers les poignets du moteur, coudes orientés comme le moteur
  const arm = (side, wrE, elE, shE) => {
    const r = side === 'r', up = r ? 'upperarm_r' : 'upperarm_l', lo = r ? 'lowerarm_r' : 'lowerarm_l';
    const shW = wp(up), tgt = fromE(wrE).add(shW.clone().sub(fromE(shE)));   // décalage épaule modèle/moteur
    const pole = fromE(elE).sub(fromE(shE)).normalize();
    const sol = ik(shW, tgt, r ? P.len.upR : P.len.upL, r ? P.len.loR : P.len.loL, pole);
    const dU = sol.mid.clone().sub(shW).normalize(), dF = sol.end.clone().sub(sol.mid).normalize();
    let h = dU.clone().cross(dF); const bend = h.length();
    const hFallback = dU.clone().cross(pole.clone().negate()).normalize();
    h = bend > 0.15 ? h.normalize() : hFallback.lerp(h.normalize(), bend / 0.15).normalize();
    const h0 = r ? P.h0.armR : P.h0.armL;
    aimBone(P, up, dU, h, h0); aimBone(P, lo, dF, h, h0);
    return { dF, end: sol.end };
  };
  const ra = arm('r', sk.wrR, sk.elR, sk.shR);
  arm('l', sk.wrL, sk.elL, sk.shL);
  // main droite tenant la pala : pouce vers le tamis, paume vers la face
  const rf = E.racketFrame(sk.wrR, sk.rkAx, s), a = fromE(rf.a).normalize(), n = fromE(rf.n).normalize();
  const dH = n.clone().cross(a).normalize().lerp(ra.dF, 0.35).normalize();
  aimBone(P, 'hand_r', dH, n, P.palm0);
  aimBone(P, 'hand_l', wp('hand_l').sub(wp('lowerarm_l')).normalize(), UP.clone().negate().lerp(left(sk.yaw), 0.5), P.palm0);
  const palm = wp('hand_r').addScaledVector(dH, 0.075 * P.scale).addScaledVector(n, 0.02);
  P.racket.position.copy(palm);
  const bx = a.clone().cross(n).normalize();   // X = a × n (base directe X, Y=a, Z=n)
  _b1.makeBasis(bx, a, n);
  P.racket.quaternion.setFromRotationMatrix(_b1);

  // jambes : IK vers les pieds du moteur, genoux dans la direction du moteur
  for (const sd of ['r', 'l']) {
    const lg = sk.legs[sd === 'r' ? 'R' : 'L'], th = 'thigh_' + sd, ca = 'calf_' + sd, ft = 'foot_' + sd;
    const hipW = wp(th), f = lg.foot, tgt = V(f[0], f[1], f[2] - 0.09 * pl.k + P.ankleH);
    const pole = fromE(lg.knee).sub(fromE(lg.hip)).normalize().add(fwd(sk.hipYaw).multiplyScalar(0.6)).normalize();
    const sol = ik(hipW, tgt, P.len.th, P.len.ca, pole);
    const dT = sol.mid.clone().sub(hipW).normalize(), dS = sol.end.clone().sub(sol.mid).normalize();
    let h = dT.clone().cross(dS); const bend = h.length();
    h = bend > 0.08 ? h.normalize() : left(sk.hipYaw);
    aimBone(P, th, dT, h, P.h0.leg); aimBone(P, ca, dS, h, P.h0.leg);
    const toe = fwd(sk.hipYaw + (sd === 'r' ? -0.25 : 0.25)).add(new T.Vector3(0, -0.45, 0)).normalize();
    aimBone(P, ft, toe, left(sk.hipYaw), P.h0.leg);
  }
}
function updatePlayers() { if (playersReady) for (const P of PL) updatePlayer(P); }

// ---------- Caméra ----------
function applyProjection() {
  const v = VIEWS[E.CAM.mode];
  F = Math.min(W * v.f, H * v.fh); CY = H * v.cy;
  const n = 0.1, f = 500;
  camera.projectionMatrix.makePerspective(-n * (W / 2) / F, n * (W / 2) / F, n * CY / F, -n * (H - CY) / F, n, f);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
let ENV = null;
function syncCamera() {
  if (ENV) ENV.rotation.y = S.pl && S.pl.team ? Math.PI : 0;
  const C = E.CAM; setV(camera.position, C.x, C.y, C.z); camera.up.set(0, 1, 0); camera.lookAt(C.tx, C.tz, -C.ty);
}
function applyCam() { E.camUpdate(-1); syncCamera(); applyProjection(); }
function resize() {
  W = innerWidth; H = innerHeight; DPR = Math.min(window.devicePixelRatio || 1, maxDPR);
  renderer.setPixelRatio(DPR); renderer.setSize(W, H, false);
  applyProjection();
}

// ---------- Boucle de rendu ----------
let perfN = 0, perfT = 0, lastT = 0;
function frame(now, dt) {
  syncCamera();
  updateBall(); updateMarkers(now);
  updatePlayers();
  renderer.render(scene, camera);
  // résolution adaptative
  if (++perfN > 20) perfT += now - lastT;
  if (perfN === 80) { if (perfT / 60 > 19 && DPR > 1) { maxDPR = Math.max(1, DPR - 0.5); resize(); } perfN = 0; perfT = 0; }
  lastT = now;
}

async function init(canvas) {
  cv = canvas;
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!window.__PISTA_TEST });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x1f2338, 30, 110);
  camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500); camera.matrixAutoUpdate = true;
  materials(); buildEnvironment(); buildSky(); buildCourt(); buildNet();
  // décor fixe (piste, parois, lumières, décor de chaque tour) dans un groupe : pour un joueur de l'équipe du fond (deux téléphones),
  // on le fait pivoter d'un demi-tour, pour qu'il ait lui aussi la vitre discrète derrière lui et les tribunes en face ; la piste est symétrique
  ENV = new THREE.Group(); for (const o of scene.children.slice()) ENV.add(o); scene.add(ENV);
  buildBall();
  const envScene = Object.assign(Object.create(ENV), { add: (...o) => ENV.add(...o), fog: scene.fog });
  decorInit({ scene: envScene, canvasTex, srand, CW, CL, sky: G.skyMat, stars: G.stars, city: G.city, club: G.club, ground: G.ground, hemi: G.hemi, sun: G.sun });
  setDecor(S.opp);
  resize(); addEventListener('resize', resize);
  await loadPlayers();
}
function project(x, y, z) {   // pour les tests : point monde → pixels écran
  const v = V(x, y, z).project(camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H, F / V(x, y, z).applyMatrix4(camera.matrixWorldInverse).negate().z];
}
function draw() { syncCamera(); updateBall(); updateMarkers(performance.now()); updatePlayers(); renderer.render(scene, camera); }
const info = () => `${renderer.info.render.calls} appels · ${(renderer.info.render.triangles / 1000).toFixed(0)}k tri · ×${DPR}`;
export default { init, swapOpponents, swapPlayers, frame, applyCam, resize, draw, P: project, info, players: () => PL, canvas: () => cv, three: () => ({ renderer, scene, camera }) };
