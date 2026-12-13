/* Padel en Sevilla — décors autour de la piste, un par tour du tournoi (ROUNDS) ; ?decor=feria|plaza|rio|base force un décor.
   Chaque décor est construit à la première utilisation dans son propre groupe, puis seulement masqué/affiché.
   Tout est fusionné en quelques maillages, sans lumière ni ombre supplémentaires (budget 60 i/s sur iPhone).
   Repère moteur : x droite, y fond, z haut ; Three : X = x, Y = z, Z = -y. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const T = THREE;
const FORCED = (() => { try { const d = new URLSearchParams(location.search).get('decor'); return ['feria', 'plaza', 'rio', 'base'].includes(d) ? d : null; } catch (e) { return null; } })();
export const ROUNDS = ['plaza', 'rio', 'base', 'feria'];   // Los Abuelos (coucher de soleil), Las Trianeras (Triana, heure bleue), Los Rayos (club, nuit), finale (Feria)

// ---------- Réglages d'ambiance (ciel, brume, lumière d'ambiance) ----------
const SKIES = {
  base: { c: [[0.788, 0.541, 0.369], [0.353, 0.29, 0.431], [0.114, 0.165, 0.322], [0.043, 0.078, 0.188]], g: [0.17, 0.16, 0.19], sun: [1, 0.7, 0.45, 0.35], dir: [0.6, 0.02, -0.8], stars: 0.7 },
  feria: { c: [[0.46, 0.27, 0.28], [0.26, 0.17, 0.32], [0.11, 0.11, 0.27], [0.035, 0.05, 0.15]], g: [0.2, 0.15, 0.13], sun: [1, 0.6, 0.4, 0.25], dir: [0.1, 0.02, -1], stars: 0.55 },
  plaza: { c: [[1.0, 0.70, 0.42], [0.97, 0.60, 0.46], [0.56, 0.62, 0.78], [0.27, 0.44, 0.72]], g: [0.42, 0.3, 0.25], sun: [1, 0.82, 0.55, 1.1], dir: [-0.75, 0.05, -0.65], stars: 0 },
  rio: { c: [[0.93, 0.52, 0.34], [0.44, 0.36, 0.55], [0.14, 0.21, 0.47], [0.04, 0.08, 0.24]], g: [0.08, 0.09, 0.16], sun: [1, 0.55, 0.35, 0.45], dir: [0.35, 0.01, -0.95], stars: 0.45 }
};
const CONF = {
  base: { sky: SKIES.base, fog: [0x1f2338, 30, 110], hemi: [0x6a7cab, 0x3a3234, 0.8], hedges: true, palms: true, city: true },
  feria: { sky: SKIES.feria, fog: [0x2a2034, 40, 150], hemi: [0x8270a0, 0x6a4a28, 0.9], hedges: false, palms: false, city: true },
  plaza: { sky: SKIES.plaza, fog: [0xd9ab8c, 60, 280], hemi: [0xffd6ae, 0x7a5442, 1.15], sunLight: [0xffb46e, 1.3], hedges: false, palms: false, city: false },
  rio: { sky: SKIES.rio, fog: [0x2b3460, 50, 260], hemi: [0x6474b4, 0x352a3a, 0.85], hedges: false, palms: false, city: false }
};

// ---------- Outils ----------
let X;   // contexte : scene, root (groupe du décor en construction), canvasTex, srand, CW, CL, sky, stars, city, club, ground, hemi, sun
const V = (x, y, z) => new T.Vector3(x, z, -y);
const ni = g => (g.index ? g.toNonIndexed() : g);
function add(geos, mat, order) { const m = new T.Mesh(mergeGeometries(geos.map(ni)), mat); if (order !== undefined) m.renderOrder = order; X.root.add(m); return m; }
// teinte par sommet, ombrée selon l'orientation (lumière douce venant de « lit »)
function paint(g, hex, lit = [0.3, 0.8, 0.5], amb = 0.62) {
  g = ni(g); const c = new T.Color(hex), n = g.attributes.normal, L = new T.Vector3(...lit).normalize(), out = [];
  for (let i = 0; i < n.count; i++) { const k = amb + (1 - amb) * Math.max(0, n.getX(i) * L.x + n.getY(i) * L.y + n.getZ(i) * L.z); out.push(c.r * k, c.g * k, c.b * k); }
  g.setAttribute('color', new T.Float32BufferAttribute(out, 3)); return g;
}
const at = (g, x, y, z, ry = 0) => { if (ry) g.rotateY(ry); g.translate(x, z, -y); return g; };   // place une géométrie (repère moteur)
function boxG(w, d, h) { const g = new T.BoxGeometry(w, h, d); g.translate(0, h / 2, 0); return g; }
// coordonnées de texture « au mètre » (fenêtres, briques de taille constante)
function worldUV(g, su, sv, off = 0) {
  g = ni(g); const p = g.attributes.position, n = g.attributes.normal, uv = [];
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(n.getY(i)) > 0.7) { uv.push(0.001, 0.001); continue; }
    const u = Math.abs(n.getX(i)) > Math.abs(n.getZ(i)) ? p.getZ(i) : p.getX(i);
    uv.push(u / su + off, p.getY(i) / sv);
  }
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); return g;
}
function quad(a, b, c, d, uvs) {   // 4 points (Three), uvs [u,v]×4
  const g = new T.BufferGeometry(), P = [a, b, c, a, c, d], U = [uvs[0], uvs[1], uvs[2], uvs[0], uvs[2], uvs[3]];
  g.setAttribute('position', new T.Float32BufferAttribute(P.flatMap(p => [p.x, p.y, p.z]), 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(U.flat(), 2)); g.computeVertexNormals(); return g;
}
function glowTex() {
  return X.canvasTex(64, 64, (x, w) => { const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgba(255,244,214,1)'); g.addColorStop(0.25, 'rgba(255,214,150,0.55)'); g.addColorStop(1, 'rgba(255,200,120,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); }, { clamp: true });
}
function points(pos, size, tex, color = 0xffffff, fog = true) {   // halos lumineux (1 appel)
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  const p = new T.Points(g, new T.PointsMaterial({ map: tex, size, color, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog }));
  p.renderOrder = 4; X.root.add(p); return p;
}
function palmGeo(x, y, h, rnd) {   // palmier fusionnable (couleurs par sommet)
  const gs = [];
  const tr = new T.CylinderGeometry(0.15, 0.25, h, 6); tr.translate(0, h / 2, 0); gs.push(paint(tr, 0x5a4636));
  for (let k = 0; k < 9; k++) {
    const a = k / 9 * Math.PI * 2 + rnd() * 0.3, fr = new T.ConeGeometry(0.34, 3.3, 4, 1); fr.scale(1, 1, 0.12);
    fr.translate(0, 1.65, 0); fr.rotateX(1.2 + rnd() * 0.55); fr.rotateY(a); fr.translate(0, h, 0); gs.push(paint(fr, 0x3f6b35, [0.2, 1, 0.3], 0.55));
  }
  return gs.map(g => at(g, x, y, 0));
}

// ---------- Sol propre à chaque décor ----------
function groundMat(name) {
  if (name === 'feria') {   // albero (sable jaune ocre du Real de la Feria)
    const m = new T.MeshStandardMaterial({ map: X.canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#b98543'; x.fillRect(0, 0, w, h); const r = X.srand(4);
      for (let i = 0; i < 2600; i++) { x.fillStyle = r() < 0.5 ? 'rgba(120,78,30,0.25)' : 'rgba(240,200,130,0.25)'; x.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); } }),
      roughness: 1, emissive: 0x5a3a1a, emissiveIntensity: 0.55 });
    m.map.repeat.set(30, 30); return m;
  }
  if (name === 'plaza') {   // pavés de brique
    const m = new T.MeshStandardMaterial({ map: X.canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#c99b77'; x.fillRect(0, 0, w, h); const r = X.srand(8);
      for (let j = 0; j < 16; j++) for (let i = 0; i < 8; i++) { const o = j & 1 ? 16 : 0, t = 150 + r() * 40 | 0; x.fillStyle = `rgb(${t},${t * 0.52 | 0},${t * 0.36 | 0})`; x.fillRect(i * 32 + o + 1, j * 16 + 1, 30, 14); } }),
      roughness: 0.95 });
    m.map.repeat.set(40, 40); return m;
  }
  if (name === 'rio') return new T.MeshStandardMaterial({ color: 0x4a4650, roughness: 1, emissive: 0x2c2a36, emissiveIntensity: 0.6 });
  return X.ground0;
}

// ---------- Bascule de décor ----------
const BUILD = { base: () => {}, feria: () => feria(), plaza: () => plaza(), rio: () => rio() };
const groups = {}, grounds = {};
let cur = null;
export function init(ctx) { X = ctx; X.ground0 = X.ground.material; }
export function setDecor(round) {
  const name = FORCED || ROUNDS[round] || 'base';
  if (name === cur) return name;
  cur = name;
  if (!groups[name]) { const g = new T.Group(); X.scene.add(g); X.root = g; BUILD[name](); groups[name] = g; }
  for (const [n, g] of Object.entries(groups)) g.visible = n === name;
  const C = CONF[name], K = C.sky, u = X.sky.uniforms;
  ['c0', 'c1', 'c2', 'c3'].forEach((k, i) => u[k].value.set(...K.c[i]));
  u.cg.value.set(...K.g); u.sunC.value.set(...K.sun.slice(0, 3)).multiplyScalar(K.sun[3]); u.sunDir.value.set(...K.dir).normalize();
  X.stars.visible = K.stars > 0; X.stars.material.opacity = K.stars;
  X.city.visible = C.city; X.club.visible = C.hedges;
  X.ground.material = grounds[name] || (grounds[name] = groundMat(name));
  X.scene.fog.color.setHex(C.fog[0]); X.scene.fog.near = C.fog[1]; X.scene.fog.far = C.fog[2];
  X.hemi.color.setHex(C.hemi[0]); X.hemi.groundColor.setHex(C.hemi[1]); X.hemi.intensity = C.hemi[2];
  // soleil bas (Plaza) : lumière chaude sans ombre ; toujours présente (intensité 0 ailleurs) pour ne pas recompiler les matériaux
  const d = K.dir; X.sun.position.set(d[0] * 50, 12, d[2] * 50);
  if (C.sunLight) { X.sun.color.setHex(C.sunLight[0]); X.sun.intensity = C.sunLight[1]; } else X.sun.intensity = 0;
  return name;
}

// ======================= 1. FERIA (nuit, casetas, farolillos, portada) =======================
const CASETA = [['#c8102e', '#fbf6ee', '#1d7a46'], ['#1b8a4c', '#fbf6ee', '#c8102e'], ['#c8102e', '#fbf6ee', '#e8b32a']];
function facadeTex() {
  const VW = 256, H = 384, WV = 0.6;
  return X.canvasTex(VW * 3, H, (x) => {
    CASETA.forEach(([col, wht, trim], k) => {
      const o = k * VW, yw = (1 - WV) * H, sw = k === 2 ? 11 : 18;
      x.save(); x.beginPath(); x.rect(o, 0, VW, H); x.clip();
      for (let i = 0; i < VW; i += sw) { x.fillStyle = (i / sw) & 1 ? wht : col; x.fillRect(o + i, 0, sw, H); }
      // frontón blanc à volants
      x.fillStyle = wht; x.beginPath(); x.moveTo(o, yw); x.lineTo(o + VW / 2, 0); x.lineTo(o + VW, yw); x.fill();
      const scal = (x0, y0, x1, y1, n, r, c) => { x.fillStyle = c; for (let i = 0; i <= n; i++) { const t = i / n; x.beginPath(); x.arc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, 0, Math.PI * 2); x.fill(); } };
      scal(o, yw, o + VW / 2, 6, 14, 9, col); scal(o + VW / 2, 6, o + VW, yw, 14, 9, col);
      x.fillStyle = trim; x.beginPath(); x.arc(o + VW / 2, yw * 0.62, 26, 0, 7); x.fill();
      x.strokeStyle = '#e7c35a'; x.lineWidth = 5; x.stroke(); x.fillStyle = wht; x.beginPath(); x.arc(o + VW / 2, yw * 0.62, 11, 0, 7); x.fill();
      // bande de volants sous l'avant-toit
      x.fillStyle = col; x.fillRect(o, yw - 4, VW, 12); scal(o, yw + 9, o + VW, yw + 9, 16, 8, col);
      // entrée éclairée, rideaux relevés, silhouettes
      const dx0 = o + VW * 0.24, dx1 = o + VW * 0.76, dy0 = H * (1 - 0.47);
      const g = x.createLinearGradient(0, dy0, 0, H); g.addColorStop(0, '#ffe6a6'); g.addColorStop(1, '#f19a3e'); x.fillStyle = g; x.fillRect(dx0, dy0, dx1 - dx0, H - dy0);
      const r = X.srand(20 + k);
      for (let i = 0; i < 9; i++) { x.fillStyle = `rgba(${40 + r() * 40 | 0},${20 + r() * 20 | 0},${25 + r() * 25 | 0},0.85)`; const px = dx0 + 10 + r() * (dx1 - dx0 - 20), ph = 34 + r() * 26;
        x.beginPath(); x.ellipse(px, H - ph * 0.45, 9, ph * 0.45, 0, 0, 7); x.fill(); x.beginPath(); x.arc(px, H - ph - 4, 6, 0, 7); x.fill(); }
      for (let i = 0; i < 7; i++) { x.fillStyle = ['#d4212b', '#1f8f4e', '#fff'][i % 3]; x.beginPath(); x.arc(dx0 + 12 + i * (dx1 - dx0 - 24) / 6, dy0 + 10 + (i & 1) * 5, 4.5, 0, 7); x.fill(); }
      x.fillStyle = wht; for (const [a, b] of [[dx0, dx0 + 30], [dx1, dx1 - 30]]) { x.beginPath(); x.moveTo(a, dy0); x.lineTo(b, dy0); x.lineTo(a, dy0 + 70); x.fill(); }
      x.fillStyle = col; x.fillRect(dx0 - 3, dy0 - 6, dx1 - dx0 + 6, 7);
      x.restore();
    });
  }, { clamp: true });
}
function caseta(F, L, cx, cy, ry, w, d, v) {
  const WH = 3.4, HH = 5.6, WV = WH / HH;
  // façade (pentagone)
  const s = new T.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, WH); s.lineTo(0, HH); s.lineTo(-w / 2, WH); s.closePath();
  const f = new T.ShapeGeometry(s), p = f.attributes.position, uv = f.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (v + p.getX(i) / w + 0.5) / 3, p.getY(i) / HH);
  f.translate(0, 0, d / 2 + 0.02); F.push(at(f, cx, cy, 0, ry));
  // corps et toit en lona rayée (bande de texture v)
  const vb = (v + 0.5) / 3, lona = g => { g = ni(g); const q = g.attributes.position, u = [];
    for (let i = 0; i < q.count; i++) u.push((q.getX(i) + q.getZ(i)) / 0.9, vb); g.setAttribute('uv', new T.Float32BufferAttribute(u, 2)); return g; };
  const body = lona(boxG(w, d, WH));
  const e = (sx, sz) => new T.Vector3(sx * w / 2, WH, sz * d / 2), r = sz => new T.Vector3(0, HH, sz * d / 2);
  const roofL = quad(e(-1, 1), e(-1, -1), r(-1), r(1), [[0, 0], [1, 0], [1, 1], [0, 1]]), roofR = quad(e(1, -1), e(1, 1), r(1), r(-1), [[0, 0], [1, 0], [1, 1], [0, 1]]);
  for (const g of [body, lona(roofL), lona(roofR)]) L.push(at(g, cx, cy, 0, ry));
  void WV;
}
function lanternTex(bg, dot) {
  return X.canvasTex(128, 64, (x, w, h) => { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.fillStyle = dot; const r = X.srand(bg.length + dot.length);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) { x.beginPath(); x.arc(i * 16 + 8 + (j & 1) * 8, j * 16 + 8, 3.6, 0, 7); x.fill(); } void r; });
}
function feria() {
  const { CW, CL } = X, rnd = X.srand(101);
  // --- casetas : fond (2 rangées) et côtés ---
  const F = [], L = [];
  const row = (x0, x1, y, ry, dir) => { let a = x0; while (a < x1 - 3) { const w = Math.min(x1 - a, 5 + (rnd() * 4 | 0)), v = rnd() * 3 | 0;
    const c = a + w / 2; if (dir === 'x') caseta(F, L, c, y, ry, w - 0.25, 5, v); else caseta(F, L, y, c, ry, w - 0.25, 5, v); a += w; } };
  row(-24, 24, CL + 8.5, 0, 'x');
  row(-30, 30, CL + 19, 0, 'x');
  row(-CL - 6, CL + 5.5, -(CW + 8.5), Math.PI / 2, 'y');   // façade vers +x
  row(-CL - 6, CL + 5.5, CW + 8.5, -Math.PI / 2, 'y');
  const fac = new T.MeshBasicMaterial({ map: facadeTex(), color: 0xe6e0d8 });
  add(F, fac);
  const lonaTex = X.canvasTex(32, 3, (x) => CASETA.forEach(([c, w], k) => { const sw = k === 2 ? 4 : 8; for (let i = 0; i < 32; i += sw) { x.fillStyle = (i / sw) & 1 ? w : c; x.fillRect(i, k, sw, 1); } }));
  lonaTex.magFilter = lonaTex.minFilter = T.NearestFilter; lonaTex.generateMipmaps = false; lonaTex.wrapT = T.ClampToEdgeWrapping;
  add(L, new T.MeshBasicMaterial({ map: lonaTex, color: 0x9a8f86 }));

  // --- farolillos : canopée de guirlandes au-dessus des allées ---
  const kinds = [[], [], []], wires = [], poles = [];
  const sag = (a, b, z0, s, step, put) => { const l = a.distanceTo(b), n = Math.max(2, Math.round(l / step)); let prev = null;
    for (let i = 0; i <= n; i++) { const t = i / n, p = a.clone().lerp(b, t); p.y = z0 - s * 4 * t * (1 - t);
      if (prev) wires.push(prev.x, prev.y, prev.z, p.x, p.y, p.z); prev = p; if (i > 0 && i < n) put(p); } };
  const lantern = p => kinds[rnd() * 3 | 0].push(p.x, p.y - 0.3, p.z);
  const canopy = (x0, x1, y0, y1, bay, along) => {   // rectangle en mètres (moteur), guirlandes tous les ~1,3 m
    const Z = 5.6;
    if (along === 'x') {
      for (let x = x0; x < x1 - 1e-6; x += bay) for (let y = y0; y <= y1 + 1e-6; y += (y1 - y0) / 3) sag(V(x, y, 0), V(Math.min(x + bay, x1), y, 0), Z, 0.55, 0.62, lantern);
      for (let x = x0; x <= x1 + 1e-6; x += bay / 3) sag(V(x, y0, 0), V(x, y1, 0), Z, 0.35, 0.62, lantern);
      for (let x = x0; x <= x1 + 1e-6; x += bay) for (const y of [y0, y1]) poles.push([x, y]);
    } else {
      for (let y = y0; y < y1 - 1e-6; y += bay) for (let x = x0; x <= x1 + 1e-6; x += (x1 - x0) / 3) sag(V(x, y, 0), V(x, Math.min(y + bay, y1), 0), Z, 0.55, 0.62, lantern);
      for (let y = y0; y <= y1 + 1e-6; y += bay / 3) sag(V(x0, y, 0), V(x1, y, 0), Z, 0.35, 0.62, lantern);
      for (let y = y0; y <= y1 + 1e-6; y += bay) for (const x of [x0, x1]) poles.push([x, y]);
    }
  };
  canopy(-16, 16, CL + 1.9, CL + 5.9, 8, 'x');
  canopy(-CW - 5.9, -CW - 1.9, -CL - 2, CL + 6, 6, 'y');
  canopy(CW + 1.9, CW + 5.9, -CL - 2, CL + 6, 6, 'y');
  const lg = new T.SphereGeometry(0.21, 7, 5); lg.scale(1, 1.28, 1);
  const LT = [['#d4212b', '#fff3e6'], ['#1f8f4e', '#fff3e6'], ['#fff6ea', '#d4212b']];
  kinds.forEach((pts, k) => {
    const im = new T.InstancedMesh(lg, new T.MeshBasicMaterial({ map: lanternTex(...LT[k]), color: 0xffffff }), pts.length / 3), m = new T.Matrix4(), q = new T.Quaternion();
    for (let i = 0; i < pts.length / 3; i++) { q.setFromAxisAngle(new T.Vector3(0, 1, 0), rnd() * 6.3); m.compose(new T.Vector3(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]), q, new T.Vector3(1, 1, 1)); im.setMatrixAt(i, m); }
    X.root.add(im);
  });
  const wg = new T.BufferGeometry(); wg.setAttribute('position', new T.Float32BufferAttribute(wires, 3));
  X.root.add(new T.LineSegments(wg, new T.LineBasicMaterial({ color: 0x2b2522 })));
  add(poles.map(([x, y]) => { const g = new T.CylinderGeometry(0.07, 0.09, 5.8, 6); g.translate(0, 2.9, 0); return paint(at(g, x, y, 0), 0xe9e2d6); }), new T.MeshBasicMaterial({ vertexColors: true }));

  // --- portada : la grande porte illuminée au bout du Real ---
  const pt = X.canvasTex(1024, 768, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    const bulbs = (pts, sp, col, r = 2.6) => { x.fillStyle = col; for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, l / sp | 0);
      for (let k = 0; k < n; k++) { const t = k / n; x.beginPath(); x.arc(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, r, 0, 7); x.fill(); } } };
    const arc = (cx, cy, rx, ry, a0, a1, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + Math.cos(a) * rx, cy - Math.sin(a) * ry]; });
    const panel = (pts, col) => { x.fillStyle = col; x.beginPath(); pts.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); x.fill(); };
    const B = h - 20, warm = 'rgba(255,236,190,0.95)', gold = 'rgba(255,196,90,0.95)';
    // corps central
    const body = [[300, B], [300, 300], [380, 230], [512, 130], [644, 230], [724, 300], [724, B]];
    panel(body, 'rgba(250,240,225,0.13)'); bulbs(body, 9, warm);
    const arch = [[420, B], [420, 420], ...arc(512, 420, 92, 120, Math.PI, 0), [604, B]];
    panel(arch, 'rgba(10,8,20,0.6)'); bulbs(arch, 8, gold, 3);
    // tours latérales et flèches
    for (const s of [-1, 1]) {
      const cx = 512 + s * 310, tw = [[cx - 70, B], [cx - 70, 260], [cx - 46, 200], [cx, 70], [cx + 46, 200], [cx + 70, 260], [cx + 70, B]];
      panel(tw, s < 0 ? 'rgba(220,40,60,0.16)' : 'rgba(30,150,90,0.16)'); bulbs(tw, 9, warm);
      const a2 = [[cx - 38, B], [cx - 38, 470], ...arc(cx, 470, 38, 55, Math.PI, 0), [cx + 38, B]]; panel(a2, 'rgba(10,8,20,0.55)'); bulbs(a2, 8, gold, 2.8);
      bulbs([[cx - 70, 330], [cx + 70, 330]], 8, gold); bulbs(arc(cx, 160, 20, 26, 0, Math.PI * 2, 24), 6, 'rgba(255,90,110,0.95)', 2.4);
      bulbs([[cx + s * -70, 380], [512 + s * -212, 380]], 9, warm);
    }
    // rosaces et couronne
    bulbs(arc(512, 300, 60, 60, 0, Math.PI * 2, 60), 7, 'rgba(120,200,255,0.95)', 2.6);
    bulbs(arc(512, 300, 34, 34, 0, Math.PI * 2, 40), 7, gold, 2.4);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; bulbs([[512 + Math.cos(a) * 34, 300 + Math.sin(a) * 34], [512 + Math.cos(a) * 60, 300 + Math.sin(a) * 60]], 7, warm, 2); }
    bulbs([[512, 130], [512, 40]], 8, gold, 3); bulbs(arc(512, 40, 16, 16, 0, Math.PI * 2, 20), 5, 'rgba(255,90,110,1)', 2.6);
    for (let i = 0; i < 9; i++) bulbs([[330 + i * 45, 300 - 14], [330 + i * 45 + 1, 300 - 14]], 99, 'rgba(255,255,240,1)', 3.4);
  }, { clamp: true });
  const portada = new T.Mesh(new T.PlaneGeometry(36, 27), new T.MeshBasicMaterial({ map: pt, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
  portada.position.copy(V(-5, 64, 13.5)); portada.renderOrder = -5; X.root.add(portada);
  // halo chaud au ras de l'horizon derrière la portada
  const hz = new T.Mesh(new T.PlaneGeometry(140, 26), new T.MeshBasicMaterial({ fog: false, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    map: X.canvasTex(64, 64, (x, w, h) => { const g = x.createLinearGradient(0, h, 0, 0); g.addColorStop(0, 'rgba(255,150,80,0.45)'); g.addColorStop(1, 'rgba(255,120,80,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); }, { clamp: true }) }));
  hz.position.copy(V(0, 66, 9)); hz.renderOrder = -6; X.root.add(hz);
}

// ======================= 2. PLAZA (atardecer, arc de brique, tours, naranjos) =======================
function plazaTex() {
  const W = 512, H = 640;
  return X.canvasTex(W, H, (x) => {
    const r = X.srand(55);
    x.fillStyle = '#c0644a'; x.fillRect(0, 0, W, H);
    for (let j = 0; j < H; j += 6) for (let i = (j / 6 & 1) * 7; i < W; i += 14) { const t = r(); x.fillStyle = `rgba(${t < 0.5 ? '90,30,20' : '240,170,130'},0.18)`; x.fillRect(i, j, 13, 5); }
    const stone = '#efe0c4', dark = '#3b221c', yv = v => H * (1 - v);
    // galerie basse : 3 arcades
    for (let k = 0; k < 3; k++) { const cx = (k + 0.5) * W / 3, aw = 56, top = yv(0.36);
      const g = x.createLinearGradient(0, top, 0, yv(0.06)); g.addColorStop(0, '#2c1712'); g.addColorStop(1, '#6a3a22'); x.fillStyle = g;
      x.beginPath(); x.moveTo(cx - aw, yv(0.06)); x.lineTo(cx - aw, top + aw); x.arc(cx, top + aw, aw, Math.PI, 0); x.lineTo(cx + aw, yv(0.06)); x.fill();
      x.strokeStyle = stone; x.lineWidth = 9; x.beginPath(); x.moveTo(cx - aw, yv(0.06)); x.lineTo(cx - aw, top + aw); x.arc(cx, top + aw, aw, Math.PI, 0); x.lineTo(cx + aw, yv(0.06)); x.stroke();
      x.fillStyle = '#ffd38a'; x.beginPath(); x.arc(cx, top + aw * 1.25, 5, 0, 7); x.fill(); }
    // bancs d'azulejos
    for (let i = 0; i < W; i += 16) for (let j = 0; j < 2; j++) { x.fillStyle = ['#1d4f9c', '#f2c84b', '#f4f1ea', '#2f78c4'][(i / 16 + j) % 4]; x.fillRect(i, yv(0.06) + j * 16, 15, 15); }
    // corniches
    const band = (v, hpx) => { x.fillStyle = stone; x.fillRect(0, yv(v) - hpx / 2, W, hpx); x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(0, yv(v) + hpx / 2, W, 3); };
    band(0.39, 16); band(0.73, 14); band(0.985, 18);
    // étage : fenêtres à balcon
    for (let k = 0; k < 3; k++) { const cx = (k + 0.5) * W / 3, ww = 30, y0 = yv(0.66), y1 = yv(0.45);
      x.fillStyle = stone; x.fillRect(cx - ww - 10, y0 - 22, 2 * ww + 20, y1 - y0 + 34); x.fillStyle = dark;
      x.beginPath(); x.moveTo(cx - ww, y1); x.lineTo(cx - ww, y0 + ww); x.arc(cx, y0 + ww, ww, Math.PI, 0); x.lineTo(cx + ww, y1); x.fill();
      x.fillStyle = '#2a2a2a'; x.fillRect(cx - ww - 6, y1 - 4, 2 * ww + 12, 5); for (let i = 0; i < 7; i++) x.fillRect(cx - ww - 4 + i * (2 * ww + 8) / 6, y1 - 24, 2, 22); x.fillRect(cx - ww - 6, y1 - 26, 2 * ww + 12, 3);
      x.fillStyle = '#1d4f9c'; x.beginPath(); x.arc(cx, y0 - 40, 12, 0, 7); x.fill(); x.fillStyle = '#f2c84b'; x.beginPath(); x.arc(cx, y0 - 40, 6, 0, 7); x.fill(); }
    // balustrade + petites fenêtres hautes
    for (let i = 4; i < W; i += 12) { x.fillStyle = stone; x.fillRect(i, yv(0.725) - 26, 5, 20); }
    for (let k = 0; k < 6; k++) { const cx = (k + 0.5) * W / 6; x.fillStyle = stone; x.fillRect(cx - 16, yv(0.93), 32, yv(0.8) - yv(0.93)); x.fillStyle = dark; x.fillRect(cx - 10, yv(0.92), 20, yv(0.81) - yv(0.92)); }
  });
}
function towerTex() {   // une face de tour : 9 m × 30 m
  return X.canvasTex(128, 427, (x, w, h) => {
    const r = X.srand(66); x.fillStyle = '#c0644a'; x.fillRect(0, 0, w, h);
    for (let j = 0; j < h; j += 5) for (let i = (j / 5 & 1) * 6; i < w; i += 12) { x.fillStyle = `rgba(${r() < 0.5 ? '90,30,20' : '240,170,130'},0.18)`; x.fillRect(i, j, 11, 4); }
    const stone = '#efe0c4', win = (cx, y, ww, hh) => { x.fillStyle = stone; x.fillRect(cx - ww / 2 - 4, y - 4, ww + 8, hh + 6);
      x.fillStyle = '#3b221c'; x.beginPath(); x.moveTo(cx - ww / 2, y + hh); x.lineTo(cx - ww / 2, y + ww / 2); x.arc(cx, y + ww / 2, ww / 2, Math.PI, 0); x.lineTo(cx + ww / 2, y + hh); x.fill(); };
    for (const y of [40, 120, 200, 280]) { win(42, y, 18, 40); win(86, y, 18, 40); }
    x.fillStyle = stone; x.fillRect(0, 0, w, 8); x.fillRect(0, 170, w, 6); x.fillRect(0, 330, w, 8);
    win(64, 350, 40, 70);
    for (let i = 0; i < w; i += 16) { x.fillStyle = ['#1d4f9c', '#f2c84b'][(i / 16) & 1]; x.fillRect(i, 340, 15, 6); }
  }, { clamp: true });
}
function plaza() {
  const { CW, CL } = X, rnd = X.srand(303);
  const R = 47, CY = -2, H = 17, th0 = Math.PI / 2 - 0.25, thL = Math.PI + 0.5;
  // façade en arc (vue de l'intérieur)
  const fg = new T.CylinderGeometry(R, R, H, 72, 1, true, th0, thL); fg.translate(0, H / 2, -CY);
  const tex = plazaTex(); tex.repeat.set(Math.round(R * thL / 12.5), 1); tex.wrapT = T.ClampToEdgeWrapping;
  const fac = new T.Mesh(fg, new T.MeshBasicMaterial({ map: tex, side: T.BackSide, color: 0xffeee0 })); X.root.add(fac);
  // toiture de tuiles (anneau incliné au-dessus de la façade)
  const roof = new T.CylinderGeometry(R + 6, R, 3, 72, 1, true, th0, thL); roof.translate(0, H + 1.5, -CY);
  const solid = [paint(roof, 0x9b4a32, [0, 1, 0], 0.8)], shafts = [];
  // tours aux deux extrémités, pavillon central
  const tower = (th, h) => { const px = Math.sin(th) * (R + 3), pz = Math.cos(th) * (R + 3), gs = [];
    const st = (w, h0, h1, col) => { const g = new T.BoxGeometry(w, h1 - h0, w); g.translate(0, (h0 + h1) / 2, 0); gs.push(paint(g, col)); };
    const sh = new T.BoxGeometry(9, h, 9); sh.translate(0, h / 2, 0); const shu = worldUV(sh, 9, h, 0.5); shu.rotateY(th); shu.translate(px, 0, pz - CY); shafts.push(shu);
    st(9.6, h, h + 1, 0xefe0c4); st(7.4, h + 1, h + 7, 0xd98d6a); st(7.9, h + 7, h + 7.8, 0xefe0c4); st(5.2, h + 7.8, h + 12, 0xe7a47e);
    const cu = new T.SphereGeometry(2.9, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2); cu.translate(0, h + 12, 0); gs.push(paint(cu, 0xd6b25e));
    const sp = new T.ConeGeometry(0.5, 4, 6); sp.translate(0, h + 16.5, 0); gs.push(paint(sp, 0xd6b25e));
    for (const g of gs) { g.rotateY(th); g.translate(px, 0, pz - CY); } return gs; };
  solid.push(...tower(th0 + 0.04, 30), ...tower(th0 + thL - 0.04, 30));
  { const th = Math.PI, px = Math.sin(th) * (R - 1.5), pz = Math.cos(th) * (R - 1.5) - CY;   // pavillon central plus haut
    const b = new T.BoxGeometry(18, 7, 4); b.translate(0, 3.5, 0); const bu = worldUV(b, 9, 30, 0.5); bu.translate(px, H, pz); shafts.push(bu);
    const c = new T.BoxGeometry(19, 1, 4.6); c.translate(px, H + 7.4, pz); solid.push(paint(c, 0xefe0c4));
    const p = new T.ConeGeometry(4, 3, 4); p.rotateY(Math.PI / 4); p.scale(2.3, 1, 0.6); p.translate(px, H + 9.4, pz); solid.push(paint(p, 0x9b4a32)); }
  // canal et ponts d'azulejos
  const cg = new T.RingGeometry(R - 7.5, R - 4, 72, 1, -0.25, Math.PI + 0.5); cg.rotateX(-Math.PI / 2); cg.translate(0, 0.03, -CY);
  const water = new T.Mesh(cg, new T.MeshBasicMaterial({ color: 0x7fb0c4, map: X.canvasTex(64, 64, (x, w, h) => { x.fillStyle = '#b9d3dc'; x.fillRect(0, 0, w, h);
    const r = X.srand(6); for (let i = 0; i < 60; i++) { x.fillStyle = r() < 0.5 ? 'rgba(255,214,160,0.5)' : 'rgba(60,100,130,0.35)'; x.fillRect(r() * w, r() * h, 6 + r() * 10, 1); } }) }));
  water.material.map.repeat.set(8, 8); X.root.add(water);
  for (const a of [0.35, 1.05, 2.09, 2.79]) {   // a : angle moteur depuis +x
    const rr = R - 5.75, bx = Math.cos(a) * rr, by = Math.sin(a) * rr + CY;
    const d = new T.BoxGeometry(5, 0.7, 4.6); d.translate(0, 0.9, 0); d.rotateY(a); d.translate(bx, 0, -by); solid.push(paint(d, 0xefe0c4));
    for (const s of [-1, 1]) { const rl = new T.BoxGeometry(5, 0.9, 0.25); rl.translate(0, 1.7, s * 2.2); rl.rotateY(a); rl.translate(bx, 0, -by); solid.push(paint(rl, 0x2f6fb8)); }
  }
  // naranjos en rangées (à la place des haies) + quelques palmiers
  const tree = (x, y) => { const s = 0.85 + rnd() * 0.3, gs = [];
    const tr = new T.CylinderGeometry(0.11, 0.15, 1.6 * s, 6); tr.translate(0, 0.8 * s, 0); gs.push(paint(tr, 0x5b4331));
    const fo = new T.IcosahedronGeometry(1.25 * s, 1); fo.scale(1, 0.85, 1); fo.translate(0, 2.35 * s, 0); gs.push(paint(fo, 0x2f5f2a, [0.2, 1, 0.4], 0.55));
    for (let k = 0; k < 9; k++) { const o = new T.IcosahedronGeometry(0.09, 0), a = rnd() * 6.3, e = rnd() * 1.3 - 0.4;
      o.translate(Math.cos(a) * Math.cos(e) * 1.2 * s, 2.35 * s + Math.sin(e) * 1.05 * s, Math.sin(a) * Math.cos(e) * 1.2 * s); gs.push(paint(o, 0xf28a1a, [0, 1, 0], 0.9)); }
    const pot = new T.CylinderGeometry(0.7, 0.7, 0.35, 10); pot.translate(0, 0.17, 0); gs.push(paint(pot, 0xf1ebe0));
    return gs.map(g => at(g, x, y, 0)); };
  const veg = [];
  for (let x = -CW - 4; x <= CW + 4.01; x += 3.5) veg.push(...tree(x, CL + 5.2));
  for (const sx of [-1, 1]) for (let y = -CL - 2; y <= CL + 4; y += 3.6) veg.push(...tree(sx * (CW + 5.2), y));
  for (const [x, y, h] of [[-CW - 11, CL + 12, 11], [CW + 12, CL + 10, 12], [-CW - 13, -2, 10], [CW + 13, 4, 11], [-4, CL + 15, 12], [6, CL + 17, 10.5]]) veg.push(...palmGeo(x, y, h, rnd));
  add(veg, new T.MeshLambertMaterial({ vertexColors: true }));
  add(solid, new T.MeshBasicMaterial({ vertexColors: true }));
  add(shafts, new T.MeshBasicMaterial({ map: towerTex(), color: 0xffeee0 }));
}

// ======================= 3. RÍO (heure bleue, Guadalquivir, Giralda, Torre del Oro, gradins) =======================
function crowdTex() {
  const N = 8, cw = 64, ch = 96;
  return X.canvasTex(cw * N, ch, (x) => {
    const r = X.srand(77), skins = ['#f1c7a3', '#d9a27a', '#b97d55', '#8a5a3c', '#f5d3b5'], hair = ['#2a1c14', '#5a3a22', '#141012', '#a8743a', '#d8c08a', '#7a7a7a'];
    const shirts = ['#e04848', '#2a7fd6', '#f2f2f2', '#f2c230', '#2aa76a', '#e06bb0', '#1d2a44', '#f08a3a'];
    for (let i = 0; i < N; i++) { const o = i * cw, sh = shirts[i], sk = skins[r() * 5 | 0];
      x.fillStyle = sh; x.beginPath(); x.moveTo(o + 8, ch); x.quadraticCurveTo(o + 10, 44, o + 32, 42); x.quadraticCurveTo(o + 54, 44, o + 56, ch); x.fill();
      x.fillStyle = sk; x.beginPath(); x.ellipse(o + 32, 28, 11, 13.5, 0, 0, 7); x.fill(); x.fillRect(o + 28, 38, 8, 6);
      x.fillStyle = hair[r() * 6 | 0]; x.beginPath(); x.ellipse(o + 32, 21 - (i & 1), 12, 9 + (i % 3 === 0 ? 4 : 0), 0, Math.PI, 0); x.fill();
      if (i % 3 === 0) { x.fillRect(o + 20, 20, 5, 22); x.fillRect(o + 39, 20, 5, 22); }
      if (i === 5) { x.fillStyle = '#f2efe6'; x.beginPath(); x.ellipse(o + 32, 12, 15, 4, 0, 0, 7); x.fill(); x.fillRect(o + 23, 4, 18, 8); }   // sombrero cordobés
    }
  }, { clamp: true });
}
function windowTex() {
  return X.canvasTex(256, 192, (x, w, h) => { x.fillStyle = '#1a1d30'; x.fillRect(0, 0, w, h); const r = X.srand(12);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) { const on = r() < 0.38; x.fillStyle = on ? (r() < 0.7 ? '#ffcf7a' : '#ffe9c0') : '#2a2f48'; x.fillRect(i * 32 + 9, j * 48 + 12, 14, 22); }
    x.fillStyle = '#121423'; x.fillRect(0, 0, 4, 4); });
}
function rio() {
  const { CW, CL } = X, rnd = X.srand(909);
  // --- gradins avec public (fond + côtés), éclairés par les projecteurs ---
  const steps = [], people = [], N = 8;
  const stand = (cx, cy, len, ry, rows) => {   // gradin le long de l'axe local X, montant vers l'arrière (−Z local = loin de la piste)
    for (let k = 0; k < rows; k++) {
      const g = new T.BoxGeometry(len, 0.45 * (k + 1), 0.8); g.translate(0, 0.45 * (k + 1) / 2, -0.8 * k); steps.push(paint(at(g, cx, cy, 0, ry), k & 1 ? 0x8d93a3 : 0x9aa0b0, [0.2, 1, 0.6], 0.7));
      const seat = new T.BoxGeometry(len, 0.08, 0.3); seat.translate(0, 0.45 * (k + 1) + 0.04, -0.8 * k + 0.15); steps.push(paint(at(seat, cx, cy, 0, ry), 0xc8553a, [0.2, 1, 0.6], 0.7));
      for (let s = -len / 2 + 0.35; s < len / 2 - 0.3; s += 0.56) {
        if (rnd() < 0.22) continue;
        const kind = rnd() * N | 0, w = 0.5, h = 0.78, y0 = 0.45 * (k + 1) + 0.02, z = -0.8 * k + 0.05, j = (rnd() - 0.5) * 0.12;
        const q = new T.PlaneGeometry(w, h); q.translate(s + j, y0 + h / 2, z);
        const uv = q.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (kind + uv.getX(i)) / N);
        people.push(at(q, cx, cy, 0, ry));
      }
    }
  };
  stand(0, CL + 2.6, 2 * CW + 4, 0, 5);                        // derrière le fond adverse (fait face à −y)
  for (const s of [-1, 1]) stand(s * (CW + 2.6), 0, 2 * CL - 2, -s * Math.PI / 2, 4);   // côtés, face à la piste
  add(steps, new T.MeshLambertMaterial({ vertexColors: true }));
  const crowd = add(people, new T.MeshLambertMaterial({ map: crowdTex(), alphaTest: 0.5, side: T.DoubleSide, emissive: 0x2a2a3a }));
  crowd.userData.crowd = true;

  // --- berge, fleuve, rive d'en face ---
  const Y0 = 30, Y1 = 74, solid = [];
  const quay = new T.BoxGeometry(400, 1.2, 1.2); quay.translate(0, 0.6, -Y0); solid.push(paint(quay, 0xb8a58a));
  const quay2 = new T.BoxGeometry(400, 3, 2); quay2.translate(0, 1.5, -Y1); solid.push(paint(quay2, 0x9a8a72));
  const wt = X.canvasTex(1024, 256, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#2c3c78'); g.addColorStop(1, '#141c3a'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    const r = X.srand(31), streak = (u, spread, n, col) => { for (let i = 0; i < n; i++) { x.fillStyle = col; const yy = r() * h * 0.95, ww = 4 + r() * 16; x.fillRect(u * w + (r() - 0.5) * spread * (0.4 + yy / h), yy, ww, 1.5); } };
    for (let i = 0; i < 60; i++) streak(r(), 20, 6, 'rgba(255,200,120,0.35)');
    streak((200 - 10) / 400, 26, 120, 'rgba(255,196,110,0.75)');   // reflet de la Giralda
    streak((200 + 17) / 400, 30, 140, 'rgba(255,190,100,0.8)');    // Torre del Oro
    streak((200 + 40) / 400, 60, 90, 'rgba(255,240,200,0.5)');      // pont
    for (let i = 0; i < 30; i++) streak(r(), 5, 3, 'rgba(255,255,255,0.4)');
  }, { clamp: true });
  const river = new T.Mesh(new T.PlaneGeometry(400, Y1 - Y0), new T.MeshBasicMaterial({ map: wt }));
  river.rotation.x = -Math.PI / 2; river.position.copy(V(0, (Y0 + Y1) / 2, 0.05)); X.root.add(river);
  // promenade : réverbères et palmiers
  const lamps = [], veg = [];
  for (let x = -60; x <= 60; x += 9) { const p = new T.CylinderGeometry(0.06, 0.08, 4, 6); p.translate(0, 2, 0); solid.push(paint(at(p, x, Y0 - 1.2, 0), 0x22252e)); lamps.push(x, 4.1, -(Y0 - 1.2)); }
  for (let x = -54; x <= 54; x += 13.5) veg.push(...palmGeo(x + rnd() * 3, Y0 - 3.5, 9 + rnd() * 3, rnd));
  // ville en face : immeubles aux fenêtres allumées
  const city = [];
  for (let i = 0; i < 70; i++) {
    const x = -140 + i * 4 + rnd() * 2, y = Y1 + 3 + rnd() * 40, w = 6 + rnd() * 10, d = 6 + rnd() * 8, h = 7 + rnd() * 13;
    if (Math.abs(x + 10) < 22 && y < Y1 + 34) continue;   // place de la cathédrale
    const g = new T.BoxGeometry(w, h, d); g.translate(x, h / 2, -y); city.push(worldUV(g, 32, 12, rnd()));
  }
  const wtex = windowTex(); add(city, new T.MeshBasicMaterial({ map: wtex, color: 0xbfc4d8 }));
  // Giralda (éclairée), cathédrale, Torre del Oro, pont de Triana
  const gold = [], gx = -10, gy = Y1 + 26;
  const st = (w, h0, h1, col, x = gx, y = gy) => { const g = new T.BoxGeometry(w, h1 - h0, w); g.translate(x, (h0 + h1) / 2, -y); gold.push(paint(g, col, [0.6, 0.4, 0.7], 0.55)); };
  st(6.2, 0, 24, 0xe6ad6a); st(6.6, 24, 24.6, 0xf3d3a0); st(5.4, 24.6, 29.5, 0xf0c182); st(4.2, 29.5, 32.5, 0xe9b679); st(3, 32.5, 34.6, 0xf0c182);
  { const c = new T.SphereGeometry(1.4, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2); c.translate(gx, 34.6, -gy); gold.push(paint(c, 0xf5d48a));
    const v = new T.ConeGeometry(0.35, 3, 6); v.translate(gx, 37.2, -gy); gold.push(paint(v, 0xf5d48a)); }
  for (let k = 0; k < 4; k++) for (let j = 0; j < 2; j++) {   // baies sombres du clocheton (4 faces)
    const a = k * Math.PI / 2, o = new T.BoxGeometry(1.1, 2.6, 0.2); o.translate(-1.2 + j * 2.4, 27, 2.75); o.rotateY(a); o.translate(gx, 0, -gy); gold.push(paint(o, 0x3a2416, [0, 0, 1], 1)); }
  const cx0 = gx + 20; const cat = new T.BoxGeometry(30, 12, 24); cat.translate(cx0, 6, -(gy + 2)); gold.push(paint(cat, 0x8a5e3e, [0.6, 0.4, 0.7], 0.6));
  const nave = new T.BoxGeometry(12, 5, 24); nave.translate(cx0, 14.5, -(gy + 2)); gold.push(paint(nave, 0x9c6b45, [0.6, 0.4, 0.7], 0.6));
  for (let i = 0; i < 8; i++) { const b = new T.BoxGeometry(1.1, 12.5, 2); b.translate(cx0 - 14 + i * 4, 6.25, -(gy + 2) + 12.6); gold.push(paint(b, 0xd9a468, [0, 0.3, 1], 0.8));
    const w = new T.BoxGeometry(1.4, 5, 0.2); w.translate(cx0 - 12 + i * 4, 6, -(gy + 2) + 12.1); if (i < 7) gold.push(paint(w, 0x3a2418, [0, 0, 1], 1)); }
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const p = new T.ConeGeometry(0.55, 4, 5); p.translate(cx0 - 14 + i * 3.5, 14, -(gy + 2) + s * 12); gold.push(paint(p, 0xe0aa6c)); }
  const dome = new T.SphereGeometry(4.2, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2); dome.translate(cx0 + 6, 17, -(gy + 2)); gold.push(paint(dome, 0xc99a62));
  const tx = 17, ty = Y1 - 2.5;   // Torre del Oro, au bord de l'eau
  const lvl = (r0, h0, h1, col) => { const g = new T.CylinderGeometry(r0, r0, h1 - h0, 12); g.translate(tx, (h0 + h1) / 2, -ty); gold.push(paint(g, col, [0.6, 0.4, 0.7], 0.5)); };
  lvl(5, 0, 15, 0xe9b46c); lvl(5.4, 15, 15.8, 0xf6d6a0); lvl(3.4, 15.8, 22, 0xedbe7b); lvl(2.3, 22, 25.5, 0xf2c98c);
  { const c = new T.SphereGeometry(2.4, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2); c.translate(tx, 25.5, -ty); gold.push(paint(c, 0xf7dc8c)); }
  for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, m = new T.BoxGeometry(0.9, 1.2, 0.9); m.translate(tx + Math.cos(a) * 4.8, 16.4, -ty + Math.sin(a) * 4.8); gold.push(paint(m, 0xf6d6a0)); }
  add(gold, new T.MeshBasicMaterial({ vertexColors: true, fog: false }));
  const bx = 46, iron = [], bl = [];   // pont : tablier + arches de fer avec anneaux
  { const deck = new T.BoxGeometry(11, 1, Y1 - Y0 + 4); deck.translate(bx, 6.5, -(Y0 + Y1) / 2); iron.push(paint(deck, 0x2c2a30));
    const n = 3, span = (Y1 - Y0) / n;
    for (let i = 0; i < n; i++) for (const s of [-4.5, 0, 4.5]) { const a = new T.TorusGeometry(span / 2, 0.35, 4, 18, Math.PI); a.scale(1, 0.32, 1); a.rotateY(Math.PI / 2); a.translate(bx + s, 6, -(Y0 + span * (i + 0.5))); iron.push(paint(a, 0x24242a)); }
    for (let i = 0; i <= n; i++) { const p = new T.BoxGeometry(11, 6, 2.4); p.translate(bx, 3, -(Y0 + span * i)); iron.push(paint(p, 0xb8a58a)); }
    for (let y = Y0 - 1; y <= Y1 + 1; y += 2.8) for (const s of [-5.3, 5.3]) bl.push(bx + s, 7.6, -y); }
  add(iron, new T.MeshBasicMaterial({ vertexColors: true }));
  add(veg, new T.MeshLambertMaterial({ vertexColors: true }));
  add(solid, new T.MeshBasicMaterial({ vertexColors: true }));
  const gt = glowTex(); points([...lamps, ...bl], 1.6, gt, 0xffe0a8);
}
