/* Padel en Sevilla — moteur : physique, état, règles, IA, poses.
   Aucun dessin ici : le rendu (render2d.js ou render3d.js) lit l'état et les squelettes.
   Monde (mètres) : x droite, y vers le fond (côté adverse y > 0), z hauteur.
   Repère « local » d'un joueur : le même, tourné de 180° pour l'équipe du fond (son camp est toujours y < 0). */
(() => {
'use strict';

// ---------- Monde ----------
const CW = 5, CL = 10;          // demi-largeur, demi-longueur
const SERV = 6.95;              // lignes de service
const R = 0.034;                // rayon de balle
const G = 9.81, DRAG = 0.018;
const BACK_GLASS = 3, BACK_TOP = 4;
const WALL_H = 4;               // (ancien mur d'entraînement, gardé pour les rendus)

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
const gauss = () => (rnd() + rnd() + rnd() - 1.5) * 1.15;

// ---------- Équipes ----------
// style : probabilités de choix de coups (IA) ; err : fautes directes ; speed : vitesse de course
const TEAMS = [
  { name: 'Valentin / Agathe', short: 'Nosotros',
    style: { lob: 0.38, chiquita: 0.24, smash: 0.35, vibora: 0.35, err: 0.05, speed: 5.3 },
    players: [
      { name: 'Valentin', h: 1.98, home: -1, model: 'valentin', human: true, skill: 0.88 },   // revés (gauche)
      { name: 'Agathe', h: 1.80, home: 1, model: 'agathe', skill: 0.8 }                       // drive (droite)
    ] },
  null   // adversaires : OPPS[tour] (setOpponent)
];

// ---------- Tournoi : 4 paires de plus en plus fortes ----------
// skill : qualité de frappe ; style.kick : facteur sur les smashs « por tres » du niveau
const OPPS = [
  { name: 'Gómez / Ruiz', short: 'Los Abuelos', round: 'Primera ronda',
    style: { lob: 0.62, chiquita: 0.14, smash: 0.18, vibora: 0.22, err: 0.13, speed: 4.2, kick: 0.3 },
    players: [
      { name: 'Paco Gómez', h: 1.74, home: 1, model: 'paco', skill: 0.6 },
      { name: 'Manolo Ruiz', h: 1.78, home: -1, model: 'manolo', skill: 0.6 }
    ] },
  { name: 'Molina / Vidal', short: 'Las Trianeras', round: 'Cuartos de final',
    style: { lob: 0.5, chiquita: 0.3, smash: 0.28, vibora: 0.38, err: 0.07, speed: 4.8, kick: 0.5 },
    players: [
      { name: 'Rocío Molina', h: 1.68, home: 1, model: 'rocio', skill: 0.7 },
      { name: 'Macarena Vidal', h: 1.72, home: -1, model: 'macarena', skill: 0.7 }
    ] },
  { name: 'Santomé / Barral', short: 'Los Rayos', round: 'Semifinal',
    style: { lob: 0.46, chiquita: 0.26, smash: 0.45, vibora: 0.4, err: 0.06, speed: 5.4 },
    players: [
      { name: 'Iker Santomé', h: 1.82, home: 1, model: 'santome', skill: 0.8 },
      { name: 'Nacho Barral', h: 1.87, home: -1, model: 'barral', skill: 0.8 }
    ] },
  { name: 'Sacha / Aymeric', short: 'Los Nordistos', round: 'Final',
    style: { lob: 0.4, chiquita: 0.28, smash: 0.6, vibora: 0.5, err: 0.05, speed: 5.6, kick: 1.5 },
    players: [
      { name: 'Sacha', h: 1.83, home: 1, model: 'sacha', skill: 0.85 },
      { name: 'Aymeric', h: 1.80, home: -1, model: 'aymeric', skill: 0.85 }
    ] }
];
TEAMS[1] = OPPS[2];


// ---------- Niveaux (vitesse de jeu) ----------
// f : facteur de temps global (appliqué par la boucle) ; win : fenêtre de timing (s de jeu) ; aim : dispersion du joueur ;
// err / spd : fautes et vitesse de course des adversaires ; kick : part de smashs « por tres » de l'IA
const LEVELS = {
  tranquilo: { name: 'Tranquilo', assist: 0.55, reach: 1.3, f: 0.6, win: 0.3, aim: 0.5, err: 1.8, spd: -0.6, kick: 0.04, slow: 0.8 },
  normal: { name: 'Normal', assist: 0.35, reach: 1.1, f: 0.8, win: 0.24, aim: 0.75, err: 1.3, spd: -0.3, kick: 0.1, slow: 0.85 },
  pro: { name: 'Pro', assist: 0, reach: 0.95, f: 1, win: 0.2, aim: 1, err: 1, spd: 0, kick: 0.2, slow: 1 }
};

// ---------- État ----------
const S = {
  phase: 'dead',       // serve | live | dead
  deadT: 0.8, t: 0, events: [],
  auto: false,
  teams: TEAMS.map(t => ({ name: t.name, short: t.short, style: t.style, pts: 0, net: false })),
  players: [],
  lastTeam: -1, lastHitter: null, nb: 0, ag: false, lastGlass: '', crossed: false, ballSide: 0, netTouch: false,
  serving: false, returnPending: false, lobEval: null, lobPassed: false, serve: null, des: null, rally: 0, pointNo: 0, lastPoint: null,
  match: null,
  ball: { x: 0, y: -8, z: 1, vx: 0, vy: 0, vz: 0, s: 0, out: false, exitKind: '', py: -8, trail: [] },
  opp: 2, pl: null, level: LEVELS.normal, levelId: 'normal', marks: [], highBall: false,
  vs: false,       // à deux téléphones, face-à-face : les deux équipiers IA sont réglés de la même façon
  mirror: false    // téléphone invité : il affiche l'état reçu de l'hôte, sans appliquer les règles lui-même
};
const sg = p => p.team ? -1 : 1;
const ctl = p => p.human && !p.auto;   // joueur tenu par un humain (Auto : l'ordinateur joue à sa place)

// ---------- Match : 1 set court, 2 jeux d'écart (2-0, 3-1), punto de oro à 40-40, tie-break à 2-2 en 7 points (2 d'écart) ----------
// Ordre de service : Valentin, un Rayo, Agathe, l'autre Rayo ; Valentin sert toujours le premier jeu.
const GAMES = 2, TB_AT = 2, TB_PTS = 7;
const setWon = (a, b) => a >= GAMES && a - b >= 2;   // le jeu gagné donne-t-il le set ?
function newMatch() {
  return { games: [0, 0], pts: [0, 0], tb: false, over: false, winner: -1, gameNo: 0, tbStart: 0, tbScore: null,
    won: [0, 0], order: null, gold: 0 };
}
S.match = newMatch();
const PT = ['0', '15', '30', '40'];
// affichage des points du jeu en cours (TV) : ['40', '30'], tie-break en chiffres
function ptsLabel(t) { const m = S.match; return m.tb ? String(m.pts[t]) : PT[Math.min(3, m.pts[t])]; }
// balle de jeu / set / match pour l'équipe t ?
function gamePointFor(t) {
  const m = S.match, a = m.pts[t], b = m.pts[1 - t];
  return m.tb ? a >= TB_PTS - 1 && a > b : a === 3;
}
function matchPointFor(t) { const m = S.match; return !m.over && gamePointFor(t) && (m.tb || setWon(m.games[t] + 1, m.games[1 - t])); }
// marque le point dans le jeu ; renvoie { game, side, over } pour l'enchaînement (bandeaux, pause)
function scorePoint(team) {
  const m = S.match, o = 1 - team; m.won[team]++;
  m.pts[team]++;
  const n = m.pts[0] + m.pts[1];
  const gameWon = m.tb ? m.pts[team] >= TB_PTS && m.pts[team] - m.pts[o] >= 2 : m.pts[team] >= 4;   // punto de oro : 4 points suffisent
  if (!gameWon) return { game: false, side: m.tb && n % 6 === 0, over: false };
  if (m.tb) m.tbScore = m.pts.slice();
  m.games[team]++; m.gameNo++; m.pts = [0, 0]; m.gold = 0;
  if (m.tb || setWon(m.games[team], m.games[o])) { m.over = true; m.winner = team; return { game: true, side: false, over: true }; }
  if (m.games[0] === TB_AT && m.games[1] === TB_AT) { m.tb = true; m.tbStart = m.gameNo % 4; }
  return { game: true, side: m.gameNo % 2 === 1, over: false };
}
function setLine() { const m = S.match; return m.games[0] + '-' + m.games[1] + (m.tbScore ? ' (' + m.tbScore[0] + '-' + m.tbScore[1] + ')' : ''); }
const toL = (p, x, y) => { const s = sg(p); return [x * s, y * s]; };   // monde ↔ local (involution)

function mkPlayer(def, team, idx) {
  return { id: team * 2 + idx, team, name: def.name, model: def.model, human: !!def.human, skill: def.skill, home: def.home,
    h: def.h, k: def.h / 1.98, vmax: def.human ? 6.2 : TEAMS[team].style.speed,
    x: 0, y: -8, vx: 0, vy: 0, side: 1, swing: -1, swingHit: false, shot: 'fh', dur: 0.32, aim: 0, intent: 'drive',
    tgt: null, tgtAt: 0, gait: 0, lastZone: -1, st: { x: 0, y: 0, on: false }, auto: false, remote: false };
}
S.players = TEAMS.flatMap((t, ti) => t.players.map((d, i) => mkPlayer(d, ti, i)));
S.pl = S.players[0];
// joystick et bouton Auto : ceux du joueur de ce téléphone
Object.defineProperty(S, 'stick', { get: () => S.pl.st, enumerable: true });
Object.defineProperty(S, 'auto', { get: () => S.pl.auto, set: v => { S.pl.auto = !!v; }, enumerable: true });
for (const p of S.players) { const [x, y] = toL(p, p.home * 2.4, -8); p.x = x; p.y = y; }
const aiSpeed = p => TEAMS[p.team].style.speed + (p.team && !S.vs ? S.level.spd : 0);
function setOpponent(i) {   // tour du tournoi : paire adverse, style et joueurs de l'équipe 1
  const o = OPPS[clamp(i | 0, 0, OPPS.length - 1)], t = S.teams[1];
  TEAMS[1] = o; S.opp = OPPS.indexOf(o); t.name = o.name; t.short = o.short; t.style = o.style; t.say = o.short;
  S.players.filter(p => p.team === 1).forEach((p, k) => { const d = o.players[k];
    Object.assign(p, { name: d.name, model: d.model, skill: d.skill, home: d.home, h: d.h, k: d.h / 1.98, vmax: o.style.speed + S.level.spd }); });
}
function setLevel(id) {
  const L = LEVELS[id] || LEVELS.normal; S.level = L; S.levelId = LEVELS[id] ? id : 'normal';
  for (const p of S.players) if (p.team === 1 && !p.human) p.vmax = aiSpeed(p);
}

// ---------- Deux téléphones : qui joue quoi ----------
// R = { opp, vs, humans: [{ team, home, name, look, local }] } ; look : 'h' / 'f' (silhouette) si le prénom n'est pas connu
// Juntos : les deux humains dans l'équipe 0 (revés home -1, drive home 1), contre la paire opp.
// Cara a cara : un humain dans chaque équipe ; son équipier IA est Agathe (ou Valentin) dans l'équipe 0, un joueur de la paire opp dans l'équipe 1.
const KNOWN = { valentin: { model: 'valentin', h: 1.98 }, agathe: { model: 'agathe', h: 1.80 }, sacha: { model: 'sacha', h: 1.83 }, aymeric: { model: 'aymeric', h: 1.80 } };
const GUEST_LOOKS = { h: ['santome', 'barral', 'manolo', 'paco', 'sacha', 'aymeric'], f: ['rocio', 'macarena'] };
const normName = n => String(n || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function setRoles(R) {
  S.vs = !!R.vs;
  setOpponent(R.opp);
  const t0 = TEAMS[0].players;
  S.players.forEach(p => { p.human = false; p.auto = false; p.remote = false; p.jersey = null; p.st = { x: 0, y: 0, on: false }; if (p.team === 0) p.model = ''; });
  const taken = new Set(R.humans.map(H => normName(H.name)));
  const used = o0 => new Set(S.players.filter(o => o !== o0 && (o.human || o.team === 1)).map(o => o.model));
  const look = (p, kn, f) => { const u = used(p); return kn && !u.has(kn.model) ? kn.model : (GUEST_LOOKS[f ? 'f' : 'h'].find(m => !u.has(m)) || 'santome'); };
  for (const H of R.humans) {
    const p = S.players.find(o => o.team === H.team && o.home === H.home);
    p.human = true;
    const kn = KNOWN[normName(H.name)], model = look(p, kn, H.look === 'f'), h = model === (kn && kn.model) ? kn.h : H.look === 'f' ? 1.70 : 1.82;
    Object.assign(p, { name: String(H.name).trim().slice(0, 14) || 'Invitado', model, remote: !H.local, skill: 0.88, h, k: h / 1.98, vmax: 6.2 });
    p.jersey = kn && model === kn.model ? null : p.name;   // prénom imprimé sur le maillot (look emprunté à un autre joueur)
    if (H.local) S.pl = p;
  }
  // équipier IA de l'équipe 0 : Agathe, ou Valentin si une joueuse s'appelle déjà Agathe
  for (const p of S.players.filter(o => o.team === 0 && !o.human)) {
    const u = used(p), d = [t0[1], t0[0]].find(d => !taken.has(normName(d.name)) && !u.has(d.model));
    if (d) Object.assign(p, { name: d.name, model: d.model, skill: d.skill, h: d.h, k: d.h / 1.98 });
    else Object.assign(p, { name: 'Lola', model: look(p, null, true), skill: 0.8, h: 1.70, k: 1.70 / 1.98, jersey: 'Lola' });
  }
  for (const p of S.players) if (!p.human) p.vmax = aiSpeed(p);
  // noms des équipes (tableau de score, voix)
  for (const t of [0, 1]) {
    const P = S.players.filter(p => p.team === t), hum = P.some(p => p.human);
    const nm = P.map(p => p.name.split(' ')[0]);
    if (hum || t === 0) { S.teams[t].short = nm.join(' / '); S.teams[t].say = nm.join(' y '); }
  }
  S.match.order = null;
}
// facteur de temps courant : niveau × léger ralenti quand une balle haute arrive pour le joueur
// Vitesse de la BALLE seule (les joueurs courent toujours en temps réel) : la balle vit dans son propre temps, ralenti par le niveau
// (f) et un peu plus sur une balle haute du joueur (slow). Les trajectoires prédites sont converties en secondes réelles.
function ballScale() { return S.level.f * (S.highBall ? S.level.slow : 1); }
function timeScale() { return 1; }

// Interface utilisateur branchée par main.js (toast, score, son)
const UI = { toast: () => {}, hud: () => {}, sound: () => {}, hint: () => {}, banner: () => {}, over: () => {} };

// ---------- Physique ----------
function stepBall(b, dt, emit, rand) {
  const sp = Math.hypot(b.vx, b.vy, b.vz), vh = Math.hypot(b.vx, b.vy);
  b.vx -= DRAG * sp * b.vx * dt;
  b.vy -= DRAG * sp * b.vy * dt;
  b.vz -= (G + DRAG * sp * b.vz + b.s * 0.35 * vh) * dt;   // effet Magnus simplifié (s > 0 : lift)
  b.py = b.y;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  if (b.out) return;
  // Sol
  if (b.z < R && b.vz < 0) {
    b.z = R;
    const e = b.kick ? 1.0 : 0.74 - (b.s < 0 ? -b.s * 0.14 : 0);
    if (-b.vz < 0.35) { b.vz = 0; b.vx *= 0.98; b.vy *= 0.98; }
    else {
      b.vz = -b.vz * e;
      const hf = b.kick ? 0.62 : Math.max(0.6, Math.min(0.95, 0.80 + 0.12 * b.s)); b.kick = false;
      b.vx *= hf; b.vy *= hf; b.s *= 0.4;
      emit('floor');
    }
  }
  // Filet (y = 0)
  if ((b.py < 0) !== (b.y < 0) && b.z < netH(b.x)) {
    const s = b.py < 0 ? -1 : 1;
    b.y = s * (R + 0.01); b.vy = -b.vy * 0.12; b.vx *= 0.4; b.vz *= 0.4; b.s = 0;
    emit('net');
  } else if ((b.py < 0) !== (b.y < 0) && b.z < netH(b.x) + 0.05) {
    b.vy *= 0.75; b.vz = Math.abs(b.vz) * 0.5 + 0.4; emit('net');      // bande du filet : la balle passe en perdant de la vitesse
  }
  // Fonds (vitre + grillage au-dessus)
  for (const s of [1, -1]) {
    if (s * b.y > CL - R && s * b.vy > 0) {
      if (b.z < BACK_GLASS) { b.y = s * (CL - R); glass(b, 'y'); emit('glass', 'back'); }
      else if (b.z < BACK_TOP) { b.y = s * (CL - R); mesh(b, 'y', rand); emit('mesh', 'back'); }
      else b.exitKind = 'over';
    }
  }
  // Côtés
  for (const s of [1, -1]) {
    if (s * b.x > CW - R && s * b.vx > 0) {
      const p = sideProfile(b.y);
      if (p.door && b.z < 2) b.exitKind = 'door';
      else if (b.z < p.glass) { b.x = s * (CW - R); glass(b, 'x'); emit('glass', 'side'); }
      else if (b.z < p.top) { b.x = s * (CW - R); mesh(b, 'x', rand); emit('mesh', 'side'); }
      else b.exitKind = 'over';
    }
  }
  if (Math.abs(b.x) > CW + 0.3 || Math.abs(b.y) > CL + 0.3) { b.out = true; emit('out', b.exitKind || 'over'); }
  else if (sp < 0.4 && b.z <= R + 0.001) { b.out = true; emit('stop'); }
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

// ---------- Visée : trouve la vitesse de départ pour atterrir en (tx, ty) ----------
function fly(b, vx, vy, vz, s) {   // vol libre (traînée + Magnus) jusqu'au sol ; hauteur au passage du filet
  let x = b.x, y = b.y, z = b.z, hn = null, t = 0; const dt = 1 / 240;
  for (; t < 4; t += dt) {
    const sp = Math.hypot(vx, vy, vz), vh = Math.hypot(vx, vy);
    vx -= DRAG * sp * vx * dt; vy -= DRAG * sp * vy * dt; vz -= (G + DRAG * sp * vz + s * 0.35 * vh) * dt;
    const py = y; x += vx * dt; y += vy * dt; z += vz * dt;
    if (hn === null && (py < 0) !== (y < 0)) hn = z - netH(x);
    if (z < R && vz < 0) break;
  }
  return { x, y, hn, T: Math.max(0.1, t) };
}
// o : { apex } (globo) ou { speed } (coup tendu), spin, clear (marge au-dessus du filet), noNet (faute voulue)
function solve(b, tx, ty, o) {
  const s = o.spin || 0, dx = tx - b.x, dy = ty - b.y, D = Math.hypot(dx, dy);
  let vz, T;
  if (o.apex) { vz = Math.sqrt(2 * G * Math.max(0.3, o.apex - b.z)); T = (vz + Math.sqrt(vz * vz + 2 * G * b.z)) / G; }
  else { T = D / o.speed; vz = (-b.z + 0.5 * G * T * T) / T; }
  let vx = dx / T * (1 + DRAG * D * 0.4), vy = dy / T * (1 + DRAG * D * 0.4);
  for (let rep = 0; rep < 6; rep++) {
    let f;
    for (let i = 0; i < 10; i++) {
      f = fly(b, vx, vy, vz, s); const ex = tx - f.x, ey = ty - f.y;
      if (Math.hypot(ex, ey) < 0.04) break;
      vx += ex / f.T; vy += ey / f.T;
    }
    if (o.noNet || f.hn === null || f.hn >= (o.clear ?? 0.15)) break;
    const tn = Math.abs(b.y) / Math.max(1, Math.abs(vy));
    vz += ((o.clear ?? 0.15) - f.hn + 0.05) / Math.max(0.12, tn);
  }
  return [vx, vy, vz];
}

// ---------- Prédiction de la trajectoire (partagée par les 4 joueurs) ----------
const PATH = []; PATH.fault = false;
function inBox(x, y) {   // carré de service visé par le service en cours
  const sv = S.serve; if (!sv) return false;
  const recvSide = sv.team ? -1 : 1;   // signe de y du camp receveur
  return y * recvSide > 0 && Math.abs(y) <= SERV && x * sv.boxSign >= -0.02;
}
function simPath() {
  PATH.length = 0; PATH.fault = false;
  if (S.phase !== 'live') return;
  const b = Object.assign({}, S.ball, { trail: null }); let nb = S.nb, ag = S.ag, stop = false;
  const recv = 1 - S.lastTeam, side = y => y < 0 ? 0 : 1;
  const emit = (k) => {
    const sd = side(b.y);
    if (k === 'floor') {
      if (sd === recv) { nb++; if (nb === 1 && S.serving && !inBox(b.x, b.y)) { PATH.fault = true; stop = true; } if (nb >= 2) stop = true; }
      else stop = true;
    } else if (k === 'glass' || k === 'mesh') {
      if (sd === recv) { if (nb === 0) { PATH.fault = true; stop = true; } else ag = true; }
    } else if (k === 'out' || k === 'stop') { if (nb === 0) PATH.fault = true; stop = true; }
  };
  const dt = 1 / 120, k = 1 / ballScale();   // t : temps de la balle ; PATH.t : secondes réelles
  for (let t = dt; t < 3.2 && !stop; t += dt) {
    stepBall(b, dt, emit, () => 0.5);
    if (stop) break;
    PATH.push({ t: t * k, x: b.x, y: b.y, z: b.z, vz: b.vz, vy: b.vy, nb, ag });
  }
}
// meilleur point d'interception pour p (repère local), ou null
function bestFor(p) {
  if (PATH.fault || !PATH.length || p.team === S.lastTeam) return null;
  const [plx, ply] = toL(p, p.x, p.y), k = p.k;
  const atNet = S.teams[p.team].net && ply > -5.2;          // seule une paire vraiment au filet volleye
  const bq = PATH.find(q => q.nb >= 1 && (q.y < 0 ? 0 : 1) === p.team);
  const deep = !bq || toL(p, bq.x, bq.y)[1] < -7;            // balle qui file vers la vitre du fond
  let late = null;   // après la vitre, on laisse sortir la balle : point collé au mur seulement en dernier recours
  for (const q of PATH) {
    if ((q.y < 0 ? 0 : 1) !== p.team) continue;
    const [lx, ly] = toL(p, q.x, q.y);
    if (ly > -0.5) continue;
    let type = null;
    const overZ = q.z > 1.85 * k + 0.1 && q.z < 2.9 * k + 0.15;
    if (q.nb === 1 && q.z > 0.25 && q.z < (q.ag ? 1.85 : 1.55) && (q.vz < 0 || q.ag) && (ly > -8.9 || (q.ag && ly > -9.4))) type = 'ground';
    else if (q.nb === 1 && overZ && ly > -8.6 && ly < -2) type = 'over';                 // remate après le rebond
    else if (q.nb === 0 && !S.returnPending) {
      if (overZ && ly > (S.lobPassed ? -6.2 : -7.8)) type = 'over';   // globo bien passé : on se replie, pas de bandeja en reculant
      else if (atNet && q.z > 0.4 && q.z < 1.6 && ly > -6.5 && ly < -1.1 && (!deep || ly > ply - 0.8)) type = 'volley';
    }
    if (!type) continue;
    let side, sx;
    if (type === 'over') { side = 1; sx = lx - 0.25 * k; }
    else { side = lx >= plx - 0.2 ? 1 : -1; sx = lx - side * (type === 'volley' ? 0.5 : 0.55) * k; }
    sx = clamp(sx, -CW + 0.35, CW - 0.35);
    const sy = clamp(ly - 0.15, -CL + 0.3, type === 'ground' ? -0.8 : -1.3);
    const need = Math.hypot(sx - plx, sy - ply);
    if (need <= p.vmax * q.t + 0.15) {
      const c = { x: sx, y: sy, t: q.t, side, type, bz: q.z, bx: q.x, by: q.y };
      if (q.ag && ly < -7.4 && type === 'ground') { if (!late) late = c; continue; }
      return c;
    }
  }
  return late;
}
// Après un globo : il passe (rebond au-delà de ~7 m du filet, ou adversaires obligés de reculer pour le prendre de volée)
// → l'équipe qui a lobé monte, les adversaires se replient ; globo court → chacun garde sa place (smash à venir).
function lobCheck() {
  const L = S.lobEval;
  if (!L || S.phase !== 'live' || S.t < L.t || S.lastTeam !== L.team) { if (L && S.phase !== 'live') S.lobEval = null; return; }
  S.lobEval = null;
  const D = 1 - L.team, def = S.players.filter(o => o.team === D);
  if (PATH.fault) return;                            // globo dehors : personne ne bouge
  const bq = PATH.find(q => q.nb >= 1);
  const depth = bq ? Math.abs(bq.y) : CL;            // pas de rebond prévu dans la fenêtre : globo très long
  let canSmash = false;                              // un défenseur peut-il le prendre en l'air sans reculer derrière 6 m ?
  for (const p of def) { const c = bestFor(p); if (c && c.type === 'over' && c.t > 0 && toL(p, c.bx, c.by)[1] > -6.2) canSmash = true; }
  const passed = depth > 7.8 || (depth > 6.6 && !canSmash);
  if (passed) { S.teams[L.team].net = true; S.teams[D].net = false; S.lobPassed = true; log('lob', 'passe'); }
  else { S.teams[L.team].net = false; log('lob', 'court'); }
}
// qui prend la balle dans l'équipe qui reçoit
function designate() {
  const T = S.phase === 'live' ? 1 - S.lastTeam : -1;
  for (const p of S.players) if (p.team !== T) p.tgt = null;
  if (T < 0) { S.des = null; return; }
  let best = null;
  for (const p of S.players) {
    if (p.team !== T) continue;
    const c = (S.returnPending && p !== S.serve.receiver) ? null : bestFor(p);
    p.tgt = c; p.tgtAt = S.t;
    if (!c) continue;
    const bonus = p === S.des ? 0.15 : 0;      // hystérésis : on ne change pas de preneur pour rien
    if (!best || c.t - bonus < best.c.t - (best.p === S.des ? 0.15 : 0)) best = { p, c };
  }
  if (S.des && S.des.swing >= 0 && !S.des.swingHit && S.des.tgt) return;   // déjà en train de frapper
  S.des = best ? best.p : null;
}

// ---------- Placement ----------
function servePlacement(p) {   // repère local
  const sv = S.serve, s = sv.side;  // s = +1 : côté droit (égalité), -1 : côté gauche (avantage)
  if (p === sv.server) return [s * 2.2, -8.1];
  if (p.team === sv.team) return [-s * 2.4, -2.9];
  if (p === sv.receiver) return [s * 2.5, -8.6];
  return [-s * 2.4, -7.0];
}
function formation(p) {
  if (S.phase !== 'live' && S.serve) return servePlacement(p);
  const tm = S.teams[p.team], [blx] = toL(p, S.ball.x, S.ball.y);
  const y = tm.net ? -2.9 : -8.1;
  let x = p.home * 2.4 + clamp(blx, -4, 4) * 0.3;
  const mate = S.players.find(o => o.team === p.team && o !== p);
  const mateBusy = S.des === mate || (ctl(mate) && mate.manual);
  if (S.des && S.des.team === p.team && S.des !== p) x = p.home * 1.5 + clamp(blx, -4, 4) * 0.2;   // le partenaire frappe : on couvre le centre
  if (mateBusy) {                       // jamais l'un sur l'autre : 2,4 m d'écart avec le partenaire et avec son point de frappe
    const xs = [toL(p, mate.x, mate.y)[0]]; if (S.des === mate && mate.tgt) xs.push(mate.tgt.x);
    const lo = Math.min(...xs) - 2.4, hi = Math.max(...xs) + 2.4;
    if (x > lo && x < hi) x = (x - lo < hi - x && lo > -4.3) || hi > 4.3 ? lo : hi;
  }
  return [clamp(x, -4.3, 4.3), y];
}
function movePlayer(p, dt) {
  let tl, fast = false, wx = null, wy = null;
  const human = ctl(p) && S.phase === 'live', st = p.st;
  if (human && st.on && Math.hypot(st.x, st.y) > 0.15) {          // joystick (pouce gauche) : priorité absolue
    p.manual = true; const s = sg(p); wx = st.x * p.vmax * s; wy = st.y * p.vmax * s;
    if (p === S.des && p.tgt) { const [plx] = toL(p, p.x, p.y), [blx] = toL(p, p.tgt.bx, p.tgt.by); p.side = p.tgt.type === 'over' || blx >= plx - 0.2 ? 1 : -1; }
  } else if (p === S.des && p.tgt && (!human || S.level.assist > 0)) {   // assistance : on file vers la balle
    tl = [p.tgt.x, p.tgt.y]; fast = true; p.side = p.tgt.side;
  } else if (human && p.manual) { wx = 0; wy = 0; }                  // on reste où le joueur s'est placé
  else tl = formation(p);
  let ax, ay;
  if (wx !== null) { ax = wx - p.vx; ay = wy - p.vy; }
  else {
    const [tx, ty] = toL(p, tl[0], tl[1]);
    const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
    const vmax = fast ? p.vmax * (human ? S.level.assist : 1) : d > 1.5 ? p.vmax * 0.9 : Math.min(p.vmax, 4.2);   // montée / repli : on court vraiment
    const want = d > 0.02 ? Math.min(vmax, d * 6) : 0;
    ax = (d > 0 ? dx / d * want : 0) - p.vx; ay = (d > 0 ? dy / d * want : 0) - p.vy;
  }
  const acc = Math.min(1, dt * 14);
  p.vx += ax * acc; p.vy += ay * acc;
  p.x = clamp(p.x + p.vx * dt, -CW + 0.3, CW - 0.3);
  p.y = p.team ? clamp(p.y + p.vy * dt, 0.5, CL - 0.3) : clamp(p.y + p.vy * dt, -CL + 0.3, -0.5);
  const sp = Math.hypot(p.vx, p.vy);
  p.gait += dt * (8 + sp * 1.6);
  if (!(p === S.des && p.tgt) && sp < 0.5 && !(human && st.on)) {   // au repos : coup droit ou revers selon la balle
    const [blx] = toL(p, S.ball.x, S.ball.y), [plx] = toL(p, p.x, p.y);
    if (Math.abs(blx - plx) > 0.6) p.side = blx > plx ? 1 : -1;
  }
}

// ---------- Règles ----------
function log(k, w) { S.events.push({ t: +S.t.toFixed(2), k, w: w || '' }); if (S.events.length > 600) S.events.shift(); }
const WALLNAME = (k, w) => k === 'mesh' ? 'Grillage' : (w === 'back' ? 'Vitre du fond' : 'Vitre latérale');

// téléphone invité : l'hôte lui envoie ce qui se passe (rebonds, frappes, points), il le raconte de son point de vue
const NET = { emit: null };
const tell = ev => { if (NET.emit) NET.emit(ev); };
const r3 = v => Math.round(v * 1000) / 1000;
const ballArr = b => [b.x, b.y, b.z, b.vx, b.vy, b.vz, b.s, b.out ? 1 : 0, b.kick ? 1 : 0].map(r3);
function bounce(k, w, x, y) {   // son + marque de rebond
  UI.sound(k, w);
  if (k === 'floor') { S.marks.push({ x, y, t: S.t }); if (S.marks.length > 4) S.marks.shift(); }
}
function onEvent(k, w) {
  const b = S.ball; log(k, w); bounce(k, w, b.x, b.y);
  tell({ e: 'ev', k, w: w || '', x: r3(b.x), y: r3(b.y) });
  if (S.phase === 'serve') { if (k === 'floor' && S.serve.stage === 'toss' && !S.serve.tb) S.serve.tb = S.t; return; }
  if (S.phase !== 'live') return;
  const sd = b.y < 0 ? 0 : 1, lt = S.lastTeam, recv = 1 - lt;
  if (k === 'floor') {
    if (sd === lt) {                       // la balle retombe chez celui qui l'a frappée
      if (S.nb === 0) return S.serving ? serveFault(S.netTouch ? 'Filet' : 'Falta') : point(recv, S.netTouch ? 'Filet' : 'Faute');
      return;
    }
    S.nb++;
    if (S.serving && S.nb === 1) {
      if (!inBox(b.x, b.y)) return serveFault('Falta');
      if (S.netTouch) return replayServe();
    }
    if (S.nb >= 2) return point(lt, 'Doble bote');
  } else if (k === 'glass' || k === 'mesh') {
    if (sd === recv) {
      if (S.nb === 0) return S.serving ? serveFault('Falta') : point(recv, 'Directo a la pared');
      if (S.serving && k === 'mesh') return serveFault('Malla');
      S.ag = true; S.lastGlass = k + ':' + w;
    }
  } else if (k === 'net') { S.netTouch = true; }
  else if (k === 'out') {
    if (sd === recv && S.nb >= 1) return point(lt, w === 'door' ? '¡Por cuatro!' : '¡Por tres!');
    return S.serving ? serveFault('Falta') : point(recv, 'Fuera');
  } else if (k === 'stop') {
    if (sd === recv && S.nb >= 1) return point(lt, 'Doble bote');
    return point(recv, 'Faute');
  }
}
function point(team, why) {
  if (S.phase !== 'live') return;
  S.teams[team].pts++; S.lastPoint = { team, why, rally: S.rally };
  log('point', team + ' ' + why);
  S.phase = 'dead'; S.deadT = 1.7; S.pointNo++; S.serving = false; S.des = null;
  for (const p of S.players) p.tgt = null;
  const m0 = S.match, gold = !m0.tb && m0.pts[0] === 3 && m0.pts[1] === 3, saved = matchPointFor(1 - team);
  const r = scorePoint(team), m = S.match;
  const x = { rally: S.rally, gold, saved, game: r.game, side: r.side, over: r.over, tb: r.game && !r.over && m.tb };
  if (r.over) { log('match', team + ' ' + setLine()); S.phase = 'over'; }
  else if (r.game) { log('game', team + ' ' + m.games.join('-')); S.deadT = r.side ? 3.7 : 2.6; }
  else if (r.side) S.deadT = 3.7;
  tellPoint(team, why, x);
  tell({ e: 'point', team, why, x, m: JSON.parse(JSON.stringify(Object.assign({}, m, { order: null }))), tp: S.teams.map(t => t.pts), pn: S.pointNo, ph: S.phase });
}
function tellPoint(team, why, x) {   // annonces du point, du point de vue du joueur de ce téléphone
  const me = S.pl.team, m = S.match, who = team === me ? 'Nosotros' : S.teams[team].short;
  UI.toast(team === me ? why + ' · ¡Punto!' : why + ' · punto rival');
  UI.sound('point', { team, why, rally: x.rally, gold: x.gold, saved: x.saved, game: x.game, over: x.over, tb: x.tb });
  if (x.over) {
    UI.banner(team === me ? '¡Partido!' : 'Partido perdido', who + ' · ' + setLine(), 2.2);
    setTimeout0(() => UI.over(team), 2.2);
  } else if (x.game) {
    const sub = m.tb ? TB_AT + '-' + TB_AT + ' · Tie-break a 7 puntos' : m.games[0] + '-' + m.games[1];
    UI.banner('Juego · ' + who, sub + (x.side ? ' · Cambio de lado' : ''), x.side ? 2.6 : 1.9);
  } else if (x.side) UI.banner('Cambio de lado', 'Tie-break ' + m.pts[0] + '-' + m.pts[1], 2.2);
  UI.hud();
}
// fin de match différée en temps de jeu (pas de setTimeout : la boucle à pas fixe et les tests restent déterministes)
let overAt = -1, overCb = null;
function setTimeout0(cb, d) { overAt = S.t + d; overCb = cb; }
function serveFault(why) {
  if (S.phase !== 'live') return;
  if (S.serve.n === 1) {
    log('fault', why); tellFault(why); tell({ e: 'fault', why });
    S.serve.n = 2; S.phase = 'dead'; S.deadT = 1.1; S.serving = false; S.serve.again = true;
  } else { S.serve.again = false; point(1 - S.serve.team, 'Doble falta'); }
}
function tellFault(why) { UI.toast(why + ' · segundo saque'); UI.sound('fault'); }
function replayServe() { log('let'); UI.toast('Let'); tell({ e: 'let' }); S.phase = 'dead'; S.deadT = 1.0; S.serving = false; S.serve.again = true; }

function setupServe() {
  const again = S.serve && S.serve.again;
  if (!again) {
    const m = S.match, ord = serveOrder(), k = m.pts[0] + m.pts[1];
    // jeu normal : un serveur par jeu, côté droit (égalité) puis alterné ; tie-break : 1 point puis 2 chacun, côté selon la parité
    const server = m.tb ? ord[(m.tbStart + Math.floor((k + 1) / 2)) % 4] : ord[m.gameNo % 4], team = server.team;
    let side = k % 2 ? -1 : 1;
    if (!m.tb && m.pts[0] === 3 && m.pts[1] === 3) {   // punto de oro : la paire qui reçoit choisit le receveur
      if (!m.gold) { const hr = S.players.find(p => p.team !== team && p.human); m.gold = hr ? hr.home : (rnd() < 0.5 ? 1 : -1); }
      side = m.gold;
    }
    const receiver = S.players.find(p => p.team !== team && p.home === side);
    S.serve = { team, server, receiver, side, n: 1 };
  }
  const sv = S.serve; sv.again = false; sv.stage = 'hold'; sv.t0 = S.t; sv.tb = 0;
  // pas de temps de placement : les 4 joueurs sont posés directement en position de service
  for (const p of S.players) { const [x, y] = toL(p, ...servePlacement(p)); p.x = x; p.y = y; p.vx = p.vy = 0; p.tgt = null; }
  const [sx] = toL(sv.server, sv.side * 2.2, 0);
  sv.boxSign = -Math.sign(sx);
  for (const p of S.players) p.manual = false;
  S.phase = 'serve'; S.lastTeam = -1; S.nb = 0; S.des = null; S.rally = 0; S.lobEval = null; S.lobPassed = false;
  S.teams[sv.team].net = true; S.teams[1 - sv.team].net = false;
  tellServe(again);
  tell({ e: 'serve', again: !!again, sv: [sv.team, sv.server.id, sv.receiver.id, sv.side, sv.n, r3(sv.boxSign)], gold: S.match.gold || 0 });
}
function tellServe(again) {   // annonces avant le service (balle de match, punto de oro), du point de vue de ce téléphone
  const sv = S.serve, m = S.match, me = S.pl.team;
  UI.hint(sv.server === S.pl && ctl(S.pl) ? 'Touchez pour servir · le doigt vise le carré' : '');
  if (!again) {
    const mp = [0, 1].find(matchPointFor);
    if (mp !== undefined) UI.sound('call', 'mp');
    else if (!m.tb && m.pts[0] === 3 && m.pts[1] === 3) UI.sound('call', 'gold');
    if (mp !== undefined) UI.banner(mp === me ? 'Bola de partido' : 'Bola de partido · ' + S.teams[mp].short, (m.tb ? 'Tie-break ' : '') + ptsLabel(me) + '-' + ptsLabel(1 - me), 1.6);
    else if (!m.tb && m.pts[0] === 3 && m.pts[1] === 3) UI.banner('Punto de oro', sv.receiver.name + ' resta', 1.6);
  }
  UI.hud();
}
function serveOrder() {   // Valentin, Rayo (même côté que Valentin), Agathe, l'autre Rayo
  const m = S.match;
  if (!m.order) { const P = S.players; m.order = [P[0], P.find(p => p.team === 1 && p.home === P[0].home), P[1], P.find(p => p.team === 1 && p.home !== P[0].home)]; }
  return m.order;
}
function holdBall() {   // balle dans la main libre du serveur
  const p = S.serve.server, sk = skeleton(p), b = S.ball;
  Object.assign(b, { x: sk.wrL[0], y: sk.wrL[1] + sg(p) * 0.04, z: sk.wrL[2] - 0.03, vx: 0, vy: 0, vz: 0, s: 0, out: false, exitKind: '' });
  b.py = b.y; b.trail.length = 0;
}
function toss() { const sv = S.serve; sv.stage = 'toss'; sv.tb = 0; S.ball.vz = 0.6; }
function doServe() {
  const sv = S.serve, p = sv.server, b = S.ball, s = sv.side;
  let tx, ty;
  if (ctl(p)) {
    tx = -s * clamp(-s * p.aim, 0.5, 3.9); ty = rr(4.6, 6.1);
  } else {
    tx = -s * rr(0.7, 3.8); ty = rr(4.2, 6.4);
    if (rnd() < (sv.n === 1 ? 0.08 : 0.025)) { if (rnd() < 0.5) ty = rr(7.2, 7.8); else tx = s * rr(0.3, 0.8); }
  }
  const [wx, wy] = toL(p, tx, ty);
  [b.vx, b.vy, b.vz] = solve(b, wx, wy, { speed: rr(14, 17), spin: 0.25, clear: 0.2 });
  b.s = 0.25; b.kick = false; b.out = false; b.exitKind = '';
  S.phase = 'live'; S.serving = true; S.returnPending = true; S.lastTeam = p.team; S.lastHitter = p;
  S.nb = 0; S.ag = false; S.crossed = false; S.netTouch = false; S.ballSide = b.y < 0 ? 0 : 1; S.rally = 1;
  sv.stage = 'done';
  log('serve', p.name); UI.sound('hit'); UI.hint('');
  tell({ e: 'hit', pid: p.id, type: 'srv', b: ballArr(b) });
  predT = 0;
}

// ---------- Choix du coup ----------
const SHOTNAME = { lob: 'Globo', bandeja: 'Bandeja', vibora: 'Víbora', smash: 'Smash', bajada: 'Bajada de pared', chiquita: 'Chiquita' };
function decideShot(p, q) {
  const b = S.ball, [, ly] = toL(p, p.x, p.y), st = S.teams[p.team].style, oppNet = S.teams[1 - p.team].net;
  const over = p.shot === 'over', bajada = S.ag && S.lastGlass === 'glass:back' && b.z > 1.0;
  const human = ctl(p);
  let type;
  let kick = false;
  if (human) {
    // coups hauts au geste : toucher = bandeja, glissé latéral = víbora, ↓ = smash, ↑ = globo
    if (over) { type = p.ovk === 'smash' ? 'smash' : p.ovk === 'vibora' ? 'vibora' : p.ovk === 'globo' ? 'lob' : 'bandeja';
      if (type === 'smash' && q > 0.7 && ly > -4.8) kick = true; }
    else if (p.intent === 'globo') type = 'lob';
    else type = S.nb === 0 ? 'volley' : bajada ? 'bajada' : 'drive';
  } else {
    const r = rnd();
    if (over) { type = p.ovk || overKind(p); if (type === 'globo') type = 'lob'; if (type === 'smash' && ly > -4.4 && rnd() < (p.team ? S.level.kick * (st.kick || 1) : 0.2)) kick = true; }
    // au filet : volée dans les pieds face à une paire au filet, en profondeur face à une paire au fond
    else if (S.nb === 0) type = oppNet ? (r < 0.08 ? 'lobv' : r < 0.68 ? 'block' : 'volley') : (r < 0.25 ? 'block' : 'volley');
    else if (bajada && r < 0.6) type = 'bajada';
    // au fond face à une paire au filet : globo surtout, chiquita, ou balle basse au centre
    else if (oppNet && ly < -5.5) type = r < st.lob ? 'lob' : r < st.lob + st.chiquita ? 'chiquita' : 'low';
    else if (oppNet) type = r < 0.25 ? 'chiquita' : r < 0.4 ? 'lob' : 'block';
    else type = r < 0.2 ? 'lob' : r < 0.32 ? 'chiquita' : 'drive';
  }
  // cible latérale (repère local, camp adverse y > 0)
  let tx;
  if (human) tx = p.aim;
  else {
    const opp = S.players.filter(o => o.team !== p.team).map(o => toL(p, o.x, o.y)[0]);
    tx = rnd() < 0.35 ? (opp[0] + opp[1]) / 2 : (rnd() < 0.5 ? -1 : 1) * rr(2, 4);   // le pasillo ou un côté
  }
  let ty, o;
  switch (type) {
    case 'drive': ty = rr(6.2, 8.8); o = { speed: 16 + 6 * q, spin: 0.3, clear: 0.25 + (1 - q) * 0.3 }; break;
    case 'volley': ty = oppNet ? rr(4.5, 7) : rr(6.5, 8.8); o = { speed: 14 + 6 * q, spin: 0.1, clear: 0.2 }; break;
    case 'low': type = 'drive'; if (!human) { const opp = S.players.filter(o => o.team !== p.team).map(o => toL(p, o.x, o.y)[0]); tx = (opp[0] + opp[1]) / 2 + rr(-0.6, 0.6); }
      ty = rr(5, 6.8); o = { speed: 12 + 4 * q, spin: 0.35, clear: 0.12 }; break;            // balle basse au centre, entre les deux
    case 'block': if (S.nb >= 1) { type = 'drive'; ty = rr(3.2, 5); o = { speed: 12 + 3 * q, spin: 0.2, clear: 0.14 }; break; }
      type = 'volley'; ty = rr(2.8, 4.8); o = { speed: 11 + 3 * q, spin: -0.15, clear: 0.12 }; break;   // volée basse dans les pieds
    case 'lobv': type = 'lob'; ty = rr(6.6, 8.2) + q * 0.8; o = { apex: rr(4.8, 5.8), spin: 0.1 }; break;          // globo de volée
    case 'lob': { const lq = human ? q : q * (0.75 + 0.25 * p.skill) * (b.z < 0.5 || Math.hypot(b.vx, b.vy) > 16 ? 0.8 : 1);
      ty = 6.1 + lq * 2.6 + rr(0, 0.7); o = { apex: rr(5.2, 6.2) + lq, spin: 0.15 }; break; }       // globo mal frappé = court
    case 'chiquita': ty = rr(2.4, 4.4); o = { speed: 9 + 2 * q, spin: -0.2, clear: 0.12 }; break;
    case 'bandeja': ty = rr(7.2, 9.2); o = { speed: 14 + 3 * q, spin: -0.3, clear: 0.4 }; break;
    case 'vibora': tx = (tx >= 0 ? 1 : -1) * rr(3, 4.3); ty = rr(7.4, 9.2); o = { speed: 18 + 3 * q, spin: -0.4, clear: 0.3 }; break;
    case 'smash': if (kick) { ty = rr(2.6, 3.6); o = { speed: 24 + 2 * q, spin: 0, clear: 0.15 }; }   // smash « por tres » : très frappé vers le bas
      else { ty = rr(4.2, 6.2); o = { speed: 25 + 5 * q, spin: 0, clear: 0.2 }; } break;
    case 'bajada': ty = rr(6, 8.6); o = { speed: 20 + 4 * q, spin: 0.1, clear: 0.2 }; break;
  }
  // dispersion : timing + niveau du joueur
  const sig = ((1 - q) * 1.3 + (1 - p.skill) * 1.0) * (human ? S.level.aim : 1) * (kick ? 0.4 : 1);
  tx = clamp(tx + gauss() * sig, -4.6, 4.6); ty += gauss() * sig * 0.6;
  const vin = Math.hypot(b.vx, b.vy, b.vz), press = (1 + Math.max(0, (vin - 10) / 10)) * (b.z < 0.55 ? 1.6 : 1);
  const errP = human ? (q < 0.25 ? 0.35 : 0) + (type === 'smash' && ly < -7 ? 0.25 : 0)
    : st.err * (p.team ? S.level.err : 1) * (1.6 - q) * press * (type === 'smash' || type === 'vibora' ? 1.5 : 1);
  if (rnd() < errP) { kick = false;   // faute directe : filet, trop long ou trop large
    const r = rnd();
    if (r < 0.4) { ty = rr(0.6, 1.8); o.noNet = true; o.speed = o.speed || 14; delete o.apex; }
    else if (r < 0.75) ty = rr(10.3, 11.5);
    else tx = (tx >= 0 ? 1 : -1) * rr(5.3, 6);
  }
  return { type, tx, ty, o, kick };
}
function overKind(p) {   // IA : coup haut choisi dès le début du geste (pour l'animation)
  const st = S.teams[p.team].style, [, ly] = toL(p, p.x, p.y), r = rnd();
  if (ly > -4.6) return r < st.smash * 1.4 ? 'smash' : r < st.smash * 1.4 + st.vibora * 0.6 ? 'vibora' : 'bandeja';   // globo court
  if (ly > -6.8) return r < 0.08 ? 'smash' : r < 0.08 + st.vibora ? 'vibora' : 'bandeja';                          // globo moyen : on garde le filet
  return r < 0.85 ? 'bandeja' : 'globo';                                                                            // en reculant : bandeja de sécurité
}

function doHit(p, q) {
  const b = S.ball;
  const sh = decideShot(p, q);
  const [wx, wy] = toL(p, sh.tx, sh.ty);
  [b.vx, b.vy, b.vz] = solve(b, wx, wy, sh.o);
  b.s = sh.o.spin || 0; b.kick = !!sh.kick; b.out = false; b.exitKind = '';
  tellHit(p, sh.type, sh.kick);
  if (p.shot === 'over') p.ovk = sh.type === 'lob' ? 'bandeja' : sh.type;   // l'animation suit le coup réellement joué
  // après le coup : montée au filet ou repli
  const tm = S.teams[p.team], [, ly] = toL(p, p.x, p.y);
  S.lobPassed = false; S.lobEval = null;
  if (sh.type === 'lob') S.lobEval = { team: p.team, t: S.t + 0.3 / ballScale() };   // on regarde d'abord si le globo passe
  else if (['volley', 'smash', 'bandeja', 'vibora'].includes(sh.type) || ly > -6) tm.net = true;
  else if (ly < -7.2 && S.teams[1 - p.team].net) tm.net = sh.type === 'chiquita' && rnd() < 0.6;
  S.lastTeam = p.team; S.lastHitter = p; S.nb = 0; S.ag = false; S.crossed = false; S.netTouch = false;
  S.serving = false; S.returnPending = false; S.rally++;
  p.swingHit = true; p.lastShot = sh.type;
  log('hit', p.name + ':' + sh.type + ':' + q.toFixed(2)); UI.sound('hit', sh.type);
  tell({ e: 'hit', pid: p.id, type: sh.type, kick: !!sh.kick, ovk: p.ovk, b: ballArr(b) });
  predT = 0;
}
function tellHit(p, type, kick) { if (p === S.pl && ctl(p) && SHOTNAME[type]) UI.toast(kick ? 'Smash por tres' : SHOTNAME[type]); }

// point de contact (monde) et distance de la balle à ce point (ou -1)
function contactPt(p) {
  const k = p.k, off = p.shot === 'over' ? [0.25 * k, 0.1] : [(p.side > 0 ? 0.55 : -0.55) * k, 0.15];
  const [ox, oy] = toL(p, off[0], off[1]);
  return [p.x + ox, p.y + oy];
}
function zoneDist(p) {
  const b = S.ball;
  if (S.phase !== 'live' || p !== S.des || p.team === S.lastTeam) return -1;
  if ((b.y < 0 ? 0 : 1) !== p.team) return -1;
  if (!(S.nb === 1 || (S.nb === 0 && !S.returnPending))) return -1;
  const [, lvy] = toL(p, b.vx, b.vy), [, bly] = toL(p, b.x, b.y);
  if (!(lvy < 0.5 || S.ag)) return -1;
  if (S.nb === 1 && !S.ag && bly < -8.9) return -1;      // on laisse venir la vitre
  if (!ctl(p) && S.nb === 0 && !(p.tgt && p.tgt.type !== 'ground')) return -1;   // l'IA ne volleye que ce qu'elle a choisi de volleyer
  const over = p.shot === 'over';
  if (over ? (b.z < 1.55 || b.z > 3.1) : (b.z < 0.12 || b.z > 1.95)) return -1;
  const [cx, cy] = contactPt(p), d = Math.hypot(b.x - cx, b.y - cy), R = ctl(p) ? S.level.reach : 0.9;
  return d < R ? d : -1;
}
function startSwing(p, shot) {
  p.shot = shot; p.dur = shot === 'srv' ? 0.32 / ballScale() : shot === 'over' ? 0.4 : 0.32; p.swing = 0; p.swingHit = false;
  if (shot === 'over') p.ovk = ctl(p) ? (p.intent === 'smash' ? 'smash' : p.intent === 'dir' ? 'vibora' : p.intent === 'globo' ? 'globo' : 'bandeja') : overKind(p);
}
const CONTACT = { fh: 0.5, bh: 0.5, over: 0.6, srv: 0.55 };

// ---------- Commandes (joueur humain) ----------
// p : joueur concerné (celui de ce téléphone par défaut) ; ago : depuis combien de secondes le doigt est posé (frappe envoyée par l'invité)
function press(nx, p = S.pl, ago = 0) {   // doigt posé ; nx : position horizontale, 0 (gauche) → 1 (droite)
  if (p.auto) return;
  p.aim = clamp((nx - 0.5) * 9, -4, 4); p.intent = 'drive';
  if (S.phase === 'serve' && S.serve.server === p) { if (S.serve.stage === 'hold' && !S.mirror) toss(); return; }
  if (p.swing < 0 || (!p.swingHit && p.shot !== 'srv' && p.swing > 0.06)) {
    startSwing(p, p === S.des && p.tgt && p.tgt.type === 'over' ? 'over' : (p.side > 0 ? 'fh' : 'bh'));
    if (ago > 0) p.swing = Math.min(ago, 0.15);   // le geste a commencé quand l'invité a touché son écran
    p.pressAt = S.t;
  }
}
function gesture(kind, dxN, p = S.pl) {   // glissé : 'globo' (↑), 'smash' (↓) ou 'dir' (← →) ; dxN : déplacement horizontal / largeur d'écran
  if (p.auto) return;
  if (kind === 'globo' || kind === 'smash' || kind === 'dir') p.intent = kind;
  if (kind === 'dir' || Math.abs(dxN) > 0.04) p.aim = clamp(dxN * 14, -4.2, 4.2);   // la direction du glissé remplace celle du doigt
  if (p.swing >= 0 && p.shot === 'over' && !p.swingHit) p.ovk = kind === 'smash' ? 'smash' : kind === 'dir' ? 'vibora' : kind === 'globo' ? 'globo' : p.ovk;
}
function stick(x, y, on, p = S.pl) { p.st.x = clamp(x, -1, 1); p.st.y = clamp(y, -1, 1); p.st.on = !!on; }
function relaunch() {
  for (const t of S.teams) t.pts = 0;
  S.pointNo = 0; S.serve = null; S.match = newMatch(); overAt = -1; overCb = null; S.ep = (S.ep || 0) + 1;
  S.phase = 'dead'; S.deadT = 0.3; UI.over(-1); UI.hud();
  tell({ e: 'relaunch', ep: S.ep });
}

// ---------- Deux téléphones : l'hôte envoie l'état, l'invité l'affiche ----------
// L'hôte fait tourner update() et envoie snapshot() ~30 fois par seconde, plus des événements sûrs (tell) : rebonds, frappes, points.
// L'invité ne fait jamais tourner les règles : il prolonge les trajectoires reçues (balle : même physique ; joueurs : vitesse),
// efface en douceur les écarts à chaque nouvel état, et fait bouger son propre joueur tout de suite (prédiction), recalé sur l'hôte.
const SHOTS = ['fh', 'bh', 'over', 'srv'], OVKS = ['bandeja', 'vibora', 'smash', 'globo'], PHASES = ['dead', 'serve', 'live', 'over'],
  STAGES = ['wait', 'hold', 'toss', 'done'], TGTS = ['ground', 'over', 'volley'];
function snapshot() {
  const d = S.des, tg = d && d.tgt, sv = S.serve;
  return {
    ep: S.ep || 0, pn: S.pointNo, ph: PHASES.indexOf(S.phase), b: ballArr(S.ball),
    P: S.players.map(p => [r3(p.x), r3(p.y), r3(p.vx), r3(p.vy), r3(p.swing), r3(p.dur), SHOTS.indexOf(p.shot), OVKS.indexOf(p.ovk), p.side, p.swingHit ? 1 : 0, p.auto ? 1 : 0]),
    d: d ? d.id : -1,
    g: tg ? [r3(tg.x), r3(tg.y), r3(tg.t - (S.t - d.tgtAt)), TGTS.indexOf(tg.type), r3(tg.bx), r3(tg.by), tg.side] : 0,
    sv: sv ? [STAGES.indexOf(sv.stage), sv.team, sv.server.id, sv.receiver.id, sv.side, sv.n, r3(sv.boxSign || 0)] : 0,
    n: (S.teams[0].net ? 1 : 0) + (S.teams[1].net ? 2 : 0), hb: S.highBall ? 1 : 0,
    lt: S.lastTeam, nb: S.nb, f: (S.ag ? 1 : 0) + (S.returnPending ? 2 : 0) + (S.serving ? 4 : 0) + (S.lobPassed ? 8 : 0)
  };
}
const MIR = { b: null, bo: [0, 0, 0], P: [] };
const noop = () => {}, half = () => 0.5;
function ballFrom(a) { return { x: a[0], y: a[1], z: a[2], vx: a[3], vy: a[4], vz: a[5], s: a[6], out: !!a[7], kick: !!a[8], exitKind: '', py: a[1] }; }
function setAuthBall(nb, age) {   // nouvelle balle de référence, avancée de l'âge du message ; l'écart affiché s'efface ensuite
  for (let t = 0; t < age; t += 1 / 240) stepBall(nb, Math.min(1 / 240, age - t) * ballScale(), noop, half);
  const b = S.ball;
  MIR.bo = MIR.b ? [b.x - nb.x, b.y - nb.y, b.z - nb.z] : [0, 0, 0];
  if (Math.hypot(...MIR.bo) > 2) MIR.bo = [0, 0, 0];
  MIR.b = nb;
}
function placeServe() { for (const p of S.players) { const [x, y] = toL(p, ...servePlacement(p)); p.x = x; p.y = y; p.vx = p.vy = 0; const M = MIR.P[p.id]; if (M) { M.ox = M.oy = 0; M.ax = x; M.ay = y; M.hx = x; M.hy = y; M.hvx = M.hvy = 0; M.ht = S.t; } } }
function setServe(a) {
  const P = S.players, sv = S.serve && S.serve.server === P[a[2]] && S.serve.team === a[1] ? S.serve : (S.serve = {});
  Object.assign(sv, { stage: STAGES[a[0]], team: a[1], server: P[a[2]], receiver: P[a[3]], side: a[4], n: a[5], boxSign: a[6] });
}
function applySnapshot(s, age) {   // age : secondes depuis l'envoi
  if ((s.ep || 0) !== (S.ep || 0) || s.pn < S.pointNo) return;   // état d'avant la revancha ou d'avant le dernier point : périmé
  age = clamp(age, 0, 0.3);
  const ph = PHASES[s.ph], wasServe = S.phase === 'serve';
  if (s.sv) setServe(s.sv);
  S.phase = ph;
  if (ph === 'serve' && !wasServe) placeServe();
  S.players.forEach((p, i) => {
    const a = s.P[i], M = MIR.P[i] || (MIR.P[i] = { ox: 0, oy: 0 });
    const ax = a[0] + a[2] * age, ay = a[1] + a[3] * age;
    if (p === S.pl && ctl(p)) { M.hx = ax; M.hy = ay; M.hvx = a[2]; M.hvy = a[3]; M.ht = S.t; M.has = true; }
    else {
      if (M.ax === undefined) { M.ox = M.oy = 0; p.x = ax; p.y = ay; }
      else { M.ox = p.x - ax; M.oy = p.y - ay; if (Math.hypot(M.ox, M.oy) > 1.5) M.ox = M.oy = 0; }
      M.ax = ax; M.ay = ay; M.at = S.t; p.vx = a[2]; p.vy = a[3]; p.side = a[8]; p.auto = !!a[10];
    }
    const mine = p === S.pl && p.pressAt !== undefined && S.t - p.pressAt < 0.3;   // geste lancé ici : on garde l'animation locale
    if (!mine) {
      const sw = a[4] >= 0 ? Math.min(a[4] + age, a[5]) : -1;
      if (sw < 0) p.swing = -1; else if (p.swing < 0 || Math.abs(p.swing - sw) > 0.06) p.swing = sw;
      p.dur = a[5]; p.shot = SHOTS[a[6]] || 'fh'; if (a[7] >= 0) p.ovk = OVKS[a[7]];
    }
    p.swingHit = !!a[9];
  });
  S.des = s.d >= 0 ? S.players[s.d] : null;
  for (const p of S.players) if (p !== S.des) p.tgt = null;
  if (S.des) { const g = s.g; S.des.tgt = g ? { x: g[0], y: g[1], t: Math.max(0, g[2] - age), type: TGTS[g[3]], bx: g[4], by: g[5], side: g[6] } : null; S.des.tgtAt = S.t; }
  S.teams[0].net = !!(s.n & 1); S.teams[1].net = !!(s.n & 2); S.highBall = !!s.hb;
  S.lastTeam = s.lt; S.nb = s.nb; S.ag = !!(s.f & 1); S.returnPending = !!(s.f & 2); S.serving = !!(s.f & 4); S.lobPassed = !!(s.f & 8);
  const held = ph === 'serve' && S.serve && S.serve.stage !== 'toss';
  if (!held) setAuthBall(ballFrom(s.b), age);
}
function mirrorEvent(ev, age) {
  const P = S.players;
  switch (ev.e) {
    case 'ev': bounce(ev.k, ev.w || undefined, ev.x, ev.y); break;
    case 'hit': {
      const p = P[ev.pid];
      if (ev.type === 'srv') { UI.sound('hit'); UI.hint(''); S.phase = 'live'; if (S.serve) S.serve.stage = 'done'; }
      else { UI.sound('hit', ev.type); p.swingHit = true; if (ev.ovk) p.ovk = ev.ovk; tellHit(p, ev.type, ev.kick); }
      setAuthBall(ballFrom(ev.b), clamp(age, 0, 0.3)); break;
    }
    case 'point':
      S.match = ev.m; S.teams.forEach((t, i) => { t.pts = ev.tp[i]; }); S.pointNo = ev.pn; S.phase = ev.ph;
      S.serving = false; S.des = null; for (const p of P) p.tgt = null;
      S.lastPoint = { team: ev.team, why: ev.why, rally: ev.x.rally };
      tellPoint(ev.team, ev.why, ev.x); break;
    case 'fault': tellFault(ev.why); S.phase = 'dead'; break;
    case 'let': UI.toast('Let'); S.phase = 'dead'; break;
    case 'serve':
      setServe([1].concat(ev.sv)); if (ev.gold) S.match.gold = ev.gold;
      S.phase = 'serve'; S.lastTeam = -1; S.nb = 0; S.des = null; S.rally = 0;
      for (const p of P) { p.manual = false; p.tgt = null; }
      placeServe(); MIR.b = null;
      tellServe(ev.again); break;
  }
}
function mirrorUpdate(dt) {   // une étape de l'invité (même pas fixe que l'hôte)
  S.t += dt;
  if (overCb && S.t >= overAt) { const cb = overCb; overCb = null; cb(); }
  const fade = 1 - Math.exp(-dt / 0.1);
  for (const p of S.players) {
    const M = MIR.P[p.id] || (MIR.P[p.id] = { ox: 0, oy: 0 });
    if (p === S.pl && ctl(p)) {
      movePlayer(p, dt);   // prédiction : le joueur de ce téléphone répond tout de suite au joystick
      if (M.has) {
        const e = Math.min(0.3, S.t - M.ht), hx = M.hx + M.hvx * e, hy = M.hy + M.hvy * e, ex = hx - p.x, ey = hy - p.y;
        if (Math.hypot(ex, ey) > 2) { p.x = hx; p.y = hy; }
        else { const c = 1 - Math.exp(-dt / 0.35); p.x += ex * c; p.y += ey * c; }
      }
    } else if (M.ax !== undefined) {
      if (S.t - M.at < 0.3) { M.ax += p.vx * dt; M.ay += p.vy * dt; }
      M.ox *= 1 - fade; M.oy *= 1 - fade;
      p.x = M.ax + M.ox; p.y = M.ay + M.oy;
      p.gait += dt * (8 + Math.hypot(p.vx, p.vy) * 1.6);
    }
    if (p.swing >= 0) { p.swing += dt; if (p.swing > p.dur) p.swing = -1; }
  }
  const b = S.ball;
  if (S.phase === 'serve' && S.serve && S.serve.stage !== 'toss') { holdBall(); MIR.b = null; }
  else if (MIR.b) {
    const h = dt * ballScale() / 4;
    for (let i = 0; i < 4; i++) stepBall(MIR.b, h, noop, half);
    const f = 1 - Math.exp(-dt / 0.08), o = MIR.bo, a = MIR.b;
    o[0] *= 1 - f; o[1] *= 1 - f; o[2] *= 1 - f;
    b.x = a.x + o[0]; b.y = a.y + o[1]; b.z = Math.max(R, a.z + o[2]); b.vx = a.vx; b.vy = a.vy; b.vz = a.vz; b.s = a.s; b.out = a.out;
    b.trail.push([b.x, b.y, b.z]); if (b.trail.length > 10) b.trail.shift();
  }
  const hp = S.des;
  hintHigh(S.phase === 'live' && hp === S.pl && ctl(hp) && !!hp.tgt && hp.tgt.type === 'over' && !(hp.swing >= 0 && hp.swingHit));
}

// ---------- Mise à jour ----------
let predT = 0, hintOn = false;
function hintHigh(on) { if (on !== hintOn) { hintOn = on; UI.hint(on ? '¡Alta! Touchez = bandeja · glissez ← → = víbora · ↓ = smash · ↑ = globo' : ''); } }
function update(dt) {
  S.t += dt;
  const b = S.ball;

  if (S.phase === 'dead' && (S.deadT -= dt) <= 0) setupServe();
  if (overCb && S.t >= overAt) { const cb = overCb; overCb = null; cb(); }
  if (S.phase === 'serve') {
    const sv = S.serve;
    if (sv.stage === 'wait') {
      const ok = S.players.every(p => { const [x, y] = toL(p, ...servePlacement(p)); return Math.hypot(x - p.x, y - p.y) < 0.25; });
      if (ok || S.t - sv.t0 > 2.2) {
        for (const p of S.players) { const [x, y] = toL(p, ...servePlacement(p)); p.x = x; p.y = y; p.vx = p.vy = 0; }
        sv.stage = 'hold'; sv.t0 = S.t;
      }
    } else if (sv.stage === 'hold' && !ctl(sv.server) && S.t - sv.t0 > 0.5) toss();
    if (sv.stage === 'toss' && sv.tb) {
      if (sv.server.swing < 0 && !sv.swung && S.t - sv.tb >= 0.15 / ballScale()) { startSwing(sv.server, 'srv'); sv.swung = true; }
      if (S.t - sv.tb >= 0.31 / ballScale()) { sv.swung = false; doServe(); }
    }
  }
  if (S.phase === 'serve' && S.serve.stage !== 'toss') holdBall();
  else {
    const n = 4, h = dt * ballScale() / n;
    for (let i = 0; i < n; i++) {
      stepBall(b, h, onEvent, rnd);
      const side = b.y < 0 ? 0 : 1;
      if (side !== S.ballSide) {
        S.ballSide = side;
        if (S.phase === 'live') { if (side !== S.lastTeam) S.crossed = true; else if (S.nb >= 1) point(S.lastTeam, '¡Vuelve a su campo!'); }
      }
    }
    b.trail.push([b.x, b.y, b.z]); if (b.trail.length > 10) b.trail.shift();
    if (S.phase === 'live' && (Math.abs(b.x) > CW + 4 || Math.abs(b.y) > CL + 4 || b.z < -1)) onEvent('out', 'over');
  }

  if ((predT -= dt) <= 0) { predT = 0.08; simPath(); lobCheck(); designate(); }
  if (S.phase === 'live') for (const p0 of S.players) if (ctl(p0) && p0.manual) {   // au joystick, l'humain décide : son équipier IA monte et descend avec lui
    const [, ly] = toL(p0, p0.x, p0.y), tm = S.teams[p0.team];
    if (ly > -4.6) tm.net = true; else if (ly < -6.8) tm.net = false;
  }
  // balle haute pour un humain : la balle ralentit un peu (pour les deux téléphones) ; l'aide ne s'affiche que chez lui
  const hp = S.des, hb = S.phase === 'live' && !!hp && ctl(hp) && !!hp.tgt && hp.tgt.type === 'over' && !(hp.swing >= 0 && hp.swingHit);
  S.highBall = hb; hintHigh(hb && hp === S.pl);
  for (const p of S.players) movePlayer(p, dt);

  // frappes
  for (const p of S.players) {
    const zd = zoneDist(p), ai = !ctl(p);
    if (ai && p === S.des && p.tgt && p.swing < 0 && S.phase === 'live') {
      const shot = p.tgt.type === 'over' ? 'over' : (p.side > 0 ? 'fh' : 'bh');
      const rem = p.tgt.t - (S.t - p.tgtAt), dur = shot === 'over' ? 0.4 : 0.32;
      if (rem <= CONTACT[shot] * dur + 0.02 || (zd >= 0 && (zd < 0.3 || (p.lastZone >= 0 && zd > p.lastZone)))) startSwing(p, shot);
    }
    if (p.swing >= 0) {
      p.swing += dt;
      // contact au plus près de la balle pendant le geste ; pour le joueur, la qualité dépend du timing de l'appui
      if (!p.swingHit && p.shot !== 'srv' && zd >= 0 && p.swing > 0.03 && (zd < 0.3 || (p.lastZone >= 0 && zd > p.lastZone) || p.swing > p.dur * 0.9)) {
        const q = ai ? clamp(rr(0.55, 1) * (0.7 + 0.3 * p.skill) + 0.1, 0, 1)
          : clamp(1 - Math.abs(p.swing - CONTACT[p.shot] * p.dur) / (S.level.win / ballScale()), 0, 1) * clamp(1.15 - zd / S.level.reach, 0, 1);
        p.swing = Math.max(p.swing, CONTACT[p.shot] * p.dur);
        doHit(p, q);
      }
      if (p.swing > p.dur) p.swing = -1;
    }
    p.lastZone = zd;
  }
}

// ---------- Caméra (partagée par les rendus) ----------
// Caméra épaule : environ 5,8 m derrière, 4,3 m de haut, décalée de 0,8 m à droite, suivi doux.
const CAMS = {
  classic: { cam: { x: 0, y: -17, z: 8 }, tgt: { x: 0, y: 2.5, z: 0 } },
  shoulder: { back: 5.8, up: 4.3, ahead: 9, look: 0.3, side: 0.8 }
};
const CAM = { mode: 'shoulder', x: 0, y: -13, z: 4.3, tx: 0, ty: 2, tz: 0.3 };
function camUpdate(dt) {   // dt < 0 : placement immédiat ; caméra derrière le joueur de ce téléphone, de son côté de la piste
  const pl = S.pl, s = sg(pl);
  if (CAM.mode === 'classic') { const c = CAMS.classic; Object.assign(CAM, c.cam); CAM.x *= s; CAM.y *= s; CAM.tx = c.tgt.x * s; CAM.ty = c.tgt.y * s; CAM.tz = c.tgt.z; return; }
  const c = CAMS.shoulder;
  const k = dt < 0 ? 1 : Math.min(1, dt * 4);
  // balle dans notre camp (fond ou vitres latérales) : la caméra glisse vers elle pour qu'on la voie arriver
  const b = S.ball, w = S.phase === 'live' && (b.y < 0) === (pl.team === 0) && Math.abs(b.y) > 4 ? 0.55 : 0;
  CAM.w = (CAM.w || 0) + (w - (CAM.w || 0)) * (dt < 0 ? 1 : Math.min(1, dt * 3));
  const [plx, ply] = toL(pl, pl.x, pl.y), [blx] = toL(pl, b.x, b.y);
  const tx = clamp((plx * 0.5 + c.side * 0.85) * (1 - CAM.w) + blx * 0.75 * CAM.w, -CW + 0.5, CW - 0.5), ty = Math.max(-CL - 3.6, ply - c.back);
  const [cx, cy] = toL(pl, CAM.x, CAM.y);
  const nx = cx + (tx - cx) * k, ny = cy + (ty - cy) * k;
  [CAM.x, CAM.y] = toL(pl, nx, ny); CAM.z = c.up;
  CAM.tx = CAM.x; CAM.ty = CAM.y + s * (c.back + c.ahead); CAM.tz = c.look;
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

// Poses clés (repère local : x droite, y vers le filet, z haut ; pour un joueur de 1,98 m)
// wr : poignet droit, ax : axe du manche, fh : main libre
const KF = [   // coup droit
  { t: 0.00, yaw: -1.00, wr: [0.50, -0.42, 1.30], ax: [0.15, -0.35, 0.92], fh: [-0.30, 0.42, 1.38] },
  { t: 0.42, yaw: -0.35, wr: [0.66, -0.02, 1.05], ax: [0.92, 0.25, 0.30], fh: [-0.35, 0.30, 1.25] },
  { t: 0.58, yaw: 0.10, wr: [0.52, 0.42, 1.04], ax: [0.85, 0.45, 0.2], fh: [-0.38, 0.10, 1.12] },
  { t: 1.00, yaw: 0.95, wr: [-0.22, 0.30, 1.58], ax: [-0.55, -0.35, 0.75], fh: [-0.32, -0.12, 1.05] }
];
const OKF = [  // smash / bandeja / víbora : pala derrière la tête, main libre vers la balle
  { t: 0.00, yaw: -1.05, wr: [0.32, -0.22, 1.98], ax: [-0.15, -0.55, -0.82], fh: [-0.22, 0.38, 2.05] },
  { t: 0.45, yaw: -0.45, wr: [0.40, -0.08, 2.12], ax: [0.12, -0.25, 0.96], fh: [-0.30, 0.25, 1.75] },
  { t: 0.60, yaw: 0.10, wr: [0.30, 0.30, 2.20], ax: [0.02, 0.55, 0.83], fh: [-0.32, 0.05, 1.40] },
  { t: 1.00, yaw: 0.85, wr: [-0.22, 0.38, 1.12], ax: [-0.30, 0.45, -0.84], fh: [-0.30, -0.10, 1.10] }
];
// trois coups hauts nettement différents
const OKF_B = [  // bandeja : de profil, pala ouverte, geste court qui finit vers le filet
  { t: 0.00, yaw: -1.10, wr: [0.45, -0.05, 1.85], ax: [0.35, -0.20, 0.91], fh: [-0.15, 0.45, 2.00] },
  { t: 0.45, yaw: -0.95, wr: [0.55, -0.18, 1.95], ax: [0.55, -0.50, 0.67], fh: [-0.20, 0.40, 1.85] },
  { t: 0.60, yaw: -0.60, wr: [0.45, 0.30, 1.95], ax: [0.30, 0.45, 0.84], fh: [-0.30, 0.15, 1.55] },
  { t: 1.00, yaw: -0.30, wr: [0.12, 0.52, 1.45], ax: [-0.15, 0.85, 0.50], fh: [-0.35, -0.05, 1.20] }
];
const OKF_V = [  // víbora : plus latérale, coup de poignet qui traverse le corps vers le bas
  { t: 0.00, yaw: -1.20, wr: [0.55, -0.25, 1.80], ax: [0.30, -0.65, 0.70], fh: [-0.20, 0.45, 1.90] },
  { t: 0.45, yaw: -0.75, wr: [0.72, -0.10, 1.85], ax: [0.78, -0.35, 0.52], fh: [-0.25, 0.35, 1.70] },
  { t: 0.60, yaw: -0.10, wr: [0.62, 0.30, 1.85], ax: [0.82, 0.45, 0.36], fh: [-0.32, 0.10, 1.40] },
  { t: 1.00, yaw: 0.75, wr: [-0.30, 0.25, 1.05], ax: [-0.75, 0.20, -0.62], fh: [-0.30, -0.12, 1.10] }
];
const OKF_S = [  // smash : pala dans le dos, extension complète (avec petit saut), fin très basse
  { t: 0.00, yaw: -1.05, wr: [0.30, -0.30, 2.00], ax: [-0.10, -0.50, -0.86], fh: [-0.22, 0.40, 2.15] },
  { t: 0.45, yaw: -0.35, wr: [0.32, -0.05, 2.30], ax: [0.05, -0.20, 0.98], fh: [-0.30, 0.25, 1.80] },
  { t: 0.60, yaw: 0.15, wr: [0.24, 0.22, 2.30], ax: [0.00, 0.45, 0.89], fh: [-0.32, 0.05, 1.35] },
  { t: 1.00, yaw: 0.95, wr: [-0.30, 0.30, 0.95], ax: [-0.25, 0.35, -0.90], fh: [-0.30, -0.10, 1.05] }
];
const OVK = { bandeja: OKF_B, globo: OKF_B, vibora: OKF_V, smash: OKF_S };
const SKF = [  // service à la cuillère
  { t: 0.00, yaw: -0.75, wr: [0.48, -0.40, 0.98], ax: [0.25, -0.70, 0.66], fh: [-0.05, 0.45, 0.95] },
  { t: 0.45, yaw: -0.25, wr: [0.55, 0.00, 0.74], ax: [0.80, 0.15, -0.58], fh: [-0.25, 0.35, 1.05] },
  { t: 0.58, yaw: 0.05, wr: [0.45, 0.35, 0.76], ax: [0.70, 0.55, -0.45], fh: [-0.32, 0.20, 1.05] },
  { t: 1.00, yaw: 0.60, wr: [0.05, 0.45, 1.38], ax: [-0.30, 0.50, 0.80], fh: [-0.32, -0.05, 1.05] }
];
const READY = { yaw: 0.05, wr: [0.30, 0.42, 1.10], ax: [0.30, 0.45, 0.84], fh: [0.08, 0.46, 1.16] };
const HOLD = { yaw: -0.4, wr: [0.42, -0.10, 1.00], ax: [0.35, -0.30, 0.88], fh: [0.12, 0.48, 1.0] };   // serveur, balle en main
const FH_BACK = [[0.12, 0.30, 1.28], [-0.05, 0.20, 1.22], [-0.42, -0.10, 1.12], [-0.45, -0.32, 1.05]];   // main libre au revers
function keyPose(K, t) {
  let i = 0; while (i < K.length - 2 && t > K[i + 1].t) i++;
  const a = K[i], b = K[i + 1], u = smooth(Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))));
  return { yaw: a.yaw + (b.yaw - a.yaw) * u, wr: lerp3(a.wr, b.wr, u), ax: nrm3(lerp3(a.ax, b.ax, u)), fh: lerp3(a.fh, b.fh, u) };
}
const swingPose = t => keyPose(KF, t);
function mixPose(p, q, u) {
  return { yaw: p.yaw + (q.yaw - p.yaw) * u, wr: lerp3(p.wr, q.wr, u), ax: nrm3(lerp3(p.ax, q.ax, u)), fh: lerp3(p.fh, q.fh, u) };
}
const mirror = v => [-v[0], v[1], v[2]];

function playerPose(pl) {
  const sw = pl.swing >= 0 ? Math.min(1, pl.swing / pl.dur) : -1;
  const shot = sw >= 0 ? pl.shot : (pl === S.des && pl.tgt && pl.tgt.type === 'over' ? 'over' : (pl.side > 0 ? 'fh' : 'bh'));
  const K = shot === 'over' ? (OVK[pl.ovk] || OKF) : shot === 'srv' ? SKF : KF;
  let ps;
  const holding = S.phase === 'serve' && S.serve && S.serve.server === pl && sw < 0;
  if (holding) ps = S.serve.stage === 'toss' ? mixPose(HOLD, keyPose(SKF, 0), 0.6) : HOLD;
  else if (sw >= 0) ps = keyPose(K, sw);
  else {
    let prep = 0;
    if (pl === S.des && pl.tgt && S.phase === 'live') prep = Math.max(0, Math.min(1, 1 - (pl.tgt.t - (S.t - (pl.tgtAt || 0))) / 0.6));
    ps = mixPose(READY, keyPose(K, 0), smooth(prep));
  }
  if (shot === 'bh' && !holding) {
    const tt = sw >= 0 ? sw : 0; let i = 0; while (i < 2 && tt > KF[i + 1].t) i++;
    const u = smooth(Math.min(1, Math.max(0, (tt - KF[i].t) / (KF[i + 1].t - KF[i].t))));
    let fh = lerp3(FH_BACK[i], FH_BACK[i + 1], u);
    if (sw < 0) fh = lerp3(READY.fh, FH_BACK[0], ps.yaw / KF[0].yaw || 0);
    ps = { yaw: -ps.yaw, wr: mirror(ps.wr), ax: mirror(ps.ax), fh };
  }
  const sp = Math.hypot(pl.vx, pl.vy), run = Math.min(1, sp / 3);
  const crouch = 0.15 - run * 0.05 + (sw >= 0 && shot !== 'over' ? 0.05 * Math.sin(sw * Math.PI) : 0) - (sw >= 0 && shot === 'over' ? 0.06 * Math.sin(sw * Math.PI) : 0);
  const jump = sw >= 0 && shot === 'over' && pl.ovk === 'smash' ? 0.2 * Math.sin(Math.min(1, sw / 0.85) * Math.PI) : 0;
  return { ...ps, run, crouch, sp, sw, shot, jump };
}

// Squelette complet en coordonnées monde (mètres) : utilisé par les deux rendus
function skeleton(pl) {
  const ps = playerPose(pl), k = pl.k, c = ps.crouch * k, X = pl.x, Y = pl.y, s = sg(pl);
  const jz = ps.jump || 0, Wd = v => [X + s * v[0], Y + s * v[1], v[2] + jz];
  const K = v => mul3(v, k);
  const yaw = ps.yaw, hipYaw = yaw * 0.35;
  const pelvis = [0, 0, 1.05 * k - c];
  const chest = [0, 0.03 * k, 1.60 * k - c];
  const shR = add3(chest, rotZ([0.235 * k, 0, 0], yaw)), shL = add3(chest, rotZ([-0.235 * k, 0, 0], yaw));
  const hpR = add3(pelvis, rotZ([0.125 * k, 0, 0], hipYaw)), hpL = add3(pelvis, rotZ([-0.125 * k, 0, 0], hipYaw));
  const ph = pl.gait || 0, mv = ps.sp > 0.2 ? [s * pl.vx / ps.sp, s * pl.vy / ps.sp] : [0, 0];
  const legs = {};
  for (const [sd, hp, nm] of [[1, hpR, 'R'], [-1, hpL, 'L']]) {
    const kk = Math.sin(ph + (sd > 0 ? 0 : Math.PI)) * ps.run, lift = Math.max(0, Math.cos(ph + (sd > 0 ? 0 : Math.PI))) * ps.run;
    const foot = [hp[0] + sd * 0.17 * k + mv[0] * kk * 0.38 * k, hp[1] + mv[1] * kk * 0.38 * k + 0.02, 0.09 * k + lift * 0.16 * k];
    const [knee] = ik2(hp, foot, 0.50 * k, 0.47 * k, [sd * 0.25, 1, 0.1]);
    legs[nm] = { hip: Wd(hp), knee: Wd(knee), foot: Wd(foot) };
  }
  const neck = [0, 0.02 * k, 1.70 * k - c], head = [0, 0.05 * k, 1.855 * k - c];
  const wrR = K(ps.wr), [elR] = ik2(shR, wrR, 0.34 * k, 0.30 * k, [0.6, -0.4, -0.7]);
  const wrL = K(ps.fh), [elL] = ik2(shL, wrL, 0.34 * k, 0.30 * k, [-0.6, -0.3, -0.7]);
  const ax = [s * ps.ax[0], s * ps.ax[1], ps.ax[2]];
  return {
    ps, yaw, hipYaw, face: pl.team ? Math.PI : 0, pelvis: Wd(pelvis), chest: Wd(chest), neck: Wd(neck), head: Wd(head),
    shR: Wd(shR), shL: Wd(shL), hpR: Wd(hpR), hpL: Wd(hpL),
    elR: Wd(elR), wrR: Wd(wrR), elL: Wd(elL), wrL: Wd(wrL), legs, rkAx: ax,
    back: Wd(add3(lerp3(chest, pelvis, 0.35), rotZ([0, -0.13 * k, 0], yaw)))
  };
}

// Repère de la pala : manche a, normale de face n, binormale b ; centre du tamis H. fy : sens du filet pour ce joueur (+1 / -1)
function racketFrame(wr, a, fy = 1) {
  let n = sub3([0, fy, 0], mul3(a, a[1] * fy));
  if (len3(n) < 0.2) n = sub3([fy, 0, 0], mul3(a, a[0] * fy));
  n = nrm3(n);
  const b = nrm3(crs3(a, n));
  return { a, n, b, H: add3(wr, mul3(a, 0.315)) };
}

window.PISTA = {
  CW, CL, SERV, R, G, BACK_GLASS, BACK_TOP, WALL_H, sideProfile, netH, clamp,
  S, UI, TEAMS, OPPS, setOpponent, PATH, NET, setRoles, ctl, snapshot, applySnapshot, mirrorEvent, mirrorUpdate, ptsLabel, setLine, matchPointFor, LEVELS, setLevel, stick, timeScale, ballScale, update, simPath, solve, fly, zoneDist, press, gesture, relaunch, toL, sg,
  CAM, CAMS, camUpdate, playerPose, skeleton, racketFrame, ik2,
  seed: v => { seed = v >>> 0; },
  v3: { add3, sub3, mul3, dot3, len3, nrm3, crs3, lerp3, rotZ, smooth }
};
})();
