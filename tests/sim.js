// Matchs simulés : node tests/sim.js [points] [sigma_s] — joueur simulé qui appuie avec une erreur de timing gaussienne
// (sigma en secondes RÉELLES : à Tranquilo, une seconde réelle = 0,6 s de jeu) et choisit un geste au hasard sur les balles hautes.
global.window = {};
const path = require('path');
delete require.cache[require.resolve(path.join(__dirname, '../engine.js'))];
const NPTS = +process.argv[2] || 300, SIG = +(process.argv[3] || 0.12);

function run(level, seedV) {
  delete require.cache[require.resolve(path.join(__dirname, '../engine.js'))];
  require(path.join(__dirname, '../engine.js'));
  const E = window.PISTA, S = E.S; E.seed(seedV); E.setLevel(level);
  let r = 12345 + seedV; const rnd = () => ((r = (r * 1103515245 + 12345) >>> 0) / 4294967296);
  const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return (u - 3) * Math.SQRT2; };
  const pl = S.pl, ST = 1 / 120;
  let plan = null, hits = { human: 0, over: 0 }, kinds = {}, rallies = [], lastPts = 0;
  const why = {}, glass = { n: 0, ok: 0, key: '', open: false, dt: [], wy: [] }, CLx = 10;
  while (S.pointNo < NPTS) {
    // service : on lance dès que possible
    if (S.phase === 'serve' && S.serve.server === pl && S.serve.stage === 'hold') E.press(0.3 + rnd() * 0.4);
    // échange : on vise le bon moment avec une erreur de timing
    if (S.phase === 'live' && S.des === pl && pl.tgt && pl.swing < 0) {
      const shot = pl.tgt.type === 'over' ? 'over' : 'fh', dur = shot === 'over' ? 0.4 : 0.32;
      if (!plan || plan.tgtAt !== pl.tgtAt && Math.abs(plan.t - pl.tgt.t) > 0.3) {
        plan = { tgtAt: pl.tgtAt, t: pl.tgt.t, err: gauss() * SIG * S.level.f, g: rnd() };
      }
      const rem = pl.tgt.t - (S.t - pl.tgtAt);
      if (rem <= 0.6 * dur + plan.err) {
        E.press(0.2 + rnd() * 0.6);
        if (shot === 'over') {
          const g = plan.g; // 40 % bandeja, 25 % víbora, 25 % smash, 10 % globo
          if (g < 0.25) E.gesture('dir', (rnd() < 0.5 ? -1 : 1) * 0.2); else if (g < 0.5) E.gesture('smash', 0); else if (g < 0.6) E.gesture('globo', 0);
        }
        plan = null;
      }
    }
    // joystick simulé : vers le point de frappe, avec 0,25 s de retard de réaction (si STICK=1)
    if (process.env.STICK === '1' && S.phase === 'live') {
      if (S.des === pl && pl.tgt && S.t - pl.tgtAt > -1) {
        if (pl._tg !== S.rally + ':' + S.pointNo) { pl._tg = S.rally + ':' + S.pointNo; pl._seenT = S.t; }
        const dx = pl.tgt.x - pl.x, dy = pl.tgt.y - pl.y, d = Math.hypot(dx, dy);
        if (S.t - pl._seenT > 0.25 * S.level.f && d > 0.12) E.stick(dx / Math.max(d, 0.6), dy / Math.max(d, 0.6), true); else E.stick(0, 0, false);
      } else E.stick(0, 0, false);
    }
    // balles de vitre pour Valentin : récupérées ou non
    if (S.phase === 'live' && S.ag && S.des === pl && S.lastTeam === 1 && glass.key !== S.pointNo + ':' + S.rally) { glass.key = S.pointNo + ':' + S.rally; glass.n++; glass.open = true; glass.t0 = S.t; }
    const before = S.events.length;
    E.update(ST);
    for (const ev of S.events.slice(Math.max(0, before - 1))) {
      if (ev._seen) continue; ev._seen = true;
      if (ev.k === 'hit') { const [n, t] = ev.w.split(':'); if (n === 'Valentin') { if (glass.open) { glass.ok++; glass.open = false; glass.dt.push((S.t - glass.t0) / S.level.f); glass.wy.push(CLx + pl.y); } hits.human++; kinds[t] = (kinds[t] || 0) + 1; if (['bandeja', 'vibora', 'smash'].includes(t)) hits.over++; } }
      if (ev.k === 'point') { const [tm, ...w] = ev.w.split(' '); why[tm + ' ' + w.join(' ')] = (why[tm + ' ' + w.join(' ')] || 0) + 1; }
    }
    if (S.phase !== 'live') glass.open = false;
    if (S.lastPoint && S.teams[0].pts + S.teams[1].pts !== lastPts) { lastPts = S.teams[0].pts + S.teams[1].pts; rallies.push(S.lastPoint.rally); }
  }
  const won = S.teams[0].pts / (S.teams[0].pts + S.teams[1].pts);
  const avg = rallies.reduce((a, b) => a + b, 0) / rallies.length;
  return { level, won, avg, hits, kinds, why, glass };
}
for (const lv of ['tranquilo', 'normal', 'pro']) {
  const R = run(lv, 7);
  console.log(`${lv.padEnd(9)} points gagnés ${(R.won * 100).toFixed(0)} %  · échange moyen ${R.avg.toFixed(1)} frappes · frappes Valentin ${R.hits.human} dont coups hauts ${(R.hits.over / R.hits.human * 100).toFixed(0)} %`);
  console.log(`   balles de vitre récupérées : ${R.glass.ok}/${R.glass.n} (${(R.glass.ok / R.glass.n * 100).toFixed(0)} %) · temps vitre→frappe ${(R.glass.dt.reduce((a, b) => a + b, 0) / R.glass.dt.length).toFixed(2)} s réelles · frappe à ${(R.glass.wy.reduce((a, b) => a + b, 0) / R.glass.wy.length).toFixed(2)} m de la vitre`);
  const top = Object.entries(R.why).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k.startsWith('0') ? 'nous' : 'eux'}:${k.slice(2)}=${v}`).join(' · ');
  console.log('   fins de point :', top);
}
