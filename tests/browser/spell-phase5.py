import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import re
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
    run('edit-check-spelling'); pg.wait_for_timeout(500); ok('no text layer -> command disabled/no dialog', pg.get_by_role('dialog').count()==0)
    pg.evaluate("async()=>{const e=window.__editor;await e.doc.addText('Grand opning sale at Moniverse');e.doc.commit('t');e.emit()}"); pg.wait_for_timeout(600)
    pg.evaluate("(i)=>window.__registry.run(i)",'edit-check-spelling')
    d=pg.get_by_role('dialog'); d.wait_for(timeout=30000)
    ok('first word found', 'opning' in d.inner_text(), d.inner_text()[:200])
    opts=d.get_by_label('Change to',exact=True).locator('option').all_inner_texts(); ok('offers opening', 'opening' in opts, opts)
    d.get_by_label('Change to',exact=True).select_option(label='opening')
    d.get_by_role('button',name=re.compile('Next|Finish')).click()
    d=pg.get_by_role('dialog'); d.wait_for(timeout=5000); ok('second word found', 'Moniverse' in d.inner_text(), d.inner_text()[:200])
    d.get_by_label('Change to',exact=True).select_option('add')
    d.get_by_role('button',name=re.compile('Next|Finish')).click(); pg.wait_for_timeout(1500)
    ok('text fixed', E("d.layers[d.layers.length-1].text.text")=='Grand opening sale at Moniverse', E("d.layers[d.layers.length-1].text.text"))
    ok('word kept in personal dictionary', 'Moniverse' in pg.evaluate("()=>localStorage.getItem('personalDictionary')"))
    pg.evaluate("(i)=>window.__registry.run(i)",'edit-check-spelling'); pg.wait_for_timeout(1500); ok('clean text reports nothing to fix', pg.get_by_role('dialog').count()==0)
    E("(e.undo(),1)"); pg.wait_for_timeout(500); ok('undo restores the typo', E("d.layers[d.layers.length-1].text.text")=='Grand opning sale at Moniverse', E("d.layers[d.layers.length-1].text.text"))
    ok('no page errors', not errs, errs)
report()
