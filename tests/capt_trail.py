"""Vidéo de la traînée des doigts (étape 5c) : pouce gauche (joystick) en blanc, pouce droit en doré avec ?trailR=1.
usage : python3 tests/capt_trail.py [dossier_sortie] [trailR 0|1]"""
import shutil, os, sys, subprocess, time, math
from playwright.sync_api import sync_playwright
SRC = '/home/claude/pista'; T = '/home/claude/test_trail'; OUT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/captures_trail'
TR = len(sys.argv) > 2 and sys.argv[2] == '1'
shutil.rmtree(T, ignore_errors=True); shutil.copytree(SRC, T, ignore=shutil.ignore_patterns('.git', 'node_modules', 'tools', 'src'))
m = open(T + '/main.js').read()
m = m.replace('/*__TEST_HOOK__*/', "window.__pista={E,S,R,update:E.update,draw:()=>{E.camUpdate(-1);R.draw();},paused:false};")
m = m.replace("  acc += Math.min(0.1, (now - last) / 1000); last = now;", "  if (window.__pista && window.__pista.paused) { last = now; lastCam = now; requestAnimationFrame(frame); return; }\n  acc += Math.min(0.1, (now - last) / 1000); last = now;")
open(T + '/main.js', 'w').write(m)
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT): os.remove(os.path.join(OUT, f))
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8771'], cwd=T, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.7)
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
FAKE = "(()=>{const r=performance.now.bind(performance);window.__fk=null;performance.now=()=>window.__fk===null?r():window.__fk;})()"
try:
  with sync_playwright() as p:
    br = p.chromium.launch(args=ARGS)
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, service_workers='block', has_touch=True, is_mobile=True)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    pg.add_init_script(FAKE)
    pg.goto('http://localhost:8771/?lv=normal' + ('&trailR=1' if TR else '')); pg.wait_for_function('window.__pista', timeout=90000)
    pg.wait_for_function("document.body.classList.contains('ready')", timeout=90000)
    if pg.is_visible('#bHelpOk'): pg.click('#bHelpOk')
    pg.evaluate("()=>{const P=window.__pista,S=P.S;P.paused=true;S.auto=true;for(let i=0;i<240;i++)P.update(1/120);S.phase='dead';S.deadT=1e9;P.draw();}")
    def ev(kind, pid, x, y):
      pg.evaluate(f"()=>document.getElementById('c').dispatchEvent(new PointerEvent('{kind}',{{pointerId:{pid},clientX:{x},clientY:{y},bubbles:true,cancelable:true,pointerType:'touch',isPrimary:{'true' if pid==1 else 'false'}}}))")
    FPS = 30; t0 = 1e6; n = 0
    def frame(ms):
      global n
      pg.evaluate(f"()=>new Promise(r=>{{window.__fk={t0+ms};requestAnimationFrame(()=>requestAnimationFrame(r));}})")
      pg.screenshot(path=f'{OUT}/f{n:03d}.jpg', type='jpeg', quality=88); n += 1
    # pouce gauche : boucle en 8 pendant 1,6 s ; pouce droit (si option) : toucher puis glissé ↑ à 0,5 s, puis ← à 1,1 s
    L0 = (95, 640); R0 = (290, 600); down_r = False
    ev('pointerdown', 1, *L0)
    for i in range(int(2.2 * FPS)):
      ms = i * 1000 / FPS; s = ms / 1000
      if s <= 1.6:
        a = s / 1.6 * 2 * math.pi; ev('pointermove', 1, L0[0] + 70 * math.sin(a), L0[1] - 55 * math.sin(2 * a))
      elif not hasattr(frame, 'upL'): ev('pointerup', 1, *L0); frame.upL = 1
      if TR:
        if 0.5 <= s < 0.9:
          if not down_r: ev('pointerdown', 2, *R0); down_r = True
          ev('pointermove', 2, R0[0] + 10 * (s - 0.5), R0[1] - 260 * (s - 0.5))
        elif s >= 0.9 and down_r and not hasattr(frame, 'upR'): ev('pointerup', 2, R0[0] + 4, R0[1] - 104); frame.upR = 1
        if 1.1 <= s < 1.4:
          if not hasattr(frame, 'dR2'): ev('pointerdown', 3, *R0); frame.dR2 = 1
          ev('pointermove', 3, R0[0] - 300 * (s - 1.1), R0[1] + 20 * (s - 1.1))
        elif s >= 1.4 and hasattr(frame, 'dR2') and not hasattr(frame, 'upR2'): ev('pointerup', 3, R0[0] - 90, R0[1] + 6); frame.upR2 = 1
      frame(ms)
    print('images', n, 'erreurs :', errs or 'aucune')
finally:
  srv.terminate()
