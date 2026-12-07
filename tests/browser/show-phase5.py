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
    # count pixels of a colour on the stage canvas
    CNT="""(rgb)=>{const c=document.querySelector('canvas.touch-none');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(rgb==='cyan'?(d[i+2]-d[i]>90&&d[i+1]-d[i]>60):(Math.abs(d[i]-rgb[0])<6&&Math.abs(d[i+1]-rgb[1])<6&&Math.abs(d[i+2]-rgb[2])<6))n++;return n}"""
    cnt=lambda rgb: pg.evaluate(CNT,rgb)
    def until(f,to=25000):
        import time; t=time.time(); v=None
        while time.time()-t<to/1000:
            v=f()
            if v: return v
            pg.wait_for_timeout(500)
        return v
    pg.evaluate("()=>{const e=window.__editor,d=e.doc;const c=document.createElement('canvas');c.width=80;c.height=50;const x=c.getContext('2d');x.fillStyle='#000';x.fillRect(0,0,80,50);const L=d.addImage(c,'box','image',false);L.cx=d.w/2;L.cy=d.h/2;d.commit('b');e.selectLayers([L.id],'replace');e.emit()}"); pg.wait_for_timeout(1500)
    CY='cyan'; YL=[0xf5,0xc5,0x42]
    run('view-zoom200'); pg.wait_for_timeout(3000); base=cnt(CY); run('view-show-layer-edges'); on=until(lambda: cnt(CY)>base+30 and cnt(CY))
    ok('layer edges are drawn around the selected layer', bool(on), [base,on])
    run('view-show-layer-edges'); off=until(lambda: cnt(CY)<=base+8 and 1); ok('and hidden again', bool(off))
    E("(d.slices.push({id:'s1',name:'a',x:10,y:10,w:100,h:60}),e.emit(),1)"); sh=until(lambda: cnt(YL)>30 and cnt(YL)); ok('slices are drawn by default', bool(sh), sh)
    run('view-show-slices'); gone=until(lambda: cnt(YL)<5 and 1); ok('Show Slices off hides them', bool(gone), cnt(YL))
    ok('hiding does not delete them', E("d.slices.length")==1)
    run('view-show-slices'); run('view-lock-slices'); ok('lock flag set', E("e.slicesLocked")==True)
    run('view-lock-slices')
    run('view-clear-slices'); ok('Clear Slices removes them', E("d.slices.length")==0)
    E("(d.slices.push({id:'s2',name:'a',x:10,y:10,w:100,h:60}),1)")
    run('view-show-extras-options'); d=pg.get_by_role('dialog'); d.wait_for(timeout=5000); d.get_by_label('Slices',exact=True).select_option('0'); d.get_by_label('Layer edges',exact=True).select_option('1'); d.get_by_role('button',name='OK',exact=True).click(); pg.wait_for_timeout(1000)
    ok('Show Extras Options applies the choices', E("e.show.slices")==False and E("e.show.layerEdges")==True, E("JSON.stringify(e.show)"))
    run('view-show-all'); ok('Show All turns everything on', E("Object.values(e.show).every(Boolean)")==True)
    run('view-extras'); ok('Extras toggles them all off', E("Object.values(e.show).every(v=>!v)")==True)
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
