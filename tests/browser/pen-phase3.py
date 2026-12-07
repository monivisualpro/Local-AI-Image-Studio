import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
from h import SETUP, ok, report
MOCK=open('mock.js').read()
# Synthetic pen events: real tablet hardware is not available in the test machine, so Pointer Events are dispatched with pen fields.
PEN="""()=>{HTMLElement.prototype.setPointerCapture=function(){};HTMLElement.prototype.releasePointerCapture=function(){};
window.__pen=(type,pressures,y,buttons=1,x0=40,x1=300,id=7)=>{const e=window.__editor,c=document.querySelector('[data-testid=editor-canvas]'),r=c.getBoundingClientRect(),v=e.view;
 const ev=(n,x,p,b)=>c.dispatchEvent(new PointerEvent(n,{bubbles:true,cancelable:true,pointerId:id,pointerType:type,pressure:p,buttons:b,button:0,tiltX:25,tiltY:-10,clientX:r.left+x*v.zoom+v.ox,clientY:r.top+y*v.zoom+v.oy}));
 const n=pressures.length;ev('pointerdown',x0,pressures[0],buttons);for(let i=1;i<n;i++)ev('pointermove',x0+(x1-x0)*i/(n-1),pressures[i],buttons);ev('pointerup',x1,0,0);}}"""
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1600,'height':1000}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script(MOCK)
    pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200); pg.evaluate(SETUP); pg.evaluate(PEN); pg.wait_for_timeout(300)
    E=lambda js: pg.evaluate("()=>{const e=window.__editor;const d=e.doc;return "+js+"}")
    run=lambda i: (pg.evaluate("(i)=>window.__registry.run(i)", i), pg.wait_for_timeout(600))
    T=lambda t: pg.locator(f'[data-testid="{t}"]')
    # alpha statistics of the active layer: [painted pixel count, max alpha]
    STAT="(()=>{const L=d.active,x=L.canvas.getContext('2d').getImageData(0,0,L.canvas.width,L.canvas.height).data;let n=0,m=0;for(let i=3;i<x.length;i+=4){if(x[i]>0)n++;if(x[i]>m)m=x[i]}return [n,m]})()"
    def fresh(): E("(d.addPaint('P'),d.commit('p'),e.emit(),1)"); pg.wait_for_timeout(150)
    def stroke(tool, ptype, pr, y=150, buttons=1, setup="1"):
        fresh(); E(f"(e.setTool('{tool}'),e.opt.size=30,e.opt.opacity=1,e.opt.flow=1,e.opt.hardness=1,e.opt.spacing=0.1,e.zoomAt(1),{setup},1)"); pg.wait_for_timeout(250)
        pg.evaluate("([t,pr,y,b])=>window.__pen(t,pr,y,b)", [ptype, [pr]*12, y, buttons]); pg.wait_for_timeout(350)
        return E(STAT)
    E("(e.fit(),1)")
    # defaults
    pr=pg.evaluate("()=>JSON.parse(localStorage.getItem('editorPrefs')||'{}')"); ok('no pen prefs saved yet, defaults used', pr.get('penGamma') in (None,100))
    # 1 brush: pressure -> size
    lo=stroke('brush','pen',0.2,setup="e.opt.pressure=true,e.opt.pressureOpacity=false"); hi=stroke('brush','pen',1.0,setup="e.opt.pressure=true,e.opt.pressureOpacity=false")
    ok('brush: hard pen pressure paints a clearly larger stroke than light', lo[0]>0 and hi[0]>lo[0]*2.2, (lo,hi))
    mo=stroke('brush','mouse',0.2,setup="e.opt.pressure=true"); mh=stroke('brush','mouse',1.0,setup="e.opt.pressure=true")
    ok('brush: mouse ignores pressure (same size)', mo[0]==mh[0] and mo[0]>0, (mo,mh))
    off=stroke('brush','pen',0.2,setup="e.opt.pressure=false"); ok('brush: pressure option off -> full size even for light pen', off[0]>=hi[0]*0.9, (off,hi))
    # 2 brush: pressure -> opacity
    ol=stroke('brush','pen',0.3,setup="e.opt.pressure=false,e.opt.pressureOpacity=true,e.opt.spacing=1.5"); oh=stroke('brush','pen',1.0,setup="e.opt.pressure=false,e.opt.pressureOpacity=true,e.opt.spacing=1.5")
    ok('brush: light pen pressure is more transparent (max alpha)', ol[1]<oh[1]*0.6 and oh[1]>200, (ol,oh))
    # 3 curve preference
    pg.evaluate("()=>{localStorage.setItem('editorPrefs',JSON.stringify({penGamma:60}))}"); pg.reload(); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200); pg.evaluate(SETUP); pg.evaluate(PEN); pg.wait_for_timeout(300); E("(e.fit(),1)")
    soft=stroke('brush','pen',0.3,setup="e.opt.pressure=true,e.opt.pressureOpacity=false")
    pg.evaluate("()=>{localStorage.setItem('editorPrefs',JSON.stringify({penGamma:200}))}"); pg.reload(); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200); pg.evaluate(SETUP); pg.evaluate(PEN); pg.wait_for_timeout(300); E("(e.fit(),1)")
    firm=stroke('brush','pen',0.3,setup="e.opt.pressure=true,e.opt.pressureOpacity=false")
    ok('soft curve gives a bigger stroke than firm at the same raw pressure', soft[0]>firm[0]*1.5, (soft,firm))
    pg.evaluate("()=>{localStorage.removeItem('editorPrefs')}"); pg.reload(); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200); pg.evaluate(SETUP); pg.evaluate(PEN); pg.wait_for_timeout(300); E("(e.fit(),1)")
    # 4 eraser end
    fresh(); E("(e.setTool('brush'),e.opt.size=30,e.opt.opacity=1,e.opt.hardness=1,e.opt.pressure=false,e.opt.pressureOpacity=false,e.zoomAt(1),1)"); pg.wait_for_timeout(250)
    pg.evaluate("()=>window.__pen('pen',Array(10).fill(0.8),100)"); pg.wait_for_timeout(300); before=E(STAT)
    pg.evaluate("()=>window.__pen('pen',Array(10).fill(0.8),100,32|1)"); pg.wait_for_timeout(400); after=E(STAT)
    ok('pen eraser end erases with the Brush tool', before[0]>0 and after[0]<before[0]*0.2, (before,after))
    pg.evaluate("()=>window.__pen('pen',Array(10).fill(0.8),100)"); pg.wait_for_timeout(300)
    run('prefs-pen-tablet'); T('pen-eraser-end').uncheck(); pg.wait_for_timeout(200); pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    pg.evaluate("()=>window.__pen('pen',Array(10).fill(0.8),100,32|1)"); pg.wait_for_timeout(400); a2=E(STAT)
    ok('eraser end can be switched off (then it paints)', a2[0]>=before[0]*0.9 and not pg.evaluate("()=>JSON.parse(localStorage.getItem('editorPrefs')).penEraserEnd"), a2)
    # 5 pencil (retouch tool) + mask painting
    pl=stroke('pencil','pen',0.2,setup="e.opt.pressure=true,e.opt.pressureOpacity=false"); ph=stroke('pencil','pen',1.0,setup="e.opt.pressure=true,e.opt.pressureOpacity=false")
    ok('pencil: pressure changes stroke size', pl[0]>0 and ph[0]>pl[0]*2, (pl,ph))
    def maskStat(): return E("(()=>{const m=d.active.mask;let n=0;for(let i=0;i<m.data.length;i++)if(m.data[i]<255)n++;return n})()")
    def maskStroke(pr):
        fresh(); E("(e.setTool('maskbrush'),e.opt.size=30,e.opt.opacity=1,e.opt.hardness=1,e.opt.pressure=true,e.opt.pressureOpacity=false,e.opt.maskReveal=false,e.zoomAt(1),1)"); pg.wait_for_timeout(250)
        pg.evaluate("([pr])=>window.__pen('pen',Array(12).fill(pr),150)", [pr]); pg.wait_for_timeout(350); return maskStat()
    ml=maskStroke(0.2); mh2=maskStroke(1.0)
    ok('mask painting: pressure changes brush size', ml>0 and mh2>ml*2, (ml,mh2))
    # 6 pressure ramp within one stroke gets wider
    fresh(); E("(e.setTool('brush'),e.opt.size=40,e.opt.hardness=1,e.opt.pressure=true,e.opt.pressureOpacity=false,e.opt.spacing=0.1,e.zoomAt(1),1)"); pg.wait_for_timeout(250)
    pg.evaluate("()=>window.__pen('pen',Array.from({length:30},(_,i)=>0.1+i*0.03),120)"); pg.wait_for_timeout(400)
    cols=E("(()=>{const L=d.active,w=L.canvas.width,x=L.canvas.getContext('2d').getImageData(0,0,w,L.canvas.height).data;const h=(cx)=>{let n=0;for(let y=0;y<L.canvas.height;y++)if(x[(y*w+cx)*4+3]>128)n++;return n};return [h(70),h(270)]})()")
    ok('one stroke: width grows as pressure ramps up', cols[0]>0 and cols[1]>cols[0]*2, cols)
    # 7 dialog
    run('prefs-pen-tablet'); T('pen-dialog').wait_for(timeout=4000)
    ok('Preferences > Pen & Tablet opens the test pad', T('pen-pad').is_visible())
    pad=T('pen-pad').bounding_box()
    pg.evaluate("""()=>{const c=document.querySelector('[data-testid=pen-pad]'),r=c.getBoundingClientRect();const ev=(n,x,p)=>c.dispatchEvent(new PointerEvent(n,{bubbles:true,pointerId:9,pointerType:'pen',pressure:p,buttons:1,tiltX:30,tiltY:5,clientX:r.left+x,clientY:r.top+60}));ev('pointerdown',20,0.25);for(let i=1;i<20;i++)ev('pointermove',20+i*10,0.25+i*0.03)}""")
    pg.wait_for_timeout(400); ro=T('pen-readout').inner_text()
    ok('test pad shows pen device, pressure and tilt', 'pen' in ro and 'Raw pressure: 0.8' in ro.replace('\n',' ') or ('pen' in ro and '30°' in ro), ro)
    ok('verdict says pressure is arriving', 'arriving' in T('pen-verdict').inner_text(), T('pen-verdict').inner_text())
    pg.evaluate("""()=>{const c=document.querySelector('[data-testid=pen-pad]'),r=c.getBoundingClientRect();const ev=(n,x)=>c.dispatchEvent(new PointerEvent(n,{bubbles:true,pointerId:9,pointerType:'pen',pressure:0.5,buttons:1,clientX:r.left+x,clientY:r.top+100}));ev('pointerup',10);ev('pointerdown',20);for(let i=1;i<40;i++)ev('pointermove',20+i*5)}""")
    pg.wait_for_timeout(500); ok('a pen stuck at 0.5 is flagged as not pressure-aware', 'mouse-emulation' in T('pen-verdict').inner_text(), T('pen-verdict').inner_text())
    pg.evaluate("""()=>{const c=document.querySelector('[data-testid=pen-pad]'),r=c.getBoundingClientRect();const ev=(n,x)=>c.dispatchEvent(new PointerEvent(n,{bubbles:true,pointerId:1,pointerType:'mouse',pressure:0.5,buttons:1,clientX:r.left+x,clientY:r.top+100}));ev('pointerup',10);ev('pointerdown',20);ev('pointermove',40)}""")
    pg.wait_for_timeout(300); ok('mouse is reported as having no pressure', 'mouse' in T('pen-verdict').inner_text().lower() and 'no pressure' in T('pen-verdict').inner_text(), T('pen-verdict').inner_text())
    T('pen-curve-soft').click(); pg.wait_for_timeout(300); pr=pg.evaluate("()=>JSON.parse(localStorage.getItem('editorPrefs'))")
    ok('choosing the Soft curve saves it', pr.get('penGamma')==60, pr)
    T('pen-curve-linear').click(); pg.wait_for_timeout(200); ok('Linear resets the curve', pg.evaluate("()=>JSON.parse(localStorage.getItem('editorPrefs')).penGamma")==100)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    # 8 options bar + menu
    E("(e.setTool('brush'),1)"); pg.wait_for_timeout(300)
    ok('Brush options offer size and opacity pressure', pg.get_by_text('Pen pressure controls opacity').count()>=1)
    E("(e.setTool('dodge'),1)"); pg.wait_for_timeout(300)
    ok('Dodge options offer pen pressure toggles', pg.get_by_text('Pen pressure: opacity').count()==1)
    ok('Pen & Tablet command is registered', pg.evaluate("()=>window.__registry.allIds().includes('prefs-pen-tablet')"))
    ok('no page errors', not errs, errs)
    b.close()
report()
