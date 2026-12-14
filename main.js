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
  if (D.on) return D.over(team);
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
  if (D.on) return D.finR();
  if (!finWon) return E.relaunch();
  if (T.r < 3) nextRound(); else openCuadro();
});
btn('bFinX', () => { fin.classList.remove('on'); if (D.on) D.finX(); });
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
const bAuto = btn('bAuto', () => { S.auto = !S.auto; bAuto.classList.toggle('on', S.auto); if (S.auto) M.auto = true;
  if (D.on && D.guest && D.L) D.L.send({ t: 'a', on: S.auto ? 1 : 0 }); });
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
function openHelp() { started = false; help.classList.add('on'); if (D.on) D.pause('help', true); }
btn('bHelp', openHelp);
btn('bHelpOk', () => { help.classList.remove('on'); try { localStorage.setItem('pista.help', '1'); } catch (e) {} seenHelp = true;
  if (D.on) { D.pause('help', false); if (D.playing) started = true; return; }
  if (cuadroPending) { cuadroPending = false; openCuadro(); }
  else if (!menu.classList.contains('on') && !cuadro.classList.contains('on')) started = true; });
help.addEventListener('pointerdown', e => e.stopPropagation());
if (qs.has('lv')) pick(qs.get('lv')); else if (!qs.has('duo')) menu.classList.add('on');

// ---------- Deux téléphones (net.js) ----------
// L'hôte fait tourner le jeu et envoie l'état ; l'invité envoie ses gestes et affiche. Voir net.js et engine.js (snapshot / mirror*).
const NETW = window.PISTA_NET, $ = id => document.getElementById(id);
const D = { on: false, host: false, guest: false, L: null, c: null, G: null, playing: false, ready: false, pz: new Set(), rpz: 0, rpr: '',
  sentS: 0, sentK: 0, k: null, lost: false, lossAuto: false, nextRe: 0, netT: 0, quitArm: false };
const duo = $('duo'), pauseEl = $('pause'), netq = $('netq');
duo.addEventListener('pointerdown', e => e.stopPropagation());
pauseEl.addEventListener('pointerdown', e => e.stopPropagation());
const lsGet = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
let myName = lsGet('pista.name', ''), myLook = lsGet('pista.look', 'h');
function dShow(id) { for (const sec of duo.querySelectorAll('section')) sec.classList.toggle('on', sec.id === id); duo.classList.add('on'); started = false; }
function dSt(id, msg, err) { const el = $(id); el.textContent = msg || ''; el.classList.toggle('err', !!err); }
function seg(id, val, fn) {   // groupe de boutons à choix unique ; fn absent : lecture seule
  const el = $(id); el._fn = fn; el.classList.toggle('ro', !fn);
  for (const b of el.querySelectorAll('button')) {
    b.classList.toggle('on', b.dataset.v === String(val));
    if (!b._f) { b._f = 1; b.addEventListener('click', () => el._fn && el._fn(b.dataset.v)); }
  }
}
// accueil : prénom et silhouette
function openDuo(join) {
  menu.classList.remove('on'); cuadro.classList.remove('on');
  $('dName').value = myName || (join ? '' : 'Valentin');
  seg('dLook', myLook, v => { myLook = v; seg('dLook', v); });
  dSt('dHomeSt', '');
  if (join) { dShow('dJoin'); $('dCodeIn').value = (qs.get('duo') || '').toUpperCase().slice(0, 4); dSt('dJoinSt', ''); if (!myName) dShow('dHome'); }
  else dShow('dHome');
  D.wantJoin = !!join;
}
function takeName(st) {
  const n = $('dName').value.trim().replace(/\s+/g, ' ');
  if (!n) { dSt(st, 'Écris ton prénom d’abord.', true); return false; }
  myName = n; lsSet('pista.name', n); lsSet('pista.look', myLook); return true;
}
btn('bDuo', () => openDuo(false));
btn('bDBack', () => { duo.classList.remove('on'); menu.classList.add('on'); });
btn('bDJoin', () => { if (!takeName('dHomeSt')) return; dShow('dJoin'); dSt('dJoinSt', ''); setTimeout(() => $('dCodeIn').focus(), 50); });
btn('bDJBack', () => dShow('dHome'));
$('dCodeIn').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); });
const netErr = e => /unknown/.test(e.message) ? 'Code inconnu : vérifie les 4 caractères.' : /full/.test(e.message) ? 'Cette partie a déjà deux joueurs.'
  : 'Connexion impossible. Vérifie le réseau et réessaie.';
// hôte : crée le code, attend l'invité
btn('bDCreate', async () => {
  if (!takeName('dHomeSt')) return;
  dSt('dHomeSt', 'Création de la partie…');
  D.on = true; D.host = true; D.guest = false;
  D.c = { mode: 'juntos', opp: Math.min(3, T.r), lv: S.levelId, h: { name: myName, look: myLook, side: -1 }, g: null };
  try {
    D.L = await NETW.host({ name: myName, look: myLook }, NETH);
    $('dCd').textContent = D.L.code; dSt('dCodeSt', 'Esperando a tu pareja…');
    dShow('dCode'); qr(D.L.code);
  } catch (e) { console.warn(e); D.on = false; dSt('dHomeSt', netErr(e), true); }
});
btn('bDCancel', () => quit());
// invité : tape le code
btn('bDEnter', async () => {
  if (!myName && !takeName('dJoinSt')) return;
  const code = $('dCodeIn').value.trim();
  if (code.length !== 4) return dSt('dJoinSt', 'Le code a 4 caractères.', true);
  dSt('dJoinSt', 'Connexion…');
  D.on = true; D.guest = true; D.host = false;
  try {
    D.L = await NETW.join(code, { name: myName, look: myLook }, NETH);
    dSt('dJoinSt', 'Connexion à ' + (D.L.peer && D.L.peer.name || 'l’autre téléphone') + '…');
  } catch (e) { console.warn(e); D.on = false; D.guest = false; dSt('dJoinSt', netErr(e), true); }
});
function qr(code) {   // QR code vers ?duo=CODE (générateur du site du mariage, même domaine)
  const el = $('dQr'); el.innerHTML = '';
  const url = location.origin + location.pathname + '?duo=' + code;
  const draw = () => { try { const q = qrcode(0, 'M'); q.addData(url); q.make(); el.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (e) { el.style.display = 'none'; } };
  if (window.qrcode) draw();
  else { const sc = document.createElement('script'); sc.src = '../mariage/qrcode.js'; sc.onload = draw; sc.onerror = () => { el.style.display = 'none'; }; document.head.appendChild(sc); }
}
// ---------- Salle d'attente ----------
const sideTxt = v => (+v < 0 ? 'Revés' : 'Drive');
function sala() {
  const c = D.c; if (!c) return;
  const mine = D.host ? c.h : c.g, other = D.host ? c.g : c.h;
  $('dPP').innerHTML = [c.h && `<span class="ok">${esc(c.h.name)} · anfitrión</span>`, c.g ? `<span class="ok">${esc(c.g.name)}</span>` : '<span>…</span>'].filter(Boolean).join('');
  seg('dMode', c.mode, D.host ? v => { const c = D.c; c.mode = v; if (v === 'juntos' && c.g && c.g.side === c.h.side) c.g.side = -c.h.side; push(); } : null);
  seg('dLv', c.lv, D.host ? v => { D.c.lv = v; push(); } : null);
  seg('dSide', mine ? mine.side : -1, v => {
    const c = D.c, me = D.host ? c.h : c.g; if (!me) return;
    me.side = +v; const o = D.host ? c.g : c.h;
    if (c.mode === 'juntos' && o && o.side === me.side) o.side = -me.side;
    if (D.host) push(); else { D.L.send({ t: 'me', side: me.side }); sala(); }
  });
  // sous chaque bouton : qui joue là (Juntos)
  for (const b of $('dSide').querySelectorAll('button')) {
    const v = +b.dataset.v, who = c.mode === 'juntos' ? [c.h, c.g].filter(x => x && x.side === v).map(x => x.name).join(' · ') : (mine && mine.side === v ? mine.name : '');
    b.querySelector('small').textContent = who;
  }
  $('dSideL').textContent = 'Posición de ' + (mine ? mine.name : '');
  $('dOppL').textContent = c.mode === 'juntos' ? 'Rival' : 'Pareja de ' + (c.g ? c.g.name : 'tu rival') + ' (su compañero IA)';
  $('dOpp').innerHTML = E.OPPS.map((o, i) => `<button class="opt${i === c.opp ? ' on' : ''}" data-i="${i}">${esc(o.short)}<small style="display:block;font-weight:500;font-size:10.5px;opacity:.7">${o.players.map(p => esc(p.name.split(' ')[0])).join(' · ')}</small></button>`).join('');
  for (const b of $('dOpp').querySelectorAll('button')) b.addEventListener('click', () => { if (!D.host) return; D.c.opp = +b.dataset.i; push(); });
  $('dOpp').classList.toggle('ro', !D.host);
  const ready = !!(c.g && D.L && (D.L.mode === 'p2p' || D.L.mode === 'relay'));
  $('bDGo').style.display = D.host ? '' : 'none'; $('bDGo').disabled = !ready;
  dSt('dSalaSt', D.host ? (ready ? '' : 'Connexion avec ' + (c.g ? c.g.name : 'l’invité') + '…') : 'Esperando a ' + c.h.name + '…');
  netLabel();
}
function push() { sala(); if (D.L) D.L.send({ t: 'lobby', c: D.c }); }
const esc = t => String(t).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
btn('bDGo', () => { if (!D.host || !D.c.g) return; D.L.send({ t: 'start', c: D.c }); begin(D.c); });
btn('bDLeave', () => quit());
function netLabel() {
  const L = D.L, m = L && L.mode, ms = L ? Math.round(L.rtt) : 0;
  const txt = m === 'p2p' ? 'Directo · ' + ms + ' ms' : m === 'relay' ? 'Relevo · ' + ms + ' ms' : m === 'lost' ? 'Conexión perdida' : 'Conexión…';
  $('dNet').textContent = txt;
  netq.querySelector('span').textContent = txt;
  netq.classList.toggle('mid', (m === 'p2p' || m === 'relay') && ms >= 70 && ms < 160);
  netq.classList.toggle('bad', !(m === 'p2p' || m === 'relay') || ms >= 160);
}
// ---------- Match ----------
function roles(c) {
  const hostMe = D.host;
  return { opp: c.opp, vs: c.mode === 'cara', humans: [
    { team: 0, home: c.h.side, name: c.h.name, look: c.h.look, local: hostMe },
    { team: c.mode === 'cara' ? 1 : 0, home: c.g.side, name: c.g.name, look: c.g.look, local: !hostMe }] };
}
async function begin(c, resume) {
  D.c = c; D.playing = true; D.ready = false; D.fresh = !resume;
  duo.classList.remove('on'); fin.classList.remove('on'); menu.classList.remove('on'); cuadro.classList.remove('on');
  document.body.classList.add('duo');
  E.setRoles(roles(c)); E.setLevel(c.lv); bLvl.textContent = S.level.name;
  S.mirror = D.guest;
  D.G = S.players.find(p => p.human && p !== S.pl);
  for (const t of [0, 1]) { rows[t].r.querySelector('.nm').textContent = S.teams[t].short; rows[t].r.classList.toggle('hi', t === S.pl.team); }
  document.getElementById('sub').textContent = c.mode === 'juntos' ? 'Juntos' : 'Cara a cara';
  for (const id of ['bLvl', 'bTour', 'bReset']) $(id).style.display = 'none';
  bQuit.style.display = ''; bAuto.classList.toggle('on', S.auto);
  if (D.host) E.NET.emit = ev => D.L && D.L.send({ t: 'e', ev });
  if (R && R.swapPlayers) await R.swapPlayers();
  E.camUpdate(-1); R.applyCam();
  if (resume) { Object.assign(S, { match: resume.m, pointNo: resume.pn, ep: resume.ep }); S.teams.forEach((t, i) => { t.pts = resume.tp[i]; }); E.UI.hud(); }
  if (D.guest) { D.L.send({ t: 'ready' }); D.ready = true; started = true; if (!seenHelp) openHelp(); }
  else if (D.gReady) go();
}
function go() {   // hôte : l'invité est prêt, on lance un match neuf (ou on reprend après une coupure)
  if (!D.playing || D.ready) return;
  D.ready = true; started = !help.classList.contains('on');
  if (D.fresh) { D.fresh = false; E.relaunch(); }
}
D.over = team => {   // fin de match, de mon point de vue
  const m = S.match, w = m.won, mine = team === S.pl.team;
  A.over(team, false);
  $('finT').textContent = mine ? '¡Partido!' : 'Partido perdido';
  $('finW').textContent = S.teams[team].short + ' ganan';
  $('finR').innerHTML = m.games[0] + ' – ' + m.games[1] + (m.tbScore ? ' <small>(' + m.tbScore[0] + '-' + m.tbScore[1] + ')</small>' : '');
  $('finS').textContent = 'Puntos ganados ' + w[0] + ' – ' + w[1] + ' · ' + S.level.name;
  $('bFinX').textContent = D.host ? 'Sala' : 'Cerrar';
  bFinR.textContent = D.host ? 'Revancha' : 'Salir';
  fin.classList.add('on');
};
D.finR = () => { if (D.host) E.relaunch(); else quit(); };
D.finX = () => { if (D.host) toSala(true); };
function toSala(tell) {
  D.playing = false; D.ready = false; D.gReady = false; started = false; fin.classList.remove('on');
  if (tell && D.L) D.L.send({ t: 'sala' });
  dShow('dSala'); sala();
}
// ---------- Pause et coupures ----------
D.pause = (why, on) => {   // pause demandée sur ce téléphone (aide ouverte)
  if (D.host) { if (on) D.pz.add('h' + why); else D.pz.delete('h' + why); }
  else if (D.L) D.L.send({ t: 'pz', why, on: on ? 1 : 0 });
};
D.frozen = () => D.host ? (!D.ready || D.pz.size > 0) : (!D.ready || !!D.rpz || D.lost);
function pauseCard(title, sub, goBtn) {
  if (!title) { pauseEl.classList.remove('on'); return; }
  $('pzT').textContent = title; $('pzS').textContent = sub || ''; $('bPzGo').style.display = goBtn ? '' : 'none'; pauseEl.classList.add('on');
}
btn('bPzX', () => quit());
btn('bPzGo', () => { if (D.host && D.G) { D.G.auto = true; D.lossAuto = true; D.pz.delete('lost'); } });
D.tick = now => {
  const L = D.L; if (!L) return;
  if (now - D.netT > 500) { D.netT = now; netLabel(); }
  const live = L.mode === 'p2p' || L.mode === 'relay', since = L.lastRx ? now - L.lastRx : 0;
  if (D.host) {
    if (D.playing && D.ready && live && now - D.sentS > (L.mode === 'p2p' ? 15 : 33)) {
      D.sentS = now;
      L.send({ t: 's', s: E.snapshot(), pz: D.frozen() || !started ? 1 : 0, pr: [...D.pz][0] || (!started ? 'hhelp' : '') }, true);
    }
    if (D.playing && D.ready && D.G && !D.lossAuto) {   // l'invité ne répond plus
      if (since > 3000 || !live) D.pz.add('lost'); else D.pz.delete('lost');
      if (D.pz.has('lost') && since > 30000) { D.G.auto = true; D.lossAuto = true; D.pz.delete('lost'); E.UI.toast(D.G.name + ' se ha ido · juega la IA'); }
    } else if (D.lossAuto && live && since < 1500 && D.leftFor !== true) { D.lossAuto = false; D.G.auto = !!D.gAuto; E.UI.toast('¡' + D.G.name + ' ha vuelto!'); }
    const g = D.G ? D.G.name : '';
    if (D.playing && D.pz.has('lost')) pauseCard('Esperando a ' + g + '…', 'Le jeu reprend dès qu’il revient. Au bout de 30 s, l’ordinateur joue à sa place.', true);
    else if (D.playing && D.pz.has('ghelp')) pauseCard('Pausa', g + ' lit les commandes.');
    else pauseCard('');
  } else {
    D.lost = D.playing && (since > 3000 || !live);
    if (D.lost && now > D.nextRe && since > 4000) { D.nextRe = now + 8000; L.reconnect(); }
    const h = D.c ? D.c.h.name : '';
    if (D.closed) pauseCard('Partida terminada', h + ' a quitté la partie.');
    else if (D.lost) pauseCard('Conexión perdida', 'Reconnexion à ' + h + '…');
    else if (D.playing && D.rpz && D.rpr === 'lost') pauseCard('');
    else if (D.playing && D.rpz && /help/.test(D.rpr) && !help.classList.contains('on')) pauseCard('Pausa', h + ' lit les commandes.');
    else pauseCard('');
    if (D.playing && D.ready && D.k && now - D.sentK > 33) { D.sentK = now; L.send({ t: 'k', x: +D.k.x.toFixed(3), y: +D.k.y.toFixed(3), on: D.k.on ? 1 : 0 }, D.k.on); if (!D.k.on) D.k = null; }
  }
};
// ---------- Messages ----------
const NETH = {
  state(st, info) {
    if (st === 'peer' && D.host) {   // l'invité arrive (ou revient)
      const prev = D.c.g;
      D.c.g = { name: info.name, look: info.look, side: prev && prev.name === info.name ? prev.side : (D.c.mode === 'juntos' ? -D.c.h.side : -1) };
      D.leftFor = false;
      if (!D.playing) { dShow('dSala'); sala(); }
      return;
    }
    if (st === 'p2p' || st === 'relay') {
      if (D.host) { if (D.playing) { D.L.send({ t: 'start', c: D.c, resume: { m: S.match, tp: S.teams.map(t => t.pts), pn: S.pointNo, ep: S.ep } }); } else push(); }
      if (!D.playing && duo.classList.contains('on') && D.guest) { dShow('dSala'); sala(); }
    }
    if (st === 'left') {
      if (D.host) { D.leftFor = true; if (D.playing && D.G) { D.G.auto = true; D.lossAuto = true; D.pz.delete('lost'); E.UI.toast(D.G.name + ' ha salido · juega la IA'); } else { D.c.g = null; dShow('dCode'); dSt('dCodeSt', 'Esperando a tu pareja…'); } }
      else { D.closed = true; if (!D.playing) { dShow('dJoin'); dSt('dJoinSt', 'L’autre téléphone a quitté la partie.', true); } }
    }
    if (st === 'closed' && D.guest) { D.closed = true; if (!D.playing) { dShow('dJoin'); dSt('dJoinSt', 'Cette partie est terminée.', true); } }
    if (duo.classList.contains('on') && $('dSala').classList.contains('on')) sala();
  },
  msg(m, age) {
    // le moteur est en retard sur l'horloge réelle de ce qui reste à simuler à la prochaine image : on retire cette avance de l'âge
    age -= Math.max(0, (performance.now() - last) / 1000 + acc);
    if (D.host) {
      const G = D.G;
      switch (m.t) {
        case 'me': if (D.c.g) { D.c.g.side = m.side; if (D.c.mode === 'juntos' && D.c.h.side === m.side) D.c.h.side = -m.side; push(); } break;
        case 'ready': D.gReady = true; if (D.playing) { D.ready = false; go(); } break;
        case 'pz': if (m.on) D.pz.add('g' + m.why); else D.pz.delete('g' + m.why); break;
        case 'k': if (G) E.stick(m.x, m.y, !!m.on, G); break;
        case 'p': if (G) E.press(m.nx, G, Math.max(0, age)); break;
        case 'g': if (G) E.gesture(m.kind, m.dx, G); break;
        case 'a': if (G) { D.gAuto = !!m.on; if (!D.lossAuto) G.auto = !!m.on; } break;
      }
    } else {
      switch (m.t) {
        case 'lobby': D.c = m.c; if (!D.playing) { dShow('dSala'); sala(); } break;
        case 'start': begin(m.c, m.resume); break;
        case 'sala': toSala(false); break;
        case 's': if (D.playing) { D.rpz = m.pz; D.rpr = m.pr || ''; E.applySnapshot(m.s, age); } break;
        case 'e':
          if (!D.playing) break;
          if (m.ev.e === 'relaunch') { E.relaunch(); S.ep = m.ev.ep; }
          else E.mirrorEvent(m.ev, age);
          break;
      }
    }
  }
};
// gestes de l'invité : joués tout de suite ici (animation), et envoyés à l'hôte qui décide
{
  const press0 = E.press, gesture0 = E.gesture, stick0 = E.stick;
  E.press = (nx, p, ago) => { press0(nx, p, ago); if (D.guest && D.playing && p === undefined && D.L) D.L.send({ t: 'p', nx: +nx.toFixed(3) }); };
  E.gesture = (kind, dx, p) => { gesture0(kind, dx, p); if (D.guest && D.playing && p === undefined && D.L) D.L.send({ t: 'g', kind, dx: +dx.toFixed(3) }); };
  E.stick = (x, y, on, p) => { stick0(x, y, on, p); if (D.guest && D.playing && p === undefined) { D.k = { x, y, on }; if (!on) D.sentK = 0; } };
}
// barre du bas à deux : Auto, caméra, Salir (deux touches pour confirmer)
const bQuit = document.createElement('button'); bQuit.id = 'bQuit'; bQuit.textContent = 'Salir'; bQuit.style.display = 'none';
document.getElementById('bar').appendChild(bQuit);
bQuit.addEventListener('pointerdown', e => e.stopPropagation());
bQuit.addEventListener('click', () => {
  if (!D.quitArm) { D.quitArm = true; bQuit.textContent = '¿Salir?'; bQuit.classList.add('on'); setTimeout(() => { D.quitArm = false; bQuit.textContent = 'Salir'; bQuit.classList.remove('on'); }, 2500); return; }
  quit();
});
async function quit() {   // on ferme la partie et on revient au jeu solo
  try { if (D.L) await D.L.close(); } catch (e) {}
  const u = new URL(location.href); u.searchParams.delete('duo'); u.searchParams.delete('code');
  location.replace(u.toString());
}
addEventListener('pagehide', () => { if (D.L) D.L.close(); });
if (qs.has('duo')) openDuo(true);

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
    try { const m = await import('./render3d.min.js?v=s6d'); R = m.default; }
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
  if (!started || (D.on && D.frozen())) acc = 0;
  while (acc >= STEP) { if (D.guest) E.mirrorUpdate(STEP); else E.update(STEP); acc -= STEP; }   // temps réel : seule la balle est ralentie (E.ballScale)
  if (D.on) D.tick(now);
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
