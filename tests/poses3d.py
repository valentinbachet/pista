"""Planche des poses du personnage (3D par défaut, ?r=2d pour l'ancien), vue caméra épaule, recadrée.
usage : python3 tests/poses3d.py [3d|2d] sortie.png  (utilise la copie préparée par match3d.py)"""
import subprocess, sys, time
from playwright.sync_api import sync_playwright
from PIL import Image
REN = sys.argv[1] if len(sys.argv) > 1 else '3d'; OUT = sys.argv[2] if len(sys.argv) > 2 else f'/home/claude/tests/poses_{REN}.png'
T = '/home/claude/test_pista'
F = dict(vx=0, vy=0, dur=0.32)
poses0 = [('prêt', dict(F, swing=-1, side=1, shot='fh')), ('armé', dict(F, swing=0.0, side=1, shot='fh')), ('impact', dict(F, swing=0.16, side=1, shot='fh')),
         ('accomp.', dict(F, swing=0.31, side=1, shot='fh')), ('revers', dict(F, swing=0.16, side=-1, shot='bh')), ('course', dict(F, swing=-1, side=1, vx=4, vy=1.5)),
         ('smash armé', dict(F, swing=0.05, side=1, shot='over', dur=0.4)), ('smash impact', dict(F, swing=0.24, side=1, shot='over', dur=0.4)),
         ('service', dict(F, swing=0.17, side=1, shot='srv'))]
O = dict(F, side=1, shot='over', dur=0.4)
poses = [(f'{k} {n}', dict(O, swing=t, ovk=k)) for k in ('bandeja', 'vibora', 'smash') for n, t in (('armé', 0.06), ('impact', 0.24), ('fin', 0.38))] if '--hauts' in sys.argv else poses0
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8767'], cwd=T, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.6)
crops = []
try:
  with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=3); ctx.add_init_script("window.__PISTA_TEST=true")
    pg = ctx.new_page(); pg.goto(f'http://localhost:8767/?r={REN}&lv=normal'); pg.wait_for_function('window.__pista', timeout=60000)
    for i, (name, st) in enumerate(poses):
      box = pg.evaluate("""(st)=>{const P=window.__pista,S=P.S;P.paused=true;S.auto=false;S.phase='dead';S.deadT=99;S.des=null;
        Object.assign(S.pl,{x:0,y:-6.5,tgt:null,gait:1.3},st);S.t=0.4;
        Object.assign(S.ball,{x:0.9,y:-5.6,z:1.0,trail:[]});P.draw();
        const a=P.P(0,-6.5,0),b=P.P(0,-6.5,2.3);return [a[0],a[1],b[1]]}""", st)
      pg.screenshot(path=f'/tmp/pose{i}.png'); im = Image.open(f'/tmp/pose{i}.png')
      k = 3; cx, fy, hy = box; hh = (fy - hy) * 1.25
      crops.append(im.crop((int((cx - hh * 0.75) * k), int((hy - hh * 0.15) * k), int((cx + hh * 0.75) * k), int((fy + hh * 0.12) * k))).resize((450, int(450 * 1.27 / 1.5))))
    br.close()
finally: srv.terminate()
cw, ch = crops[0].size; o = Image.new('RGB', (cw * 3, ch * 3))
for i, c in enumerate(crops): o.paste(c, ((i % 3) * cw, (i // 3) * ch))
o.save(OUT); print('ok', OUT)
