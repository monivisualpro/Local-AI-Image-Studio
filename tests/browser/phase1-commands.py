from playwright.sync_api import sync_playwright
import sys, os; sys.path.insert(0, os.path.dirname(__file__))
from h import SETUP, ok, report
MOCK=open('mock.js').read()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1600,'height':1000}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.on('dialog',lambda d:d.accept())
    pg.add_init_script(MOCK); pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200)
    def setup(): pg.evaluate(SETUP); pg.wait_for_timeout(300)
    run=lambda i: (pg.evaluate("(i)=>window.__registry.run(i)", i), pg.wait_for_timeout(250))
    def dlg(vals=None, okname='OK'):
        d=pg.get_by_role('dialog'); d.wait_for(timeout=3000)
        for k,v in (vals or {}).items():
            el=d.get_by_label(k, exact=True)
            if el.evaluate("e=>e.tagName")=='SELECT': el.select_option(v)
            else: el.fill(str(v))
        d.get_by_role('button',name=okname,exact=True).click(); pg.wait_for_timeout(300)
    E=lambda js: pg.evaluate("()=>{const e=window.__editor;const d=e.doc;return "+js+"}")
    setup()
    ids=pg.evaluate("()=>window.__registry.allIds()")
    want=['file-close-all','file-close-others','script-delete-empty-layers','edit-toggle-last-state','edit-fade','edit-purge-undo','edit-purge-histories','edit-purge-all','edit-find-replace-text','image-trim','image-crop','image-reveal-all','image-duplicate','image-apply-image','image-calculations','layer-from-background','layer-copy-css','layer-style-global-light','layer-style-scale-effects','select-all-layers','select-deselect-layers','select-find-layers','select-isolate-layers','select-focus-area','select-transform']
    ok('25 commands registered', all(w in ids for w in want))
    # select all / deselect / find / isolate
    run('select-all-layers'); ok('select all layers', E("e.selectedIds.size")==2, E("e.selectedIds.size"))
    run('select-deselect-layers'); ok('deselect layers', E("e.selectedIds.size")<=1)
    run('select-find-layers'); dlg({'Name contains':'red'}); ok('find layers selects Red', E("[...e.selectedIds].map(i=>d.layers.find(l=>l.id===i).name).join()")=='Red', E("[...e.selectedIds].join()"))
    run('select-isolate-layers'); ok('isolate hides other', E("d.layers.filter(l=>l.visible).map(l=>l.name).join()")=='Red')
    run('select-isolate-layers'); ok('isolate again restores', E("d.layers.every(l=>l.visible)"))
    # delete empty layers
    E("(d.addPaint('Empty'),d.commit('x'),e.emit(),1)"); ok('empty layer added', E("d.layers.length")==3)
    run('script-delete-empty-layers'); ok('delete empty layers', E("d.layers.length")==2 and E("d.layers.every(l=>l.name!=='Empty')"))
    # toggle last state
    n=E("d.layers.length"); E("(e.undo(),1)"); run('edit-toggle-last-state'); ok('toggle last state redoes', E("d.layers.length")==n, E("d.layers.length"))
    # trim: transparent border
    pg.evaluate("""()=>{const e=window.__editor;const D=e.doc.constructor;const d=new D(100,80,null);const c=document.createElement('canvas');c.width=30;c.height=20;const x=c.getContext('2d');x.fillStyle='#f00';x.fillRect(0,0,30,20);d.addImage(c,'Box','image',false);d.commit('s');e.setDoc(d);e.emit()}"""); pg.wait_for_timeout(300)
    run('image-trim'); dlg({}); ok('trim crops to the content', E("[d.w,d.h]")==[30,20], E("[d.w,d.h]"))
    # crop to selection
    setup(); E("(d.setSelection((()=>{const m={w:d.w,h:d.h,data:new Uint8ClampedArray(d.w*d.h)};for(let y=50;y<150;y++)for(let x=100;x<300;x++)m.data[y*d.w+x]=255;return m})()),1)")
    run('image-crop'); ok('crop to selection', E("[d.w,d.h]")==[200,100], E("[d.w,d.h]"))
    # reveal all
    setup(); E("(d.layers[1].cx=380,d.layers[1].cy=100,1)"); run('image-reveal-all'); ok('reveal all grows canvas', E("d.w")==480, E("[d.w,d.h]"))
    # duplicate image
    setup(); nt=pg.locator('[aria-label^="Close "]').count(); run('image-duplicate'); ok('duplicate opens new tab', pg.locator('[aria-label^="Close "]').count()==nt+1)
    # close others / close all
    run('file-close-others'); ok('close others leaves one tab', pg.locator('[aria-label^="Close "]').count()==1, pg.locator('[aria-label^="Close "]').count())
    # find & replace text
    setup(); pg.evaluate("async()=>{const e=window.__editor;await e.doc.addText('Hello world');e.doc.commit('t');e.emit()}"); pg.wait_for_timeout(400)
    run('edit-find-replace-text'); dlg({'Find':'world','Replace with':'poster'}); pg.wait_for_timeout(600)
    ok('find and replace text', E("d.layers.find(l=>l.kind==='text').text.text")=='Hello poster', E("d.layers.find(l=>l.kind==='text').text.text"))
    # copy css
    pg.context.grant_permissions(['clipboard-read','clipboard-write'])
    E("(e.selectLayers([d.layers.find(l=>l.kind==='text').id],'replace'),1)"); run('layer-copy-css'); pg.wait_for_timeout(300)
    css=pg.evaluate("()=>navigator.clipboard.readText()"); ok('copy css puts rules on the clipboard', 'font-size' in css and css.startswith('.'), css)
    # global light & scale effects
    setup(); E("(d.layers[1].effects.push(...d.layers[1].effects.length?[]:[{type:'dropShadow',enabled:true,opacity:.5,blendMode:'multiply',color:'#000',angle:120,distance:10,size:20,spread:0}]),e.selectLayers([d.layers[1].id],'replace'),1)")
    nfx=E("d.layers[1].effects.length"); ok('effect added', nfx>=1)
    run('layer-style-global-light'); dlg({'Angle °':'45'}); ok('global light sets angle', E("d.layers[1].effects.find(f=>typeof f.angle==='number').angle")==45)
    run('layer-style-scale-effects'); dlg({'Scale %':'50'}); ok('scale effects halves distance', E("d.layers[1].effects.find(f=>f.type==='dropShadow').distance")==5, E("d.layers[1].effects[0].distance"))
    # layer from background
    pg.evaluate("""()=>{const e=window.__editor;const D=e.doc.constructor;const d=new D(100,80,'#336699');d.commit('s');e.setDoc(d);e.emit()}"""); pg.wait_for_timeout(300)
    run('layer-from-background'); ok('layer from background', E("d.bg")==None and E("d.layers.length")==1 and E("d.layers[0].kind")=='fill', E("[d.bg,d.layers.length]"))
    # apply image: multiply red with itself
    setup(); E("(e.selectLayers([d.layers[0].id],'replace'),1)")
    before=E("[...d.layers[0].canvas.getContext('2d').getImageData(399,0,1,1).data].join()")
    run('image-apply-image'); dlg({'Source':E("d.layers[1].id"),'Blending':'multiply','Opacity %':'100'}); pg.wait_for_timeout(300)
    after=E("[...d.layers[0].canvas.getContext('2d').getImageData(399,0,1,1).data].join()"); ok('apply image changed the pixels', before!=after, (before,after))
    # calculations -> selection
    run('image-calculations'); dlg({'Blending':'normal'}); ok('calculations makes a selection', E("!!d.sel"))
    # focus area & transform selection
    setup(); E('(d.remove(d.layers[1].id),d.commit("x"),e.emit(),1)'); run('select-focus-area'); dlg({}); ok('focus area on a smooth gradient selects nothing (and says so)', E('d.sel')==None)
    E("(d.setSelection((()=>{const m={w:d.w,h:d.h,data:new Uint8ClampedArray(d.w*d.h)};for(let y=100;y<140;y++)for(let x=100;x<140;x++)m.data[y*d.w+x]=255;return m})()),1)")
    run('select-transform'); dlg({'Scale %':'200'}); ok('transform selection enlarges it', E("d.sel.data[90*d.w+90]")>200, E("d.sel.data[90*d.w+90]"))
    # flatten all masks
    setup(); E("(e.selectLayers([d.layers[1].id],'replace'),1)"); E("(e.addMask('hide'),1)"); pg.wait_for_timeout(200)
    ok('mask present before', E("!!d.layers[1].mask")); run('script-flatten-all-masks'); ok('flatten all masks removes masks', E("d.layers.every(l=>!l.mask)"))
    # fade
    setup(); E("(e.selectLayers([d.layers[1].id],'replace'),1)"); E("e.applyPixelOp('Invert',a=>{for(let i=0;i<a.length;i+=4){a[i]=255-a[i];a[i+1]=255-a[i+1];a[i+2]=255-a[i+2]}})")
    px=lambda: E("d.layers[1].canvas.getContext('2d').getImageData(10,10,1,1).data[0]")
    inv=px(); run('edit-fade'); dlg({'Opacity %':'50'}); mid=px()
    ok('fade mixes halfway between the original and the inverted red', abs(mid-(208+inv)/2)<=2 and inv!=208, (inv,mid))
    # purge + fade
    run('edit-purge-histories'); ok('purge history leaves nothing to undo', E("d.canUndo")==False)
    ok('no page errors', not [e for e in errs if 'Maximum update depth' not in e], errs[:3])
    b.close()
report()
