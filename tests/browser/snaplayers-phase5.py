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
    snap=lambda x,y: pg.evaluate('([x,y])=>{const p=window.__editor.snapPoint({x,y},"marquee");return [p.x,p.y]}',[x,y])
    E("(e.selectLayers([d.layers[0].id],'replace'),e.setTool('marquee'),e.snapOn=true,e.snapBounds=false,e.snapGrid=false,e.guideAll=[],1)")
    ids=E("JSON.stringify(e.targetIds)"); print(ids)
    ok('off: no snapping to the Red layer edge', snap(297,70)==[297,70], snap(297,70))
    run('view-snap-layers'); (lambda *a:None)(E("JSON.stringify({sl:e.snapLayers,so:e.snapOn,z:e.view.zoom,b:e.doc.layers.map(l=>[l.visible,l.kind,l.cx,l.cy,l.cw,l.ch,l.canvas&&l.canvas.width])})"))
    ok('on: x snaps to Red right edge 300 and y to its top 75', snap(297,73)==[300,75], snap(297,73))
    ok('far from every edge: unchanged', snap(250,120)==[250,120], snap(250,120))
    E("(e.selectLayers([d.layers[1].id],'replace'),1)")
    ok('the selected layer does not snap to itself', snap(297,70)[0]==297, snap(297,70))
    E("(d.layers[1].visible=false,e.selectLayers([d.layers[0].id],'replace'),1)")
    ok('hidden layers are ignored', snap(297,70)==[297,70], snap(297,70))
    E("(d.layers[1].visible=true,e.selectLayers(d.layers.map(l=>l.id),'replace'),e.alignLayers('left'),1)"); pg.wait_for_timeout(300)
    ok('Align Left moves the smaller layer by its edge (centre 200 -> 100)', E("d.layers[1].cx")==100 and E("d.layers[0].cx")==200, E("JSON.stringify(d.layers.map(l=>l.cx))"))
    E("(e.alignLayers('right'),1)"); pg.wait_for_timeout(300)
    ok('Align Right puts both right edges together (centre -> 300)', E("d.layers[1].cx")==300, E("JSON.stringify(d.layers.map(l=>l.cx))"))
    ok('no page errors', not errs, errs)
report()
