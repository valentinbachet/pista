/* Padel en Sevilla — interface, entrées, boucle. Rendu : Three.js (défaut) ou ancien Canvas 2D (?r=2d). */
(() => {
'use strict';
const E = window.PISTA, S = E.S;
const qs = new URLSearchParams(location.search);
const use2d = qs.get('r') === '2d';
const cv = document.getElementById('c');

// ---------- Interface ----------
const toastEl = document.getElementById('toast'); let toastT = 0;
E.UI.toast = msg => { toastEl.textContent = msg; toastEl.classList.add('on'); toastT = 1.1; };
E.UI.hud = () => { document.getElementById('n').textContent = S.streak; document.getElementById('best').textContent = S.best; };

function btn(id, fn) { const el = document.getElementById(id);
  el.addEventListener('pointerdown', e => e.stopPropagation()); el.addEventListener('click', fn); return el; }
const bMode = btn('bMode', () => {
  E.setMode(S.mode === 'wall' ? 'feeder' : 'wall');
  bMode.textContent = S.mode === 'wall' ? 'Lanceur' : 'Mur';
  document.getElementById('sub').textContent = 'Entrenamiento · ' + (S.mode === 'wall' ? 'Pared' : 'Lanzadora');
});
const bAuto = btn('bAuto', () => { S.auto = !S.auto; bAuto.classList.toggle('on', S.auto); });
const bCam = btn('bCam', () => {
  E.CAM.mode = E.CAM.mode === 'shoulder' ? 'classic' : 'shoulder';
  bCam.textContent = E.CAM.mode === 'shoulder' ? 'Vue large' : 'Vue épaule';
  R.applyCam();
});
btn('bReset', () => E.relaunch());
cv.addEventListener('pointerdown', e => { e.preventDefault(); E.tap(e.clientX / innerWidth); });

// ---------- Rendu ----------
let R = null;
const fpsEl = qs.has('fps') ? document.getElementById('fps') : null;
if (fpsEl) fpsEl.style.display = 'block';
let fpsN = 0, fpsT = performance.now();

async function boot() {
  if (use2d) R = window.RENDER2D;
  else {
    try { const m = await import('./render3d.min.js'); R = m.default; }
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
  while (acc >= STEP) { E.update(STEP); acc -= STEP; }
  if (toastT > 0 && (toastT -= dtReal) <= 0) toastEl.classList.remove('on');
  E.camUpdate(dtReal);
  lastCam = now;
  R.frame(now, dtReal);
  if (fpsEl && ++fpsN === 30) { fpsEl.textContent = Math.round(30000 / (now - fpsT)) + ' i/s · ' + (R.info ? R.info() : ''); fpsN = 0; fpsT = now; }
  requestAnimationFrame(frame);
}
boot();
})();
