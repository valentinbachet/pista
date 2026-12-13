"""Captures de l'étape 3 (score type TV, punto de oro, changement de côté, tie-break, fin de match) sur une copie.
usage : python3 tests/capt_score.py [dossier_sortie] [graine]"""
import shutil, os, sys, subprocess, time
from playwright.sync_api import sync_playwright
SRC = '/home/claude/pista'; T = '/home/claude/test_pista'; OUT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/captures_score'
SEED = int(sys.argv[2]) if len(sys.argv) > 2 else 5
shutil.rmtree(T, ignore_errors=True); shutil.copytree(SRC, T, ignore=shutil.ignore_patterns('.git', 'node_modules', 'tools', 'src'))
m = open(T + '/main.js').read()
m = m.replace('/*__TEST_HOOK__*/', "window.__pista={E,S,R,update:E.update,draw:()=>{E.camUpdate(-1);R.draw();},P:(x,y,z)=>R.P(x,y,z),paused:false};")
m = m.replace("  acc += Math.min(0.1, (now - last) / 1000); last = now;", "  if (window.__pista && window.__pista.paused) { last = now; lastCam = now; requestAnimationFrame(frame); return; }\n  acc += Math.min(0.1, (now - last) / 1000); last = now;")
open(T + '/main.js', 'w').write(m)
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT): os.remove(os.path.join(OUT, f))
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8768'], cwd=T, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.7)
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
EXE = os.environ.get('CHROME')
try:
  with sync_playwright() as p:
    br = p.chromium.launch(args=ARGS, executable_path=EXE) if EXE else p.chromium.launch(args=ARGS)
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, service_workers='block', has_touch=True, is_mobile=True)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    pg.goto('http://localhost:8768/?lv=normal'); pg.wait_for_function('window.__pista', timeout=90000)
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
    # 1. premier service du match : Valentin sert, tableau 0-0
    until("S.phase==='serve'&&S.serve.stage==='hold'"); shot('1_debut_service_valentin')
    # 2. milieu de set : 1-0, 30-15, Iker au service
    state("Object.assign(S.match,{games:[1,0],gameNo:1,pts:[0,0]});S.phase='dead';S.deadT=0.01;S.serve=null;")
    until("S.phase==='serve'"); state("S.match.pts=[2,1];E.UI.hud();"); until("S.phase==='serve'&&S.serve.stage==='hold'"); shot('2_set_1-0_30-15')
    # 3. punto de oro : 40-40, bandeau
    state("S.match.pts=[3,3];S.phase='dead';S.deadT=0.01;S.serve=null;")
    until("S.phase==='serve'"); sim(0.3); shot('3_punto_de_oro')
    # 4. fin de jeu avec changement de côté : on force le point gagnant à 1-1 → 2-1 (pas encore le set : 2 jeux d'écart)
    state("Object.assign(S.match,{games:[1,1],gameNo:2,pts:[3,1]});")
    until("S.phase==='live'"); until("S.phase!=='live'", 60); sim(0.4); shot('4_jeu_cambio_de_lado')
    # 5. tie-break à 2-2, 4-2, avec bandeau de changement de côté au 6e point
    state("Object.assign(S.match,{games:[2,2],gameNo:4,tb:true,tbStart:2,pts:[3,2]});S.phase='dead';S.deadT=0.01;S.serve=null;")
    until("S.phase==='live'"); until("S.phase!=='live'", 60); sim(0.4); shot('5_tie-break_cambio')
    # 6. fin de match : balle de match puis écran final
    state("Object.assign(S.match,{games:[2,1],gameNo:3,tb:false,pts:[3,0]});S.phase='dead';S.deadT=0.01;S.serve=null;")
    until("S.phase==='serve'"); sim(0.3); shot('6_bola_de_partido')
    until("S.phase==='over'", 120); sim(3); shot('7_fin_de_match')
    info = pg.evaluate("()=>{const S=window.__pista.S;return {g:S.match.games,tb:S.match.tbScore,w:S.match.winner,won:S.match.won}}")
    print('fin', info)
    print('erreurs :', errs or 'aucune')
finally:
  srv.terminate()
