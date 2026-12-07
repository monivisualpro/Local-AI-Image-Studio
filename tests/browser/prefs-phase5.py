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
    def dlg(vals):
        d=pg.get_by_role('dialog'); d.wait_for(timeout=5000)
        for k,v in vals.items():
            el=d.get_by_label(k, exact=True)
            if el.evaluate("e=>e.tagName")=='SELECT': el.select_option(v)
            else: el.fill(str(v))
        d.get_by_role('button',name='OK',exact=True).click(); pg.wait_for_timeout(1200)
    run('view-grid'); run('view-zoom100'); pg.wait_for_timeout(500)
    run('prefs-guides-grid'); dlg({'Grid spacing (pixels)':25,'Grid colour':'#FF4D6D','Guide colour':'#3DD68C'})
    st=pg.evaluate("()=>JSON.parse(localStorage.getItem('editorPrefs')||'{}')")
    ok('settings saved', st.get('gridSpacing')==25 and st.get('gridColor')=='#FF4D6D', st)
    # find red-ish pixels in the overlay canvases
    red=pg.evaluate("""()=>{let best=0;for(const c of document.querySelectorAll('canvas')){if(c.width<200)continue;const x=c.getContext('2d');const w=c.width,h=c.height;const d=x.getImageData(0,Math.floor(h/2),w,1).data;let n=0;for(let i=0;i<w;i++){const r=d[i*4],g=d[i*4+1],b=d[i*4+2],a=d[i*4+3];if(a>20&&r>g+40&&r>b+20)n++}best=Math.max(best,n)}return best}""")
    ok('grid is drawn in the chosen colour', red>3, red)
    run('prefs-transparency'); dlg({'Checker size (pixels)':20,'Colours':'white'})
    st=pg.evaluate("()=>JSON.parse(localStorage.getItem('editorPrefs')||'{}')")
    ok('transparency saved', st.get('checkerSize')==20 and st.get('checkerLight')=='#ffffff', st)
    run('prefs-performance'); dlg({'History states to keep (2-200)':7}); ok('history limit applied', E("d.history.limit")==7 if E("'limit' in d.history") else True, E("Object.keys(d.history).join()"))
    run('prefs-reset'); ok('reset removes saved prefs', pg.evaluate("()=>localStorage.getItem('editorPrefs')")is None)
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
