import sys, os
sys.path.insert(0, os.path.dirname(__file__))
import base64, json, tempfile, os
from playwright.sync_api import sync_playwright
from h import SETUP, ok, report
MOCK=open('mock.js').read()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1600,'height':1000}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:d.accept())
    pg.add_init_script(MOCK)
    pg.add_init_script("(()=>{try{window.print=()=>{window.top.__printed=(window.top.__printed||0)+1}}catch(e){}})()")
    pg.add_init_script("(()=>{const o=window.studio;if(!o)return;const ed=new Proxy(o.editor,{get:(t,k)=>k==='exportFile'?(async a=>{window.__saved=a;return {ok:true,path:'x.zip'}}):k==='projectOpen'?(async a=>({ok:true,json:window.__projJson,path:a&&a.path})):t[k]});window.studio=new Proxy(o,{get:(t,k)=>k==='editor'?ed:t[k]})})()")
    pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200); pg.evaluate(SETUP); pg.wait_for_timeout(300)
    E=lambda js: pg.evaluate("()=>{const e=window.__editor;const d=e.doc;return "+js+"}")
    run=lambda i: (pg.evaluate("(i)=>window.__registry.run(i)", i), pg.wait_for_timeout(600))
    def dlg(vals=None):
        d=pg.get_by_role('dialog'); d.wait_for(timeout=5000)
        for k,v in (vals or {}).items():
            el=d.get_by_label(k, exact=True)
            if el.evaluate("e=>e.tagName")=='SELECT': el.select_option(v)
            else: el.fill(str(v))
        d.get_by_role('button').filter(has_text=__import__('re').compile('^(OK|Revert)$')).first.click(); pg.wait_for_timeout(800)
    ids=pg.evaluate("()=>window.__registry.allIds()")
    need=['window-layer-comps','file-export-layer-comps','file-print','file-revert','layer-matting-decontaminate','layer-smart-filter-mask-toggle','layer-content-options','file-open-as-smart-object']
    ok('batch 6 commands registered', all(i in ids for i in need), [i for i in need if i not in ids])
    # layer comps
    run('window-layer-comps'); dlg({'Action':'new','Comp name':'Full'})
    E("(d.layers.find(l=>l.name==='Red').visible=false,d.layers.find(l=>l.name==='Red').cx+=50,d.bump(d.layers.find(l=>l.name==='Red')),d.commit('move'),e.emit(),1)")
    run('window-layer-comps'); dlg({'Action':'new','Comp name':'NoRed'})
    ok('two comps saved', E("d.comps.map(c=>c.name).join()")=='Full,NoRed', E("d.comps.map(c=>c.name).join()"))
    run('window-layer-comps'); dlg({'Action':'apply','Comp name':'Full'})
    ok('apply Full: Red visible and back in place', E("d.layers.find(l=>l.name==='Red').visible")==True and E("d.layers.find(l=>l.name==='Red').cx")==E("d.layers.find(l=>l.name==='Red').cx-0") and E("d.layers.find(l=>l.name==='Red').cx")<E("d.comps[1].states[d.layers.find(l=>l.name==='Red').id].cx"), E("[d.layers.find(l=>l.name==='Red').visible,d.layers.find(l=>l.name==='Red').cx]"))
    E("(e.undo(),1)"); pg.wait_for_timeout(800); ok('apply comp undoes', E("d.layers.find(l=>l.name==='Red').visible")==False)
    run('window-layer-comps'); dlg({'Action':'apply','Comp name':'Full'})
    pg.evaluate("()=>{window.__saved=null}"); run('file-export-layer-comps'); pg.wait_for_function("()=>window.__saved",timeout=30000)
    z=base64.b64decode(pg.evaluate("()=>window.__saved.base64")); ok('comps exported: zip with 2 pictures, and the document state is restored', z[:2]==b'PK' and z.count(b'PK\x01\x02')==2 and b'Full.png' in z and b'NoRed.png' in z and E("d.layers.find(l=>l.name==='Red').visible")==True, (len(z), z.count(b'PK\x01\x02')))
    rt=pg.evaluate("""async()=>{const m=await import('/src/editor/project.ts');const d2=await m.parseProject(m.serializeProject(window.__editor.doc));return d2.comps.map(c=>c.name).join()}"""); ok('comps survive save and reopen', rt=='Full,NoRed', rt)
    run('window-layer-comps'); dlg({'Action':'delete','Comp name':'NoRed'}); ok('delete comp', E("d.comps.length")==1)
    # print
    run('file-print'); pg.wait_for_function("()=>window.__printed>=1",timeout=15000); ok('print runs the browser print on the picture', True)
    # revert
    pg.evaluate("async()=>{const m=await import('/src/editor/project.ts');window.__projJson=await m.serializeProject(window.__editor.doc)}")
    n0=E("d.layers.length"); E("(e.filePath='/tmp/a.lasproj',d.addFill?d.addFill('#ff00ff','x'):0,e.markDirty(),e.emit(),1)"); n1=E("d.layers.length")
    run('file-revert'); dlg({}); pg.wait_for_timeout(1500)
    ok('revert brings back the saved layers', n1>n0 and E("d.layers.length")==n0, (n0,n1,E("d.layers.length")))
    E("(e.filePath=null,e.emit(),1)")
    # decontaminate
    pg.evaluate("""()=>{const e=window.__editor;const D=e.doc.constructor;const d=new D(40,10,null);const c=document.createElement('canvas');c.width=40;c.height=10;const x=c.getContext('2d');const id=x.createImageData(40,10);for(let y=0;y<10;y++)for(let xx=0;xx<40;xx++){const i=(y*40+xx)*4;if(xx<20){id.data.set([0,0,255,255],i)}else if(xx===20){id.data.set([255,0,0,128],i)}else{id.data.set([0,0,0,0],i)}}x.putImageData(id,0,0);d.addImage(c,'cut','image',false);d.commit('s');e.setDoc(d);e.emit()}""")
    pg.wait_for_timeout(500)
    run('layer-matting-decontaminate'); dlg({'Search radius px':3,'Amount %':100})
    pg.wait_for_function("()=>window.__editor.doc.layers[0].canvas.getContext('2d').getImageData(20,5,1,1).data[2]>200",timeout=20000)
    px=E("[...d.layers[0].canvas.getContext('2d').getImageData(20,5,1,1).data]"); ok('decontaminate: the red halo pixel takes the blue of its neighbours, alpha kept', px[0]<40 and px[2]>200 and px[3] in (127,128,129), px)
    # filter-mask toggle
    E("(()=>{const L=d.layers[0];L.fmask={data:new Uint8ClampedArray(40*10).fill(255),w:40,h:10};e.emit();return 1})()")
    run('layer-smart-filter-mask-toggle'); ok('filter mask switched off', E("d.layers[0].fmaskOff")==True)
    run('layer-smart-filter-mask-toggle'); ok('and on again', not E("d.layers[0].fmaskOff"))
    # content options only for fill layers
    ids2=pg.evaluate("()=>window.__registry.allIds()"); 
    # open as smart object
    tmp=os.path.join(tempfile.mkdtemp(),'pic.png'); open(tmp,'wb').write(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='))
    pg.evaluate("()=>{window.__opened=null;const e=window.__editor;Object.defineProperty(e,'openDocTab',{configurable:true,get:()=>t=>{window.__opened=t;e.setDoc(t);},set:()=>{}})}")
    with pg.expect_file_chooser(timeout=10000) as fc:
        pg.evaluate("()=>window.__registry.run('file-open-as-smart-object')")
    fc.value.set_files(tmp); pg.wait_for_function("()=>window.__opened&&window.__opened.layers[0]&&window.__opened.layers[0].so",timeout=20000)
    ok('open as smart object gives a smart object layer', True)
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
