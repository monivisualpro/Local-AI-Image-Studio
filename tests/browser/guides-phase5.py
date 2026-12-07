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
    def dlg(vals):
        d=pg.get_by_role('dialog'); d.wait_for(timeout=5000)
        for k,v in vals.items():
            el=d.get_by_label(k, exact=True)
            if el.evaluate("e=>e.tagName")=='SELECT': el.select_option(v)
            else: el.fill(str(v))
        d.get_by_role('button',name='OK',exact=True).click(); pg.wait_for_timeout(1200)
    G=lambda: E("JSON.stringify(e.guideAll)")
    import json
    W=E("d.w"); H=E("d.h")
    run('view-new-guide'); dlg({'Direction':'h','Position (pixels)':50}); g=json.loads(G())
    ok('new guide added', g==[{'axis':'h','pos':50}], g)
    run('view-new-guide'); dlg({'Direction':'v','Position (pixels)':50}); ok('second guide added', len(json.loads(G()))==2)
    run('view-new-guide-layout'); dlg({'Columns':2,'Rows':0,'Gutter (pixels)':0,'Margin (pixels)':0}); g=json.loads(G())
    ok('layout adds a middle column guide', any(x['axis']=='v' and abs(x['pos']-W/2)<0.01 for x in g), g)
    n=len(g); run('view-new-guide-layout'); dlg({'Columns':2,'Rows':0,'Gutter (pixels)':0,'Margin (pixels)':0}); ok('repeating a layout does not duplicate guides', len(json.loads(G()))==n)
    run('view-lock-guides'); ok('locked flag set', E("e.guidesLocked")==True)
    run('view-lock-guides'); ok('unlocked again', E("e.guidesLocked")==False)
    pg.evaluate("()=>{const e=window.__editor;const c=document.createElement('canvas');c.width=40;c.height=30;c.getContext('2d').fillRect(0,0,40,30);const L=e.doc.addImage(c,'box','image',false);L.cx=100;L.cy=80;e.doc.commit('t');e.selectLayers([L.id],'replace');e.emit()}"); pg.wait_for_timeout(800)
    run('view-guides-from-shape'); g=json.loads(G())
    ok('guides added along the layer edges', all(any(x['axis']==a and abs(x['pos']-v)<0.6 for x in g) for a,v in [('v',80),('v',120),('h',65),('h',95)]), g)
    run('view-snap-bounds'); ok('snap to bounds on', E("e.snapBounds")==True)
    run('view-clear-guides'); ok('clear guides empties the list', json.loads(G())==[])
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
