import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
from h import SETUP, ok, report
import base64
import base64
MOCK=open('mock.js').read()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1600,'height':1000}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script(MOCK); pg.add_init_script("(()=>{const o=window.studio;const ed=new Proxy(o.editor,{get:(t,k)=>k==='exportFile'?(async a=>{window.__saved=a;return {ok:true,path:'x'}}):t[k]});window.studio=new Proxy(o,{get:(t,k)=>k==='editor'?ed:t[k]})})()")
    pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200); pg.evaluate(SETUP); pg.wait_for_timeout(300)
    E=lambda js: pg.evaluate("()=>{const e=window.__editor;const d=e.doc;return "+js+"}")
    run=lambda i: (pg.evaluate("(i)=>window.__registry.run(i)", i), pg.wait_for_timeout(700))
    def dlg(vals):
        d=pg.get_by_role('dialog'); d.wait_for(timeout=5000)
        for k,v in vals.items():
            f=d.get_by_label(k, exact=True)
            if f.evaluate("e=>e.tagName")=='SELECT': f.select_option(v)
            else: f.fill(v)
        d.get_by_role('button',name='OK',exact=True).click(); pg.wait_for_timeout(1000)
    st=lambda: pg.evaluate("()=>JSON.parse(localStorage.getItem('ai-image-studio.workspace.v1')||'{}')")
    T=lambda t: pg.locator(f'[data-testid="{t}"]')
    # Units & Rulers + Print Size
    run('prefs-units-rulers'); dlg({'Ruler units':'cm','Resolution (pixels per inch)':'254'}); pr=pg.evaluate("()=>JSON.parse(localStorage.getItem('editorPrefs'))")
    ok('units saved', pr.get('rulerUnit')=='cm' and pr.get('docPpi')==254, pr)
    run('view-print-size'); pg.wait_for_timeout(300); z=E('e.view.zoom'); ok('Print Size at 254 ppi -> zoom 96/254', abs(z-96/254)<0.002, z)
    run('prefs-units-rulers'); dlg({'Ruler units':'px','Resolution (pixels per inch)':'96'}); run('view-print-size'); pg.wait_for_timeout(300); ok('at 96 ppi Print Size is 100%', abs(E('e.view.zoom')-1)<0.002, E('e.view.zoom'))
    E("(e.zoomAt(1),1)")
    rul=lambda: pg.evaluate("()=>{const c=[...document.querySelectorAll('canvas')].filter(c=>c.className.includes('pointer-events-none')||c.style.pointerEvents==='none');let h=0;for(const k of c){try{const x=k.getContext('2d');const d=x.getImageData(0,0,Math.min(k.width,600),24).data;for(let i=0;i<d.length;i+=4)h=(h*31+d[i]+d[i+1]*3+d[i+2]*7)>>>0}catch(e){}}return h}")
    run('view-rulers') if False else None
    pg.evaluate("()=>{const k='ai-image-studio.workspace.v1';const o=JSON.parse(localStorage.getItem(k)||'{}');o.rulers=true;localStorage.setItem(k,JSON.stringify(o))}")
    pg.reload(); pg.wait_for_timeout(2500); pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1500); pg.evaluate(SETUP); pg.wait_for_timeout(600)
    h_px=rul()
    run('prefs-units-rulers'); dlg({'Ruler units':'cm','Resolution (pixels per inch)':'254'}); pg.wait_for_timeout(600); h_cm=rul()
    ok('ruler strip draws differently in centimetres', h_px!=h_cm and h_px!=0, [h_px,h_cm])
    run('prefs-units-rulers'); dlg({'Ruler units':'px','Resolution (pixels per inch)':'300'})
    # Snap To Slices
    E("(d.slices.push({id:'s1',name:'s',x:100,y:100,w:60,h:40}),e.snapOn=true,e.snapBounds=false,e.snapGrid=false,e.snapLayers=false,e.guideAll=[],1)")
    snap=lambda x,y: pg.evaluate('([x,y])=>{const p=window.__editor.snapPoint({x,y},"marquee");return [p.x,p.y]}',[x,y])
    ok('off: no slice snapping', snap(158,98)==[158,98], snap(158,98))
    run('view-snap-slices'); ok('on: snaps to slice right edge 160 and top 100', snap(158,98)==[160,100], snap(158,98))
    ok('far away: unchanged', snap(300,300)==[300,300])
    run('view-snap-slices'); ok('toggles off', snap(158,98)==[158,98])
    # Exit
    pg.evaluate("()=>{window.__closed=0;window.close=()=>{window.__closed++};window.confirm=()=>window.__confirm}")
    pg.evaluate("()=>{window.__confirm=false;window.__editor.dirty=false}"); run('file-exit'); ok('Exit with nothing unsaved closes the window', E('1') and pg.evaluate('()=>window.__closed')==1)
    pg.evaluate("()=>{window.__confirm=false;window.__editor.dirty=true}"); run('file-exit'); ok('Exit with unsaved changes asks, and No keeps the app open', pg.evaluate('()=>window.__closed')==1)
    pg.evaluate("()=>{window.__confirm=true}"); run('file-exit'); ok('Yes closes', pg.evaluate('()=>window.__closed')==2)
    # Lock Workspace
    ok('tabs are draggable before locking', pg.locator('[data-testid=panel-float-layers]').count()==1)
    run('window-lock-workspace'); pg.wait_for_timeout(400)
    ok('locked: no Float button and no panel menu', pg.locator('[data-testid=panel-float-layers]').count()==0 and pg.locator('[data-testid=panel-menu-layers]').count()==0)
    ok('locked: section header not draggable', pg.locator('[data-testid=panel-toggle-layers]').locator('xpath=..').get_attribute('draggable') in (None,'false'), pg.locator('[data-testid=panel-toggle-layers]').locator('xpath=..').get_attribute('draggable'))
    run('window-float-layers'); pg.wait_for_timeout(300); fb=T('float-layers').bounding_box(); h=T('float-layers').locator('header').bounding_box()
    pg.mouse.move(h['x']+60,h['y']+10); pg.mouse.down(); pg.mouse.move(h['x']+200,h['y']+90,steps=4); pg.mouse.up(); pg.wait_for_timeout(300); f2=T('float-layers').bounding_box()
    ok('locked: a floating window cannot be dragged', abs(f2['x']-fb['x'])<2 and abs(f2['y']-fb['y'])<2, [fb,f2])
    run('window-dock-all-floating'); run('window-lock-workspace'); pg.wait_for_timeout(400)
    ok('unlocked: Float button is back', pg.locator('[data-testid=panel-float-layers]').count()==1)
    ok('no page errors', not errs, errs)
report()
