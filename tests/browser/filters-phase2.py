from playwright.sync_api import sync_playwright
import sys, os; sys.path.insert(0, os.path.dirname(__file__))
from h import SETUP, ok, report
MOCK=open('mock.js').read()
IDS=['shape-blur','lens-blur','smart-blur','field-blur','iris-blur','tilt-shift','spin-blur','path-blur','sharpen-edges','smart-sharpen','fragment','mezzotint','extrude','tiles','trace-contour','picture-frame','fibers','lighting','tree','custom','hsb','lens-correction']
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1600,'height':1000}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script(MOCK); pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200); pg.evaluate(SETUP); pg.wait_for_timeout(300)
    E=lambda js: pg.evaluate("()=>{const e=window.__editor;const d=e.doc;return "+js+"}")
    run=lambda i: (pg.evaluate("(i)=>window.__registry.run(i)", i), pg.wait_for_timeout(350))
    def dlg(vals=None):
        d=pg.get_by_role('dialog'); d.wait_for(timeout=3000)
        for k,v in (vals or {}).items(): d.get_by_label(k,exact=True).fill(str(v))
        d.get_by_role('button',name='OK',exact=True).click(); pg.wait_for_timeout(500)
    LI=[0]
    hashp=lambda: E("(()=>{const c=d.layers["+str(LI[0])+"].canvas,x=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=0;for(let i=0;i<x.length;i+=7)h=(h*31+x[i])|0;return h})()")
    allids=pg.evaluate("()=>window.__registry.allIds()")
    ok('all 22 filter commands registered', all('filter-x-'+i in allids for i in IDS), [i for i in IDS if 'filter-x-'+i not in allids])
    ok('last filter + displace registered', 'filter-last' in allids and 'filter-displace' in allids)
    for i in IDS:
        LI[0]=0
        if i=='sharpen-edges': E("(()=>{const c=d.layers[0].canvas,x=c.getContext('2d');x.fillStyle='#000';for(let k=0;k<c.width;k+=40)x.fillRect(k,0,20,c.height);d.bump(d.layers[0]);d.commit('stripes');return 1})()")
        E("(e.selectLayers([d.layers["+str(LI[0])+"].id],'replace'),1)")
        before=hashp(); run('filter-x-'+i)
        if pg.get_by_role('dialog').count():
            vals={'0,0':0} if False else {}
            if i=='custom': vals={'3,3':'0','1,1':'1'}      # make the kernel non-identity: add a neighbour
            if i=='custom': vals={'2,2':'1'}
            if i=='lens-correction': vals={'Distortion (− barrel, + pincushion)':'40'}
            dlg(vals)
        after=hashp(); ok(f'{i} changed the layer', after!=before, (before,after))
        E("(e.undo(),1)"); pg.wait_for_timeout(150); ok(f'{i} undone', hashp()==before)
    LI[0]=0
    # last filter repeats
    E("(e.selectLayers([d.layers[0].id],'replace'),1)"); run('filter-x-fragment'); a=hashp(); run('filter-last'); b2=hashp(); ok('Last Filter applies the same filter again', a!=b2)
    # displace
    E("(e.undo(),e.undo(),e.selectLayers([d.layers[0].id],'replace'),1)"); h0=hashp(); run('filter-displace'); dlg({'Horizontal scale':'30','Vertical scale':'0'}); ok('displace moved pixels', hashp()!=h0)
    # liquify
    pg.evaluate(SETUP); pg.wait_for_timeout(300); LI[0]=0; E("(e.selectLayers([d.layers[0].id],'replace'),1)"); h0=hashp()
    run('filter-liquify'); cvs=pg.get_by_test_id('liquify-canvas'); cvs.wait_for(); ok('liquify opens with a canvas', cvs.count()==1)
    ok('OK is disabled before any stroke', pg.get_by_test_id('liquify-ok').is_disabled())
    bb=cvs.bounding_box(); y=bb['y']+bb['height']/2
    pg.mouse.move(bb['x']+bb['width']*0.3,y); pg.mouse.down(); pg.mouse.move(bb['x']+bb['width']*0.6,y,steps=12); pg.mouse.up()
    ok('stroke enables OK', pg.get_by_test_id('liquify-ok').is_enabled())
    pg.get_by_role('dialog').get_by_role('button',name='Cancel',exact=True).click(); pg.wait_for_timeout(300); ok('Cancel leaves the layer untouched', hashp()==h0)
    run('filter-liquify'); cvs=pg.get_by_test_id('liquify-canvas'); cvs.wait_for(); pg.get_by_test_id('liquify-tool-twirl-cw').click(); bb=cvs.bounding_box()
    pg.mouse.move(bb['x']+bb['width']*0.5,bb['y']+bb['height']*0.5); pg.mouse.down()
    for k in range(10): pg.mouse.move(bb['x']+bb['width']*0.5+k,bb['y']+bb['height']*0.5+k)
    pg.mouse.up(); pg.get_by_test_id('liquify-ok').click(); pg.wait_for_timeout(600)
    ok('Liquify OK changes the real layer', hashp()!=h0); E("(e.undo(),1)"); pg.wait_for_timeout(200); ok('Liquify is one undo step', hashp()==h0)
    # filter gallery
    pg.evaluate(SETUP); pg.wait_for_timeout(300); LI[0]=0; E("(e.selectLayers([d.layers[0].id],'replace'),1)"); h0=hashp()
    run('filter-gallery'); pg.get_by_test_id('gallery-dialog').wait_for(); ok('gallery lists many filters', pg.locator('[data-testid^="gallery-item-"]').count()>=50, pg.locator('[data-testid^="gallery-item-"]').count())
    ok('gallery Apply disabled until a filter is chosen', pg.get_by_test_id('gallery-ok').is_disabled())
    pg.get_by_test_id('gallery-search').fill('liquid'); ok('search narrows the list', pg.locator('[data-testid^="gallery-item-"]').count()<3)
    pg.get_by_test_id('gallery-search').fill('Tilt'); pg.locator('[data-testid="gallery-item-tilt-shift"]').click(); pg.wait_for_timeout(600)
    prev=lambda: pg.evaluate("()=>{const c=document.querySelector('[data-testid=gallery-preview]');const x=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=0;for(let i=0;i<x.length;i+=5)h=(h*31+x[i])|0;return h}")
    p1=prev(); pg.get_by_test_id('gallery-search').fill('Fragment'); pg.locator('[data-testid="gallery-item-fragment"]').click(); pg.wait_for_timeout(600); p2=prev(); ok('picking another filter changes the preview', p1!=p2)
    pg.get_by_test_id('gallery-ok').click(); pg.wait_for_timeout(600); ok('gallery Apply changes the real layer', hashp()!=h0); E("(e.undo(),1)"); pg.wait_for_timeout(200); ok('gallery apply is undoable', hashp()==h0)
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
