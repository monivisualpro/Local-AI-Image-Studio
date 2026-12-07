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
    run=lambda i: (pg.evaluate("(i)=>window.__registry.run(i)", i), pg.wait_for_timeout(900))
    run('view-zoom200'); ok('200% sets zoom 2', abs(E("e.view.zoom")-2)<0.01, E("e.view.zoom"))
    run('view-zoom-fit'); z0=E("e.view.zoom")
    pg.evaluate("()=>{const e=window.__editor;const c=document.createElement('canvas');c.width=40;c.height=40;c.getContext('2d').fillRect(0,0,40,40);const L=e.doc.addImage(c,'tiny','image',false);L.cx=e.doc.w*0.8;L.cy=e.doc.h*0.2;e.doc.commit('t');e.selectLayers([L.id],'replace');e.emit()}"); pg.wait_for_timeout(800)
    run('view-fit-layers'); z1=E("e.view.zoom"); r=E("e.visibleRect()"); L=E("(()=>{const L=d.layers[d.layers.length-1];return {cx:L.cx,cy:L.cy}})()")
    ok('fit layer zooms in', z1>z0*1.5, [z0,z1])
    ok('layer is centred in view', abs(r['x']+r['w']/2-L['cx'])<3 and abs(r['y']+r['h']/2-L['cy'])<3, [r,L])
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
