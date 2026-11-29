import shutil, os, json, base64, subprocess, time, sys
from playwright.sync_api import sync_playwright
SRC='/home/claude/pista'; T='/home/claude/test_pista'
shutil.rmtree(T, ignore_errors=True); shutil.copytree(SRC, T, ignore=shutil.ignore_patterns('.git'))
g=open(T+'/game.js').read()
g=g.replace('/*__TEST_HOOK__*/', "window.__pista={S,P,update,draw:()=>{if(camMode!=='classic')camFollow(-1);draw();},launch,predict,CAM,TGT,VIEW,resize,setCam:(m)=>{camMode=m;applyCam();},camFollow,toast:()=>document.getElementById('toast').textContent,paused:false};")
g=g.replace("  acc += Math.min(0.1, (now - last) / 1000); last = now;","  if (window.__pista.paused) { last = now; draw(); requestAnimationFrame(frame); return; }\n  acc += Math.min(0.1, (now - last) / 1000); last = now;")
open(T+'/game.js','w').write(g)
srv=subprocess.Popen([sys.executable,'-m','http.server','8765'],cwd=T,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(0.8)
out='/home/claude/tests/shots'; os.makedirs(out,exist_ok=True)
try:
  with sync_playwright() as p:
    br=p.chromium.launch()
    ctx=br.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',has_touch=True,is_mobile=True)
    pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('console',lambda m: m.type=='error' and errs.append(m.text))
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(800)
    def sim(sec):
      pg.evaluate(f"()=>{{const P=window.__pista;for(let i=0;i<{int(sec*120)};i++)P.update(1/120);}}")
    def shot(name):
      pg.evaluate("()=>window.__pista.draw()")
      d=pg.evaluate("()=>document.getElementById('c').toDataURL('image/png')")
      open(f'{out}/{name}_canvas.png','wb').write(base64.b64decode(d.split(',')[1]))
      pg.screenshot(path=f'{out}/{name}.png')
    pg.evaluate("()=>{window.__pista.paused=true;window.__pista.S.auto=true}")
    for mode in ['wall','feeder']:
      pg.evaluate(f"()=>{{const S=window.__pista.S;S.mode='{mode}';S.events=[];S.phase='dead';S.deadT=0.1;S.best=0;S.streak=0}}")
      allev=[]
      for k in range(60):
        sim(5); allev+=pg.evaluate("()=>{const e=window.__pista.S.events.splice(0);return e}")
      from collections import Counter
      c=Counter((e['k'],e['w']) for e in allev)
      print(mode,"best",pg.evaluate("()=>window.__pista.S.best"),{k:v for k,v in c.items() if k[0]!="hit"},"hits",sum(v for k,v in c.items() if k[0]=="hit"))
    # captures : mode mur, scènes variées
    pg.evaluate("()=>{const S=window.__pista.S;S.mode='wall';S.phase='dead';S.deadT=0.05}")
    taken=set(); n=0
    for i in range(3000):
      sim(1/30)
      st=pg.evaluate("()=>{const S=window.__pista.S,b=S.ball;return {y:b.y,z:b.z,ph:S.phase,ag:S.afterGlass,sw:S.pl.swing,ev:(S.events.at(-1)||{}).k}}")
      key=None
      if st['ph']=='incoming' and st['y']<-9.5 and st['z']>0.4 and 'glass' not in taken: key='glass'
      elif st['ph']=='incoming' and st['ag'] and st['z']>1.0 and 'bajada' not in taken: key='bajada'
      elif st['ph']=='outgoing' and st['z']>1.5 and 'hit' not in taken: key='hit'
      elif st['sw']>0.1 and 'swing' not in taken: key='swing'
      if key: taken.add(key); shot('wall_'+key)
      if len(taken)==4: break
    pg.evaluate("()=>{const S=window.__pista.S;S.mode='feeder';S.phase='dead';S.deadT=0.05;document.getElementById('sub').textContent='Entrenamiento · Lanzadora'}")
    taken=set()
    for i in range(4000):
      sim(1/30)
      st=pg.evaluate("()=>{const S=window.__pista.S,b=S.ball;return {y:b.y,z:b.z,ph:S.phase}}")
      key=None
      if st['ph']=='outgoing' and st['y']>8.5 and st['z']>0.5 and 'far' not in taken: key='far'
      elif st['ph']=='incoming' and st['y']>0 and st['y']<3 and 'feed' not in taken: key='feed'
      if key: taken.add(key); shot('feeder_'+key)
      if len(taken)==2: break
    # tap réel (mode manuel)
    pg.evaluate("()=>{const S=window.__pista.S;S.auto=false;S.mode='wall';S.phase='dead';S.deadT=0.05;window.__pista.paused=false}")
    pg.wait_for_timeout(1500); pg.touchscreen.tap(250,500); pg.wait_for_timeout(200)
    print('swing after tap:', pg.evaluate("()=>window.__pista.S.pl.swing"))
    print('errors:',errs)
    br.close()
finally: srv.terminate()
