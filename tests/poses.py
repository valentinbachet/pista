import subprocess,sys,time
from playwright.sync_api import sync_playwright
from PIL import Image
T='/home/claude/test_pista'
srv=subprocess.Popen([sys.executable,'-m','http.server','8765'],cwd=T,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(0.6)
poses=[('prêt',dict(swing=-1,side=1,vx=0,vy=0)),('armé',dict(swing=0.0,side=1,vx=0,vy=0)),('impact',dict(swing=0.19,side=1,vx=0,vy=0)),
       ('accomp.',dict(swing=0.31,side=1,vx=0,vy=0)),('revers',dict(swing=0.19,side=-1,vx=0,vy=0)),('course',dict(swing=-1,side=1,vx=4,vy=1.5))]
crops=[]
with sync_playwright() as p:
  br=p.chromium.launch(); pg=br.new_page(viewport={'width':390,'height':844},device_scale_factor=3)
  pg.goto('http://localhost:8765/'); pg.wait_for_timeout(400)
  for i,(name,st) in enumerate(poses):
    box=pg.evaluate("""(st)=>{const P=window.__pista,S=P.S;P.paused=true;S.auto=false;S.phase='dead';S.deadT=99;
      Object.assign(S.pl,{x:0,y:-6.5,tgt:null},st);S.t=0.37+0.1*Math.random();
      Object.assign(S.ball,{x:0.9,y:-5.6,z:1.0,trail:[]});P.draw();
      const a=P.P(0,-6.5,0),b=P.P(0,-6.5,2.3);return [a[0],a[1],b[1]]}""",st)
    pg.screenshot(path=f'/home/claude/tests/shots/pose{i}.png')
    im=Image.open(f'/home/claude/tests/shots/pose{i}.png')
    k=3; cx,fy,hy=box; hh=(fy-hy)*1.25; crops.append(im.crop((int((cx-hh*0.75)*k),int((hy-hh*0.15)*k),int((cx+hh*0.75)*k),int((fy+hh*0.12)*k))).resize((450,int(450*1.27/1.5))))
  br.close()
srv.terminate()
cw,ch=crops[0].size; o=Image.new('RGB',(cw*3,ch*2))
for i,c in enumerate(crops): o.paste(c,((i%3)*cw,(i//3)*ch))
o.save('/home/claude/tests/shots/poses.png')
