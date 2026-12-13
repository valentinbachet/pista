"""Badges cachés du site du mariage + porte du « & » (bout en bout, sur des copies des deux dépôts).
usage : python3 tests/capt_badges.py [dossier_sortie]   (mariage cloné dans /home/claude/mariage)"""
import shutil, os, sys, subprocess, time, json
from playwright.sync_api import sync_playwright
ROOT = '/home/claude/test_site'; OUT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/captures_badges'
shutil.rmtree(ROOT, ignore_errors=True); os.makedirs(ROOT)
shutil.copytree('/home/claude/mariage', ROOT + '/mariage', ignore=shutil.ignore_patterns('.git'))
shutil.copytree('/home/claude/pista', ROOT + '/pista', ignore=shutil.ignore_patterns('.git', 'node_modules', 'tools', 'src', 'tests'))
m = open(ROOT + '/pista/main.js').read()
m = m.replace('/*__TEST_HOOK__*/', "window.__pista={E,S,R,update:E.update,draw:()=>{E.camUpdate(-1);R.draw();},paused:false};")
m = m.replace("  acc += Math.min(0.1, (now - last) / 1000); last = now;", "  if (window.__pista && window.__pista.paused) { last = now; lastCam = now; requestAnimationFrame(frame); return; }\n  acc += Math.min(0.1, (now - last) / 1000); last = now;")
open(ROOT + '/pista/main.js', 'w').write(m)
e = open(ROOT + '/pista/engine.js').read(); open(ROOT + '/pista/engine.js', 'w').write(e.replace('window.PISTA = {', 'window.PISTA = { point,', 1))
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT): os.remove(os.path.join(OUT, f))
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8791'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.7)
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
BASE = 'http://localhost:8791'
res = {}
def ctx_new(br):
  return br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='fr-FR', service_workers='block', has_touch=True, is_mobile=True)
class G:   # pilote du jeu (page ou iframe)
  def __init__(s, fr, pg): s.fr, s.pg = fr, pg
  def ev(s, js): return s.fr.evaluate(js)
  def sim(s, sec): s.ev(f"()=>{{const P=window.__pista;for(let i=0;i<{int(sec*120)};i++)P.update(1/120);}}")
  def state(s, js): s.ev("()=>{const P=window.__pista,S=P.S,E=P.E;" + js + "}")
  def until(s, cond, maxs=60):
    for _ in range(int(maxs * 10)):
      s.sim(0.1)
      if s.ev("()=>{const S=window.__pista.S;return !!(" + cond + ")}"): return True
    return False
  def point(s):   # un point joué (pour que « Relancer » compte comme un abandon)
    s.state("S.pointNo=Math.max(S.pointNo,1);")
  def win(s, team):
    g = '[1,0]' if team == 0 else '[0,1]'; pt = '[3,0]' if team == 0 else '[0,3]'
    s.until("S.phase==='serve'", 20)
    s.state(f"Object.assign(S.match,{{games:{g},gameNo:1,tb:false,pts:{pt}}});S.match.order=null;S.pointNo=Math.max(S.pointNo,6);S.phase='live';E.point({team},'test');")
    ok = s.until("S.phase==='over'", 30)
    assert ok, s.ev("()=>{const S=__pista.S;return JSON.stringify({ph:S.phase,g:S.match.games})}")
    s.sim(2.5)
  def click(s, sel): s.fr.click(sel)
  def next_round(s):
    s.click('#bFinR'); s.fr.wait_for_function("document.getElementById('cuadro').classList.contains('on')", timeout=90000); s.pg.wait_for_timeout(200); s.click('#bCuGo')
  def bdg(s): return json.loads(s.ev("()=>localStorage.getItem('pista.bdg')") or '{}')
  def tournament(s, plan):   # plan : liste de (perdre_d_abord, auto, relancer) par tour
    for i, (lose, auto, rel) in enumerate(plan):
      if lose: s.win(1); s.click('#bFinR')
      if rel: s.point(); s.click('#bReset')
      if auto: s.click('#bAuto'); s.sim(0.2); s.click('#bAuto')
      s.win(0)
      if i < 3: s.next_round()
def standalone(br, name, lv, plan, q=''):
  c = ctx_new(br); pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
  pg.goto(f'{BASE}/pista/?lv={lv}{q}'); pg.wait_for_function('window.__pista', timeout=90000)
  g = G(pg.main_frame, pg); g.state("P.paused=true;S.auto=false;")
  if pg.is_visible('#bHelpOk'): pg.click('#bHelpOk')
  pg.click('#bTour'); pg.wait_for_timeout(200); pg.click('#bCuGo')
  g.tournament(plan[-(4 - (int(q[6:]) if q else 0)):] if q else plan)
  res[name] = sorted(g.bdg()); res[name + '_err'] = errs; c.close()
try:
  with sync_playwright() as p:
    br = p.chromium.launch(args=ARGS)
    clean = [(False, False, False)] * 4
    standalone(br, 'pro_propre', 'pro', clean)
    standalone(br, 'normal_1_defaite', 'normal', [(False, False, False), (True, False, False), (False, False, False), (False, False, False)])
    standalone(br, 'tranquilo', 'tranquilo', clean)
    standalone(br, 'pro_auto_finale', 'pro', clean[:3] + [(False, True, False)])
    standalone(br, 'pro_relance', 'pro', [(False, False, True)] + clean[1:])
    standalone(br, 'raccourci_tour3', 'pro', clean, '&tour=3')
    # bout en bout : appui court, appui long, jeu dans le site, badges
    c = ctx_new(br); pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(f'{BASE}/mariage/index.html'); pg.wait_for_timeout(2500); pg.evaluate("()=>document.querySelectorAll('.eggcard').forEach(e=>e.remove())")
    amp = pg.locator('.hero h1 .amp'); amp.scroll_into_view_if_needed(); b = amp.bounding_box(); x, y = b['x'] + b['width'] / 2, b['y'] + b['height'] / 2
    def press(ms, shot=None):
      pg.evaluate(f"()=>{{const a=document.querySelector('.hero h1 .amp');a.dispatchEvent(new PointerEvent('pointerdown',{{bubbles:true,clientX:{x},clientY:{y},pointerType:'touch'}}))}}")
      if shot: pg.wait_for_timeout(shot[0]); pg.screenshot(path=f'{OUT}/{shot[1]}.png'); pg.wait_for_timeout(ms - shot[0])
      else: pg.wait_for_timeout(ms)
      pg.evaluate("()=>document.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}))")
    press(1500); pg.wait_for_timeout(400); res['appui_court_ouvre'] = pg.evaluate("()=>!!document.getElementById('pistaOv')")
    press(3400, (2200, '1_appui_long_2s')); res['appui_long_ouvre'] = pg.evaluate("()=>!!document.getElementById('pistaOv')")
    pg.wait_for_function("()=>[...document.querySelectorAll('iframe')].some(f=>f.contentWindow&&f.contentWindow.__pista)", timeout=90000)
    fr = [f for f in pg.frames if '/pista/' in f.url][0]
    pg.wait_for_timeout(600); pg.screenshot(path=f'{OUT}/2_jeu_ouvert_badge_porte.png')
    fr.click('[data-lv="pro"]'); pg.wait_for_timeout(300)
    if fr.is_visible('#bHelpOk'): fr.click('#bHelpOk')
    pg.wait_for_timeout(300)
    if fr.is_visible('#bCuGo'): fr.click('#bCuGo')
    g = G(fr, pg); g.state("P.paused=true;S.auto=false;")
    pg.evaluate("()=>document.querySelectorAll('.eggcard').forEach(e=>e.remove())")
    g.tournament([(False, False, False)] * 4); pg.wait_for_timeout(900)
    g.ev("()=>window.__pista.draw()"); pg.screenshot(path=f'{OUT}/3a_finale_badge1.png')
    seen = []
    for k in range(3):
      seen.append(pg.evaluate("()=>{const c=document.querySelector('.bnewcard b');return c?c.textContent:''}"))
      if k < 2: pg.click('.bnewcard'); pg.wait_for_timeout(1200)
    res['cartes_successives'] = seen; pg.screenshot(path=f'{OUT}/3b_finale_badge3.png')
    pg.click('.pista-x'); pg.wait_for_timeout(1500)
    res['site_badges'] = sorted(pg.evaluate("()=>Object.keys(Badges.mine)"))
    pg.evaluate("()=>{document.querySelectorAll('.eggcard').forEach(e=>e.remove());Profile.open()}"); pg.wait_for_timeout(1200)
    pg.evaluate("()=>{const b=document.querySelector('.psheet .bbox');if(b)b.scrollIntoView({block:'center'})}"); pg.wait_for_timeout(400)
    pg.screenshot(path=f'{OUT}/4_collection.png')
    pg.click('.psheet [data-bdg="nordistos"]'); pg.wait_for_timeout(900); pg.screenshot(path=f'{OUT}/5_detail_nordistos.png')
    res['site_err'] = errs
    # nouveau visiteur : aucun badge caché visible
    c2 = ctx_new(br); p2 = c2.new_page(); p2.goto(f'{BASE}/mariage/index.html'); p2.wait_for_timeout(2500)
    res['nouveau_total'] = p2.evaluate("()=>{Profile.open();return new Promise(r=>setTimeout(()=>r(document.querySelector('.psheet .bcount').textContent),900))}")
    print(json.dumps(res, ensure_ascii=False, indent=1))
finally:
  srv.terminate()
