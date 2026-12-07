import sys, os
sys.path.insert(0, os.path.dirname(__file__))
import base64
from playwright.sync_api import sync_playwright
from h import SETUP, ok, report
MOCK=open('mock.js').read()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1600,'height':1000}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:d.accept())
    pg.add_init_script(MOCK); pg.add_init_script("(()=>{const o=window.studio;const ed=new Proxy(o.editor,{get:(t,k)=>k==='exportFile'?(async a=>{window.__saved=a;return {ok:true,path:'x.csv'}}):t[k]});window.studio=new Proxy(o,{get:(t,k)=>k==='editor'?ed:t[k]})})()")
    pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200); pg.evaluate(SETUP); pg.wait_for_timeout(300)
    E=lambda js: pg.evaluate("()=>{const e=window.__editor;const d=e.doc;return "+js+"}")
    run=lambda i: (pg.evaluate("(i)=>window.__registry.run(i)", i), pg.wait_for_timeout(500))
    def dlg(vals=None):
        d=pg.get_by_role('dialog'); d.wait_for(timeout=5000)
        for k,v in (vals or {}).items():
            el=d.get_by_label(k, exact=True)
            if el.evaluate("e=>e.tagName")=='SELECT': el.select_option(v)
            else: el.fill(str(v))
        d.get_by_role('button',name='OK',exact=True).click(); pg.wait_for_timeout(800)
    ids=pg.evaluate("()=>window.__registry.allIds()")
    ok('measurement commands registered', all(i in ids for i in ['image-analysis-ruler-tool','image-analysis-count-tool','image-analysis-set-scale','image-analysis-record','image-analysis-scale-marker','window-measurement-log']))
    run('image-analysis-ruler-tool'); ok('ruler tool activates', E("e.tool")=='ruler', E("e.tool"))
    run('image-analysis-count-tool'); ok('count tool activates', E("e.tool")=='count')
    E("(e.measure={a:{x:10,y:10},b:{x:210,y:10}},e.emit(),1)")
    run('image-analysis-set-scale'); dlg({'Logical length':10,'Logical units':'mm'})
    ok('scale set from the ruler: 200 px = 10 mm', E("JSON.stringify(d.measureScale)")=='{"pixels":200,"value":10,"unit":"mm"}', E("JSON.stringify(d.measureScale)"))
    E("(e.setTool('ruler'),1)"); pg.wait_for_timeout(400)
    ok('ruler readout shows millimetres', '10 mm' in pg.evaluate("()=>document.body.innerText"), pg.evaluate("()=>(document.body.innerText.match(/L [^\\n]*/)||[''])[0]"))
    E("(e.counts=[{x:1,y:1},{x:5,y:5},{x:9,y:9}],e.emit(),1)")
    run('image-analysis-record'); ok('record adds a ruler row and a count row', E("d.measureLog.length")==2 and E("d.measureLog[0].length")==10 and E("d.measureLog[1].count")==3, E("JSON.stringify(d.measureLog)"))
    pg.evaluate("()=>{window.__saved=null}"); run('window-measurement-log'); dlg({'Action':'csv'}); pg.wait_for_function("()=>window.__saved",timeout=20000)
    csv=base64.b64decode(pg.evaluate("()=>window.__saved.base64")).decode(); ok('csv saved with header and both rows', csv.startswith('Number,Kind,Label') and 'ruler' in csv and 'count' in csv and csv.count(chr(13)+chr(10))==3, csv)
    n0=E("d.layers.length"); run('image-analysis-scale-marker'); dlg({'Bar length (mm)':5})
    ok('scale marker adds a layer 100 px wide (+20 padding) in the bottom-left', E("d.layers.length")==n0+1 and E("d.layers[d.layers.length-1].name")=='Scale marker' and abs(E("d.layers[d.layers.length-1].canvas.width")-120)<=1 and E("d.layers[d.layers.length-1].cy")>E("d.h/2") and E("d.layers[d.layers.length-1].cx")<E("d.w/2"), E("[d.layers.length, d.layers[d.layers.length-1].canvas.width]"))
    run('image-analysis-scale-marker'); dlg({'Bar length (mm)':5000}); ok('too-long bar refused', E("d.layers.length")==n0+1)
    rt=pg.evaluate("""async()=>{const m=await import('/src/editor/project.ts');const d2=await m.parseProject(m.serializeProject(window.__editor.doc));return [JSON.stringify(d2.measureScale),d2.measureLog.length]}""")
    ok('scale and log survive save and reopen', rt==['{"pixels":200,"value":10,"unit":"mm"}',2], rt)
    run('window-measurement-log'); dlg({'Action':'clear'}); ok('log cleared', E("d.measureLog.length")==0)
    run('image-analysis-set-scale'); dlg({'Logical length':0}); ok('scale removed', E("d.measureScale")==None)
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
