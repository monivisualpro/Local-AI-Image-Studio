import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
from h import SETUP, ok, report
MOCK=open('mock.js').read()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1600,'height':1000}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script(MOCK); pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200); pg.evaluate(SETUP); pg.wait_for_timeout(300)
    E=lambda js: pg.evaluate("()=>{const e=window.__editor;const d=e.doc;return "+js+"}")
    run=lambda i: (pg.evaluate("(i)=>window.__registry.run(i)", i), pg.wait_for_timeout(500))
    TL="d.layers.find(l=>l.kind==='text')"
    BBOX="""(()=>{const L=d.layers.find(l=>l.kind==='text');const c=L.canvas,x=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let x0=1e9,x1=-1,sum=0,mid=0;for(let i=0;i<c.width*c.height;i++){const a=x[i*4+3];if(a){const X=i%c.width;if(X<x0)x0=X;if(X>x1)x1=X;sum+=a;if(a>10&&a<245)mid++}}return {w:x1-x0+1,sum,mid}})()"""
    pg.evaluate("async()=>{const e=window.__editor;await e.doc.addText('1/2 1111 0123',{size:12,x:0.05,y:0.3,w:0.9,align:'left',fontId:'montserrat'});e.doc.commit('t');e.selectLayers([e.doc.layers[e.doc.layers.length-1].id],'replace');e.emit()}"); pg.wait_for_timeout(1500)
    def settle(cond, to=25000):
        try: pg.wait_for_function("()=>{const e=window.__editor;const d=e.doc;return "+cond+"}",timeout=to)
        except Exception: pass
    base=E(BBOX); ok('baseline text painted', base['w']>50, base)
    run('type-numerals-tabular'); settle(f"{TL}.text.ot&&{TL}.text.ot.includes('tnum')"); pg.wait_for_timeout(2500)
    t=E(BBOX); ok('tabular numerals change the drawn width', t['w']!=base['w'], [base['w'],t['w']])
    ok('feature stored on the layer', E(TL+".text.ot.join()")=='tnum')
    run('type-numerals-default'); pg.wait_for_timeout(2500); d0=E(BBOX); ok('Default numerals restores the original look', d0['w']==base['w'] and E(TL+".text.ot===undefined"), [d0['w'],base['w']])
    run('type-ot-frac'); pg.wait_for_timeout(3000); f=E(BBOX); ok('fractions change the drawn width', f['w']!=base['w'], [base['w'],f['w']])
    run('type-ot-frac'); pg.wait_for_timeout(2500); ok('toggling again turns it off', E(TL+".text.ot===undefined"))
    run('type-ss-03'); pg.wait_for_timeout(1500); ok('stylistic set 3 stored', E(TL+".text.ot.join()")=='ss03')
    run('type-numerals-oldstyle'); pg.wait_for_timeout(1500); ok('numerals keep the stylistic set', E(TL+".text.ot.join()")=='onum,ss03', E(TL+".text.ot.join()"))
    E("(e.undo(),1)"); pg.wait_for_timeout(2500); E(f"(e.selectLayers([{TL}.id],'replace'),1)")
    ok('undo removes the last feature change', E(TL+".text.ot.join()")=='ss03', E(TL+".text.ot&&"+TL+".text.ot.join()"))
    # system fonts cannot carry features
    pg.evaluate("()=>{const L=window.__editor.doc.layers.find(l=>l.kind==='text');L.text.fontId='sys-sans';L.text.ot=[];window.__editor.doc.commit('f');window.__editor.emit()}"); pg.wait_for_timeout(500)
    run('type-ot-dlig')
    try: pg.get_by_text('cannot carry OpenType features').first.wait_for(timeout=20000)
    except Exception: pass
    ok('a system font gets a plain explanation', pg.get_by_text('cannot carry OpenType features').count()>=1)
    # anti-alias
    pg.evaluate("()=>{const L=window.__editor.doc.layers.find(l=>l.kind==='text');L.text.fontId='montserrat';L.text.ot=[];window.__editor.doc.commit('f');window.__editor.emit()}"); pg.wait_for_timeout(500)
    run('type-aa-none'); pg.wait_for_timeout(2500); n=E(BBOX); ok('Anti-Alias None gives hard edges only', n['mid']==0 and n['sum']>0, n)
    run('type-aa-smooth'); pg.wait_for_timeout(2500); sm=E(BBOX); ok('Smooth brings soft edges back', sm['mid']>20, sm)
    run('type-aa-strong'); pg.wait_for_timeout(2500); st=E(BBOX); ok('Strong is heavier than Smooth', st['sum']>sm['sum'], [st['sum'],sm['sum']])
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
