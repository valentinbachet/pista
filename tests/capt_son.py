"""Étape 4b (son) sur une copie : déverrouillage au toucher, sons fabriqués, sons joués pendant un match, pause, bouton 🔊.
usage : python3 tests/capt_son.py [dossier_sortie]"""
import shutil, os, sys, subprocess, time, json
from playwright.sync_api import sync_playwright
SRC = '/home/claude/pista'; T = '/home/claude/test_pista'; OUT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/captures_son'
shutil.rmtree(T, ignore_errors=True); shutil.copytree(SRC, T, ignore=shutil.ignore_patterns('.git', 'node_modules', 'tools', 'src'))
m = open(T + '/main.js').read()
m = m.replace('/*__TEST_HOOK__*/', "window.__pista={E,S,R,A,update:E.update,draw:()=>{E.camUpdate(-1);R.draw();},paused:false};")
m = m.replace("  acc += Math.min(0.1, (now - last) / 1000); last = now;", "  if (window.__pista && window.__pista.paused) { last = now; lastCam = now; requestAnimationFrame(frame); return; }\n  acc += Math.min(0.1, (now - last) / 1000); last = now;")
open(T + '/main.js', 'w').write(m)
# journal des sons réellement lancés (play) et des annonces
s = open(T + '/sound.js').read()
s = s.replace("function play(name, g = 1, pan = 0, bus = sfx, rate = 1, when = 0) {", "function play(name, g = 1, pan = 0, bus = sfx, rate = 1, when = 0) {\n  (window.__plays = window.__plays || []).push([name, +g.toFixed(2), act]);")
s = s.replace("function speak(text) {", "function speak(text) {\n  (window.__says = window.__says || []).push(text);")
s = s.replace("function say(text, delay = 0) { if (on && voice)", "function say(text, delay = 0) { if (on && (voice || window.__fakeVoice))")
s = s.replace("try { const u = new SpeechSynthesisUtterance(text); u.voice = voice;", "if (!voice) return; try { const u = new SpeechSynthesisUtterance(text); u.voice = voice;")
open(T + '/sound.js', 'w').write(s)
os.makedirs(OUT, exist_ok=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8771'], cwd=T, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.7)
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
try:
  with sync_playwright() as p:
    br = p.chromium.launch(args=ARGS)
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, service_workers='block', has_touch=True, is_mobile=True)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    pg.goto('http://localhost:8771/'); pg.wait_for_function('window.__pista', timeout=90000)
    print('avant toucher :', pg.evaluate("()=>window.__pista.A._ctx()"))
    pg.evaluate("()=>{window.__fakeVoice=true;}")
    pg.click('[data-lv="normal"]')            # premier toucher = menu de niveau
    pg.wait_for_timeout(300)
    print('contexte :', pg.evaluate("()=>window.__pista.A._ctx().state"), pg.evaluate("()=>window.__pista.A._ctx().sampleRate"))
    t0 = time.time(); pg.wait_for_function("Object.keys(window.__pista.A._B).length>=19 && window.__pista.A._B.title", timeout=180000)
    print('sons prêts en', round(time.time() - t0, 2), 's :', pg.evaluate("()=>Object.entries(window.__pista.A._B).map(([k,v])=>k+'×'+v.length).join(' ')"))
    if pg.is_visible('#bHelpOk'): pg.click('#bHelpOk')
    if pg.is_visible('#bCuGo'): pg.click('#bCuGo')
    pg.click('#bAuto'); pg.wait_for_timeout(200)
    pg.screenshot(path=f'{OUT}/1_bouton_son.png')
    pg.screenshot(path=f'{OUT}/1_bouton_son_zoom.png', clip={'x': 230, 'y': 50, 'width': 160, 'height': 80})
    pg.evaluate("()=>{const P=window.__pista;P.paused=true;P.E.seed(11);}")
    # temps de jeu simulé (pas de 1/120 s), le son suit comme dans la boucle du jeu
    def sim(sec, active=True): return pg.evaluate(f"""()=>{{const P=window.__pista;let ms=0;for(let i=0;i<{int(sec*120)};i++){{const t=performance.now();
      if({str(active).lower()})P.update(1/120*P.E.timeScale());P.A.tick(1/120,{str(active).lower()});ms=Math.max(ms,performance.now()-t);}}return ms;}}""")
    mx = sim(60)
    plays = pg.evaluate("()=>window.__plays||[]")
    from collections import Counter
    print('sons joués (60 s de match) :', dict(Counter(x[0] for x in plays)), '· pas le plus long', round(mx, 1), 'ms')
    print('annonces :', pg.evaluate("()=>window.__says||[]"))
    # pause : rien ne se déclenche, la foule s'éteint
    n0 = len(plays); sim(3, False)
    print('pendant la pause : sons lancés', len(pg.evaluate("()=>window.__plays||[]")) - n0, '· voix', pg.evaluate("()=>window.__pista.A._ctx().state"))
    sim(0.5)
    # punto de oro, puis balle de match et fin du match (annonces, ovation, jingle)
    pg.evaluate("()=>{const S=window.__pista.S;Object.assign(S.match,{games:[3,2],gameNo:5,tb:false,pts:[3,3],gold:0});S.match.order=null;S.phase='dead';S.deadT=0.01;S.serve=null;}")
    for _ in range(40):
      sim(2)
      if pg.evaluate("()=>window.__pista.S.phase==='over'"): break
      pg.evaluate("()=>{const S=window.__pista.S;if(S.phase==='dead'&&!S.match.over){S.match.pts=[3,3];S.match.games=[3,2];}}")
    sim(4)
    print('annonces :', pg.evaluate("()=>window.__says||[]"))
    print('fin de match :', pg.evaluate("()=>(window.__plays||[]).slice(-8).map(x=>x[0]).join(' ')"), '·', pg.evaluate("()=>document.getElementById('finT').textContent"))
    # bouton son : coupe, mémorise, réactive
    pg.click('#bFinX'); pg.click('#bSnd'); pg.wait_for_timeout(400)
    print('son coupé :', pg.evaluate("()=>[localStorage.getItem('pista.sound'), window.__pista.A._ctx().state, document.getElementById('bSnd').className]"))
    pg.screenshot(path=f'{OUT}/2_son_coupe_zoom.png', clip={'x': 230, 'y': 50, 'width': 160, 'height': 80})
    pg.click('#bSnd'); pg.wait_for_timeout(400)
    print('son remis :', pg.evaluate("()=>[localStorage.getItem('pista.sound'), window.__pista.A._ctx().state]"))
    print('erreurs :', errs or 'aucune')
finally:
  srv.terminate()
