import subprocess,sys,time
from playwright.sync_api import sync_playwright
T='/home/claude/test_pista'
srv=subprocess.Popen([sys.executable,'-m','http.server','8765'],cwd=T,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(0.6)
with sync_playwright() as p:
  br=p.chromium.launch(); pg=br.new_page(viewport={'width':390,'height':844},device_scale_factor=2)
  pg.goto('http://localhost:8765/'); pg.wait_for_timeout(500)
  for m in ['classic','shoulder']:
    pg.evaluate(f"()=>{{window.__pista.setCam('{m}');window.__pista.S.auto=true;window.__f=[];let l=performance.now();(function f(n){{window.__f.push(n-l);l=n;if(window.__f.length<400)requestAnimationFrame(f)}})(l)}}")
    pg.wait_for_timeout(8000)
    print(m, pg.evaluate("()=>{const a=window.__f.slice(20).sort((x,y)=>x-y);return {n:a.length,med:a[a.length>>1].toFixed(1),p95:a[Math.floor(a.length*0.95)].toFixed(1),max:a.at(-1).toFixed(1)}}"))
  br.close()
srv.terminate()
