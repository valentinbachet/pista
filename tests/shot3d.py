"""Captures du rendu (3D par défaut, ?r=2d pour l'ancien) sur une copie, 390×844 ×2.
usage : python3 tests/shot3d.py [3d|2d] [dossier_sortie]"""
import shutil, os, sys, subprocess, time, base64
from playwright.sync_api import sync_playwright
REN = sys.argv[1] if len(sys.argv) > 1 else '3d'
SRC = '/home/claude/pista'; T = '/home/claude/test_pista'; OUT = sys.argv[2] if len(sys.argv) > 2 else f'/home/claude/tests/shots_{REN}'
shutil.rmtree(T, ignore_errors=True); shutil.copytree(SRC, T, ignore=shutil.ignore_patterns('.git', 'node_modules', 'tools', 'src'))
m = open(T + '/main.js').read()
m = m.replace('/*__TEST_HOOK__*/', "window.__pista={E,S,R,update:E.update,launch:E.launch,draw:()=>{E.camUpdate(-1);R.draw();},setCam:(c)=>{E.CAM.mode=c;R.applyCam();},P:(x,y,z)=>R.P(x,y,z),paused:false};")
m = m.replace("  acc += Math.min(0.1, (now - last) / 1000); last = now;", "  if (window.__pista && window.__pista.paused) { last = now; lastCam = now; requestAnimationFrame(frame); return; }\n  acc += Math.min(0.1, (now - last) / 1000); last = now;")
open(T + '/main.js', 'w').write(m)
os.makedirs(OUT, exist_ok=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8766'], cwd=T, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.7)
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
try:
  with sync_playwright() as p:
    br = p.chromium.launch(args=ARGS)
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, service_workers='block', has_touch=True, is_mobile=True)
    ctx.add_init_script("window.__PISTA_TEST=true")
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    pg.goto(f'http://localhost:8766/?r={REN}'); pg.wait_for_function('window.__pista', timeout=60000)
    pg.evaluate("()=>{window.__pista.paused=true;window.__pista.S.auto=true}")
    def sim(sec): pg.evaluate(f"()=>{{const P=window.__pista;for(let i=0;i<{int(sec*120)};i++)P.update(1/120);}}")
    def shot(name):
      pg.evaluate("()=>window.__pista.draw()"); pg.screenshot(path=f'{OUT}/{name}.png')
    # scènes : seed fixe → mêmes situations dans les deux rendus
    pg.evaluate("()=>{const S=window.__pista.S;S.mode='wall';S.phase='dead';S.deadT=0.05}")
    taken = set()
    for i in range(3000):
      sim(1 / 30)
      st = pg.evaluate("()=>{const S=window.__pista.S,b=S.ball;return {y:b.y,z:b.z,ph:S.phase,ag:S.afterGlass,sw:S.pl.swing}}")
      key = None
      if st['ph'] == 'incoming' and st['y'] < -9.5 and st['z'] > 0.4 and 'glass' not in taken: key = 'glass'
      elif st['ph'] == 'outgoing' and st['z'] > 1.5 and 'hit' not in taken: key = 'hit'
      elif st['sw'] > 0.1 and 'swing' not in taken: key = 'swing'
      if key: taken.add(key); shot('wall_' + key)
      if len(taken) == 3: break
    pg.evaluate("()=>window.__pista.setCam('classic')"); shot('wall_large'); pg.evaluate("()=>window.__pista.setCam('shoulder')")
    pg.evaluate("()=>{const S=window.__pista.S;S.mode='feeder';S.phase='dead';S.deadT=0.05;document.getElementById('sub').textContent='Entrenamiento · Lanzadora'}")
    taken = set()
    for i in range(4000):
      sim(1 / 30)
      st = pg.evaluate("()=>{const S=window.__pista.S,b=S.ball;return {y:b.y,z:b.z,ph:S.phase}}")
      key = None
      if st['ph'] == 'outgoing' and st['y'] > 8.5 and st['z'] > 0.5 and 'far' not in taken: key = 'far'
      elif st['ph'] == 'incoming' and 0 < st['y'] < 3 and 'feed' not in taken: key = 'feed'
      if key: taken.add(key); shot('feeder_' + key)
      if len(taken) == 2: break
    print('errors:', errs[:5])
    br.close()
finally: srv.terminate()
