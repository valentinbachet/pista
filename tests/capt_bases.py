"""Captures de l'étape 2 bis (menu, cercle d'anticipation, 3 coups hauts de Valentin, marques de rebond) sur une copie.
usage : python3 tests/capt2bis.py [dossier_sortie] [graine]"""
import shutil, os, sys, subprocess, time
from playwright.sync_api import sync_playwright
SRC = '/home/claude/pista'; T = '/home/claude/test_pista'; OUT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/captures_bases'
SEED = int(sys.argv[2]) if len(sys.argv) > 2 else 5
shutil.rmtree(T, ignore_errors=True); shutil.copytree(SRC, T, ignore=shutil.ignore_patterns('.git', 'node_modules', 'tools', 'src'))
m = open(T + '/main.js').read()
m = m.replace('/*__TEST_HOOK__*/', "window.__pista={E,S,R,update:E.update,draw:()=>{E.camUpdate(-1);R.draw();},P:(x,y,z)=>R.P(x,y,z),paused:false};")
m = m.replace("  acc += Math.min(0.1, (now - last) / 1000); last = now;", "  if (window.__pista && window.__pista.paused) { last = now; lastCam = now; requestAnimationFrame(frame); return; }\n  acc += Math.min(0.1, (now - last) / 1000); last = now;")
open(T + '/main.js', 'w').write(m)
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT): os.remove(os.path.join(OUT, f))
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8767'], cwd=T, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.7)
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
try:
  with sync_playwright() as p:
    br = p.chromium.launch(args=ARGS)
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, service_workers='block', has_touch=True, is_mobile=True)
    ctx.add_init_script("window.__PISTA_TEST=true")
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    pg.goto('http://localhost:8767/'); pg.wait_for_function('window.__pista', timeout=90000)
    pg.evaluate(f"()=>{{const P=window.__pista;P.paused=true;P.E.seed({SEED});P.draw();}}")
    pg.click('[data-lv=normal]'); pg.click('#bHelpOk')
    pg.evaluate("()=>{const P=window.__pista;P.paused=true;P.S.auto=true;}")
    def sim(sec): pg.evaluate(f"()=>{{const P=window.__pista;for(let i=0;i<{int(sec*120)};i++)P.update(1/120);}}")
    def shot(name): pg.evaluate("()=>window.__pista.draw()"); pg.screenshot(path=f'{OUT}/{name}.png')
    ST = "()=>{const S=window.__pista.S,v=S.pl;return {ph:S.phase,des:S.des===v,tt:v.tgt&&v.tgt.type,rem:v.tgt?v.tgt.t-(S.t-v.tgtAt):9,sw:v.swing,shot:v.shot,ovk:v.ovk,hit:v.swingHit,marks:S.marks.filter(k=>S.t-k.t<0.5).length,z:S.ball.z}}"
    ST = """()=>{const S=window.__pista.S,E=window.__pista.E;const ev=S.events.slice(-1)[0]||{};const tl=p=>E.toL(p,p.x,p.y)[1].toFixed(1);
      return {ph:S.phase,ev:ev.k+':'+ev.w,evt:ev.t,t:S.t,lt:S.lastTeam,ag:S.ag,by:S.ball.y,bz:S.ball.z,net:S.teams.map(t=>t.net),ly:S.players.map(tl),lh:S.lastHitter&&S.lastHitter.lastShot}}"""
    taken = {}; pend = []; seen = set()
    for i in range(30000):
      sim(1 / 60); st = pg.evaluate(ST)
      if st['ph'] != 'live': pend = []; continue
      k = (st['ev'], st['evt'])
      if k not in seen:
        seen.add(k)
        if st['ev'].startswith('lob:'):
          kind = st['ev'][4:]; tag = ('nous' if st['lt'] == 0 else 'eux') + '_globo_' + kind
          if tag not in taken: pend.append((st['t'] + 0.7, tag))
      if st['lt'] == 1 and st['lh'] in ('vibora', 'bandeja') and st['ag'] and st['by'] < -7.5 and 'defense_vitre_' + st['lh'] not in taken:
        pend.append((st['t'], 'defense_vitre_' + st['lh']))
      for (tt, tag) in list(pend):
        if st['t'] >= tt and tag not in taken:
          shot(tag); taken[tag] = (st['net'], st['ly']); pend.remove((tt, tag))
      if len(taken) >= 6 or i > 26000: break
    for k, v in sorted(taken.items()): print(k, 'filet(nous,eux)=', v[0], 'profondeur joueurs V/A/I/N=', v[1])
    print('errors:', errs[:5])
    br.close()
finally: srv.terminate()
