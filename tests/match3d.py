"""Captures d'un match 2 contre 2 (IA aux quatre places) sur une copie, 390×844 ×2.
usage : python3 tests/match3d.py [3d|2d] [dossier_sortie] [graine]"""
import shutil, os, sys, subprocess, time
from playwright.sync_api import sync_playwright
REN = sys.argv[1] if len(sys.argv) > 1 else '3d'
SRC = '/home/claude/pista'; T = '/home/claude/test_pista'; OUT = sys.argv[2] if len(sys.argv) > 2 else f'/home/claude/tests/match_{REN}'
SEED = int(sys.argv[3]) if len(sys.argv) > 3 else 5
shutil.rmtree(T, ignore_errors=True); shutil.copytree(SRC, T, ignore=shutil.ignore_patterns('.git', 'node_modules', 'tools', 'src'))
m = open(T + '/main.js').read()
m = m.replace('/*__TEST_HOOK__*/', "window.__pista={E,S,R,update:E.update,draw:()=>{E.camUpdate(-1);R.draw();},setCam:(c)=>{E.CAM.mode=c;R.applyCam();},P:(x,y,z)=>R.P(x,y,z),paused:false};")
m = m.replace("  acc += Math.min(0.1, (now - last) / 1000); last = now;", "  if (window.__pista && window.__pista.paused) { last = now; lastCam = now; requestAnimationFrame(frame); return; }\n  acc += Math.min(0.1, (now - last) / 1000); last = now;")
open(T + '/main.js', 'w').write(m)
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT): os.remove(os.path.join(OUT, f))
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8766'], cwd=T, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.7)
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
try:
  with sync_playwright() as p:
    br = p.chromium.launch(args=ARGS)
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, service_workers='block', has_touch=True, is_mobile=True)
    ctx.add_init_script("window.__PISTA_TEST=true")
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    pg.goto(f'http://localhost:8766/?r={REN}'); pg.wait_for_function('window.__pista', timeout=90000)
    pg.evaluate(f"()=>{{const P=window.__pista;P.paused=true;P.S.auto=true;P.E.seed({SEED});}}")
    def sim(sec): pg.evaluate(f"()=>{{const P=window.__pista;for(let i=0;i<{int(sec*120)};i++)P.update(1/120);}}")
    def shot(name): pg.evaluate("()=>window.__pista.draw()"); pg.screenshot(path=f'{OUT}/{name}.png')
    ST = "()=>{const S=window.__pista.S,b=S.ball;return {ph:S.phase,st:S.serve&&S.serve.stage,y:b.y,z:b.z,sw:S.players.map(p=>p.swing),shot:S.players.map(p=>p.shot),lt:S.lastTeam,tm:S.teams.map(t=>t.net)}}"
    want = ['serve_hold', 'serve_toss', 'rally_far', 'opp_over', 'our_hit', 'agathe_hit', 'both_net', 'deep_glass']
    taken = set()
    for i in range(9000):
      sim(1 / 30)
      st = pg.evaluate(ST); key = None
      if st['ph'] == 'serve' and st['st'] == 'hold' and 'serve_hold' not in taken: key = 'serve_hold'
      elif st['ph'] == 'serve' and st['st'] == 'toss' and st['sw'][[0,1,2,3][0]] is not None and max(st['sw']) > 0.05 and 'serve_toss' not in taken: key = 'serve_toss'
      elif st['ph'] == 'live' and st['y'] > 6 and st['z'] > 0.8 and 'rally_far' not in taken: key = 'rally_far'
      elif st['ph'] == 'live' and any(st['sw'][k] > 0.12 and st['shot'][k] == 'over' for k in (2, 3)) and 'opp_over' not in taken: key = 'opp_over'
      elif st['ph'] == 'live' and st['sw'][0] > 0.1 and 'our_hit' not in taken: key = 'our_hit'
      elif st['ph'] == 'live' and st['sw'][1] > 0.1 and 'agathe_hit' not in taken: key = 'agathe_hit'
      elif st['ph'] == 'live' and all(st['tm']) and 'both_net' not in taken: key = 'both_net'
      elif st['ph'] == 'live' and st['y'] < -9.3 and st['z'] > 0.5 and 'deep_glass' not in taken: key = 'deep_glass'
      if key: taken.add(key); shot(key)
      if len(taken) == len(want): break
    pg.evaluate("()=>window.__pista.setCam('classic')"); shot('vue_large'); pg.evaluate("()=>window.__pista.setCam('shoulder')")
    print('pris:', sorted(taken), 'score', pg.evaluate("()=>window.__pista.S.teams.map(t=>t.pts).join('-')"))
    if REN == '3d': print('info', pg.evaluate("()=>window.__pista.R.info()"))
    print('errors:', errs[:5])
    br.close()
finally: srv.terminate()
