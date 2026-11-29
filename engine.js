/* Padel en Sevilla — moteur : physique, état, logique de jeu, IA de déplacement, poses.
   Aucun dessin ici : le rendu (render2d.js ou render3d.js) lit l'état et les squelettes. */
(() => {
'use strict';

// ---------- Monde (mètres) : x droite, y vers le fond, z hauteur ----------
const CW = 5, CL = 10;          // demi-largeur, demi-longueur
const SERV = 6.95;              // lignes de service
const R = 0.034;                // rayon de balle
const G = 9.81, DRAG = 0.018;
const BACK_GLASS = 3, BACK_TOP = 4;
const WALL_H = 4;               // pared de entrenamiento

function sideProfile(y) {       // profil d'une paroi latérale à l'ordonnée y
  const a = Math.abs(y);
  if (a > 6) return { glass: 3, top: 4, door: false };     // piste « crystal » : 4 m de vitre de 3 m
  return { glass: 0, top: 4, door: a > 1 && a < 2 };      // grillage de 4 m au centre, portes près du filet
}
function netH(x) { return 0.88 + 0.04 * Math.min(1, Math.abs(x) / CW); }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- Aléa ----------
let seed = 1234567;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
const rr = (a, b) => a + (b - a) * rnd();

// ---------- État ----------
const S = {
  mode: 'wall',        // 'wall' (pared) | 'feeder' (lanceur)
  auto: false,
  phase: 'dead',       // incoming | outgoing | dead
  ourB: 0,             // rebonds au sol côté joueur depuis le dernier contact adverse
  afterGlass: false, lastGlass: '',
  streak: 0, best: 0, crossT: 0, deadT: 0.6,
  ball: { x: 0, y: -1, z: 1, vx: 0, vy: 0, vz: 0, s: 0, out: false, exitKind: '', py: -1, trail: [] },
  pl: { x: 0, y: -7.5, vx: 0, vy: 0, side: 1, swing: -1, swingHit: false, aim: 0, tgt: null },
  events: [], t: 0
};

// Interface utilisateur branchée par main.js (toast, score)
const UI = { toast: () => {}, hud: () => {}, sound: () => {} };

// ---------- Physique ----------
function stepBall(b, dt, mode, emit, rand) {
  const sp = Math.hypot(b.vx, b.vy, b.vz), vh = Math.hypot(b.vx, b.vy);
  b.vx -= DRAG * sp * b.vx * dt;
  b.vy -= DRAG * sp * b.vy * dt;
  b.vz -= (G + DRAG * sp * b.vz + b.s * 0.35 * vh) * dt;   // effet Magnus simplifié
  b.py = b.y;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  if (b.out) return;

  // Sol
  if (b.z < R && b.vz < 0) {
    b.z = R;
    const e = 0.74 - (b.s < 0 ? -b.s * 0.14 : 0);
    if (-b.vz < 0.35) { b.vz = 0; b.vx *= 0.98; b.vy *= 0.98; }
    else {
      b.vz = -b.vz * e;
      const hf = Math.max(0.6, Math.min(0.95, 0.80 + 0.12 * b.s));
      b.vx *= hf; b.vy *= hf; b.s *= 0.4;
      emit('floor');
    }
  }

  // Pared d'entraînement ou filet (y = 0)
  if (mode === 'wall') {
    if (b.py <= -R && b.y > -R) {
      if (b.z < WALL_H) {
        b.y = -R; b.vy = -b.vy * 0.82; b.vx *= 0.95; b.vz *= 0.9; b.s = -b.s * 0.3;
        emit('wall');
      } else b.exitKind = 'over';
    }
  } else if ((b.py < 0) !== (b.y < 0) && b.z < netH(b.x)) {
    const sg = b.py < 0 ? -1 : 1;
    b.y = sg * (R + 0.01); b.vy = -b.vy * 0.12; b.vx *= 0.4; b.vz *= 0.4; b.s = 0;
    emit('net');
  }

  // Fonds (vitre + grillage au-dessus)
  for (const sg of [1, -1]) {
    if (sg * b.y > CL - R && sg * b.vy > 0) {
      if (b.z < BACK_GLASS) { b.y = sg * (CL - R); glass(b, 'y'); emit('glass', 'back'); }
      else if (b.z < BACK_TOP) { b.y = sg * (CL - R); mesh(b, 'y', rand); emit('mesh', 'back'); }
      else b.exitKind = 'over';
    }
  }
  // Côtés
  for (const sg of [1, -1]) {
    if (sg * b.x > CW - R && sg * b.vx > 0) {
      const p = sideProfile(b.y);
      if (p.door && b.z < 2) b.exitKind = 'door';
      else if (b.z < p.glass) { b.x = sg * (CW - R); glass(b, 'x'); emit('glass', 'side'); }
      else if (b.z < p.top) { b.x = sg * (CW - R); mesh(b, 'x', rand); emit('mesh', 'side'); }
      else b.exitKind = 'over';
    }
  }
  if (Math.abs(b.x) > CW + 0.3 || Math.abs(b.y) > CL + 0.3 || (mode === 'wall' && b.y > 0.3)) {
    b.out = true; emit('out', b.exitKind || 'over');
  } else if (sp < 0.4 && b.z <= R + 0.001) { b.out = true; emit('stop'); }
}
function glass(b, ax) {   // vitre : rebond franc, perte modérée
  if (ax === 'y') { b.vy = -b.vy * 0.72; b.vx *= 0.92; } else { b.vx = -b.vx * 0.72; b.vy *= 0.92; }
  b.vz *= 0.92; b.s = -b.s * 0.5;
}
function mesh(b, ax, rand) {   // grillage : amortit, un peu imprévisible
  const e = 0.18 + 0.17 * rand();
  if (ax === 'y') { b.vy = -b.vy * e; b.vx = b.vx * 0.45 + (rand() - 0.5) * 0.8; }
  else { b.vx = -b.vx * e; b.vy = b.vy * 0.45 + (rand() - 0.5) * 0.8; }
  b.vz *= 0.55; b.s = 0;
}

// ---------- Prédiction (déplacement assisté) ----------
function predict() {
  const b = Object.assign({}, S.ball, { trail: null });
  let ourB = S.ourB, ag = S.afterGlass, stop = false;
  const pl = S.pl, dt = 1 / 120, emit = (k, w) => {
    if (k === 'floor' && b.y < 0) { ourB++; if (ourB >= 2) stop = true; }
    else if ((k === 'glass' || k === 'mesh') && b.y < 0) ag = true;
    else if (k === 'out' || k === 'net' || k === 'stop') stop = true;
  };
  let best = null, last = null;
  for (let t = dt; t < 3 && !stop; t += dt) {
    stepBall(b, dt, S.mode, emit, () => 0.5);
    if (stop) break;
    if (b.y < -0.5 && (b.y > -8.8 || (ag && b.y > -9.3)) && ourB === 1 && b.z > 0.3 && b.z < 1.5 && (b.vz < 0 || ag)) {
      const side = b.x >= pl.x - 0.2 ? 1 : -1;
      const sx = clamp(b.x - side * 0.55, -CW + 0.35, CW - 0.35), sy = clamp(b.y - 0.15, -CL + 0.3, -0.8);
      const need = Math.hypot(sx - pl.x, sy - pl.y);
      last = { x: sx, y: sy, t, side };
      if (need <= 6.2 * t + 0.15) { best = last; break; }
    }
  }
  return best || last;
}

// ---------- Logique de jeu ----------
function log(k, w) { S.events.push({ t: +S.t.toFixed(2), k, w: w || '' }); if (S.events.length > 400) S.events.shift(); }

function onEvent(k, w) {
  const b = S.ball; log(k, w); UI.sound(k, w);
  if (k === 'floor') {
    if (b.y < 0) {
      if (S.phase === 'incoming') { S.ourB++; if (S.ourB >= 2) miss('Doble bote'); }
      else if (S.phase === 'outgoing') miss('Dans le sol');
    } else if (S.phase === 'outgoing') { score(); }
  } else if (k === 'wall') {
    if (S.phase === 'outgoing') score();
    S.phase = 'incoming'; S.ourB = 0; S.afterGlass = false;
  } else if (k === 'glass' || k === 'mesh') {
    const name = k === 'mesh' ? 'Grillage' : (w === 'back' ? 'Vitre du fond' : 'Vitre latérale');
    if (b.y < 0 && S.phase === 'incoming') {
      if (S.ourB === 0) { UI.toast('Directo a la pared'); end(); return; }
      S.afterGlass = true; S.lastGlass = k + ':' + w;
    }
    UI.toast(name);
  } else if (k === 'net') { if (S.scored && S.phase === 'outgoing') end(); else miss('Filet'); }
  else if (k === 'out') {
    if (b.y > 0 && S.mode === 'feeder' && S.phase !== 'incoming') {
      UI.toast(w === 'door' ? '¡Por cuatro!' : '¡Por tres!'); end();
    } else if (S.phase === 'outgoing') miss('Dehors');
    else { UI.toast(w === 'door' ? 'Sortie par la porte' : 'Sortie'); end(); }
  } else if (k === 'stop') end();
}
function score() { if (S.scored) return; S.scored = true; S.streak++; if (S.streak > S.best) S.best = S.streak; UI.hud(); S.crossT = 0; }
function miss(msg) { log('miss', msg); UI.toast(msg); S.streak = 0; UI.hud(); end(); }
function end() { if (S.phase !== 'dead') { S.phase = 'dead'; S.deadT = 1.1; } }

function aimTo(b, tx, ty, tz, speed, netMin) {
  for (let i = 0; i < 12; i++) {
    const dx = tx - b.x, dy = ty - b.y, d = Math.hypot(dx, dy);
    const t = d / speed * (1 + DRAG * speed * 0.35);
    b.vx = dx / t; b.vy = dy / t; b.vz = (tz - b.z + 0.5 * G * t * t) / t;
    if (netMin == null || (b.y < 0) === (ty < 0)) return;
    const tn = t * (-b.y) / dy, zn = b.z + b.vz * tn - 0.5 * G * tn * tn;
    if (zn >= netMin) return;
    speed *= 0.92;
  }
}

function launch() {
  const b = S.ball;
  Object.assign(b, { out: false, exitKind: '', s: 0, trail: [] });
  if (S.mode === 'wall') {
    b.x = rr(-2.5, 2.5); b.y = -0.05; b.z = rr(1, 1.8);
    aimTo(b, rr(-3.5, 3.5), rr(-8.9, -5), 0, rr(9, 12.5));
  } else {
    b.x = rr(-1.5, 1.5); b.y = 9.2; b.z = 1.1;
    aimTo(b, rr(-3.8, 3.8), rr(-9, -4.5), 0, rr(10, 14), 1.2);
    b.s = rnd() < 0.3 ? -0.5 : 0.2;
  }
  b.py = b.y;
  S.phase = 'incoming'; S.ourB = 0; S.afterGlass = false; S.lastGlass = ''; S.crossT = 0;
  S.pl.tgt = null;
}

function hit(q) {
  const b = S.ball, pl = S.pl;
  const bajada = S.afterGlass && S.lastGlass === 'glass:back' && b.z > 1.0;
  if (S.afterGlass) UI.toast(bajada ? 'Bajada de pared' : 'Salida de pared');
  const err = (1 - q) * 1.6;
  if (S.mode === 'wall') {
    aimTo(b, clamp(pl.aim + rr(-err, err), -4.3, 4.3), 0, rr(1.0, 2.3), 13 + 7 * q);
  } else {
    aimTo(b, clamp(pl.aim * 0.9 + rr(-err, err), -4.2, 4.2), rr(6.5, 9.3), 0, 13 + 6 * q, 1.15);
  }
  b.s = 0.3; b.out = false; b.exitKind = '';
  S.phase = 'outgoing'; S.ourB = 0; S.afterGlass = false; S.crossT = 0; S.scored = false;
  pl.swingHit = true;
  log('hit', q.toFixed(2)); UI.sound('hit');
}

// zone de frappe : distance balle / point d'impact (ou -1)
function zoneDist() {
  const b = S.ball, pl = S.pl;
  if (S.phase !== 'incoming' || S.ourB < 1 || b.y >= -0.2) return -1;
  if (!(b.vy < 0 || S.afterGlass)) return -1;
  if (!S.afterGlass && b.y < -8.8) return -1;   // on laisse venir la vitre
  if (b.z < 0.15 || b.z > 2.3) return -1;
  const hx = pl.x + pl.side * 0.55, hy = pl.y + 0.15;
  const d = Math.hypot(b.x - hx, b.y - hy);
  return d < 0.9 ? d : -1;
}

// ---------- Commandes ----------
function tap(nx) {            // nx : position horizontale du doigt, 0 (gauche) → 1 (droite)
  if (S.auto) return;
  const pl = S.pl;
  pl.aim = clamp((nx - 0.5) * 9, -4, 4);
  if (pl.swing < 0) { pl.swing = 0; pl.swingHit = false; }
}
function setMode(m) { S.mode = m; S.streak = 0; S.best = 0; UI.hud(); S.phase = 'dead'; S.deadT = 0.4; }
function relaunch() { S.streak = 0; UI.hud(); S.phase = 'dead'; S.deadT = 0.2; }

// ---------- Mise à jour ----------
let predT = 0, lastZone = -1;
function update(dt) {
  S.t += dt;
  const b = S.ball, pl = S.pl;

  if (S.phase === 'dead') { if ((S.deadT -= dt) <= 0) launch(); }

  // balle (sous-pas)
  const n = 4, h = dt / n;
  for (let i = 0; i < n; i++) stepBall(b, h, S.mode, onEvent, rnd);
  b.trail.push([b.x, b.y, b.z]); if (b.trail.length > 10) b.trail.shift();
  if (S.mode === 'feeder' && S.phase === 'outgoing' && b.y > 0) { if ((S.crossT += dt) > (S.scored ? 1.6 : 2.6)) end(); }
  if (S.phase !== 'dead' && (Math.abs(b.x) > CW + 4 || Math.abs(b.y) > CL + 4 || b.z < -1)) end();

  // déplacement assisté
  if ((predT -= dt) <= 0) { predT = 0.08; pl.tgt = S.phase === 'incoming' ? predict() : null; pl.tgtAt = S.t; }
  let tx = 0, ty = -7.2;
  if (pl.tgt) { tx = pl.tgt.x; ty = pl.tgt.y; pl.side = pl.tgt.side; }
  const dx = tx - pl.x, dy = ty - pl.y, d = Math.hypot(dx, dy), vmax = pl.tgt ? 6.2 : 3;
  const want = d > 0.02 ? Math.min(vmax, d * 6) : 0;
  const ax = (d > 0 ? dx / d * want : 0) - pl.vx, ay = (d > 0 ? dy / d * want : 0) - pl.vy;
  const acc = Math.min(1, dt * 14);
  pl.vx += ax * acc; pl.vy += ay * acc;
  pl.x = clamp(pl.x + pl.vx * dt, -CW + 0.3, CW - 0.3); pl.y = clamp(pl.y + pl.vy * dt, -CL + 0.3, -0.6);
  // phase de foulée (avance avec la vitesse, pour les jambes)
  const sp = Math.hypot(pl.vx, pl.vy);
  pl.gait = (pl.gait || 0) + dt * (8 + sp * 1.6);

  // frappe
  const zd = zoneDist();
  if (S.auto && zd >= 0 && pl.swing < 0 && (zd < 0.3 || (lastZone >= 0 && zd > lastZone))) {
    pl.aim = rr(-2.2, 2.2); pl.swing = 0; pl.swingHit = false;
  }
  if (pl.swing >= 0) {
    pl.swing += dt;
    if (!pl.swingHit && zd >= 0 && pl.swing > 0.04) hit(S.auto ? rr(0.6, 1) : 1 - zd / 0.9);
    if (pl.swing > 0.32) pl.swing = -1;
  }
  lastZone = zd;
}

// ---------- Caméra (partagée par les rendus) ----------
// Caméra épaule : environ 5,8 m derrière, 4,3 m de haut, décalée de 0,8 m à droite, suivi doux.
const CAMS = {
  classic: { cam: { x: 0, y: -17, z: 8 }, tgt: { x: 0, y: 2.5, z: 0 } },
  shoulder: { back: 5.8, up: 4.3, ahead: 9, look: 0.3, side: 0.8 }
};
const CAM = { mode: 'shoulder', x: 0, y: -13, z: 4.3, tx: 0, ty: 2, tz: 0.3 };
function camUpdate(dt) {   // dt < 0 : placement immédiat
  if (CAM.mode === 'classic') { const c = CAMS.classic; Object.assign(CAM, c.cam); CAM.tx = c.tgt.x; CAM.ty = c.tgt.y; CAM.tz = c.tgt.z; return; }
  const c = CAMS.shoulder, pl = S.pl;
  const k = dt < 0 ? 1 : Math.min(1, dt * 4);
  const tx = clamp(pl.x * 0.8 + c.side, -CW + 0.5, CW - 0.5), ty = Math.max(-CL - 3.6, pl.y - c.back);
  CAM.x += (tx - CAM.x) * k; CAM.y += (ty - CAM.y) * k; CAM.z = c.up;
  CAM.tx = CAM.x; CAM.ty = CAM.y + c.back + c.ahead; CAM.tz = c.look;
}

// ---------- Personnage : poses et squelette (repère monde) ----------
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len3 = a => Math.hypot(a[0], a[1], a[2]);
const nrm3 = a => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const crs3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rotZ = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]]; };
const smooth = t => t * t * (3 - 2 * t);

function ik2(a, c, l1, l2, pole) {   // IK deux segments : renvoie l'articulation du milieu
  let d = sub3(c, a), L = len3(d); const mx = l1 + l2 - 0.005;
  if (L > mx) { d = mul3(d, mx / L); c = add3(a, d); L = mx; }
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const dn = mul3(d, 1 / L); let p = sub3(pole, mul3(dn, dot3(pole, dn))); p = nrm3(p);
  return [add3(add3(a, mul3(dn, x)), mul3(p, h)), c];
}

// Poses clés du coup droit (repère local : x droite, y vers le filet, z haut ; pieds au sol)
const KF = [
  { t: 0.00, yaw: -1.00, wr: [0.50, -0.42, 1.30], ax: [0.15, -0.35, 0.92], fh: [-0.30, 0.42, 1.38] },
  { t: 0.42, yaw: -0.35, wr: [0.66, -0.02, 1.05], ax: [0.92, 0.25, 0.30], fh: [-0.35, 0.30, 1.25] },
  { t: 0.58, yaw: 0.10, wr: [0.52, 0.42, 1.04], ax: [0.85, 0.45, 0.2], fh: [-0.38, 0.10, 1.12] },
  { t: 1.00, yaw: 0.95, wr: [-0.22, 0.30, 1.58], ax: [-0.55, -0.35, 0.75], fh: [-0.32, -0.12, 1.05] }
];
const READY = { yaw: 0.05, wr: [0.30, 0.42, 1.10], ax: [0.30, 0.45, 0.84], fh: [0.08, 0.46, 1.16] };
const FH_BACK = [[0.12, 0.30, 1.28], [-0.05, 0.20, 1.22], [-0.42, -0.10, 1.12], [-0.45, -0.32, 1.05]];   // main libre au revers
function swingPose(t) {
  let i = 0; while (i < KF.length - 2 && t > KF[i + 1].t) i++;
  const a = KF[i], b = KF[i + 1], u = smooth(Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))));
  return { yaw: a.yaw + (b.yaw - a.yaw) * u, wr: lerp3(a.wr, b.wr, u), ax: nrm3(lerp3(a.ax, b.ax, u)), fh: lerp3(a.fh, b.fh, u) };
}
function mixPose(p, q, u) {
  return { yaw: p.yaw + (q.yaw - p.yaw) * u, wr: lerp3(p.wr, q.wr, u), ax: nrm3(lerp3(p.ax, q.ax, u)), fh: lerp3(p.fh, q.fh, u) };
}
const mirror = v => [-v[0], v[1], v[2]];

function playerPose(pl) {
  const sw = pl.swing >= 0 ? Math.min(1, pl.swing / 0.32) : -1;
  let ps;
  if (sw >= 0) ps = swingPose(sw);
  else {
    let prep = 0;
    if (pl.tgt && S.phase === 'incoming') prep = Math.max(0, Math.min(1, 1 - (pl.tgt.t - (S.t - (pl.tgtAt || 0))) / 0.6));
    ps = mixPose(READY, swingPose(0), smooth(prep));
  }
  if (pl.side < 0) {
    const tt = sw >= 0 ? sw : 0; let i = 0; while (i < 2 && tt > KF[i + 1].t) i++;
    const u = smooth(Math.min(1, Math.max(0, (tt - KF[i].t) / (KF[i + 1].t - KF[i].t))));
    let fh = lerp3(FH_BACK[i], FH_BACK[i + 1], u);
    if (sw < 0) fh = lerp3(READY.fh, FH_BACK[0], ps.yaw / KF[0].yaw || 0);
    ps = { yaw: -ps.yaw, wr: mirror(ps.wr), ax: mirror(ps.ax), fh };
  }
  const sp = Math.hypot(pl.vx, pl.vy), run = Math.min(1, sp / 3);
  const crouch = 0.15 - run * 0.05 + (sw >= 0 ? 0.05 * Math.sin(sw * Math.PI) : 0);
  return { ...ps, run, crouch, sp, sw };
}

// Squelette complet en coordonnées monde (mètres) : utilisé par les deux rendus
function skeleton(pl) {
  const ps = playerPose(pl), c = ps.crouch, X = pl.x, Y = pl.y;
  const Wd = v => [X + v[0], Y + v[1], v[2]];
  const yaw = ps.yaw, hipYaw = yaw * 0.35;
  const pelvis = [0, 0, 1.05 - c];
  const chest = [0, 0.03, 1.60 - c];
  const shR = add3(chest, rotZ([0.235, 0, 0], yaw)), shL = add3(chest, rotZ([-0.235, 0, 0], yaw));
  const hpR = add3(pelvis, rotZ([0.125, 0, 0], hipYaw)), hpL = add3(pelvis, rotZ([-0.125, 0, 0], hipYaw));
  const ph = pl.gait || 0, mv = ps.sp > 0.2 ? [pl.vx / ps.sp, pl.vy / ps.sp] : [0, 0];
  const legs = {};
  for (const [sd, hp, nm] of [[1, hpR, 'R'], [-1, hpL, 'L']]) {
    const k = Math.sin(ph + (sd > 0 ? 0 : Math.PI)) * ps.run, lift = Math.max(0, Math.cos(ph + (sd > 0 ? 0 : Math.PI))) * ps.run;
    const foot = [hp[0] + sd * 0.17 + mv[0] * k * 0.38, hp[1] + mv[1] * k * 0.38 + 0.02, 0.09 + lift * 0.16];
    const [knee] = ik2(hp, foot, 0.50, 0.47, [sd * 0.25, 1, 0.1]);
    legs[nm] = { hip: Wd(hp), knee: Wd(knee), foot: Wd(foot) };
  }
  const neck = [0, 0.02, 1.70 - c], head = [0, 0.05, 1.855 - c];
  const wrR = ps.wr, [elR] = ik2(shR, wrR, 0.34, 0.30, [0.6, -0.4, -0.7]);
  const wrL = ps.fh, [elL] = ik2(shL, wrL, 0.34, 0.30, [-0.6, -0.3, -0.7]);
  return {
    ps, yaw, hipYaw, pelvis: Wd(pelvis), chest: Wd(chest), neck: Wd(neck), head: Wd(head),
    shR: Wd(shR), shL: Wd(shL), hpR: Wd(hpR), hpL: Wd(hpL),
    elR: Wd(elR), wrR: Wd(wrR), elL: Wd(elL), wrL: Wd(wrL), legs, rkAx: ps.ax,
    back: Wd(add3(lerp3(chest, pelvis, 0.35), rotZ([0, -0.13, 0], yaw)))
  };
}

// Repère de la pala : manche a, normale de face n, binormale b ; centre du tamis H
function racketFrame(wr, a) {
  let n = sub3([0, 1, 0], mul3(a, a[1]));
  if (len3(n) < 0.2) n = sub3([1, 0, 0], mul3(a, a[0]));
  n = nrm3(n);
  const b = nrm3(crs3(a, n));
  return { a, n, b, H: add3(wr, mul3(a, 0.315)) };
}

window.PISTA = {
  CW, CL, SERV, R, G, BACK_GLASS, BACK_TOP, WALL_H, sideProfile, netH, clamp,
  S, UI, update, launch, predict, hit, zoneDist, tap, setMode, relaunch,
  CAM, CAMS, camUpdate, playerPose, skeleton, racketFrame, ik2,
  v3: { add3, sub3, mul3, dot3, len3, nrm3, crs3, lerp3, rotZ, smooth }
};
})();
