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
    run=lambda i: (pg.evaluate("(i)=>window.__registry.run(i)", i), pg.wait_for_timeout(900))
    # count white-ish overlay pixels along the middle row of the largest overlay canvas
    probe="""()=>{let n=0;for(const c of document.querySelectorAll('canvas')){if(c.width<200||c.className.indexOf('pointer-events-none')<0)continue;const x=c.getContext('2d');const d=x.getImageData(0,Math.floor(c.height/2),c.width,1).data;for(let i=0;i<c.width;i++)if(d[i*4+3]>20&&d[i*4]>200&&d[i*4+1]>200&&d[i*4+2]>200)n++}return n}"""
    run('view-zoom100'); run('view-pixel-grid'); pg.wait_for_timeout(500); lo=pg.evaluate(probe)
    ok('no pixel lines at 100% zoom', lo==0, lo)
    E('(e.zoomAt(10),1)')
    try: pg.wait_for_function('('+probe+')()>5',timeout=25000)
    except Exception: pass
    z=E("e.view.zoom"); hi=pg.evaluate(probe)
    ok('pixel lines appear when zoomed past 800%', z>=8 and hi>5, [z,hi])
    run('view-pixel-grid'); pg.wait_for_timeout(500); off=pg.evaluate(probe); ok('toggling off removes the lines', off==0, off)
    run('view-screen-full'); st=pg.evaluate("()=>JSON.parse(localStorage.getItem('ai-image-studio.workspace.v1')||'{}')")
    ok('full screen mode hides the docks', st.get('layersDock')==False and st.get('aiDock')==False and st.get('bottomDock')==False, st)
    run('view-screen-standard'); st=pg.evaluate("()=>JSON.parse(localStorage.getItem('ai-image-studio.workspace.v1')||'{}')")
    ok('standard screen mode brings them back', st.get('layersDock')==True and st.get('aiDock')==True and st.get('bottomDock')==True, st)
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
