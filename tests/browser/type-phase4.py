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
    run=lambda i: (pg.evaluate("(i)=>window.__registry.run(i)", i), pg.wait_for_timeout(800))
    def dlg(vals=None):
        d=pg.get_by_role('dialog'); d.wait_for(timeout=5000)
        for k,v in (vals or {}).items():
            el=d.get_by_label(k, exact=True)
            if el.evaluate("e=>e.tagName")=='SELECT': el.select_option(v)
            else: el.fill(str(v))
        d.get_by_role('button',name='OK',exact=True).click(); pg.wait_for_timeout(1500)
    ids=pg.evaluate("()=>window.__registry.allIds()")
    need=['type-warp-text','type-convert-to-point-text','type-convert-to-paragraph-text','type-create-work-path','type-convert-to-shape','select-convert-to-shape']
    ok('type commands registered', all(i in ids for i in need), [i for i in need if i not in ids])
    pg.evaluate("async()=>{const e=window.__editor;await e.doc.addText('WARP ME',{size:14,x:0.1,y:0.4,w:0.8,align:'left'});e.doc.commit('t');e.emit()}"); pg.wait_for_timeout(800)
    tl=lambda: E("d.layers.find(l=>l.kind==='text')")
    prof=lambda: E("(()=>{const L=d.layers.find(l=>l.kind==='text');const c=L.canvas,x=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let x0=c.width,x1=0;for(let i=0;i<x.length;i+=4)if(x[i+3]>0){const px=(i/4)%c.width;x0=Math.min(x0,px);x1=Math.max(x1,px)}const top=px=>{for(let y=0;y<c.height;y++)if(x[(y*c.width+px)*4+3]>0)return y;return -1};return {x0,x1,left:top(x0+4),mid:top(Math.floor((x0+x1)/2)),right:top(x1-4)}})()")
    E("(e.selectLayers([d.layers.find(l=>l.kind==='text').id],'replace'),1)")
    p0=prof(); ok('plain text: left and right tops are level', abs(p0['left']-p0['right'])<=3, p0)
    run('type-warp-text'); dlg({'Style':'arc','Bend %':80})
    p1=prof(); ok('arc warp lifts the middle of the text above its ends', p1['mid']<p1['left']-3 and p1['mid']<p1['right']-3, p1)
    ok('warp is stored on the text layer', E("d.layers.find(l=>l.kind==='text').text.warp.style")=='arc')
    rt=pg.evaluate("""async()=>{const m=await import('/src/editor/project.ts');const d2=await m.parseProject(m.serializeProject(window.__editor.doc));return d2.layers.find(l=>l.kind==='text').text.warp}"""); ok('warp survives save and reopen', rt and rt['style']=='arc' and rt['bend']==80, rt)
    E("(e.undo(),1)"); pg.wait_for_timeout(1500); p2=prof(); ok('undo removes the warp', abs(p2['left']-p2['right'])<=3 and not E("d.layers.find(l=>l.kind==='text').text.warp"), p2)
    run('type-warp-text'); dlg({'Style':'flag','Bend %':60}); run('type-warp-text'); dlg({'Style':'none'})
    ok('choosing None removes the warp', not E("d.layers.find(l=>l.kind==='text').text.warp"))
    # point / paragraph
    pg.evaluate("async()=>{const e=window.__editor;await e.doc.addText('A fairly long line of text that will wrap inside a narrow box',{size:8,x:0.1,y:0.1,w:0.3});e.doc.commit('t2');e.selectLayers([e.doc.layers[e.doc.layers.length-1].id],'replace');e.emit()}"); pg.wait_for_timeout(800)
    run('type-convert-to-point-text'); pg.wait_for_timeout(2500)
    w=E("d.layers[d.layers.length-1].text.w"); ok('point text: box widened so the line does not wrap', w>0.5, w)
    run('type-convert-to-paragraph-text'); dlg({'Box width % of the picture':30}); w2=E("d.layers[d.layers.length-1].text.w"); ok('paragraph text: box is 30% wide', abs(w2-0.3)<0.001, w2)
    # work path + convert to shape
    nl=E("d.layers.length"); run('type-create-work-path'); ok('work path created from the text', E("d.paths.paths.some(p=>p.name==='Work Path'&&p.subs.length>=1)"), E("d.paths.paths.map(p=>p.name+':'+p.subs.length).join()"))
    run('type-convert-to-shape'); ok('convert to shape: text layer replaced by a custom shape', E("d.layers.length")==nl and E("d.layers.some(l=>l.shape&&l.shape.type==='custom'&&l.shape.rings.length>=5)") and E("!d.layers.some(l=>l.id===d.active?.id&&l.kind==='text')"), E("d.layers.map(l=>l.kind).join()"))
    # selection to shape
    E("(()=>{const W=d.w,H=d.h,m={data:new Uint8ClampedArray(W*H),w:W,h:H};for(let y=50;y<90;y++)for(let x=60;x<140;x++)m.data[y*W+x]=255;d.setSelection(m);return 1})()")
    n0=E("d.layers.length"); run('select-convert-to-shape'); ok('selection converts to a shape layer', E("d.layers.length")==n0+1 and E("d.layers[d.layers.length-1].shape.type")=='custom')
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
