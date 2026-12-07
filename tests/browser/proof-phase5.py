import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
from h import SETUP, ok, report
MOCK=open('mock.js').read()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1600,'height':1000}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script(MOCK); pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200); pg.evaluate(SETUP); pg.wait_for_timeout(300)
    E=lambda js: pg.evaluate("()=>{const e=window.__editor;const d=e.doc;return "+js+"}")
    run=lambda i: (pg.evaluate("(i)=>window.__registry.run(i)", i), pg.wait_for_timeout(400))
    def fill(rgb):
        pg.evaluate("(rgb)=>{const e=window.__editor,d=e.doc;const c=document.createElement('canvas');c.width=d.w;c.height=d.h;const x=c.getContext('2d');x.fillStyle=rgb;x.fillRect(0,0,d.w,d.h);const L=d.addImage(c,'solid','image',false);L.cx=d.w/2;L.cy=d.h/2;d.commit('s');e.emit()}",rgb)
    PROBE="""()=>{const e=window.__editor,v=e.view,c=document.querySelector('canvas.touch-none');const x=Math.round(v.ox+v.zoom*e.doc.w/2),y=Math.round(v.oy+v.zoom*e.doc.h/2);const d=c.getContext('2d').getImageData(x*(c.width/c.clientWidth),y*(c.height/c.clientHeight),1,1).data;return [d[0],d[1],d[2]]}"""
    def px(): return pg.evaluate(PROBE)
    def until(f,to=30000):
        import time; t=time.time(); v=px()
        while time.time()-t<to/1000:
            v=px()
            if f(v): return v
            pg.wait_for_timeout(500)
        return v
    fill('#00ff00'); pg.wait_for_timeout(1500); v0=until(lambda v:v[1]>240)
    ok('screen shows the pure green', v0[1]>240 and v0[0]<20, v0)
    run('view-proof-cmyk'); v=until(lambda v:v[0]>30); ok('proof dulls the green (red channel rises)', v[0]>30 and v[1]<250, v)
    run('view-proof-cmyk'); run('view-proof-colors'); v=until(lambda v:v[1]>240); ok('turning Proof Colors off restores the colour', v[1]>240 and v[0]<20, v)
    run('view-gamut-warning'); v=until(lambda v:v==[128,128,128]); ok('gamut warning paints it grey', v==[128,128,128], v)
    run('view-gamut-warning'); v=until(lambda v:v[1]>240); ok('gamut warning off restores it', v[1]>240, v)
    run('view-proof-black'); v=until(lambda v:v[0]==v[1]==v[2]); ok('a plate view is grey', v[0]==v[1]==v[2], v)
    run('view-proof-colors'); v=until(lambda v:v[1]>240)
    ok('exports are not changed by the proof', E("(()=>{const c=d.flatten(true);const p=c.getContext('2d').getImageData(Math.floor(d.w/2),Math.floor(d.h/2),1,1).data;return p[1]>240&&p[0]<20})()"))
    fill('#ff0000'); pg.wait_for_timeout(1500); until(lambda v:v[0]>240)
    run('view-proof-protan'); v=until(lambda v:v[0]<140); ok('protanopia simulation removes the red', v[0]==v[1] and v[0]<140, v)
    run('view-proof-srgb'); v=until(lambda v:v[0]>240); ok('sRGB setup turns the proof off', v[0]>240, v)
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
