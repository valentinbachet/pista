// Matchs simulés : node tests/sim.js [points] [sigma_s] — joueur simulé qui appuie avec une erreur de timing gaussienne
// (sigma en secondes RÉELLES ; RT() = secondes de simulation par seconde réelle : 1 depuis que seule la balle ralentit) et choisit un geste au hasard sur les balles hautes.
global.window = {};
const path = require('path');
delete require.cache[require.resolve(path.join(__dirname, '../engine.js'))];
const NPTS = +process.argv[2] || 300, SIG = +(process.argv[3] || 0.12);

function run(level, seedV) {
  delete require.cache[require.resolve(path.join(__dirname, '../engine.js'))];
  require(path.join(__dirname, '../engine.js'));
  const E = window.PISTA, S = E.S, RT = () => (E.ballScale ? 1 : S.level.f); E.seed(seedV); if (process.env.OPP) E.setOpponent(+process.env.OPP); E.setLevel(level);
  let r = 12345 + seedV; const rnd = () => ((r = (r * 1103515245 + 12345) >>> 0) / 4294967296);
  const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return (u - 3) * Math.SQRT2; };
  const pl = S.pl, ST = 1 / 120;
  let plan = null, hits = { human: 0, over: 0 }, kinds = {}, rallies = [], lastPts = 0;
  const M = { flips: 0, pts: 0, win: { 0: { net: 0, back: 0 }, 1: { net: 0, back: 0 } }, vol: 0, volBad: 0, volBadWhy: {}, lob: { passe: 0, court: 0 }, overlap: 0, steps: 0, shots: { 0: {}, 1: {} } };
  let netPrev = [S.teams[0].net, S.teams[1].net], snap = null, oppHitY = {};
  const why = {}, glass = { n: 0, ok: 0, key: '', open: false, dt: [], wy: [] }, CLx = 10;
  let base = 0, tot = [0, 0], matches = [0, 0], tbs = 0;
  while (base + S.pointNo < NPTS) {
    if (S.phase === 'over') {   // match fini : on cumule et on relance
      base += S.pointNo; tot[0] += S.teams[0].pts; tot[1] += S.teams[1].pts; matches[S.match.winner]++; if (S.match.tbScore) tbs++;
      E.relaunch(); lastPts = 0;
    }
    // service : on lance dès que possible
    if (S.phase === 'serve' && S.serve.server === pl && S.serve.stage === 'hold') E.press(0.3 + rnd() * 0.4);
    // échange : on vise le bon moment avec une erreur de timing
    if (S.phase === 'live' && S.des === pl && pl.tgt && pl.swing < 0) {
      const shot = pl.tgt.type === 'over' ? 'over' : 'fh', dur = shot === 'over' ? 0.4 : 0.32;
      if (!plan || plan.tgtAt !== pl.tgtAt && Math.abs(plan.t - pl.tgt.t) > 0.3) {
        plan = { tgtAt: pl.tgtAt, t: pl.tgt.t, err: gauss() * SIG * RT(), g: rnd() };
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
        if (S.t - pl._seenT > 0.25 * RT() && d > 0.12) E.stick(dx / Math.max(d, 0.6), dy / Math.max(d, 0.6), true); else E.stick(0, 0, false);
      } else E.stick(0, 0, false);
    }
    // balles de vitre pour Valentin : récupérées ou non
    if (S.phase === 'live' && S.ag && S.des === pl && S.lastTeam === 1 && glass.key !== S.pointNo + ':' + S.rally) { glass.key = S.pointNo + ':' + S.rally; glass.n++; glass.open = true; glass.t0 = S.t; }
    // instantané avant le pas : état des équipes, positions, rebond prévu
    if (S.phase === 'live') {
      const bq = E.PATH.find(q => q.nb >= 1);
      snap = { nb: S.nb, net: [S.teams[0].net, S.teams[1].net], ly: S.players.map(p => E.toL(p, p.x, p.y)[1]), bounce: bq ? Math.abs(bq.y) : 10, shot: S.players.map(p => p.shot) };
      const a = S.players[0], b = S.players[1];
      if (Math.hypot(a.x - b.x, a.y - b.y) < 0.9) M.overlap++;
      M.steps++;
    }
    const before = S.events.length;
    E.update(ST);
    if (S.phase === 'live') { for (const t of [0, 1]) if (S.teams[t].net !== netPrev[t]) M.flips++; }
    netPrev = [S.teams[0].net, S.teams[1].net];
    for (const ev of S.events.slice(Math.max(0, before - 1))) {
      if (ev._seen) continue; ev._seen = true;
      if (ev.k === 'lob') M.lob[ev.w]++;
      if (ev.k === 'hit' && snap) {
        const [n, t] = ev.w.split(':'), p = S.players.find(o => o.name === n), i = S.players.indexOf(p);
        M.shots[p.team][t] = (M.shots[p.team][t] || 0) + 1;
        if (snap.nb === 0 && snap.shot[i] !== 'over' && S.rally > 2) {          // volée (hors retour de service)
          M.vol++;
          const bad = !snap.net[p.team] ? 'paire au fond' : snap.ly[i] < -5.6 ? 'trop loin du filet' : (snap.bounce > 7 && oppHitY[i] !== undefined && oppHitY[i] < -6.5) ? 'monté sur balle profonde' : '';
          if (bad) { M.volBad++; const kk = bad + ' ' + n + (S.players[0].manual ? ' (joystick)' : ''); M.volBadWhy[kk] = (M.volBadWhy[kk] || 0) + 1; }
        }
        S.players.forEach((o, j) => { if (o.team !== p.team) oppHitY[j] = E.toL(o, o.x, o.y)[1]; });
      }
      if (ev.k === 'hit') { const [n, t] = ev.w.split(':'); if (n === 'Valentin') { if (glass.open) { glass.ok++; glass.open = false; glass.dt.push((S.t - glass.t0) / RT()); glass.wy.push(CLx + pl.y); } hits.human++; kinds[t] = (kinds[t] || 0) + 1; if (['bandeja', 'vibora', 'smash'].includes(t)) hits.over++; } }
      if (ev.k === 'point' && snap) { const tm = +ev.w[0]; M.win[tm][snap.net[tm] ? 'net' : 'back']++; M.pts++; }
      if (ev.k === 'point') { const [tm, ...w] = ev.w.split(' '); why[tm + ' ' + w.join(' ')] = (why[tm + ' ' + w.join(' ')] || 0) + 1; }
    }
    if (S.phase !== 'live') glass.open = false;
    if (S.lastPoint && S.teams[0].pts + S.teams[1].pts !== lastPts) { lastPts = S.teams[0].pts + S.teams[1].pts; rallies.push(S.lastPoint.rally); }
  }
  tot[0] += S.teams[0].pts; tot[1] += S.teams[1].pts;
  const won = tot[0] / (tot[0] + tot[1]);
  const avg = rallies.reduce((a, b) => a + b, 0) / rallies.length;
  return { level, won, avg, hits, kinds, why, glass, M, matches, tbs };
}
for (const lv of ['tranquilo', 'normal', 'pro']) {
  const R = run(lv, 7);
  console.log(`${lv.padEnd(9)} matchs ${R.matches[0]}-${R.matches[1]} (dont ${R.tbs} tie-breaks) · points gagnés ${(R.won * 100).toFixed(0)} %  · échange moyen ${R.avg.toFixed(1)} frappes · frappes Valentin ${R.hits.human} dont coups hauts ${(R.hits.over / R.hits.human * 100).toFixed(0)} %`);
  console.log(`   balles de vitre récupérées : ${R.glass.ok}/${R.glass.n} (${(R.glass.ok / R.glass.n * 100).toFixed(0)} %) · temps vitre→frappe ${(R.glass.dt.reduce((a, b) => a + b, 0) / R.glass.dt.length).toFixed(2)} s réelles · frappe à ${(R.glass.wy.reduce((a, b) => a + b, 0) / R.glass.wy.length).toFixed(2)} m de la vitre`);
  const top = Object.entries(R.why).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k.startsWith('0') ? 'nous' : 'eux'}:${k.slice(2)}=${v}`).join(' · ');
  console.log('   fins de point :', top);
  const m = R.M, pc = (a, b) => (a / Math.max(1, b) * 100).toFixed(0) + ' %';
  console.log(`   points gagnés — nous : filet ${m.win[0].net} / fond ${m.win[0].back} · eux : filet ${m.win[1].net} / fond ${m.win[1].back}`);
  console.log(`   changements de position : ${(m.flips / m.pts).toFixed(2)} par point · globos ${m.lob.passe} passés / ${m.lob.court} courts · Valentin/Agathe à < 0,9 m : ${pc(m.overlap, m.steps)} du temps`);
  console.log(`   volées ${m.vol} dont impossibles ${m.volBad}`, JSON.stringify(m.volBadWhy));
  const fmt = o => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + v).join(', ');
  console.log('   coups eux :', fmt(m.shots[1]), '| Agathe+Valentin :', fmt(m.shots[0]));
}
