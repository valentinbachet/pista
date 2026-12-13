/* Padel en Sevilla — interface, entrées, boucle. Rendu : Three.js (défaut) ou ancien Canvas 2D (?r=2d). */
(() => {
'use strict';
const E = window.PISTA, S = E.S, A = window.PISTA_SON;
const qs = new URLSearchParams(location.search);
const use2d = qs.get('r') === '2d';
const cv = document.getElementById('c');

// ---------- Son (sound.js) : sons synthétisés, débloqués au premier toucher, bouton 🔊 mémorisé ----------
A.init(E);
E.UI.sound = A.ev;
const bSnd = document.getElementById('bSnd');
const sndIcon = () => { bSnd.classList.toggle('off', !A.isOn()); bSnd.setAttribute('aria-label', A.isOn() ? 'Couper le son' : 'Activer le son'); };
bSnd.addEventListener('pointerdown', e => e.stopPropagation());
bSnd.addEventListener('click', () => { A.setOn(!A.isOn()); sndIcon(); });
sndIcon();

// ---------- Interface ----------
const toastEl = document.getElementById('toast'); let toastT = 0;
E.UI.toast = msg => { toastEl.textContent = msg; toastEl.classList.add('on'); toastT = 1.1; };
// Tableau de score type TV : service, jeux, points du jeu en cours (tie-break en chiffres)
const rows = [0, 1].map(t => { const r = document.getElementById('r' + t); return { r, g: r.querySelector('.g'), p: r.querySelector('.p') }; });
const tagEl = document.getElementById('tag');
E.UI.hud = () => {
  const m = S.match, srv = S.serve && S.phase !== 'over' ? S.serve.team : -1;
  rows.forEach((o, t) => { o.g.textContent = m.games[t]; o.p.textContent = m.over ? '' : E.ptsLabel(t); o.r.classList.toggle('srv', srv === t); });
  const tag = m.over ? 'Final' : m.tb ? 'Tie-break' : m.pts[0] === 3 && m.pts[1] === 3 ? 'Punto de oro' : '';
  tagEl.textContent = tag; tagEl.classList.toggle('on', !!tag);
};
// ---------- Tournoi (4 tours), progression mémorisée : pista.tour ----------
// T.r : tour en cours (0-3) ; T.res[i] : résultat gagné {s, lv} ; T.lost[i] : matchs perdus ; T.champ : tournois gagnés
const TOUR = 'pista.tour';
let T = null;
const M = { auto: false, lvs: new Set() };   // le match en cours : Auto touché ? vitesses jouées ?
try { T = JSON.parse(localStorage.getItem(TOUR)); } catch (e) {}
if (!T || typeof T.r !== 'number') T = { r: 0, res: [], lost: [0, 0, 0, 0], champ: 0, done: false };
if (qs.has('tour')) { T.r = Math.max(0, Math.min(3, +qs.get('tour') || 0)); T.skip = true; }   // raccourci de test : pas de badge pour ce tournoi
const saveT = () => { try { localStorage.setItem(TOUR, JSON.stringify(T)); } catch (e) {} };
E.setOpponent(T.r);
function oppLabels() {
  document.getElementById('opp').textContent = S.teams[1].short;
  document.getElementById('sub').textContent = E.OPPS[S.opp].round;
}
oppLabels();
// Bandeaux (jeu, changement de côté, punto de oro, balle de match) — durée en secondes réelles
const banEl = document.getElementById('banner'); let banT = 0;
E.UI.banner = (t, sub, d) => { banEl.querySelector('b').textContent = t; banEl.querySelector('span').textContent = sub || ''; banEl.classList.add('on'); banT = d || 1.8; };
// nouveau match (revancha, tour suivant, relancer) : on efface bandeaux et messages du match précédent
const relaunch0 = E.relaunch;
E.relaunch = () => { banT = 0; banEl.classList.remove('on'); toastT = 0; toastEl.classList.remove('on'); A.reset(); relaunch0(); M.auto = S.auto; M.lvs = new Set([S.levelId]); };
// Fin de match
const fin = document.getElementById('fin');
fin.addEventListener('pointerdown', e => e.stopPropagation());
E.UI.over = team => {
  if (team < 0) { fin.classList.remove('on'); return; }
  const m = S.match, w = m.won, last = T.r === 3;
  if (team === 0) { T.res[T.r] = { s: E.setLine(), lv: S.levelId, auto: S.auto, pure: !M.auto && !S.auto, lvs: [...M.lvs] }; if (last && !T.done) { T.done = true; T.champ++; } }
  else T.lost[T.r] = (T.lost[T.r] || 0) + 1;
  if (team === 0 && last) badges();
  saveT();
  A.over(team, team === 0 && last);
  document.getElementById('finT').textContent = team === 0 ? (last ? '¡Campeones!' : '¡Partido!') : 'Partido perdido';
  document.getElementById('finW').textContent = (team === 0 ? 'Valentin & Agathe ganan' : S.teams[1].short + ' ganan') + ' · ' + E.OPPS[S.opp].round;
  document.getElementById('finR').innerHTML = m.games[0] + ' – ' + m.games[1] + (m.tbScore ? ' <small>(' + m.tbScore[0] + '-' + m.tbScore[1] + ')</small>' : '');
  document.getElementById('finS').textContent = 'Puntos ganados ' + w[0] + ' – ' + w[1] + ' · ' + S.level.name;
  bFinR.textContent = team === 0 ? (last ? 'Cuadro' : 'Siguiente ronda') : 'Revancha';
  finWon = team === 0;
  fin.classList.add('on');
};
let finWon = false;
// ---------- Badges du site du mariage (même domaine) : pista.bdg = { id: heure } ----------
// un match « pur » : jamais en Auto, vitesse jamais baissée en cours de match ; T.skip (?tour=) et T.flaw (match relancé en cours) sont notés
function badges() {
  const R4 = [0, 1, 2, 3].map(i => T.res[i]), pure = r => r && (r.pure ?? !r.auto), lvs = r => r.lvs || [r.lv];
  if (T.skip || !pure(R4[3])) return;
  const ok = [];
  if (lvs(R4[3]).every(l => l === 'pro')) ok.push('nordistos');
  if (R4.every(pure)) {
    ok.push('campeon');
    if (!T.flaw && T.lost.every(n => !n) && R4.every(r => lvs(r).every(l => l !== 'tranquilo'))) ok.push('invicto');
  }
  let b = {}; try { b = JSON.parse(localStorage.getItem('pista.bdg')) || {}; } catch (e) {}
  const now = Date.now(); let neu = false;
  ok.forEach(id => { if (!b[id]) { b[id] = now; neu = true; } });
  if (!neu) return;
  try { localStorage.setItem('pista.bdg', JSON.stringify(b)); } catch (e) {}
  try { if (window.parent !== window) window.parent.postMessage({ pista: 'bdg' }, location.origin); } catch (e) {}
}
const bFinR = btn('bFinR', () => {
  fin.classList.remove('on');
  if (!finWon) return E.relaunch();
  if (T.r < 3) nextRound(); else openCuadro();
});
btn('bFinX', () => fin.classList.remove('on'));
// passage au tour suivant : nouveaux adversaires (moteur + modèles 3D), match neuf, tableau affiché
let swapping = false;
async function nextRound(r) {
  if (swapping) return; swapping = true;
  T.r = r === undefined ? Math.min(3, T.r + 1) : r; saveT();
  E.setOpponent(T.r); E.setLevel(S.levelId); oppLabels();
  if (R && R.swapOpponents) await R.swapOpponents();
  E.relaunch(); swapping = false;
  openCuadro();
}
// ---------- Tableau du tournoi ----------
const cuadro = document.getElementById('cuadro');
let resetArm = false;
cuadro.addEventListener('pointerdown', e => e.stopPropagation());
function openCuadro() {
  started = false;
  const champ = T.done && T.r === 3 && T.res[3];
  document.getElementById('cuT').textContent = champ ? '¡Campeones!' : 'Torneo de la Feria';
  document.getElementById('cuL').innerHTML = E.OPPS.map((o, i) => {
    const won = T.res[i] && (i < T.r || champ), now = i === T.r && !champ;
    const rs = won ? '✓ ' + T.res[i].s : now ? 'Ahora' : '';
    return `<li class="${won ? 'won' : now ? 'now' : 'next'}"><span class="rd">${o.round}</span>` +
      `<span class="op">${o.short}<small>${o.players.map(p => p.name).join(' · ')}</small></span><span class="rs">${rs}</span></li>`;
  }).join('');
  const lost = T.lost[T.r] || 0;
  document.getElementById('cuS').textContent = champ ? 'Valentin & Agathe, campeones de la Feria'
    : lost ? lost + (lost > 1 ? ' derrotas' : ' derrota') + ' en este partido · ¡otra vez!' : 'Ganad los 4 partidos para levantar la copa';
  bCuGo.textContent = champ ? 'Nuevo torneo' : '¡A jugar!';
  bCuReset.textContent = 'Reiniciar'; bCuReset.classList.remove('warn'); resetArm = false;
  bCuReset.style.visibility = champ || (T.r === 0 && !T.res[0]) ? 'hidden' : '';
  cuadro.classList.add('on');
}
function closeCuadro() { cuadro.classList.remove('on'); if (!menu.classList.contains('on') && !help.classList.contains('on')) started = true; }
function newTour() { T = { r: 0, res: [], lost: [0, 0, 0, 0], champ: T.champ, done: false }; saveT(); }
const bCuGo = btn('bCuGo', () => {
  if (T.done && T.r === 3 && T.res[3]) { newTour(); nextRound(0); return; }
  closeCuadro();
});
const bCuReset = btn('bCuReset', () => {   // deux touches pour confirmer (pas de boîte de dialogue)
  if (!resetArm) { resetArm = true; bCuReset.textContent = '¿Seguro?'; bCuReset.classList.add('warn'); return; }
  newTour(); nextRound(0);
});
btn('bTour', openCuadro);
const hintEl = document.getElementById('hint'), HINT0 = hintEl.textContent;
E.UI.hint = msg => { hintEl.textContent = msg || HINT0; hintEl.style.opacity = msg || S.pointNo < 4 ? '' : '0'; };

function btn(id, fn) { const el = document.getElementById(id);
  el.addEventListener('pointerdown', e => e.stopPropagation()); el.addEventListener('click', fn); return el; }
const bAuto = btn('bAuto', () => { S.auto = !S.auto; bAuto.classList.toggle('on', S.auto); if (S.auto) M.auto = true; });
const bCam = btn('bCam', () => {
  E.CAM.mode = E.CAM.mode === 'shoulder' ? 'classic' : 'shoulder';
  bCam.textContent = E.CAM.mode === 'shoulder' ? 'Vue large' : 'Vue épaule';
  R.applyCam();
});
btn('bReset', () => { if (S.pointNo > 0 && !S.match.over) { T.flaw = true; saveT(); } E.relaunch(); });   // abandon en cours de match : plus d'Invicto

// ---------- Niveau (vitesse de jeu), mémorisé ----------
const menu = document.getElementById('menu'), bLvl = document.getElementById('bLvl');
let started = false, saved = 'normal', cuadroPending = false;
try { saved = localStorage.getItem('pista.level') || 'normal'; } catch (e) {}
function pick(id) {
  E.setLevel(id); bLvl.textContent = S.level.name; if (S.pointNo > 0) M.lvs.add(id); else M.lvs = new Set([id]);
  try { localStorage.setItem('pista.level', S.levelId); } catch (e) {}
  for (const b of menu.querySelectorAll('[data-lv]')) b.classList.toggle('on', b.dataset.lv === S.levelId);
  menu.classList.remove('on'); started = true;
  if (!seenHelp && !qs.has('lv')) { cuadroPending = true; openHelp(); }
  else if (!qs.has('lv')) openCuadro();
}
for (const b of menu.querySelectorAll('[data-lv]')) {
  b.addEventListener('pointerdown', e => e.stopPropagation()); b.addEventListener('click', () => pick(b.dataset.lv));
  b.classList.toggle('on', b.dataset.lv === saved);
}
E.setLevel(saved); bLvl.textContent = S.level.name; M.lvs = new Set([S.levelId]);
btn('bLvl', () => { started = false; menu.classList.add('on'); });
// ---------- Aide (commandes) : bouton « ? », ouverte d'office au tout premier lancement ----------
const help = document.getElementById('help');
let seenHelp = false; try { seenHelp = !!localStorage.getItem('pista.help'); } catch (e) {}
function openHelp() { started = false; help.classList.add('on'); }
btn('bHelp', openHelp);
btn('bHelpOk', () => { help.classList.remove('on'); try { localStorage.setItem('pista.help', '1'); } catch (e) {} seenHelp = true;
  if (cuadroPending) { cuadroPending = false; openCuadro(); }
  else if (!menu.classList.contains('on') && !cuadro.classList.contains('on')) started = true; });
help.addEventListener('pointerdown', e => e.stopPropagation());
if (qs.has('lv')) pick(qs.get('lv')); else menu.classList.add('on');

// ---------- Traînée des doigts : trait blanc discret qui suit le pouce et s'efface en ~0,3 s ----------
// pouce gauche toujours ; pouce droit seulement avec ?trailR=1 (option à valider par Valentin)
const TRAIL_R = qs.has('trailR'), TRAIL_LIFE = 300;
const tcv = document.getElementById('trail'), tcx = tcv.getContext('2d'), TR = [];
let trailRAF = 0;
function trailSize() { const d = Math.min(2, devicePixelRatio || 1); tcv.width = innerWidth * d; tcv.height = innerHeight * d; tcx.setTransform(d, 0, 0, d, 0, 0); }
trailSize(); addEventListener('resize', trailSize);
function trailAdd(id, x, y, gold) {
  let t = TR.find(o => o.id === id && o.live);
  if (!t) { t = { id, live: true, gold, pts: [] }; TR.push(t); }
  t.pts.push({ x, y, t: performance.now() });
  if (!trailRAF) trailRAF = requestAnimationFrame(trailDraw);
}
function trailEnd(id) { const t = TR.find(o => o.id === id && o.live); if (t) t.live = false; }
function trailDraw() {
  const now = performance.now();
  tcx.clearRect(0, 0, innerWidth, innerHeight); tcx.lineCap = tcx.lineJoin = 'round'; tcx.shadowColor = 'rgba(10,20,40,.35)'; tcx.shadowBlur = 4;
  for (let k = TR.length - 1; k >= 0; k--) {
    const t = TR[k], P = t.pts;
    while (P.length && now - P[0].t > TRAIL_LIFE) P.shift();
    if (!P.length) { if (!t.live) TR.splice(k, 1); continue; }
    for (let i = 1; i < P.length; i++) {
      const a = 1 - (now - P[i].t) / TRAIL_LIFE;   // 1 = point le plus récent, 0 = effacé
      tcx.strokeStyle = t.gold ? `rgba(246,210,139,${0.8 * a})` : `rgba(255,255,255,${0.75 * a})`;
      tcx.lineWidth = 3 + 7 * a;
      tcx.beginPath(); tcx.moveTo(P[i - 1].x, P[i - 1].y); tcx.lineTo(P[i].x, P[i].y); tcx.stroke();
    }
  }
  trailRAF = TR.length ? requestAnimationFrame(trailDraw) : 0;
}
// ---------- Pouce gauche : joystick (apparaît où le pouce se pose) ----------
const joy = document.getElementById('joy'), knob = joy.querySelector('i'), JR = 46;
let js = null;
const isLeft = x => x < innerWidth * 0.45;
function joyMove(e) {
  let dx = e.clientX - js.x, dy = e.clientY - js.y; const d = Math.hypot(dx, dy);
  if (d > JR) { dx *= JR / d; dy *= JR / d; }
  knob.style.transform = `translate(${dx}px,${dy}px)`;
  E.stick(dx / JR, -dy / JR, true);       // haut de l'écran = vers le filet
}
// ---------- Pouce droit / gestes : toucher = frappe (au bon moment), glissé ↑ = globo, ↓ = smash (balle haute), ← → = direction / víbora ----------
const ring = document.getElementById('swipe');
let g = null;
cv.addEventListener('pointerdown', e => {
  e.preventDefault(); if (!started) return;
  if (isLeft(e.clientX) && !js && !(S.phase === 'serve' && S.serve && S.serve.server === S.pl)) {
    js = { id: e.pointerId, x: e.clientX, y: e.clientY };
    joy.style.left = e.clientX + 'px'; joy.style.top = e.clientY + 'px'; joy.classList.add('on'); joyMove(e); trailAdd(e.pointerId, e.clientX, e.clientY, false); return;
  }
  if (g) return;
  g = { id: e.pointerId, x: e.clientX, y: e.clientY, kind: null };
  ring.style.left = e.clientX + 'px'; ring.style.top = e.clientY + 'px'; ring.classList.add('on');
  if (TRAIL_R) trailAdd(e.pointerId, e.clientX, e.clientY, true);
  E.press(isLeft(0) ? clamp01((e.clientX / innerWidth - 0.45) / 0.55) : e.clientX / innerWidth);   // la zone de droite couvre toute la largeur de visée
});
function clamp01(v) { return Math.max(0, Math.min(1, v)); }
cv.addEventListener('pointermove', e => {
  if (js && js.id === e.pointerId) { trailAdd(e.pointerId, e.clientX, e.clientY, false); return joyMove(e); }
  if (!g || g.id !== e.pointerId) return;
  const dx = e.clientX - g.x, dy = e.clientY - g.y, th = Math.min(30, innerWidth * 0.07);
  if (g.kind) E.gesture(g.kind, dx / innerWidth);          // le glissé continue d'ajuster la direction
  else if (-dy > th && -dy > Math.abs(dx)) { g.kind = 'globo'; E.gesture('globo', dx / innerWidth); }
  else if (dy > th && dy > Math.abs(dx)) { g.kind = 'smash'; E.gesture('smash', dx / innerWidth); }
  else if (Math.abs(dx) > th) { g.kind = 'dir'; E.gesture('dir', dx / innerWidth); }
  ring.style.left = e.clientX + 'px'; ring.style.top = e.clientY + 'px';
  if (TRAIL_R) trailAdd(e.pointerId, e.clientX, e.clientY, true);
});
const up = e => {
  trailEnd(e.pointerId);
  if (js && js.id === e.pointerId) { js = null; joy.classList.remove('on'); knob.style.transform = ''; E.stick(0, 0, false); }
  if (g && g.id === e.pointerId) { g = null; ring.classList.remove('on'); }
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

// ---------- Rendu ----------
let R = null;
const fpsEl = qs.has('fps') ? document.getElementById('fps') : null;
if (fpsEl) fpsEl.style.display = 'block';
let fpsN = 0, fpsT = performance.now();

async function boot() {
  if (use2d) R = window.RENDER2D;
  else {
    try { const m = await import('./render3d.min.js?v=s6c'); R = m.default; }
    catch (err) { console.error(err); R = window.RENDER2D; }
  }
  await R.init(cv);
  E.camUpdate(-1); R.applyCam();
  document.body.classList.add('ready');
  /*__TEST_HOOK__*/
  requestAnimationFrame(frame);
}

// ---------- Boucle ----------
let last = performance.now(), acc = 0, lastCam = last;
const STEP = 1 / 120;
function frame(now) {
  acc += Math.min(0.1, (now - last) / 1000); last = now;
  const dtReal = (now - lastCam) / 1000;
  if (!started) acc = 0;
  while (acc >= STEP) { E.update(STEP); acc -= STEP; }   // temps réel : seule la balle est ralentie (E.ballScale)
  if (toastT > 0 && (toastT -= dtReal) <= 0) toastEl.classList.remove('on');
  if (banT > 0 && (banT -= dtReal * (started ? 1 : 0)) <= 0) banEl.classList.remove('on');
  E.camUpdate(dtReal);
  A.tick(dtReal, started);
  lastCam = now;
  R.frame(now, dtReal);
  if (fpsEl && ++fpsN === 30) { fpsEl.textContent = Math.round(30000 / (now - fpsT)) + ' i/s · ' + (R.info ? R.info() : ''); fpsN = 0; fpsT = now; }
  requestAnimationFrame(frame);
}
boot();
})();
