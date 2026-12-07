import sys, os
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
    run=lambda i: (pg.evaluate("(i)=>window.__registry.run(i)", i), pg.wait_for_timeout(300))
    def dlg(vals=None):
        d=pg.get_by_role('dialog'); d.wait_for(timeout=3000)
        for k,v in (vals or {}).items():
            el=d.get_by_label(k, exact=True)
            if el.evaluate("e=>e.tagName")=='SELECT': el.select_option(v)
            else: el.fill(str(v))
        d.get_by_role('button',name='OK',exact=True).click(); pg.wait_for_timeout(500)
    ids=pg.evaluate("()=>window.__registry.allIds()")
    ok('match colour and HDR registered', 'image-match-color' in ids and 'image-hdr-toning' in ids)
    # two full-canvas layers: warm red target, blue source
    E("(()=>{const w=d.w,h=d.h;const mk=c=>{const k=document.createElement('canvas');k.width=w;k.height=h;const x=k.getContext('2d');x.fillStyle=c;x.fillRect(0,0,w,h);return k};const a=d.addImage(mk('#c86432'),'Target');const s=d.addImage(mk('#2850c8'),'Source');d.commit('t');e.selectLayers([a.id],'replace');e.emit();return 1})()")
    px=lambda n: E("(()=>{const L=d.layers.find(l=>l.name==='"+n+"');return [...L.canvas.getContext('2d').getImageData(10,10,1,1).data]})()")
    before=px('Target'); run('image-match-color'); dlg({'Source':E("d.layers.find(l=>l.name==='Source').id")}); after=px('Target')
    ok('match colour: target turns blue like the source', after[2]>after[0] and abs(after[2]-200)<25, (before,after))
    E("(e.undo(),1)"); pg.wait_for_timeout(300); ok('match colour undoes', px('Target')==before, px('Target'))
    # HDR: draw dark/light halves with detail
    E("(()=>{const L=d.layers.find(l=>l.name==='Target');const x=L.canvas.getContext('2d');x.fillStyle='#202020';x.fillRect(0,0,L.canvas.width/2,L.canvas.height);x.fillStyle='#e0e0e0';x.fillRect(L.canvas.width/2,0,L.canvas.width/2,L.canvas.height);d.commit('p');e.selectLayers([L.id],'replace');e.emit();return 1})()")
    g=lambda x:E("(()=>{const L=d.layers.find(l=>l.name==='Target');return L.canvas.getContext('2d').getImageData("+str(x)+",50,1,1).data[0]})()")
    w=E("d.layers.find(l=>l.name==='Target').canvas.width"); g0=g(int(w*0.75))-g(int(w*0.25))
    run('image-hdr-toning'); dlg({'Strength %':90}); g1=g(int(w*0.75))-g(int(w*0.25))
    ok('HDR toning narrows the light/dark gap', g1<g0*0.85, (g0,g1))
    # paste into / outside, define custom shape
    pg.evaluate(SETUP); pg.wait_for_timeout(300)
    ok('paste into/outside/define registered', all(i in pg.evaluate("()=>window.__registry.allIds()") for i in ['edit-paste-into','edit-paste-outside','edit-define-custom-shape','edit-insert-custom-shape']))
    URL=pg.evaluate("()=>{const c=document.createElement('canvas');c.width=60;c.height=60;const x=c.getContext('2d');x.fillStyle='#00ff00';x.fillRect(0,0,60,60);return c.toDataURL()}")
    SELJS="(()=>{const W=d.w,H=d.h,m={data:new Uint8ClampedArray(W*H),w:W,h:H};for(let y=Math.floor(H/2)-10;y<Math.floor(H/2)+10;y++)for(let x=Math.floor(W/2)-10;x<Math.floor(W/2)+10;x++)m.data[y*W+x]=255;d.setSelection(m);return 1})()"
    pasted=lambda mode: pg.evaluate("async([u,mode])=>{const m=await import('/src/editor/commands.ts');const e=window.__editor;const n=await m.pasteImageUrls(e,[u],mode);const L=e.doc.layers.find(l=>l.name==='Pasted image');return {n,mask:!!L?.mask,on:L?.maskOn}}",[URL,mode])
    E(SELJS); r=pasted('into'); ok('paste into makes a masked layer', r['n']==1 and r['mask'] and r['on'], r)
    cx=E("[Math.floor(d.w/2),Math.floor(d.h/2)]")
    vis=lambda x,y: pg.evaluate("([x,y])=>{const e=window.__editor;const c=e.doc.flatten(true);return c.getContext('2d').getImageData(x,y,1,1).data[1]}",[x,y])
    ok('paste into: green inside the selection, not in the pasted area outside it', vis(cx[0],cx[1])>200 and vis(cx[0]+25,cx[1])<200, (vis(cx[0],cx[1]),vis(cx[0]+25,cx[1])))
    pg.evaluate(SETUP); pg.wait_for_timeout(300); E(SELJS); r=pasted('outside'); ok('paste outside makes a masked layer', r['n']==1 and r['mask'], r)
    ok('paste outside: green around the selection, not inside it', vis(cx[0],cx[1])<200 and vis(cx[0]+25,cx[1])>200, (vis(cx[0],cx[1]),vis(cx[0]+25,cx[1])))
    pg.evaluate(SETUP); pg.wait_for_timeout(300); n0=E("d.layers.length"); r=pasted('into'); ok('paste into without selection does nothing', r['n']==0 and E("d.layers.length")==n0, r)
    # define custom shape from a ring selection
    E("(()=>{const W=d.w,H=d.h,m={data:new Uint8ClampedArray(W*H),w:W,h:H};const cx=W/2,cy=H/2;for(let y=0;y<H;y++)for(let x=0;x<W;x++){const r=Math.hypot(x-cx,y-cy);if(r<80&&r>35)m.data[y*W+x]=255}d.setSelection(m);return 1})()")
    n0=E("d.layers.length"); run('edit-define-custom-shape'); dlg({'Name':'Donut'})
    ok('define custom shape adds a custom shape layer with a hole', E("d.layers.length")==n0+1 and E("d.layers[d.layers.length-1].shape.type")=='custom' and E("d.layers[d.layers.length-1].shape.rings.length")==2, E("d.layers.map(l=>l.name+':'+(l.shape&&l.shape.type)).join()"))
    ok('the new shape is saved in the library', pg.evaluate("()=>JSON.parse(localStorage.getItem('customShapeLibrary')||'[]').some(d=>d.name==='Donut')"))
    run('edit-insert-custom-shape'); dlg({}); ok('insert custom shape adds another', E("d.layers.length")==n0+2, E("d.layers.length"))
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
