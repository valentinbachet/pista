"""Deux téléphones simulés par deux onglets du même navigateur (?net=local : appairage par BroadcastChannel, puis vrai lien WebRTC
entre les deux onglets, ou relais avec ?relay). Retard simulé ?lag= (ms, aller simple). Un « robot » tape au bon moment sur chaque
téléphone (d'après ce que CE téléphone affiche), pour mesurer la qualité des frappes de l'invité malgré le retard.
usage : python3 tests/capt_duo.py [dossier] [lag_ms] [juntos|cara] [secondes] [3d|2d] [relay]"""
import shutil, os, sys, subprocess, time, json, math
from playwright.sync_api import sync_playwright
SRC = '/home/claude/pista'; ROOT = '/home/claude/test_duo'; T = ROOT + '/pista'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/captures_duo'
LAG = int(sys.argv[2]) if len(sys.argv) > 2 else 0
MODE = sys.argv[3] if len(sys.argv) > 3 else 'juntos'
SECS = float(sys.argv[4]) if len(sys.argv) > 4 else 40
RMODE = sys.argv[5] if len(sys.argv) > 5 else '2d'   # 2d, 3d, h3d (hôte en 3D), g3d (invité en 3D)
R2D_H = RMODE in ('2d', 'g3d'); R2D_G = RMODE in ('2d', 'h3d')
RELAY = len(sys.argv) > 6 and sys.argv[6] == 'relay'
shutil.rmtree(ROOT, ignore_errors=True); os.makedirs(ROOT)
shutil.copytree(SRC, T, ignore=shutil.ignore_patterns('.git', 'node_modules', 'tools', 'src'))
if os.path.isdir('/home/claude/mariage'): os.symlink('/home/claude/mariage', ROOT + '/mariage')
m = open(T + '/main.js').read()
m = m.replace('/*__TEST_HOOK__*/', "window.__pista={E,S,R,D,draw:()=>{E.camUpdate(-1);R.draw();}};")
open(T + '/main.js', 'w').write(m)
if os.environ.get('DEBUGQ'):
  e = open(T + '/engine.js').read()
  e = e.replace("        p.swing = Math.max(p.swing, CONTACT[p.shot] * p.dur);", "        if (!ai) (window.__q = window.__q || []).push([p.name, +p.swing.toFixed(3), +(CONTACT[p.shot] * p.dur).toFixed(3), +zd.toFixed(2), p.shot, +q.toFixed(2), +(S.level.win / ballScale()).toFixed(3)]);\n        p.swing = Math.max(p.swing, CONTACT[p.shot] * p.dur);")
  open(T + '/engine.js', 'w').write(e)
  mm = open(T + '/main.js').read()
  mm = mm.replace("        case 'p': if (G) E.press(m.nx, G, Math.max(0, age)); break;", "        case 'p': if (G) { const tg = G.tgt; (window.__pr = window.__pr || []).push([+age.toFixed(3), S.des === G && tg ? +(tg.t - (S.t - G.tgtAt) + age).toFixed(3) : null, m.r]); E.press(m.nx, G, Math.max(0, age)); } break;")
  mm = mm.replace("D.L.send({ t: 'p', nx: +nx.toFixed(3) });", "D.L.send({ t: 'p', nx: +nx.toFixed(3), r: S.pl.tgt ? +(S.pl.tgt.t - (S.t - S.pl.tgtAt)).toFixed(3) : null });")
  open(T + '/main.js', 'w').write(mm)
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT): os.remove(os.path.join(OUT, f))
PORT = 8771
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.7)
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
        '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows']
# robot : touche quand la balle arrive (d'après l'affichage local), vise au hasard ; mesure l'état affiché toutes les 50 ms
BOT = """()=>{const P=window.__pista,E=P.E,S=P.S;window.__rec=[];let plan=null;
 setInterval(()=>{const pl=S.pl;
  if(S.phase==='serve'&&S.serve&&S.serve.server===pl&&S.serve.stage==='hold'&&!pl._sv){pl._sv=1;setTimeout(()=>{pl._sv=0;E.press(0.3+Math.random()*0.4);},300);}
  if(S.phase==='live'&&S.des===pl&&pl.tgt&&pl.swing<0){const dur=pl.tgt.type==='over'?0.4:0.32,rem=pl.tgt.t-(S.t-pl.tgtAt);
   if(rem<=0.6*dur+0.01){E.press(0.25+Math.random()*0.5);}}
 },8);
 setInterval(()=>{const b=S.ball;window.__rec.push([Date.now(),b.x,b.y,b.z,S.phase,S.pointNo,S.players.map(p=>[p.x,p.y])]);},50);}"""
def q(pg, js): return pg.evaluate("()=>{const P=window.__pista,S=P&&P.S,E=P&&P.E,D=P&&P.D;return (" + js + ")}")
try:
  with sync_playwright() as p:
    br = p.chromium.launch(args=ARGS)
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, service_workers='block', has_touch=True, is_mobile=True)
    errs = {'hote': [], 'invite': []}
    def page(tag):
      pg = ctx.new_page()
      pg.on('pageerror', lambda e: errs[tag].append(str(e))); pg.on('console', lambda m: (m.type == 'error' and errs[tag].append(m.text)) or (os.environ.get('NETLOG') and '[net]' in m.text and print(tag, round(time.time()-T0,2), m.text)))
      return pg
    T0 = time.time(); extra = ('&netlog' if os.environ.get('NETLOG') else '') + '&lag=%d' % LAG + ('&relay' if RELAY else '')
    A = page('hote')
    A.goto(f'http://localhost:{PORT}/pista/?net=local' + extra + ('&r=2d' if R2D_H else '')); A.wait_for_function('window.__pista', timeout=90000)
    A.evaluate("()=>{localStorage.removeItem('pista.netdb');localStorage.setItem('pista.help','1');}")
    A.click('#bDuo'); A.fill('#dName', 'Valentin'); A.click('#dLook [data-v=h]'); A.click('#bDCreate')
    A.wait_for_function("/^[A-Z0-9]{4}$/.test(document.getElementById('dCd').textContent.trim())", timeout=20000)
    code = A.inner_text('#dCd').strip(); print('code', code)
    A.wait_for_timeout(800); A.screenshot(path=f'{OUT}/1_hote_code.png')
    A.evaluate("()=>{localStorage.removeItem('pista.name');localStorage.removeItem('pista.look');}")   # deux téléphones : rien en commun
    B = page('invite')
    B.goto(f'http://localhost:{PORT}/pista/?net=local&duo={code}' + extra + ('&r=2d' if R2D_G else '')); B.wait_for_function('window.__pista', timeout=90000)
    B.evaluate("()=>{localStorage.setItem('pista.help','1');}")
    B.wait_for_timeout(300); B.screenshot(path=f'{OUT}/2_invite_prenom.png')
    B.fill('#dName', 'Lucía' if MODE == 'cara' else 'Tomás'); B.click('#dLook [data-v=%s]' % ('f' if MODE == 'cara' else 'h')); B.click('#bDJoin')
    B.wait_for_timeout(300); B.screenshot(path=f'{OUT}/3_invite_code.png')
    B.click('#bDEnter')
    t0 = time.time()
    try: A.wait_for_function("window.__pista.D.L&&(window.__pista.D.L.mode==='p2p'||window.__pista.D.L.mode==='relay')", timeout=60000)
    except Exception:
      print('ÉCHEC liaison · invité :', B.inner_text('#dJoinSt'), '· erreurs', errs); raise
    B.wait_for_function("document.getElementById('dSala').classList.contains('on')", timeout=120000)
    print('liaison', q(A, 'D.L.mode'), 'en %.1f s' % (time.time() - t0))
    if MODE == 'cara': A.click('#dMode [data-v=cara]')
    A.click('#dOpp [data-i="3"]'); A.click('#dLv [data-v=normal]')
    B.click('#dSide [data-v="%s"]' % os.environ.get('GSIDE', '1' if MODE == 'cara' else '-1'))   # l'invité choisit sa place
    A.wait_for_timeout(1200)
    A.screenshot(path=f'{OUT}/4_sala_hote.png'); B.screenshot(path=f'{OUT}/5_sala_invite.png')
    print('sala hôte', q(A, 'JSON.stringify(D.c)'))
    A.click('#bDGo')
    A.wait_for_function("window.__pista.D.ready", timeout=240000); B.wait_for_function("window.__pista.D.ready", timeout=240000)
    print('rôles hôte', q(A, "S.players.map(p=>p.name+(p.human?'*':'')+'/'+p.model+'/'+p.home).join(' ')"), '· moi', q(A, 'S.pl.name'))
    print('rôles invité', q(B, "S.players.map(p=>p.name+(p.human?'*':'')+'/'+p.model+'/'+p.home).join(' ')"), '· moi', q(B, 'S.pl.name'))
    A.evaluate(BOT); B.evaluate(BOT)
    shots = 0; t1 = time.time()
    while time.time() - t1 < SECS:
      A.wait_for_timeout(500)
      ph = q(B, 'S.phase')
      if shots < 3 and ph in ('live', 'serve') and time.time() - t1 > 6 + 12 * shots:
        A.screenshot(path=f'{OUT}/6_jeu_hote_{shots}.png'); B.screenshot(path=f'{OUT}/7_jeu_invite_{shots}.png'); shots += 1
    A.screenshot(path=f'{OUT}/8_fin_hote.png'); B.screenshot(path=f'{OUT}/9_fin_invite.png')
    if os.environ.get('SALA'):   # retour à la salle, changement de mode, nouveau match
      A.evaluate('()=>window.__pista.D.finX()')
      B.wait_for_function("document.getElementById('dSala').classList.contains('on')", timeout=20000)
      A.click('#dMode [data-v=%s]' % ('juntos' if MODE == 'cara' else 'cara')); A.wait_for_timeout(800); A.click('#bDGo')
      A.wait_for_function("window.__pista.D.ready&&window.__pista.S.phase!=='dead'", timeout=60000); B.wait_for_function("window.__pista.D.ready", timeout=60000)
      A.wait_for_timeout(12000)
      print('nouveau match :', q(A, "S.vs?'cara':'juntos'"), '· points hôte', q(A, 'S.pointNo'), q(A, 'S.match.games'), '· invité', q(B, 'S.pointNo'), q(B, 'S.match.games'), '· moi invité', q(B, "S.pl.name+' équipe '+S.pl.team"))
      A.screenshot(path=f'{OUT}/s1_nouveau_match_hote.png'); B.screenshot(path=f'{OUT}/s2_nouveau_match_invite.png')
    if os.environ.get('CUT'):   # coupure du lien en plein match, puis départ de l'invité
      pn0 = q(A, 'S.pointNo'); B.evaluate('()=>window.__pista.D.L.drop()'); t2 = time.time()
      A.wait_for_timeout(4500)
      A.screenshot(path=f'{OUT}/c1_coupure_hote.png'); B.screenshot(path=f'{OUT}/c2_coupure_invite.png')
      print('coupure : hôte en pause', q(A, "[...D.pz].join(',')"), '· carte', A.is_visible('#pause'), '· invité carte', B.is_visible('#pause'), B.inner_text('#pzT'))
      A.wait_for_function("!window.__pista.D.pz.has('lost')&&window.__pista.D.L.mode==='p2p'", timeout=60000)
      print('reprise après %.1f s · hôte', round(time.time() - t2, 1), q(A, 'D.L.mode'), '· invité', q(B, 'D.L.mode'), '· points avant/après', pn0, q(A, 'S.pointNo'))
      A.wait_for_timeout(15000)
      sa = q(A, "({pts:S.teams.map(t=>t.pts),g:S.match.games})"); sb = q(B, "({pts:S.teams.map(t=>t.pts),g:S.match.games})")
      print('après reprise : hôte', sa, '· invité', sb, '→', 'IDENTIQUES' if sa == sb else 'DIFFÉRENTS')
      B.close(); A.wait_for_timeout(4000)
      A.screenshot(path=f'{OUT}/c3_depart_invite.png')
      pn1 = q(A, 'S.pointNo'); A.wait_for_timeout(15000)
      print('départ : invité joué par l\'IA', q(A, 'D.G.auto'), '· carte pause', A.is_visible('#pause'), '· points', pn1, '→', q(A, 'S.pointNo'))
      B = A
    # ---- mesures ----
    gid = q(A, 'D.G.id'); gname = q(A, 'D.G.name'); hname = q(A, 'S.pl.name')
    ev = q(A, "S.events.filter(e=>e.k==='hit').map(e=>e.w)")
    def stats(name):
      qs_ = [float(w.split(':')[2]) for w in ev if w.split(':')[0] == name]
      return len(qs_), (sum(qs_) / len(qs_) if qs_ else 0)
    print('frappes hôte (%s) : %d, qualité moyenne %.2f' % ((hname,) + stats(hname)))
    print('frappes invité (%s) : %d, qualité moyenne %.2f' % ((gname,) + stats(gname)))
    sa = q(A, "({pts:S.teams.map(t=>t.pts),g:S.match.games,pn:S.pointNo})"); sb = q(B, "({pts:S.teams.map(t=>t.pts),g:S.match.games,pn:S.pointNo})")
    print('score hôte', sa['pts'], sa['g'], sa['pn'], '· invité', sb['pts'], sb['g'], sb['pn'], '→', 'IDENTIQUES' if (sa['pts'], sa['g']) == (sb['pts'], sb['g']) else 'DIFFÉRENTS')
    print('réseau', q(B, "D.L.mode+' rtt '+Math.round(D.L.rtt)+' ms'"))
    ra = A.evaluate('()=>window.__rec'); rb = B.evaluate('()=>window.__rec')
    # écart balle affichée chez l'invité / balle réelle chez l'hôte (même instant, interpolé), pendant l'échange
    def at(rec, t):
      for i in range(1, len(rec)):
        if rec[i][0] >= t:
          a, b = rec[i - 1], rec[i]; k = (t - a[0]) / max(1, b[0] - a[0])
          return [a[j] + (b[j] - a[j]) * k for j in (1, 2, 3)], a[4]
      return None, None
    errs_b = []
    for r in rb:
      if r[4] != 'live': continue
      h, ph = at(ra, r[0])
      if h and ph == 'live': errs_b.append(math.dist(h, r[1:4]))
    errs_b.sort()
    if errs_b: print('écart balle invité/hôte : médiane %.2f m · 90 %% < %.2f m · max %.2f m (%d mesures)' % (errs_b[len(errs_b) // 2], errs_b[int(len(errs_b) * 0.9)], errs_b[-1], len(errs_b)))
    json.dump({'a': ra, 'b': rb}, open(OUT + '/rec.json', 'w'))
    if os.environ.get('DEBUGQ'):
      Q = A.evaluate('()=>window.__q') or []
      PR = [r for r in (A.evaluate('()=>window.__pr') or []) if r[1] is not None and r[2] is not None]
      if PR: print('  appuis invité : âge moyen %.0f ms · reste vu par l\'invité %.0f ms · reste réel chez l\'hôte au même instant %.0f ms (%d appuis)' % (1000*sum(r[0] for r in PR)/len(PR), 1000*sum(r[2] for r in PR)/len(PR), 1000*sum(r[1] for r in PR)/len(PR), len(PR)))
      for who in (hname, gname):
        L_ = [r[1] - r[2] for r in Q if r[0] == who]; Z = [r[3] for r in Q if r[0] == who]; QQ = [r[5] for r in Q if r[0] == who]
        if L_: print('  %-9s %2d frappes · geste en retard de %+.0f ms en moyenne · distance %.2f m · qualité %.2f' % (who, len(L_), 1000 * sum(L_) / len(L_), sum(Z) / len(Z), sum(QQ) / len(QQ)))
    print('erreurs :', {k: v[:5] for k, v in errs.items()} if any(errs.values()) else 'aucune')
finally:
  srv.terminate()
