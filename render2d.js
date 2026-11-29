/* Padel en Sevilla — ancien rendu Canvas 2D (projection perspective maison). Conservé pour comparaison : ?r=2d */
window.RENDER2D = (() => {
'use strict';
const { CW, CL, SERV, R, BACK_GLASS, BACK_TOP, WALL_H, sideProfile, netH, S, playerPose, ik2 } = PISTA;
const { add3, sub3, mul3, dot3, len3, nrm3, crs3, lerp3, rotZ, smooth } = PISTA.v3;
let cv, ctx;
const CAM = { x: 0, y: -17, z: 8 }, TGT = { y: 2.5, z: 0 }, VIEW = { f: 1.4, fh: 0.64, cy: 0.5 };
const VIEWS = { classic: { f: 1.4, fh: 0.64, cy: 0.5 }, shoulder: { f: 1.25, fh: 0.62, cy: 0.37 } };
let W = 0, H = 0, DPR = 1, F = 1, CY = 0, fy, fz, uy, uz;
let ready = false, maxDPR = 3, perfN = 0, perfT = 0, lastT = 0;
function camBasis() { const dy = TGT.y - CAM.y, dz = TGT.z - CAM.z, l = Math.hypot(dy, dz);
  fy = dy / l; fz = dz / l; uy = -fz; uz = fy; }
function syncCam() { const C = PISTA.CAM; CAM.x = C.x; CAM.y = C.y; CAM.z = C.z; TGT.y = C.ty; TGT.z = C.tz; camBasis(); }
function applyCam() {
  Object.assign(VIEW, VIEWS[PISTA.CAM.mode]);
  PISTA.camUpdate(-1); syncCam();
  F = Math.min(W * VIEW.f, H * VIEW.fh); CY = H * VIEW.cy;
  if (ready) buildLayers();
}
function resize() {
  W = innerWidth; H = innerHeight; DPR = Math.min(window.devicePixelRatio || 1, 3, maxDPR);
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  applyCam();
}
function P(x, y, z) {
  const dx = x - CAM.x, dy = y - CAM.y, dz = z - CAM.z;
  const zc = dy * fy + dz * fz, yc = dy * uy + dz * uz;
  return [W / 2 + F * dx / zc, CY - F * yc / zc, F / zc];
}
// ---------- Rendu ----------
let g = ctx;                                   // contexte courant (écran ou calque)
const LAY = {};
function mkLayer() {
  const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
  const x = c.getContext('2d'); x.setTransform(DPR, 0, 0, DPR, 0, 0); return [c, x];
}
function srand(sd) { let s = sd >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const sc = (x, y, z) => P(x, y, z)[2];
const NEAR = 0.3;
function camSp(p) { const dx = p[0] - CAM.x, dy = p[1] - CAM.y, dz = p[2] - CAM.z; return [dx, dy * uy + dz * uz, dy * fy + dz * fz]; }
function camPr(c) { return [W / 2 + F * c[0] / c[2], CY - F * c[1] / c[2], F / c[2]]; }
function cutAt(a, b) { const t = (NEAR - a[2]) / (b[2] - a[2]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]; }
function path(pts) {   // polygone 3D découpé au plan proche
  const c = pts.map(camSp), out = [];
  for (let i = 0; i < c.length; i++) {
    const a = c[i], b = c[(i + 1) % c.length], ia = a[2] >= NEAR, ib = b[2] >= NEAR;
    if (ia) out.push(a);
    if (ia !== ib) out.push(cutAt(a, b));
  }
  g.beginPath();
  if (out.length < 3) return false;
  out.forEach((p, i) => { const q = camPr(p); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); });
  g.closePath(); return true;
}
function fillP(pts, st) { if (path(pts)) { g.fillStyle = st; g.fill(); } }
function seg(a, b, col, wm, minPx) {   // trait d'épaisseur en mètres (perspective)
  let ca = camSp(a), cb = camSp(b);
  if (ca[2] < NEAR && cb[2] < NEAR) return;
  if (ca[2] < NEAR) ca = cutAt(ca, cb); else if (cb[2] < NEAR) cb = cutAt(cb, ca);
  const p = camPr(ca), q = camPr(cb);
  g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]);
  g.strokeStyle = col; g.lineWidth = Math.max(minPx || 0.6, wm * (p[2] + q[2]) / 2); g.stroke();
}
function flatLine(x0, y0, x1, y1, w, col) {   // ligne peinte au sol, largeur réelle
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), nx = -dy / l * w / 2, ny = dx / l * w / 2;
  fillP([[x0 + nx, y0 + ny, 0.002], [x1 + nx, y1 + ny, 0.002], [x1 - nx, y1 - ny, 0.002], [x0 - nx, y0 - ny, 0.002]], col);
}
function vgrad(pts, stops) {   // dégradé vertical écran sur l'emprise d'un polygone
  let y0 = 1e9, y1 = -1e9;
  pts.forEach(p => { const c = camSp(p); if (c[2] < NEAR) return; const y = camPr(c)[1]; y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
  if (!(y1 > y0)) { y0 = 0; y1 = H; }
  const gr = g.createLinearGradient(0, y0, 0, y1); stops.forEach(([o, c]) => gr.addColorStop(o, c)); return gr;
}

// textures
let NOISE, MESHP;
function textures() {
  const n = document.createElement('canvas'); n.width = n.height = 128; const nx = n.getContext('2d');
  const id = nx.createImageData(128, 128), r = srand(7);
  for (let i = 0; i < id.data.length; i += 4) { const v = r() * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; }
  nx.putImageData(id, 0, 0); NOISE = n;
  const m = document.createElement('canvas'); m.width = m.height = 16; const mx = m.getContext('2d');
  mx.strokeStyle = 'rgba(200,206,212,0.85)'; mx.lineWidth = 1.1;
  mx.beginPath(); mx.moveTo(0, 0); mx.lineTo(16, 16); mx.moveTo(16, 0); mx.lineTo(0, 16); mx.stroke();
  MESHP = m;
}
textures();
function bake(base, alpha, op, size) {   // texture couleur + grain, cuite une fois
  const c = document.createElement('canvas'); c.width = c.height = size || 128; const x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, c.width, c.height);
  x.globalAlpha = alpha; x.globalCompositeOperation = op || 'overlay'; x.drawImage(NOISE, 0, 0); return c;
}
const TEX = { turf: bake('#1f5aa3', 0.3), hedge: bake('#22392a', 0.6), walk: bake('#4a4548', 0.22), wall: bake('#cdbb9c', 0.3), ground: bake('#312c33', 0.12) };
function texFill(pts, tex) { if (path(pts)) { g.fillStyle = g.createPattern(tex, 'repeat'); g.fill(); } }
function noiseOver(pts, alpha, op) {
  g.save(); if (!path(pts)) { g.restore(); return; } g.globalAlpha = alpha; g.globalCompositeOperation = op || 'overlay';
  const pat = g.createPattern(NOISE, 'repeat'); g.fillStyle = pat; g.fill(); g.restore();
}

// --- vitres, grillage, structure ---
const STEEL = '#0c0f14', STEEL_HI = 'rgba(255,255,255,0.16)';
function glassPanel(pts, a0, a1, mk) {
  fillP(pts, vgrad(pts, [[0, 'rgba(185,222,250,0.07)'], [0.75, 'rgba(185,222,250,0.15)'], [1, 'rgba(210,235,255,0.22)']]));
  const w = a1 - a0, z1 = pts[2][2], z0 = pts[0][2];
  const m = a0 + w * 0.35;
  fillP([mk(m, z0 + 0.15), mk(m + w * 0.12, z0 + 0.15), mk(m + w * 0.32, z1 - 0.1), mk(m + w * 0.2, z1 - 0.1)], 'rgba(255,255,255,0.05)');
  fillP([mk(m + w * 0.16, z0 + 0.15), mk(m + w * 0.19, z0 + 0.15), mk(m + w * 0.39, z1 - 0.1), mk(m + w * 0.36, z1 - 0.1)], 'rgba(255,255,255,0.07)');
  // pinces de fixation
  for (const a of [a0 + 0.12, a1 - 0.12]) for (const z of [z0 + 0.35, z1 - 0.35]) {
    const q = P(...mk(a, z)); if (!(q[2] > 0)) continue; g.beginPath(); g.arc(q[0], q[1], Math.max(0.8, 0.03 * q[2]), 0, 7);
    g.fillStyle = 'rgba(210,215,220,0.55)'; g.fill();
  }
}
function meshPanel(pts) {
  fillP(pts, 'rgba(12,15,20,0.22)');
  const mid = pts.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4, s[2] + p[2] / 4], [0, 0, 0]);
  const k = 0.11 * sc(...mid) / 16;
  if (!(k > 0) || !path(pts)) return;
  const pat = g.createPattern(MESHP, 'repeat'); pat.setTransform(new DOMMatrix().scale(k));
  g.save(); g.globalAlpha = 0.55; g.fillStyle = pat; g.fill(); g.restore();
}
function wallSection(ax, c, a0, a1, z0, z1, kind) {
  const mk = (a, z) => ax === 'y' ? [a, c, z] : [c, a, z];
  const pts = [mk(a0, z0), mk(a1, z0), mk(a1, z1), mk(a0, z1)];
  if (kind === 'glass') glassPanel(pts, a0, a1, mk); else meshPanel(pts);
  seg(mk(a0, z1), mk(a1, z1), STEEL, 0.05, 1.2);
  if (z0 === 0) seg(mk(a0, 0.02), mk(a1, 0.02), STEEL, 0.06, 1.2);
}
function post(p, h) {
  seg([p[0], p[1], 0], [p[0], p[1], h], STEEL, 0.1, 2);
  const a = P(p[0], p[1], 0), b = P(p[0], p[1], h);
  g.beginPath(); g.moveTo(a[0] + 0.025 * a[2], a[1]); g.lineTo(b[0] + 0.025 * b[2], b[1]);
  g.strokeStyle = STEEL_HI; g.lineWidth = Math.max(0.6, 0.015 * a[2]); g.stroke();
}
function backWall(c) {
  for (let x = -CW; x < CW - 1e-6; x += 2) {
    wallSection('y', c, x, x + 2, 0, BACK_GLASS, 'glass');
    wallSection('y', c, x, x + 2, BACK_GLASS, BACK_TOP, 'mesh');
  }
  for (let x = -CW; x <= CW + 1e-6; x += 2) post([x, c], BACK_TOP);
}
function sideWall(sx, ys) {
  const segs = [[-10, -8], [-8, -6], [-6, -4], [-4, -2], [-2, -1], [-1, 1], [1, 2], [2, 4], [4, 6], [6, 8], [8, 10]];
  const list = segs.filter(s => ys(s[0], s[1])).sort((u, v) => Math.abs(v[0] + v[1]) - Math.abs(u[0] + u[1]));
  for (const [a0, a1] of list) {
    const p = sideProfile((a0 + a1) / 2);
    if (p.door) {
      wallSection('x', sx, a0, a1, 2, p.top, 'mesh');
      seg([sx, a0, 2], [sx, a1, 2], STEEL, 0.06, 1.2);
      continue;
    }
    if (p.glass) wallSection('x', sx, a0, a1, 0, p.glass, 'glass');
    wallSection('x', sx, a0, a1, p.glass, p.top, 'mesh');
  }
  for (const [a0, a1] of list) for (const a of [a0, a1]) post([sx, a], 4);
}
function lightPole(x, y, face) {
  const h = 6.6;
  seg([x, y, 0], [x, y, h], '#11141a', 0.14, 2);
  const arm = [x + face * 0.7, y, h + 0.1];
  seg([x, y, h - 0.1], arm, '#11141a', 0.09, 1.5);
  const q = P(...arm), s = q[2];
  if (!(s > 0)) return arm;
  g.save(); g.translate(q[0], q[1]);
  g.fillStyle = '#1a1e25'; g.fillRect(-0.32 * s, -0.12 * s, 0.64 * s, 0.24 * s);
  g.fillStyle = '#fff6df'; g.fillRect(-0.27 * s, 0.02 * s, 0.54 * s, 0.07 * s);
  g.restore();
  return arm;
}
const LAMPS = [];

function drawSky(hy) {
  // ciel crépuscule
  const sky = g.createLinearGradient(0, 0, 0, hy);
  sky.addColorStop(0, '#0b1430'); sky.addColorStop(0.55, '#1d2a52'); sky.addColorStop(0.85, '#5a4a6e'); sky.addColorStop(1, '#c98a5e');
  g.fillStyle = sky; g.fillRect(0, 0, W, hy + 1);
  const sun = g.createRadialGradient(W * 0.72, hy, 0, W * 0.72, hy, W * 0.7);
  sun.addColorStop(0, 'rgba(255,190,120,0.45)'); sun.addColorStop(1, 'rgba(255,190,120,0)');
  g.fillStyle = sun; g.fillRect(0, 0, W, hy + 1);
  const r = srand(42);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,255,255,${0.25 + r() * 0.5})`; g.fillRect(r() * W, r() * hy * 0.5, 1, 1); }
  // silhouettes lointaines (toits, palmiers)
  g.fillStyle = '#141a2c';
  g.beginPath(); g.moveTo(0, hy + 1);
  for (let px = 0; px <= W; px += 6 + r() * 14) { const hh = 4 + r() * 16; g.lineTo(px, hy - hh); g.lineTo(px + 8, hy - hh); }
  g.lineTo(W, hy + 1); g.closePath(); g.fill();
  for (let i = 0; i < 6; i++) {
    const px = r() * W, hh = 22 + r() * 18; g.strokeStyle = '#141a2c'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(px, hy); g.quadraticCurveTo(px + 3, hy - hh / 2, px + 1, hy - hh); g.stroke();
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2;
      g.beginPath(); g.moveTo(px + 1, hy - hh); g.quadraticCurveTo(px + 1 + Math.cos(a) * 8, hy - hh - 5, px + 1 + Math.cos(a) * 12, hy - hh + 4 + Math.abs(Math.sin(a)) * 3); g.stroke(); }
  }
}
function buildSky() { const [c, x] = mkLayer(); g = x; drawSky(P(0, 3000, 0)[1]); LAY.sky = c; g = ctx; }
function buildBack() { const [c, x] = mkLayer(); g = x; drawBack(); LAY.back = c; g = ctx; }
function drawBack() {
  const hy = P(0, 3000, 0)[1];
  if (LAY.sky) g.drawImage(LAY.sky, 0, 0, W, H); else drawSky(hy);
  // sol extérieur : dalles
  const gr = g.createLinearGradient(0, hy, 0, H);
  gr.addColorStop(0, '#2c2830'); gr.addColorStop(1, '#3a3438');
  g.fillStyle = gr; g.fillRect(0, hy, W, H - hy);
  // haie et murets du club
  const HY = CL + 6, HX = CW + 6, HH = 2.4;
  const hedge = (pts) => { texFill(pts, TEX.hedge); fillP(pts, vgrad(pts, [[0, 'rgba(60,100,70,0.25)'], [1, 'rgba(0,10,5,0.45)']])); };
  hedge([[-HX, HY, 0], [HX, HY, 0], [HX, HY, HH], [-HX, HY, HH]]);
  hedge([[-HX, -18, 0], [-HX, HY, 0], [-HX, HY, HH], [-HX, -18, HH]]);
  hedge([[HX, -18, 0], [HX, HY, 0], [HX, HY, HH], [HX, -18, HH]]);
  // allée claire autour de la piste
  texFill([[-CW - 1.6, -CL - 1.6, 0], [CW + 1.6, -CL - 1.6, 0], [CW + 1.6, CL + 1.6, 0], [-CW - 1.6, CL + 1.6, 0]], TEX.walk);
  // socle béton de la piste
  fillP([[-CW - 0.35, -CL - 0.35, 0], [CW + 0.35, -CL - 0.35, 0], [CW + 0.35, CL + 0.35, 0], [-CW - 0.35, CL + 0.35, 0]], '#55565c');
  // gazon synthétique
  const court = [[-CW, -CL, 0], [CW, -CL, 0], [CW, CL, 0], [-CW, CL, 0]];
  texFill(court, TEX.turf);
  for (let yy = -CL; yy < CL; yy += 1) fillP([[-CW, yy, 0], [CW, yy, 0], [CW, yy + 1, 0], [-CW, yy + 1, 0]],
    (Math.floor(yy) & 1) ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.035)');
  // lumière des projecteurs au sol
  LAMPS.length = 0;
  g.save();
  for (const [lx, ly] of [[-3, 7], [3, 7], [-3, -4], [3, -4]]) {
    const q = P(lx, ly, 0), rad = 6.5 * q[2]; if (!(rad > 0)) continue;
    const rg = g.createRadialGradient(q[0], q[1], 0, q[0], q[1], rad);
    rg.addColorStop(0, 'rgba(255,240,215,0.16)'); rg.addColorStop(1, 'rgba(255,240,215,0)');
    g.fillStyle = rg; path(court); g.fill();
  }
  g.restore();
  // occlusion au pied des parois
  for (let i = 0; i < 6; i++) {
    const d = i * 0.12, a = 0.13 * (1 - i / 6);
    const col = `rgba(0,0,15,${a})`;
    fillP([[-CW, CL - d - 0.12, 0], [CW, CL - d - 0.12, 0], [CW, CL - d, 0], [-CW, CL - d, 0]], col);
    fillP([[-CW, -CL + d, 0], [CW, -CL + d, 0], [CW, -CL + d + 0.12, 0], [-CW, -CL + d + 0.12, 0]], col);
    fillP([[-CW + d, -CL, 0], [-CW + d + 0.12, -CL, 0], [-CW + d + 0.12, CL, 0], [-CW + d, CL, 0]], col);
    fillP([[CW - d - 0.12, -CL, 0], [CW - d, -CL, 0], [CW - d, CL, 0], [CW - d - 0.12, CL, 0]], col);
  }
  // lignes
  const LC = 'rgba(250,252,255,0.92)';
  for (const sg of [1, -1]) {
    flatLine(-CW, sg * SERV, CW, sg * SERV, 0.05, LC);
    flatLine(0, sg * (SERV + 0.2), 0, 0, 0.05, LC);
  }
  // mâts d'éclairage (derrière / sur les côtés)
  for (const [lx, ly, f] of [[-CW - 0.8, CL + 0.6, 1], [CW + 0.8, CL + 0.6, -1], [-CW - 0.8, 1.5, 1], [CW + 0.8, 1.5, -1]])
    LAMPS.push(lightPole(lx, ly, f));
  // parois (fond puis côtés, du plus loin au plus proche)
  backWall(CL);
  sideWall(-CW, () => true); sideWall(CW, () => true);
}
function buildNet() { const [c, x] = mkLayer(); g = x; drawNet(); LAY.net = c; g = ctx; }
function drawNet() {
  const pts = [[-CW, 0, 0], [CW, 0, 0], [CW, 0, netH(CW)], [-CW, 0, netH(-CW)]];
  fillP(pts, 'rgba(8,10,14,0.30)');
  const k = 0.05 * sc(0, 0, 0.5) / 16;
  if (path(pts)) { const pat = g.createPattern(MESHP, 'repeat'); pat.setTransform(new DOMMatrix().scale(k));
    g.save(); g.globalAlpha = 0.45; g.fillStyle = pat; g.fill(); g.restore(); }
  // bande blanche
  const band = [];
  for (let xx = -CW; xx <= CW + 1e-6; xx += 0.5) band.push([xx, 0, netH(xx)]);
  for (let xx = CW; xx >= -CW - 1e-6; xx -= 0.5) band.push([xx, 0, netH(xx) - 0.06]);
  fillP(band, '#f4f4f2');
  for (const sx of [-CW, CW]) { seg([sx, 0, 0], [sx, 0, 0.95], '#0c0f14', 0.09, 2.5); }
}
function buildTrainingWall() { const [c, x] = mkLayer(); g = x; drawTrainingWall(); LAY.twall = c; g = ctx; }
function drawTrainingWall() {
  const pts = [[-CW, 0, 0], [CW, 0, 0], [CW, 0, WALL_H], [-CW, 0, WALL_H]];
  texFill(pts, TEX.wall);
  fillP(pts, vgrad(pts, [[0, 'rgba(255,245,225,0.12)'], [1, 'rgba(60,40,20,0.22)']]));

  for (let z = 0.5; z < WALL_H; z += 0.5) seg([-CW, 0, z], [CW, 0, z], 'rgba(90,70,50,0.12)', 0.01, 0.5);
  for (let xx = -CW + 1; xx < CW; xx += 1) seg([xx, 0, 0], [xx, 0, WALL_H], 'rgba(90,70,50,0.08)', 0.01, 0.5);
  fillP([[-CW, 0, 0.86], [CW, 0, 0.86], [CW, 0, 0.92], [-CW, 0, 0.92]], 'rgba(190,60,45,0.85)');
  fillP([[-CW, 0, WALL_H - 0.12], [CW, 0, WALL_H - 0.12], [CW, 0, WALL_H], [-CW, 0, WALL_H]], '#6e6256');
  // ombre portée du mur sur le gazon côté joueur
  fillP([[-CW, 0, 0.001], [CW, 0, 0.001], [CW, -0.5, 0.001], [-CW, -0.5, 0.001]], 'rgba(0,0,20,0.18)');
}
function buildFront() { const [c, x] = mkLayer(); g = x; drawFront(); LAY.front = c; g = ctx; }
function drawFront() {
  // halos des projecteurs
  g.globalCompositeOperation = 'lighter';
  for (const a of LAMPS) {
    const q = P(a[0], a[1], a[2] + 0.05), rad = 2.6 * q[2]; if (!(rad > 0)) continue;
    const rg = g.createRadialGradient(q[0], q[1], 0, q[0], q[1], rad);
    rg.addColorStop(0, 'rgba(255,245,220,0.55)'); rg.addColorStop(0.25, 'rgba(255,230,190,0.16)'); rg.addColorStop(1, 'rgba(255,230,190,0)');
    g.fillStyle = rg; g.fillRect(q[0] - rad, q[1] - rad, rad * 2, rad * 2);
  }
  g.globalCompositeOperation = 'source-over';
  // vignettage
  const vg = g.createRadialGradient(W / 2, H * 0.48, Math.min(W, H) * 0.35, W / 2, H * 0.48, Math.max(W, H) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,10,0.55)');
  g.fillStyle = vg; g.fillRect(0, 0, W, H);
}
function buildLayers() { LAY.sky = null; buildSky(); if (PISTA.CAM.mode !== 'classic') return; buildBack(); buildNet(); buildTrainingWall(); buildFront(); }

// --- objets dynamiques ---
function softShadow(x, y, rx, alpha) {
  const q = P(x, y, 0), r = rx * q[2];
  g.save(); g.translate(q[0], q[1]); g.scale(1, 0.42);
  const rg = g.createRadialGradient(0, 0, 0, 0, 0, r);
  rg.addColorStop(0, `rgba(0,0,12,${alpha})`); rg.addColorStop(0.6, `rgba(0,0,12,${alpha * 0.6})`); rg.addColorStop(1, 'rgba(0,0,12,0)');
  g.fillStyle = rg; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.restore();
}
function drawBall() {
  const b = S.ball;
  if (b.z > -0.3) softShadow(b.x, b.y, 0.07 + b.z * 0.02, 0.5 * Math.max(0.2, 1 - b.z / 5));
  const tr = b.trail;
  for (let i = 0; i < tr.length - 1; i++) {
    const q = P(...tr[i]), rr2 = Math.max(1.5, R * 2.2 * q[2]) * (0.4 + 0.6 * i / tr.length);
    g.beginPath(); g.arc(q[0], q[1], rr2, 0, 7); g.fillStyle = `rgba(225,245,90,${0.04 + 0.05 * i / tr.length})`; g.fill();
  }
  const q = P(b.x, b.y, b.z), r = Math.max(3.4, R * 2.5 * q[2]);
  const gr = g.createRadialGradient(q[0] - r * 0.35, q[1] - r * 0.4, r * 0.1, q[0], q[1], r);
  gr.addColorStop(0, '#fbffb0'); gr.addColorStop(0.45, '#e6f53c'); gr.addColorStop(1, '#a5b81c');
  g.beginPath(); g.arc(q[0], q[1], r, 0, 7); g.fillStyle = gr; g.fill();
  g.beginPath(); g.arc(q[0] + r * 0.9, q[1], r * 0.75, Math.PI * 0.72, Math.PI * 1.28);
  g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = Math.max(0.6, r * 0.14); g.stroke();
}

const SKIN = '#c8946b', SKIN_D = '#a6744f', HAIR = '#3b2a1f', SHIRT = '#2db36e', SHIRT_D = '#1f8a52', SHORTS = '#1b2335';
// ---------- Personnage 3D : squelette articulé + volumes ombrés ----------
function hexRGB(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
function tone(h, k) {   // k>0 éclaircit, k<0 assombrit
  const c = hexRGB(h).map(v => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
const PAL = {};
function pal(h) { return PAL[h] || (PAL[h] = { hi: tone(h, 0.28), base: h, lo: tone(h, -0.42) }); }
const LDIR = [-0.55, -0.83];   // direction écran vers la lumière
// Construit la liste des volumes (monde) pour le tri en profondeur
function buildBody(pl) {
  const ps = playerPose(pl), c = ps.crouch, X = pl.x, Y = pl.y;
  const Wd = v => [X + v[0], Y + v[1], v[2]];
  const yaw = ps.yaw, hipYaw = yaw * 0.35;
  const pelvis = [0, 0, 1.05 - c];
  const chest = [0, 0.03, 1.60 - c];
  const shR = add3(chest, rotZ([0.235, 0, 0], yaw)), shL = add3(chest, rotZ([-0.235, 0, 0], yaw));
  const hpR = add3(pelvis, rotZ([0.125, 0, 0], hipYaw)), hpL = add3(pelvis, rotZ([-0.125, 0, 0], hipYaw));
  // jambes : course alternée dans le sens du déplacement
  const ph = pl.gait || 0, mv = ps.sp > 0.2 ? [pl.vx / ps.sp, pl.vy / ps.sp] : [0, 0];
  const parts = [];
  for (const [sd, hp] of [[1, hpR], [-1, hpL]]) {
    const k = Math.sin(ph + (sd > 0 ? 0 : Math.PI)) * ps.run, lift = Math.max(0, Math.cos(ph + (sd > 0 ? 0 : Math.PI))) * ps.run;
    const foot = [hp[0] + sd * 0.17 + mv[0] * k * 0.38, hp[1] + mv[1] * k * 0.38 + 0.02, 0.09 + lift * 0.16];
    const [knee] = ik2(hp, foot, 0.50, 0.47, [sd * 0.25, 1, 0.1]);
    const mid = lerp3(hp, knee, 0.5);
    parts.push({ t: 'cap', a: Wd(add3(hp, [0, 0, 0.03])), b: Wd(mid), r: 0.098, col: SHORTS });
    parts.push({ t: 'cap', a: Wd(mid), b: Wd(knee), r: 0.086, col: SKIN });
    parts.push({ t: 'cap', a: Wd(knee), b: Wd(lerp3(knee, foot, 0.45)), r: 0.074, col: SKIN });
    parts.push({ t: 'cap', a: Wd(lerp3(knee, foot, 0.4)), b: Wd(foot), r: 0.056, col: SKIN });
    parts.push({ t: 'cap', a: Wd(add3(foot, [0, 0, 0.11])), b: Wd(foot), r: 0.058, col: '#f1f1ee' });
    parts.push({ t: 'shoe', a: Wd(add3(foot, [0, -0.07, -0.03])), b: Wd(add3(foot, [0, 0.19, -0.05])), r: 0.058 });
  }
  // bassin / short
  parts.push({ t: 'poly', pts: [add3(hpL, [-0.05, 0, 0.1]), add3(hpR, [0.05, 0, 0.1]), add3(hpR, [0.07, 0, -0.12]), add3(hpL, [-0.07, 0, -0.12])].map(Wd), col: SHORTS });
  // torse (polygone arrondi)
  const out = (p, k) => add3(p, mul3(nrm3(sub3(p, chest)), k));
  const tor = [add3(shL, [0, 0, 0.05]), add3(shR, [0, 0, 0.05]), add3(lerp3(shR, hpR, 0.3), rotZ([0.03, 0, 0], yaw)),
    add3(hpR, [0.03, 0, 0.05]), add3(hpL, [-0.03, 0, 0.05]), add3(lerp3(shL, hpL, 0.3), rotZ([-0.03, 0, 0], yaw))].map(Wd);
  parts.push({ t: 'torso', pts: tor, col: SHIRT, yaw, back: Wd(add3(lerp3(chest, pelvis, 0.35), rotZ([0, -0.13, 0], yaw))) });
  // cou + tête
  const neck = [0, 0.02, 1.70 - c], head = [0, 0.05, 1.855 - c];
  parts.push({ t: 'cap', a: Wd(chest), b: Wd(neck), r: 0.062, col: SKIN });
  parts.push({ t: 'head', c: Wd(head), r: 0.118, yaw: yaw * 0.25 });
  // bras de frappe (droit) + pala
  const wrR = ps.wr, [elR] = ik2(shR, wrR, 0.34, 0.30, [0.6, -0.4, -0.7]);
  parts.push({ t: 'cap', a: Wd(shR), b: Wd(lerp3(shR, elR, 0.5)), r: 0.078, col: SHIRT });
  parts.push({ t: 'cap', a: Wd(lerp3(shR, elR, 0.45)), b: Wd(elR), r: 0.064, col: SKIN });
  parts.push({ t: 'cap', a: Wd(elR), b: Wd(wrR), r: 0.054, col: SKIN });
  parts.push({ t: 'ball', c: Wd(wrR), r: 0.058, col: SKIN });
  parts.push({ t: 'racket', w: Wd(wrR), ax: ps.ax });
  // bras libre (gauche)
  const wrL = ps.fh, [elL] = ik2(shL, wrL, 0.34, 0.30, [-0.6, -0.3, -0.7]);
  parts.push({ t: 'cap', a: Wd(shL), b: Wd(lerp3(shL, elL, 0.5)), r: 0.078, col: SHIRT });
  parts.push({ t: 'cap', a: Wd(lerp3(shL, elL, 0.45)), b: Wd(elL), r: 0.064, col: SKIN });
  parts.push({ t: 'cap', a: Wd(elL), b: Wd(wrL), r: 0.054, col: SKIN });
  parts.push({ t: 'ball', c: Wd(wrL), r: 0.056, col: SKIN });
  return parts;
}
function depthOf(p) {
  const pt = p.t === 'cap' || p.t === 'shoe' ? lerp3(p.a, p.b, 0.5) : p.t === 'racket' ? add3(p.w, mul3(p.ax, 0.3))
    : p.t === 'poly' || p.t === 'torso' ? p.pts.reduce((s, q) => add3(s, mul3(q, 1 / p.pts.length)), [0, 0, 0]) : p.c;
  let z = camSp(pt)[2];
  if (p.t === 'torso') z += 0.02;   // le torse se range derrière les bras qui le croisent
  return z;
}

// --- primitives ombrées ---
function drawCap(a, b, r, col) {
  const A = camSp(a), B = camSp(b); if (A[2] < NEAR || B[2] < NEAR) return;
  const p = camPr(A), q = camPr(B), w = Math.max(1.4, r * (p[2] + q[2]));
  let nx = -(q[1] - p[1]), ny = q[0] - p[0]; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
  if (nx * LDIR[0] + ny * LDIR[1] < 0) { nx = -nx; ny = -ny; }
  const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, P2 = pal(col);
  const gr = g.createLinearGradient(mx + nx * w / 2, my + ny * w / 2, mx - nx * w / 2, my - ny * w / 2);
  gr.addColorStop(0, P2.hi); gr.addColorStop(0.42, P2.base); gr.addColorStop(1, P2.lo);
  g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0] + 0.01, q[1] + 0.01);
  g.lineCap = 'round'; g.lineWidth = w; g.strokeStyle = gr; g.stroke();
}
function drawSphere(c, r, col) {
  const C = camSp(c); if (C[2] < NEAR) return;
  const p = camPr(C), rr2 = Math.max(1.2, r * p[2]), P2 = pal(col);
  const gr = g.createRadialGradient(p[0] + LDIR[0] * rr2 * 0.45, p[1] + LDIR[1] * rr2 * 0.45, rr2 * 0.1, p[0], p[1], rr2);
  gr.addColorStop(0, P2.hi); gr.addColorStop(0.55, P2.base); gr.addColorStop(1, P2.lo);
  g.beginPath(); g.arc(p[0], p[1], rr2, 0, 7); g.fillStyle = gr; g.fill();
  return [p, rr2];
}
function drawShoe(a, b, r) {
  drawCap(a, b, r, '#f4f4f1');
  const a2 = [a[0], a[1], a[2] - r * 0.55], b2 = [b[0], b[1], b[2] - r * 0.55];
  drawCap(a2, b2, r * 0.45, '#30343c');
  drawCap(lerp3(a, b, 0.3), lerp3(a, b, 0.75), r * 0.35, '#e8573d');
}
function smoothPoly(pts2) {   // contour arrondi passant par les milieux
  const n = pts2.length; g.beginPath();
  const m = i => [(pts2[i][0] + pts2[(i + 1) % n][0]) / 2, (pts2[i][1] + pts2[(i + 1) % n][1]) / 2];
  let s = m(n - 1); g.moveTo(s[0], s[1]);
  for (let i = 0; i < n; i++) { const e = m(i); g.quadraticCurveTo(pts2[i][0], pts2[i][1], e[0], e[1]); }
  g.closePath();
}
function drawTorso(p) {
  const pr = p.pts.map(q => { const c = camSp(q); return c[2] < NEAR ? null : camPr(c); });
  if (pr.some(v => !v)) return;
  let x0 = 1e9, x1 = -1e9; pr.forEach(q => { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); });
  const P2 = pal(p.col), gr = g.createLinearGradient(x0, 0, x1, 0);
  gr.addColorStop(0, P2.hi); gr.addColorStop(0.35, P2.base); gr.addColorStop(1, P2.lo);
  smoothPoly(pr); g.fillStyle = gr; g.fill();
  // pli central et col
  const top = [(pr[0][0] + pr[1][0]) / 2, (pr[0][1] + pr[1][1]) / 2], bot = [(pr[3][0] + pr[4][0]) / 2, (pr[3][1] + pr[4][1]) / 2];
  g.beginPath(); g.moveTo(top[0], top[1] + 3); g.quadraticCurveTo((top[0] + bot[0]) / 2 + 2, (top[1] + bot[1]) / 2, bot[0], bot[1] - 2);
  g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 1.2; g.stroke();
  // ourlet
  g.beginPath(); g.moveTo(pr[4][0], pr[4][1] - 2); g.lineTo(pr[3][0], pr[3][1] - 2);
  g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 1.5; g.stroke();
  // flocage au dos (vu de dos seulement)
  const bk = camSp(p.back); if (bk[2] < NEAR) return;
  const facing = Math.cos(p.yaw); if (facing < 0.25) return;
  const q = camPr(bk), s = q[2];
  if (s < 18) return;
  g.save(); g.translate(q[0], q[1]); g.scale(facing, 1);
  g.fillStyle = 'rgba(255,255,255,0.92)'; g.textAlign = 'center';
  g.font = `800 ${0.075 * s}px -apple-system,Segoe UI,Roboto,sans-serif`; g.fillText('VALENTIN', 0, -0.1 * s);
  g.font = `900 ${0.2 * s}px -apple-system,Segoe UI,Roboto,sans-serif`; g.fillText('7', 0, 0.1 * s);
  g.restore();
}
function drawHead(p) {
  const r = drawSphere(p.c, p.r, HAIR); if (!r) return;
  const [q, rp] = r;
  // oreilles
  for (const sd of [-1, 1]) {
    const e = add3(p.c, rotZ([sd * p.r * 0.98, -0.01, -0.01], p.yaw)), E = camSp(e);
    if (E[2] < NEAR) continue; const ep = camPr(E);
    g.beginPath(); g.ellipse(ep[0], ep[1], rp * 0.17, rp * 0.27, 0, 0, 7); g.fillStyle = SKIN_D; g.fill();
  }
  // nuque dégagée + reflets des cheveux
  g.beginPath(); g.ellipse(q[0], q[1] + rp * 0.78, rp * 0.5, rp * 0.22, 0, 0, Math.PI); g.fillStyle = tone(SKIN, -0.1); g.fill();
  g.strokeStyle = 'rgba(255,230,200,0.18)'; g.lineWidth = Math.max(0.6, rp * 0.08);
  for (let i = -1; i <= 1; i++) { g.beginPath(); g.arc(q[0] + i * rp * 0.25, q[1] + rp * 0.2, rp * 0.6, Math.PI * 1.15, Math.PI * 1.5); g.stroke(); }
}

// Pala de padel : forme ronde/goutte, cadre épais, faces perforées, orientée en 3D
const RK_SHAPE = (() => {
  const pts = [];
  for (let i = 0; i < 40; i++) {
    const th = i / 40 * Math.PI * 2, cy = Math.cos(th), sx = Math.sin(th);
    const hw = 0.128 - 0.022 * Math.max(0, -cy) ** 1.6;   // plus étroite vers le cœur
    pts.push([sx * hw, cy * 0.150]);
  }
  return pts;
})();
const RK_HOLES = (() => {
  const h = [];
  for (let v = -0.11; v <= 0.115; v += 0.026) for (let u = -0.1; u <= 0.1; u += 0.026) {
    const uu = u + (Math.round(v / 0.026) & 1 ? 0.013 : 0);
    if ((uu / 0.095) ** 2 + (v / 0.125) ** 2 < 1) h.push([uu, v]);
  }
  return h;
})();
function drawRacket(p) {
  const a = p.ax, W0 = p.w;
  // normale de la face : orientée vers le filet, orthogonalisée par rapport au manche
  let n = sub3([0, 1, 0], mul3(a, a[1]));
  if (len3(n) < 0.2) n = sub3([1, 0, 0], mul3(a, a[0]));
  n = nrm3(n);
  const b = nrm3(crs3(a, n));
  const H = add3(W0, mul3(a, 0.315));
  const at = (u, v, off) => add3(add3(add3(H, mul3(b, u)), mul3(a, v)), mul3(n, off || 0));
  const proj = q => { const c = camSp(q); return c[2] < NEAR ? null : camPr(c); };
  // manche (grip blanc) + dragonne
  drawCap(add3(W0, mul3(a, -0.07)), add3(W0, mul3(a, 0.06)), 0.019, '#ecebe6');
  drawCap(add3(W0, mul3(a, -0.085)), add3(W0, mul3(a, -0.06)), 0.022, '#22252c');
  // cœur (deux bras vers le tamis)
  const camDir = nrm3(sub3(H, [CAM.x, CAM.y, CAM.z]));
  const front = dot3(n, camDir) < 0;   // on voit la face +n
  const ofs = front ? 0.019 : -0.019;
  for (const sd of [-1, 1]) drawCap(add3(W0, mul3(a, 0.06)), at(sd * 0.075, -0.13, 0), 0.016, RK_FRAME);
  // épaisseur : contour arrière
  const back = RK_SHAPE.map(([u, v]) => proj(at(u, v, -ofs)));
  const face = RK_SHAPE.map(([u, v]) => proj(at(u, v, ofs)));
  if (back.some(x => !x) || face.some(x => !x)) return;
  const s = face[0][2];
  g.beginPath(); back.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath();
  g.fillStyle = '#121419'; g.fill();
  g.lineWidth = Math.max(1, 0.03 * s); g.strokeStyle = tone(RK_FRAME, -0.35); g.stroke();
  // face
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  face.forEach(q => { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
  g.beginPath(); face.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath();
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  gr.addColorStop(0, '#3a3f4a'); gr.addColorStop(0.5, '#1d2028'); gr.addColorStop(1, '#2b2f38');
  g.fillStyle = gr; g.fill();
  // décor : bande courbe couleur
  const deco = [];
  for (let i = 0; i <= 10; i++) { const u = -0.11 + i * 0.022; deco.push(proj(at(u, 0.05 + 0.03 * Math.cos(u * 14), ofs))); }
  for (let i = 10; i >= 0; i--) { const u = -0.11 + i * 0.022; deco.push(proj(at(u, 0.085 + 0.03 * Math.cos(u * 14), ofs))); }
  if (deco.every(x => x)) {
    g.save(); g.clip();
    g.beginPath(); deco.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath();
    g.fillStyle = RK_FRAME; g.globalAlpha = 0.85; g.fill(); g.restore();
  }
  // perforations
  const hr = 0.0065 * s;
  if (hr > 0.35) {
    g.fillStyle = 'rgba(0,0,0,0.75)';
    for (const [u, v] of RK_HOLES) { const q = proj(at(u, v, ofs)); if (!q) continue;
      g.beginPath(); g.arc(q[0], q[1], Math.max(0.4, hr), 0, 7); g.fill(); }
  }
  // cadre + liseré brillant
  g.beginPath(); face.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath();
  g.lineWidth = Math.max(1.2, 0.022 * s); g.strokeStyle = RK_FRAME; g.stroke();
  g.lineWidth = Math.max(0.5, 0.006 * s); g.strokeStyle = 'rgba(255,255,255,0.35)'; g.stroke();
}
const RK_FRAME = '#e8573d';

function drawPlayerShadow(parts) {
  g.save(); g.fillStyle = 'rgba(0,0,15,0.10)'; g.strokeStyle = 'rgba(0,0,15,0.10)'; g.lineCap = 'round';
  const flat = v => [v[0] + v[2] * 0.06, v[1] - v[2] * 0.12, 0.003];
  for (const p of parts) {
    if (p.t !== 'cap') continue;
    const A = camSp(flat(p.a)), B = camSp(flat(p.b)); if (A[2] < NEAR || B[2] < NEAR) continue;
    const a = camPr(A), b = camPr(B);
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineWidth = p.r * 2 * a[2] * 0.8; g.stroke();
  }
  g.restore();
}
function drawPlayer() {
  const pl = S.pl;
  softShadow(pl.x, pl.y, 0.5, 0.42);
  const parts = buildBody(pl);
  drawPlayerShadow(parts);
  parts.forEach(p => { p.z = depthOf(p); });
  parts.sort((u, v) => v.z - u.z);
  for (const p of parts) {
    if (p.t === 'cap') drawCap(p.a, p.b, p.r, p.col);
    else if (p.t === 'ball') drawSphere(p.c, p.r, p.col);
    else if (p.t === 'shoe') drawShoe(p.a, p.b, p.r);
    else if (p.t === 'poly') { if (path(p.pts)) { g.fillStyle = pal(p.col).base; g.fill(); } }
    else if (p.t === 'torso') drawTorso(p);
    else if (p.t === 'head') drawHead(p);
    else if (p.t === 'racket') drawRacket(p);
  }
}

function draw() {
  g = ctx;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const live = PISTA.CAM.mode !== 'classic';
  if (live) drawBack(); else ctx.drawImage(LAY.back, 0, 0, W, H);
  const b = S.ball, far = b.y >= 0;
  if (S.mode === 'feeder') drawFeeder();
  if (far) drawBall();
  if (live) { if (S.mode === 'wall') drawTrainingWall(); else drawNet(); }
  else ctx.drawImage(S.mode === 'wall' ? LAY.twall : LAY.net, 0, 0, W, H);
  if (!far && b.y < S.pl.y) { drawPlayer(); drawBall(); }
  else { if (!far) drawBall(); drawPlayer(); }
  if (live) drawFront(); else ctx.drawImage(LAY.front, 0, 0, W, H);
}
function drawFeeder() {
  softShadow(0, 9.4, 0.6, 0.4);
  const box = [[-0.35, 9.4, 0], [0.35, 9.4, 0], [0.35, 9.4, 0.85], [-0.35, 9.4, 0.85]];
  fillP(box, vgrad(box, [[0, '#4a5464'], [1, '#262c36']]));
  const q = P(0, 9.35, 1.0); g.beginPath(); g.arc(q[0], q[1], 0.2 * q[2], 0, 7); g.fillStyle = '#1a1e25'; g.fill();
  g.beginPath(); g.arc(q[0], q[1] - 0.05 * q[2], 0.12 * q[2], 0, 7); g.fillStyle = '#d9ea3a'; g.fill();
}
function init(canvas) {
  cv = canvas; ctx = cv.getContext('2d'); g = ctx;
  ready = true; resize(); addEventListener('resize', resize);
}
function frame(now) {   // appelé à chaque image par main.js
  syncCam();
  // résolution adaptative : si le téléphone peine, on baisse la définition
  if (++perfN > 20) perfT += now - lastT;
  if (perfN === 80) { if (perfT / 60 > 21 && DPR > 1) { maxDPR = Math.max(1, DPR - 0.5); resize(); } perfN = 0; perfT = 0; }
  lastT = now;
  draw();
}
return { init, frame, applyCam, resize, P, draw: () => { syncCam(); draw(); }, canvas: () => cv };
})();
