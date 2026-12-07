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
    run('file-generate-image-assets'); ok('nothing named like a file -> not run', E("window.__saved===undefined"))
    E("(d.layers.forEach(l=>{if(l.kind==='image'&&!window.__n){l.name='hero.png, hero@2x.png';window.__n=1}}),d.layers.map(l=>l.name).join('|'))")
    names=E("d.layers.map(l=>l.name)"); print(names)
    run('file-generate-image-assets'); pg.wait_for_function("()=>window.__saved",timeout=20000)
    z=base64.b64decode(pg.evaluate("()=>window.__saved.base64")); import re
    files=re.findall(rb'(hero[^\x00-\x1f]*?\.png)',z); print(files)
    ok('zip has hero.png and hero@2x.png', b'hero.png' in z and b'hero@2x.png' in z)
    ok('no page errors', not errs, errs)
report()
