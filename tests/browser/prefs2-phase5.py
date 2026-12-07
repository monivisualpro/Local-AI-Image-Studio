import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
from h import SETUP, ok, report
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
        for k,v in vals.items(): d.get_by_label(k, exact=True).select_option(v)
        d.get_by_role('button',name='OK',exact=True).click(); pg.wait_for_timeout(1000)
    st=lambda: pg.evaluate("()=>JSON.parse(localStorage.getItem('ai-image-studio.workspace.v1')||'{}')")
    run('prefs-workspace'); dlg({'Panels':'tabs','Toolbox columns':'2'}); s=st(); ok('workspace prefs applied', s.get('dockStack')==False and s.get('toolsWide')==True, [s.get('dockStack'),s.get('toolsWide')])
    run('prefs-workspace'); dlg({'Panels':'stack','Toolbox columns':'1'}); s=st(); ok('and can be put back', s.get('dockStack')==True and s.get('toolsWide')==False)
    run('prefs-interface'); dlg({'Colour theme':'darkgrey','Floating task bar':'0'}); ok('theme and task bar applied', E("document.documentElement.getAttribute('data-theme')||document.body.className")!=None and st().get('taskBar')==False and 'darkgrey' in pg.evaluate("()=>JSON.stringify(Object.entries(localStorage))"), pg.evaluate("()=>JSON.stringify(Object.entries(localStorage)).slice(0,300)"))
    run('prefs-interface'); dlg({'Colour theme':'navy','Floating task bar':'1'})
    run('prefs-interface'); opts=pg.get_by_role('dialog').get_by_label('Colour theme',exact=True).locator('option').all_inner_texts()
    ok('interface offers only dark themes', opts==['Studio Navy','Dark Grey','Medium Grey'], opts)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(500)
    run('prefs-type'); dlg({'Font list preview':'large'}); ok('type preview stored', pg.evaluate("()=>localStorage.getItem('fontPreviewSize')")=='large')
    run('prefs-type'); dlg({'Font list preview':'off'}); ok('Names only removes it', pg.evaluate("()=>localStorage.getItem('fontPreviewSize')") is None)
    # cursors
    E("(e.setTool('brush'),e.opt.size=60,e.zoomAt(1),1)"); pg.wait_for_timeout(1500)
    PX="""async()=>{const e=window.__editor;e.cursor={x:e.doc.w/2,y:e.doc.h/2};e.emit();await new Promise(r=>setTimeout(r,2500));const v=e.view,c=document.querySelector('canvas.touch-none');const sx=Math.round(v.ox+v.zoom*e.doc.w/2),sy=Math.round(v.oy+v.zoom*e.doc.h/2),r=30*v.zoom;const k=c.width/c.clientWidth;const ctx=c.getContext('2d');const bright=(x,y)=>{const d=ctx.getImageData(Math.round(x*k),Math.round(y*k),1,1).data;return d[0]>150&&d[1]>150&&d[2]>150};const any=(xs,ys)=>{for(const x of xs)for(const y of ys)if(bright(x,y))return true;return false};const R=n=>Array.from({length:n},(_,i)=>i);return {ring:any([sx+r-3,sx+r-2,sx+r-1,sx+r],[sy-5,sy-4,sy-3]),cross:any([sx+3,sx+4,sx+5,sx+6],[sy-1,sy,sy+1])}}"""
    run('prefs-cursors'); dlg({'Painting cursor':'cross'}); pg.wait_for_timeout(1500); r=pg.evaluate(PX)
    ok('cross-hair only: no size ring, but a cross', r['ring']==False and r['cross']==True, r)
    run('prefs-cursors'); dlg({'Painting cursor':'outline'}); pg.wait_for_timeout(1500); r=pg.evaluate(PX)
    ok('outline: ring but no cross', r['ring']==True and r['cross']==False, r)
    # history log
    E("(d.commit('First edit'),d.commit('Second edit'),1)")
    run('prefs-history-log'); pg.wait_for_function("()=>window.__saved",timeout=15000)
    txt=base64.b64decode(pg.evaluate("()=>window.__saved.base64")).decode()
    ok('history log lists the steps', 'First edit' in txt and 'Second edit' in txt and '<- current state' in txt, txt[:300])
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
