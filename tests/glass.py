import subprocess,sys,time,base64
from playwright.sync_api import sync_playwright
T='/home/claude/test_pista'
srv=subprocess.Popen([sys.executable,'-m','http.server','8765'],cwd=T,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(0.6)
with sync_playwright() as p:
  br=p.chromium.launch(); pg=br.new_page(viewport={'width':390,'height':844},device_scale_factor=2)
  pg.goto('http://localhost:8765/'); pg.wait_for_timeout(500)
  import json
  for vz,vy in [(a,b) for b in (-9,-10,-11) for a in (-1,0,1,2)]:
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(300); pg.evaluate(f'()=>{{window.VZ={vz};window.VY={vy}}}')
    res=pg.evaluate("""()=>{const P=window.__pista,S=P.S,b=S.ball;P.paused=true;S.auto=true;S.mode='wall';
    for(let i=0;i<200;i++)P.update(1/120);
    const VZ=window.VZ||0;Object.assign(b,{x:1.2,y:-2,z:2.5,vx:0.3,vy:window.VY,vz:VZ,s:0,out:false,exitKind:'',trail:[]});b.py=b.y;
    S.phase='incoming';S.ourB=0;S.afterGlass=false;S.events=[];S.pl.x=0.5;S.pl.y=-6.5;
    const log=[];let shotAt=-1;
    for(let i=0;i<240;i++){P.update(1/120);if(i%10==0)log.push('T'+i+' tgt='+JSON.stringify(S.pl.tgt)+' ourB='+S.ourB+' ph='+S.phase);const ev=S.events.splice(0);ev.forEach(e=>log.push(e.k+':'+e.w+'@'+b.y.toFixed(2)+','+b.z.toFixed(2)));
      if(S.pl.swing>0.05&&shotAt<0){shotAt=i;break;}}
    return {log,shotAt,ball:[b.x,b.y,b.z].map(v=>+v.toFixed(2)),pl:[S.pl.x,S.pl.y].map(v=>+v.toFixed(2))};}""")
    ok=any(l.startswith('glass') for l in res['log']) and any(l.startswith('hit') for l in res['log'])
    print(vz,vy,[l for l in res['log'] if not l.startswith('T')],ok)
    if ok:
      pg.evaluate("()=>{const P=window.__pista;for(let i=0;i<3;i++)P.update(1/120);P.draw()}"); pg.screenshot(path='tests/shots/glass_bajada.png'); break
  br.close()
srv.terminate()
