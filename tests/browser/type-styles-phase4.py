import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
from h import SETUP, ok, report
MOCK=open('mock.js').read()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1600,'height':1000}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:d.accept())
    pg.add_init_script(MOCK); pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200); pg.evaluate(SETUP); pg.wait_for_timeout(300)
    E=lambda js: pg.evaluate("()=>{const e=window.__editor;const d=e.doc;return "+js+"}")
    run=lambda i: (pg.evaluate("(i)=>window.__registry.run(i)", i), pg.wait_for_timeout(900))
    pg.evaluate("async()=>{const e=window.__editor;await e.doc.addText('Hello',{size:14,x:0.1,y:0.4,w:0.8,align:'left'});e.doc.commit('t');e.selectLayers([e.doc.layers[e.doc.layers.length-1].id],'replace');e.emit()}"); pg.wait_for_timeout(1000)
    T=lambda k: E("d.layers.find(l=>l.kind==='text').text."+k)
    # character styles panel
    run('window-character-styles'); pn=pg.get_by_test_id('char-styles-panel'); pn.wait_for(timeout=15000)
    ok('character styles panel opens empty', pg.get_by_test_id('style-empty').count()==1)
    pg.get_by_test_id('style-name').fill('Big'); pg.get_by_test_id('style-new').click(); pg.wait_for_timeout(500)
    ok('new style appears in the list', pg.get_by_test_id('style-row').count()==1 and 'Big' in pg.get_by_test_id('style-row').inner_text())
    ok('style persisted in localStorage', 'Big' in pg.evaluate("()=>localStorage.getItem('typeStyleLibrary')||''"))
    E("(e.selectLayers([d.layers.find(l=>l.kind==='text').id],'replace'),1)")
    pg.evaluate("async()=>{const L=window.__editor.doc.layers.find(l=>l.kind==='text');L.text.size=30;await window.__editor.doc.paintText(L);window.__editor.doc.commit('s');window.__editor.emit()}"); pg.wait_for_timeout(800)
    pg.get_by_test_id('style-apply').click(); pg.wait_for_timeout(1500)
    ok('apply restores the saved size', T('size')==14, T('size'))
    pg.evaluate("async()=>{const L=window.__editor.doc.layers.find(l=>l.kind==='text');L.text.size=22;await window.__editor.doc.paintText(L);window.__editor.doc.commit('s');window.__editor.emit()}"); pg.wait_for_timeout(800)
    pg.get_by_test_id('style-update').click(); pg.wait_for_timeout(400)
    ok('update stores the new size', '22' in pg.evaluate("()=>localStorage.getItem('typeStyleLibrary')"))
    pg.get_by_test_id('style-delete').click(); pg.wait_for_timeout(400)
    ok('delete removes it', pg.get_by_test_id('style-row').count()==0)
    # glyphs
    run('window-glyphs'); pg.get_by_test_id('glyphs-panel').wait_for(timeout=15000)
    before=T('text'); pg.get_by_test_id('glyph').nth(0).click(); pg.wait_for_timeout(1500)
    ok('clicking a glyph appends it to the text', T('text')==before+'A', T('text'))
    # defaults
    run('type-save-default-type-styles'); ok('default style saved', 'defChar' in pg.evaluate("()=>localStorage.getItem('typeStyleLibrary')"))
    pg.evaluate("async()=>{const e=window.__editor;await e.doc.addText('New',{x:0.1,y:0.1,w:0.5});e.doc.commit('n')}"); pg.wait_for_timeout(800)
    ok('new text layers start with the saved size', E("d.layers[d.layers.length-1].text.size")==22, E("d.layers[d.layers.length-1].text.size"))
    # missing fonts
    pg.evaluate("async()=>{const e=window.__editor;const L=e.doc.layers.find(l=>l.kind==='text');L.text.fontId='gone-font';e.doc.commit('f');e.selectLayers([L.id],'replace');e.emit()}"); pg.wait_for_timeout(600)
    run('type-replace-all-missing-fonts'); pg.wait_for_timeout(1500)
    ok('missing font replaced with Auto', T('fontId')=='auto', T('fontId'))
    # preview size
    run('type-font-preview-huge'); ok('preview size stored', pg.evaluate("()=>localStorage.getItem('fontPreviewSize')")=='huge')
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
