"""Captures de l'étape 4 (tournoi : tableau, 4 adversaires, passage au tour suivant, défaite, titre) sur une copie.
usage : python3 tests/capt_tour.py [dossier_sortie] [graine]"""
import shutil, os, sys, subprocess, time
from playwright.sync_api import sync_playwright
SRC = '/home/claude/pista'; T = '/home/claude/test_pista'; OUT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/captures_tour'
SEED = int(sys.argv[2]) if len(sys.argv) > 2 else 5
shutil.rmtree(T, ignore_errors=True); shutil.copytree(SRC, T, ignore=shutil.ignore_patterns('.git', 'node_modules', 'tools', 'src'))
m = open(T + '/main.js').read()
m = m.replace('/*__TEST_HOOK__*/', "window.__pista={E,S,R,update:E.update,draw:()=>{E.camUpdate(-1);R.draw();},P:(x,y,z)=>R.P(x,y,z),paused:false};")
m = m.replace("  acc += Math.min(0.1, (now - last) / 1000); last = now;", "  if (window.__pista && window.__pista.paused) { last = now; lastCam = now; requestAnimationFrame(frame); return; }\n  acc += Math.min(0.1, (now - last) / 1000); last = now;")
open(T + '/main.js', 'w').write(m)
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT): os.remove(os.path.join(OUT, f))
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8769'], cwd=T, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.7)
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
EXE = os.environ.get('CHROME')
try:
  with sync_playwright() as p:
    br = p.chromium.launch(args=ARGS, executable_path=EXE) if EXE else p.chromium.launch(args=ARGS)
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, service_workers='block', has_touch=True, is_mobile=True)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    pg.goto('http://localhost:8769/?lv=normal'); pg.wait_for_function('window.__pista', timeout=90000)
    pg.evaluate(f"()=>{{const P=window.__pista;P.paused=true;P.E.seed({SEED});P.S.auto=true;}}")
    if pg.is_visible('#bHelpOk'): pg.click('#bHelpOk')
    pg.evaluate("()=>{window.__pista.paused=true;}")
    def sim(sec): pg.evaluate(f"()=>{{const P=window.__pista;for(let i=0;i<{int(sec*120)};i++)P.update(1/120);}}")
    def shot(name): pg.evaluate("()=>window.__pista.draw()"); pg.wait_for_timeout(350); pg.screenshot(path=f'{OUT}/{name}.png')
    def state(js): pg.evaluate("()=>{const P=window.__pista,S=P.S,E=P.E;" + js + "}")
    def until(cond, maxs=120):   # simule jusqu'à la condition (JS sur S)
      for _ in range(int(maxs * 10)):
        sim(0.1)
        if pg.evaluate("()=>{const S=window.__pista.S;return !!(" + cond + ")}"): return True
      return False
    def win(team):   # force la fin du match pour l'équipe donnée
      g = '[3,0]' if team == 0 else '[0,3]'; pt = '[3,0]' if team == 0 else '[0,3]'
      state(f"Object.assign(S.match,{{games:{g},gameNo:3,tb:false,pts:{pt}}});S.match.order=null;S.phase='dead';S.deadT=0.01;S.serve=null;")
      for _ in range(6):
        if until("S.phase==='over'", 60): break
        state(f"if(S.phase!=='over'){{S.match.pts={pt};}}")
      sim(2.5)
    def oppshot(name):   # service en cours, puis gros plan sur la paire adverse
      until("S.phase==='serve'&&S.serve.stage==='hold'"); shot(name)
      pg.screenshot(path=f'{OUT}/{name}_zoom.png', clip={'x': 60, 'y': 150, 'width': 270, 'height': 200})
    pg.click('#bTour'); pg.wait_for_timeout(300); shot('0_cuadro_ronda1'); pg.click('#bCuGo')
    oppshot('1_vs_abuelos')
    win(1); shot('1b_derrota_revancha'); pg.click('#bFinR'); pg.click('#bTour'); pg.wait_for_timeout(200); shot('1c_cuadro_tras_derrota'); pg.click('#bCuGo')
    names = ['2_vs_trianeras', '3_vs_rayos', '4_vs_bretones']
    for i, n in enumerate(names):
      win(0); shot(f'{i+1}d_victoria'); pg.click('#bFinR')
      pg.wait_for_function("document.getElementById('cuadro').classList.contains('on')", timeout=60000); pg.wait_for_timeout(300)
      shot(f'{i+2}a_cuadro'); pg.click('#bCuGo'); oppshot(n)
    win(0); shot('5_campeones'); pg.click('#bFinR'); pg.wait_for_timeout(300); shot('6_cuadro_campeones')
    print('tour', pg.evaluate("()=>localStorage.getItem('pista.tour')"))
    print('erreurs :', errs or 'aucune')
finally:
  srv.terminate()
