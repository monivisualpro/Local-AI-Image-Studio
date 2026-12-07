import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
from h import SETUP, ok, report
import json, base64, tempfile, os
MOCK=open('mock.js').read()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1600,'height':1000}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script(MOCK); pg.add_init_script("(()=>{const o=window.studio;const ed=new Proxy(o.editor,{get:(t,k)=>k==='exportFile'?(async a=>{window.__saved=a;return {ok:true,path:'presets.json'}}):t[k]});window.studio=new Proxy(o,{get:(t,k)=>k==='editor'?ed:t[k]})})()")
    pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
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
    pg.evaluate("""()=>{localStorage.setItem('customShapeLibrary',JSON.stringify([{name:'Tri',aspect:1,rings:[[[0,0],[1,0],[0.5,1]]]}]))}""")
    run('prefs-guides-grid'); dlg({'Grid spacing (pixels)':40})
    run('edit-presets-export-import'); dlg({'Action':'export'}); pg.wait_for_function("()=>window.__saved",timeout=15000)
    txt=base64.b64decode(pg.evaluate("()=>window.__saved.base64")).decode(); j=json.loads(txt)
    ok('export file holds shapes and prefs', j['customShapes'][0]['name']=='Tri' and j['prefs']['gridSpacing']==40, list(j.keys()))
    ok('export file names the app', j['app']=='local-ai-image-studio')
    run('prefs-reset'); pg.evaluate("()=>localStorage.removeItem('customShapeLibrary')"); ok('prefs reset before import', pg.evaluate("()=>localStorage.getItem('editorPrefs')") is None)
    # prefs are cached in memory; import must still overwrite them
    f=os.path.join(tempfile.mkdtemp(),'presets.json'); open(f,'w').write(txt)
    with pg.expect_file_chooser() as fc:
        run('edit-presets-export-import'); d=pg.get_by_role('dialog'); d.get_by_label('Action',exact=True).select_option('import'); d.get_by_role('button',name='OK',exact=True).click()
    fc.value.set_files(f); pg.wait_for_timeout(1800)
    ok('imported shape restored', 'Tri' in pg.evaluate("()=>localStorage.getItem('customShapeLibrary')||''"))
    ok('imported prefs restored', '40' in pg.evaluate("()=>localStorage.getItem('editorPrefs')||''"))
    bad=os.path.join(tempfile.mkdtemp(),'bad.json'); open(bad,'w').write('{"hello":1}')
    with pg.expect_file_chooser() as fc:
        run('edit-presets-export-import'); d=pg.get_by_role('dialog'); d.get_by_label('Action',exact=True).select_option('import'); d.get_by_role('button',name='OK',exact=True).click()
    fc.value.set_files(bad); pg.wait_for_timeout(1200)
    ok('a wrong file is refused and nothing changes', 'Tri' in pg.evaluate("()=>localStorage.getItem('customShapeLibrary')||''") and pg.get_by_text('not exported from this app').count()>=1)
    # purge clipboard
    E("(e.selectLayers([d.layers[0].id],'replace'),e.copyLayerStyle(),1)"); ok('style clip exists', E("e.hasLayerStyleClip()")==True)
    run('edit-purge-clipboard'); pg.wait_for_timeout(800); ok('purge forgets the copied style', E("e.hasLayerStyleClip()")==False)
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
